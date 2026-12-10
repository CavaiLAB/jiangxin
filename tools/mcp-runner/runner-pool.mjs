import { spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import readline from 'node:readline';

const CONNECTOR_ID_RE = /^[a-z][a-z0-9-]{1,39}$/;
const PACKAGE_NAME_RE = /^(@[a-z0-9._-]+\/)?[a-z0-9._-]+(@[a-zA-Z0-9._+-]+)?$/;
const SHELL_META_RE = /[;&|`$<>\\\n\r\0]/;
const CONTROL_CHAR_RE = /[\x00-\x1f\x7f]/;

const FORBIDDEN_FLAGS = new Set([
  '-e',
  '--eval',
  '-c',
  '--call',
  '-p',
  '--print',
  '-r',
  '--require',
  '--import',
  '--loader',
  '--inspect',
  '--inspect-brk',
  '--experimental-loader',
]);

const FORBIDDEN_ENV_KEYS = new Set([
  'PATH',
  'HOME',
  'USER',
  'LOGNAME',
  'SHELL',
  'LD_PRELOAD',
  'LD_LIBRARY_PATH',
  'DYLD_INSERT_LIBRARIES',
  'DYLD_LIBRARY_PATH',
  'DYLD_FRAMEWORK_PATH',
  'NODE_OPTIONS',
  'NODE_PATH',
  'NPM_CONFIG_SCRIPT_SHELL',
  'NPM_CONFIG_INIT_MODULE',
  'PYTHONPATH',
  'PYTHONSTARTUP',
  'PYTHONHOME',
  'UV_PYTHON',
  'BASH_ENV',
  'ENV',
]);

const ALLOWED_SAFE_FLAGS = new Set([
  '-y',
  '--yes',
  '--no-install',
  '--quiet',
  '-q',
  '--offline',
  '--prefer-offline',
]);

export class RunnerValidationError extends Error {
  constructor(message) {
    super(message);
    this.name = 'RunnerValidationError';
  }
}

/**
 * 校验代码包运行规格，拦截命令注入、任意脚本求值、远程归档直装与危险环境变量覆盖。
 */
export function validateRunnerSpec(rawSpec, options = {}) {
  if (!rawSpec || typeof rawSpec !== 'object') {
    throw new RunnerValidationError('运行规格必须为 JSON 对象。');
  }

  const connectorId = String(rawSpec.connectorId ?? '').trim();
  if (!CONNECTOR_ID_RE.test(connectorId)) {
    throw new RunnerValidationError('连接器标识必须以小写字母开头，仅含小写字母、数字和连字符（2~40 字符）。');
  }

  const command = String(rawSpec.command ?? '').trim();
  const allowFixtureNode = Boolean(options.allowFixtureNode && options.fixtureScriptPath);
  const allowedCommands = allowFixtureNode ? ['npx', 'uvx', 'node'] : ['npx', 'uvx'];
  if (!allowedCommands.includes(command)) {
    throw new RunnerValidationError('仅允许运行受控命令 npx 或 uvx。');
  }

  if (!Array.isArray(rawSpec.args) || rawSpec.args.length === 0 || rawSpec.args.length > 16) {
    throw new RunnerValidationError('命令参数 args 必须为 1~16 项非空字符串数组。');
  }

  const args = rawSpec.args.map((item) => {
    if (typeof item !== 'string') {
      throw new RunnerValidationError('命令参数 args 中每一项都必须为字符串。');
    }
    const trimmed = item.trim();
    if (!trimmed || trimmed.length > 256) {
      throw new RunnerValidationError('单个命令参数不能为空且长度不能超过 256 字符。');
    }
    if (CONTROL_CHAR_RE.test(trimmed) || SHELL_META_RE.test(trimmed)) {
      throw new RunnerValidationError(`命令参数包含非法控制字符或 Shell 元字符：${trimmed}`);
    }
    const flagKey = trimmed.split('=')[0].toLowerCase();
    if (FORBIDDEN_FLAGS.has(flagKey)) {
      throw new RunnerValidationError(`禁止使用代码执行或调试参数：${flagKey}`);
    }
    const lower = trimmed.toLowerCase();
    if (
      lower.startsWith('http://') ||
      lower.startsWith('https://') ||
      lower.startsWith('git+') ||
      lower.startsWith('git://') ||
      lower.startsWith('file:') ||
      lower.endsWith('.tgz') ||
      lower.endsWith('.tar.gz')
    ) {
      throw new RunnerValidationError('禁止直接从远程 URL、Git 地址或本地压缩包加载未受控代码。');
    }
    return trimmed;
  });

  if (command === 'node' && allowFixtureNode) {
    const resolvedFixture = path.resolve(options.fixtureScriptPath);
    if (path.resolve(args[0]) !== resolvedFixture) {
      throw new RunnerValidationError('测试模式下仅允许启动指定的夹具脚本。');
    }
  } else {
    let packageFound = false;
    for (const arg of args) {
      if (arg.startsWith('-')) {
        if (!ALLOWED_SAFE_FLAGS.has(arg) && !/^--[a-z0-9-]+(=[a-zA-Z0-9._:-]+)?$/.test(arg)) {
          throw new RunnerValidationError(`不允许的命令行开关参数：${arg}`);
        }
        continue;
      }
      if (arg.includes('..') || arg.startsWith('/') || arg.startsWith('./') || arg.startsWith('~')) {
        throw new RunnerValidationError(`禁止传入本地文件系统路径参数：${arg}`);
      }
      if (!packageFound && PACKAGE_NAME_RE.test(arg)) {
        packageFound = true;
      }
    }
    if (!packageFound) {
      throw new RunnerValidationError('未在 args 中识别到合法的 npm / PyPI 代码包名称。');
    }
  }

  const deploymentMode = rawSpec.deploymentMode === 'warm' ? 'warm' : 'on_demand';
  const rawEnv = rawSpec.env ?? {};
  if (typeof rawEnv !== 'object' || Array.isArray(rawEnv)) {
    throw new RunnerValidationError('环境变量 env 必须为键值对象。');
  }

  const envEntries = Object.entries(rawEnv);
  if (envEntries.length > 32) {
    throw new RunnerValidationError('单个 MCP 服务最多允许注入 32 个环境变量。');
  }

  const env = {};
  for (const [key, val] of envEntries) {
    const normalizedKey = String(key).trim();
    if (!/^[A-Za-z_][A-Za-z0-9_]{0,63}$/.test(normalizedKey)) {
      throw new RunnerValidationError(`环境变量名格式不合法：${normalizedKey}`);
    }
    if (FORBIDDEN_ENV_KEYS.has(normalizedKey.toUpperCase())) {
      throw new RunnerValidationError(`禁止覆盖系统受保护环境变量：${normalizedKey}`);
    }
    const strVal = String(val ?? '');
    if (strVal.includes('\0') || strVal.length > 4096) {
      throw new RunnerValidationError(`环境变量 ${normalizedKey} 值长度超限或含空字节。`);
    }
    env[normalizedKey] = strVal;
  }

  const hashPayload = JSON.stringify({
    command,
    args,
    deploymentMode,
    env: Object.keys(env).sort().map((k) => [k, env[k]]),
  });
  const configHash = createHash('sha256').update(hashPayload).digest('hex').slice(0, 16);

  return {
    connectorId,
    command,
    args,
    deploymentMode,
    env,
    configHash,
  };
}

function scrubSecrets(text, envMap) {
  let output = String(text ?? '');
  for (const secretValue of Object.values(envMap)) {
    if (secretValue && secretValue.length >= 4) {
      output = output.split(secretValue).join('******');
    }
  }
  return output;
}

/**
 * 服务器端 MCP stdio 子进程池：管理按需唤醒（空闲自动回收）与极速热备常驻两种运行策略。
 */
export class McpRunnerPool {
  constructor(options = {}) {
    this.workRoot = options.workRoot ?? path.join(tmpdir(), 'jx-mcp-runner');
    this.idleTimeoutMs = options.idleTimeoutMs ?? 15 * 60 * 1000;
    this.requestTimeoutMs = options.requestTimeoutMs ?? 30 * 1000;
    this.reapIntervalMs = options.reapIntervalMs ?? 30 * 1000;
    this.allowFixtureNode = Boolean(options.allowFixtureNode);
    this.fixtureScriptPath = options.fixtureScriptPath ?? null;
    this.entries = new Map();
    this.reqSeq = 0;
    this.closed = false;

    mkdirSync(this.workRoot, { recursive: true, mode: 0o700 });
    this.reapTimer = setInterval(() => this.reapIdleProcesses(), this.reapIntervalMs);
    this.reapTimer.unref?.();
  }

  listStatuses() {
    return Array.from(this.entries.values()).map((entry) => this.toStatus(entry));
  }

  getStatus(connectorId) {
    const entry = this.entries.get(connectorId);
    return entry ? this.toStatus(entry) : null;
  }

  toStatus(entry) {
    return {
      connectorId: entry.spec.connectorId,
      command: entry.spec.command,
      args: entry.spec.args,
      deploymentMode: entry.spec.deploymentMode,
      state: entry.state,
      pid: entry.proc?.pid ?? null,
      startedAt: entry.startedAt ? new Date(entry.startedAt).toISOString() : null,
      lastActiveAt: entry.lastActiveAt ? new Date(entry.lastActiveAt).toISOString() : null,
      envKeyCount: Object.keys(entry.spec.env).length,
      lastError: entry.lastError,
    };
  }

  async ensure(rawSpec) {
    const spec = validateRunnerSpec(rawSpec, {
      allowFixtureNode: this.allowFixtureNode,
      fixtureScriptPath: this.fixtureScriptPath,
    });

    let entry = this.entries.get(spec.connectorId);
    if (entry && entry.spec.configHash !== spec.configHash) {
      await this.stopEntry(entry, '配置或密钥更新，重启沙箱进程');
      entry = null;
    }

    if (!entry) {
      entry = {
        spec,
        state: 'sleeping',
        proc: null,
        rl: null,
        startedAt: null,
        lastActiveAt: Date.now(),
        pending: new Map(),
        initializeResult: null,
        startPromise: null,
        stderrTail: '',
        lastError: null,
        stopping: false,
        warmRestartCount: 0,
        warmRestartTimer: null,
      };
      this.entries.set(spec.connectorId, entry);
    } else {
      entry.spec = spec;
    }

    if (spec.deploymentMode === 'warm') {
      await this.startProcess(entry);
    }
    return this.toStatus(entry);
  }

  async sendRpc(connectorId, rpcPayload, optionalRawSpec = null) {
    if (!rpcPayload || typeof rpcPayload !== 'object') {
      throw new RunnerValidationError('MCP 请求体必须为合法的 JSON-RPC 对象。');
    }

    if (optionalRawSpec) {
      await this.ensure({ ...optionalRawSpec, connectorId });
    }

    const entry = this.entries.get(connectorId);
    if (!entry) {
      const notFound = new Error(`未找到已登记的代码包运行实例：${connectorId}`);
      notFound.code = 'RUNNER_NOT_FOUND';
      throw notFound;
    }

    entry.lastActiveAt = Date.now();
    await this.startProcess(entry);
    entry.lastActiveAt = Date.now();

    const method = String(rpcPayload.method ?? '');
    const hasId = Object.prototype.hasOwnProperty.call(rpcPayload, 'id') && rpcPayload.id !== undefined;

    // 多客户端复用同一常驻/按需子进程时，直接复用握手响应，避免重复向单会话 stdio 进程发送 initialize。
    if (method === 'initialize' && hasId && entry.initializeResult) {
      return {
        accepted: false,
        response: {
          jsonrpc: '2.0',
          id: rpcPayload.id,
          result: entry.initializeResult,
        },
      };
    }

    if (!hasId) {
      if (method !== 'notifications/initialized' && entry.proc?.stdin?.writable) {
        entry.proc.stdin.write(`${JSON.stringify(rpcPayload)}\n`);
      }
      return { accepted: true, response: null };
    }

    const rawResponse = await this.writeAndAwait(entry, rpcPayload);
    const restored = { ...rawResponse, id: rpcPayload.id };
    return { accepted: false, response: restored };
  }

  async startProcess(entry) {
    if (entry.state === 'running' && entry.proc && entry.initializeResult) {
      return;
    }
    if (entry.startPromise) {
      return entry.startPromise;
    }

    entry.startPromise = this.spawnAndInitialize(entry).finally(() => {
      entry.startPromise = null;
    });
    return entry.startPromise;
  }

  async spawnAndInitialize(entry) {
    const { spec } = entry;
    entry.state = 'starting';
    entry.stopping = false;
    entry.lastError = null;
    entry.stderrTail = '';

    const instanceDir = path.join(this.workRoot, spec.connectorId);
    const cacheDir = path.join(instanceDir, '.cache');
    mkdirSync(cacheDir, { recursive: true, mode: 0o700 });

    const safeEnv = {
      PATH: process.env.PATH ?? '/usr/local/bin:/usr/bin:/bin',
      HOME: instanceDir,
      TMPDIR: instanceDir,
      LANG: 'C.UTF-8',
      NO_COLOR: '1',
      NPM_CONFIG_CACHE: path.join(cacheDir, 'npm'),
      NPM_CONFIG_UPDATE_NOTIFIER: 'false',
      NPM_CONFIG_FUND: 'false',
      NPM_CONFIG_AUDIT: 'false',
      UV_CACHE_DIR: path.join(cacheDir, 'uv'),
      ...spec.env,
    };

    const proc = spawn(spec.command, spec.args, {
      cwd: instanceDir,
      env: safeEnv,
      stdio: ['pipe', 'pipe', 'pipe'],
      shell: false,
    });

    entry.proc = proc;
    entry.startedAt = Date.now();

    proc.stderr.setEncoding('utf8');
    proc.stderr.on('data', (chunk) => {
      const scrubbed = scrubSecrets(chunk, spec.env);
      entry.stderrTail = (entry.stderrTail + scrubbed).slice(-4096);
    });

    const rl = readline.createInterface({ input: proc.stdout, crlfDelay: Infinity });
    entry.rl = rl;

    rl.on('line', (line) => {
      const trimmed = line.trim();
      if (!trimmed.startsWith('{')) {
        return;
      }
      let parsed;
      try {
        parsed = JSON.parse(trimmed);
      } catch {
        return;
      }
      if (parsed && Object.prototype.hasOwnProperty.call(parsed, 'id') && parsed.id !== null) {
        const key = String(parsed.id);
        const waiter = entry.pending.get(key);
        if (waiter) {
          clearTimeout(waiter.timer);
          entry.pending.delete(key);
          waiter.resolve(parsed);
        }
      }
    });

    const onExit = (code, signal) => {
      rl.close();
      if (entry.proc === proc) {
        entry.proc = null;
        entry.rl = null;
        entry.initializeResult = null;
      }
      const reason = entry.stderrTail.trim()
        ? `子进程退出 (${code ?? signal})：${entry.stderrTail.trim().slice(-300)}`
        : `子进程退出 (code=${code ?? 'null'}, signal=${signal ?? 'null'})`;

      for (const [, waiter] of entry.pending) {
        clearTimeout(waiter.timer);
        waiter.reject(new Error(reason));
      }
      entry.pending.clear();

      if (entry.stopping || this.closed) {
        entry.state = 'sleeping';
        return;
      }

      entry.lastError = reason;
      if (entry.spec.deploymentMode === 'warm' && entry.warmRestartCount < 5) {
        entry.state = 'starting';
        entry.warmRestartCount += 1;
        const delayMs = Math.min(30_000, 250 * 2 ** (entry.warmRestartCount - 1));
        entry.warmRestartTimer = setTimeout(() => {
          if (!this.closed && this.entries.get(spec.connectorId) === entry) {
            this.startProcess(entry).catch(() => {});
          }
        }, delayMs);
        entry.warmRestartTimer.unref?.();
      } else {
        entry.state = entry.spec.deploymentMode === 'on_demand' ? 'sleeping' : 'error';
      }
    };

    proc.once('error', (err) => {
      entry.lastError = scrubSecrets(err.message, spec.env);
      onExit(null, 'SPAWN_ERROR');
    });
    proc.once('exit', onExit);

    // 自动完成 MCP stdio 初始化握手
    const initResponse = await this.writeAndAwait(entry, {
      jsonrpc: '2.0',
      method: 'initialize',
      params: {
        protocolVersion: '2025-06-18',
        capabilities: {},
        clientInfo: { name: 'jx-mcp-runner', version: '1.0.0' },
      },
    });

    if (initResponse.error) {
      await this.stopEntry(entry, 'MCP 初始化握手失败');
      throw new Error(`MCP 代码包初始化返回错误：${initResponse.error.message ?? '未知错误'}`);
    }

    entry.initializeResult = initResponse.result ?? {
      protocolVersion: '2025-06-18',
      capabilities: { tools: {} },
      serverInfo: { name: spec.connectorId, version: '1.0.0' },
    };

    if (entry.proc?.stdin?.writable) {
      entry.proc.stdin.write(
        `${JSON.stringify({ jsonrpc: '2.0', method: 'notifications/initialized' })}\n`,
      );
    }

    entry.state = 'running';
    entry.warmRestartCount = 0;
  }

  writeAndAwait(entry, rpcPayload) {
    return new Promise((resolve, reject) => {
      if (!entry.proc || !entry.proc.stdin?.writable) {
        reject(new Error('MCP 沙箱子进程尚未就绪或标准输入已关闭。'));
        return;
      }

      this.reqSeq += 1;
      const internalId = `jx-rpc-${this.reqSeq}`;
      const timer = setTimeout(() => {
        entry.pending.delete(internalId);
        reject(new Error(`等待 MCP 代码包响应超时（>${this.requestTimeoutMs}ms）。`));
      }, this.requestTimeoutMs);
      timer.unref?.();

      entry.pending.set(internalId, { resolve, reject, timer });
      const outbound = { ...rpcPayload, jsonrpc: '2.0', id: internalId };
      entry.proc.stdin.write(`${JSON.stringify(outbound)}\n`, (err) => {
        if (err) {
          clearTimeout(timer);
          entry.pending.delete(internalId);
          reject(err);
        }
      });
    });
  }

  reapIdleProcesses() {
    const now = Date.now();
    for (const entry of this.entries.values()) {
      if (
        entry.spec.deploymentMode === 'on_demand' &&
        entry.state === 'running' &&
        entry.pending.size === 0 &&
        now - entry.lastActiveAt >= this.idleTimeoutMs
      ) {
        this.stopEntry(entry, '空闲超时自动回收').catch(() => {});
      }
    }
  }

  async stopEntry(entry, reason = '主动停止') {
    entry.stopping = true;
    if (entry.warmRestartTimer) {
      clearTimeout(entry.warmRestartTimer);
      entry.warmRestartTimer = null;
    }
    for (const [, waiter] of entry.pending) {
      clearTimeout(waiter.timer);
      waiter.reject(new Error(reason));
    }
    entry.pending.clear();

    const proc = entry.proc;
    entry.proc = null;
    entry.initializeResult = null;
    entry.state = 'sleeping';

    if (!proc) {
      return;
    }

    await new Promise((resolve) => {
      const killTimer = setTimeout(() => {
        try {
          proc.kill('SIGKILL');
        } catch {
          // 忽略已退出进程
        }
        resolve();
      }, 1500);
      killTimer.unref?.();

      proc.once('exit', () => {
        clearTimeout(killTimer);
        resolve();
      });

      try {
        proc.stdin?.end();
        proc.kill('SIGTERM');
      } catch {
        clearTimeout(killTimer);
        resolve();
      }
    });
  }

  async remove(connectorId) {
    const entry = this.entries.get(connectorId);
    if (!entry) {
      return false;
    }
    this.entries.delete(connectorId);
    await this.stopEntry(entry, '实例已移除');
    try {
      rmSync(path.join(this.workRoot, connectorId), { recursive: true, force: true });
    } catch {
      // 忽略临时目录清理异常
    }
    return true;
  }

  async closeAll() {
    this.closed = true;
    clearInterval(this.reapTimer);
    const ids = Array.from(this.entries.keys());
    for (const id of ids) {
      await this.remove(id);
    }
  }
}
