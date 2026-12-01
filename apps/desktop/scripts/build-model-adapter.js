#!/usr/bin/env node
'use strict';

/**
 * 给一个发行目录构建平台模式用的模型适配器（产物在 <发行目录>/platform-models/adapter.mjs）。
 * scripts/install-runtime.sh 装完依赖后调它；打包前 scripts/pack-mac.sh 也会用到。
 *
 * 源码只有一份：apps/web/managed/adapter.mjs，托管实例的镜像也用它（apps/web/managed/Dockerfile）。
 * 打法和托管镜像一样：esbuild 打成一个 ES 模块，各个包（@deepseek-ai/* 等）一律留作外部依赖，
 * 运行时从发行目录的 node_modules 里解析；@jx/pinned-profile 指到发行目录里 DSH 自带的 llm-pi-ai 配置源码，打进产物。
 * 产物放在发行目录的子目录里，从那里往上找得到发行目录的 node_modules；打进应用包后也一样。
 * 产物不进 git（apps/desktop/runtime/ 整个不进 git）。
 *
 * esbuild 用仓库根锁文件（pnpm-lock.yaml）里登记的版本；锁文件里找不到时，用和托管镜像一样钉死的版本。
 * 经 npm exec 取用，下载缓存跟着 npm 的缓存目录走（先 source scripts/env.sh，就在 .dev/cache/npm 里）。
 *
 * 构建完核对三件事：产物的语法没问题；别名已经换掉；产物里每个外部依赖都能在发行目录的 node_modules 里找到。
 *
 * 用法：node scripts/build-model-adapter.js <发行目录>
 */

const { spawnSync } = require('node:child_process');
const fs = require('node:fs');
const path = require('node:path');

const { MODEL_ADAPTER_PATH } = require('../src/model-mode');

const DESKTOP_DIR = path.resolve(__dirname, '..');
const REPO_ROOT = path.resolve(DESKTOP_DIR, '..', '..');
const ADAPTER_SOURCE = path.join(REPO_ROOT, 'apps', 'web', 'managed', 'adapter.mjs');
const LOCK_FILE = path.join(REPO_ROOT, 'pnpm-lock.yaml');
/** 锁文件里没有 esbuild 时用的版本：和 apps/web/managed/Dockerfile 钉的一样。 */
const FALLBACK_ESBUILD = '0.25.12';
/** 和托管镜像同一个别名：适配器按 DSH 钉死的那一版 llm-pi-ai 解析模型配置。 */
const PINNED_PROFILE = './node_modules/@deepseek-ai/dsh-llm-pi-ai/src/config.ts';

/**
 * 锁文件里登记的 esbuild 版本：先看 catalogs.default.esbuild.version（仓库统一的版本），
 * 再看 packages 里有没有唯一的一个 esbuild@x.y.z。都没有返回 undefined。
 * @param {string} text pnpm-lock.yaml 的内容
 * @returns {string | undefined}
 */
function esbuildVersionFromLock(text) {
  const lines = text.split(/\r?\n/);
  let section = '';
  let catalog = '';
  let inEsbuild = false;
  for (const line of lines) {
    if (/^\S/.test(line)) {
      section = line.replace(/:.*$/, '');
      catalog = '';
      inEsbuild = false;
      continue;
    }
    if (section !== 'catalogs') continue;
    const catalogMatch = /^ {2}(\S[^:]*):\s*$/.exec(line);
    if (catalogMatch !== null) {
      catalog = catalogMatch[1];
      inEsbuild = false;
      continue;
    }
    if (catalog !== 'default') continue;
    const entry = /^ {4}(\S[^:]*):\s*$/.exec(line);
    if (entry !== null) {
      inEsbuild = entry[1].replace(/^'|'$/g, '') === 'esbuild';
      continue;
    }
    const version = /^ {6}version:\s*'?(\d+\.\d+\.\d+)'?\s*$/.exec(line);
    if (inEsbuild && version !== null) return version[1];
  }
  const versions = new Set([...text.matchAll(/^ {2}'?esbuild@(\d+\.\d+\.\d+)'?:\s*$/gm)].map((match) => match[1]));
  return versions.size === 1 ? [...versions][0] : undefined;
}

/**
 * 产物里的外部依赖（import ... from 'x'、import 'x'、import('x') 里的裸名）。
 * @param {string} code
 * @returns {string[]}
 */
function externalSpecifiers(code) {
  const found = new Set();
  for (const match of code.matchAll(/(?:\bfrom\s*|\bimport\s*\(\s*|\bimport\s+)(["'])([^"'\n]+)\1/g)) {
    const specifier = match[2];
    if (specifier.startsWith('.') || specifier.startsWith('/') || specifier.startsWith('node:') || /^[a-z][a-z0-9+.-]*:/i.test(specifier)) continue;
    found.add(specifier);
  }
  return [...found].sort();
}

/**
 * 裸名对应的包名：@scope/name/sub → @scope/name；name/sub → name。
 * @param {string} specifier
 * @returns {string}
 */
function packageNameOf(specifier) {
  const parts = specifier.split('/');
  return specifier.startsWith('@') ? parts.slice(0, 2).join('/') : parts[0];
}

/**
 * 按 Node 的找法，从 fromDir 往上找某个包的目录；只在 rootDir 以内找（打进应用包的只有发行目录）。
 * @param {string} name
 * @param {string} fromDir
 * @param {string} rootDir
 * @returns {string | undefined}
 */
function findPackage(name, fromDir, rootDir) {
  let dir = fromDir;
  while (true) {
    const candidate = path.join(dir, 'node_modules', ...name.split('/'), 'package.json');
    if (fs.existsSync(candidate)) return path.dirname(candidate);
    if (dir === rootDir) return undefined;
    const parent = path.dirname(dir);
    if (parent === dir) return undefined;
    dir = parent;
  }
}

/**
 * @param {string} distributionDir
 * @returns {{ output: string, esbuild: string, externals: string[] }}
 */
function buildModelAdapter(distributionDir) {
  const dist = path.resolve(distributionDir);
  if (!fs.existsSync(path.join(dist, 'node_modules', '@deepseek-ai', 'dsh-llm-pi-ai', 'src', 'config.ts'))) {
    throw new Error(`发行目录还没装好依赖（找不到 llm-pi-ai 的配置源码）：${dist}`);
  }
  if (!fs.existsSync(ADAPTER_SOURCE)) throw new Error(`找不到适配器的源码：${ADAPTER_SOURCE}`);

  const fromLock = fs.existsSync(LOCK_FILE) ? esbuildVersionFromLock(fs.readFileSync(LOCK_FILE, 'utf8')) : undefined;
  const esbuild = fromLock ?? FALLBACK_ESBUILD;

  const output = path.join(dist, MODEL_ADAPTER_PATH);
  fs.rmSync(path.dirname(output), { recursive: true, force: true });
  fs.mkdirSync(path.dirname(output), { recursive: true });

  const env = { ...process.env };
  // 没 source scripts/env.sh 时，下载缓存也不往 ~/.npm 写。
  if (env.npm_config_cache === undefined || env.npm_config_cache === '') env.npm_config_cache = path.join(DESKTOP_DIR, '.dev', 'cache', 'npm');
  const result = spawnSync('npm', [
    'exec', '--yes', `--package=esbuild@${esbuild}`, '--',
    'esbuild', ADAPTER_SOURCE,
    '--bundle', '--platform=node', '--format=esm', '--packages=external',
    `--alias:@jx/pinned-profile=${PINNED_PROFILE}`,
    '--log-level=warning',
    `--outfile=${output}`,
  ], { cwd: dist, env, stdio: 'inherit' });
  if (result.error !== undefined) throw result.error;
  if (result.status !== 0) throw new Error(`esbuild ${esbuild} 没有构建成功（退出码 ${String(result.status)}）`);

  // 1. 语法。
  const check = spawnSync(process.execPath, ['--check', output], { stdio: 'inherit' });
  if (check.status !== 0) throw new Error(`构建出来的适配器语法不对：${output}`);
  const code = fs.readFileSync(output, 'utf8');
  // 2. 别名换掉了（llm-pi-ai 的配置源码打进了产物）。
  if (code.includes('@jx/pinned-profile')) throw new Error('构建出来的适配器里还有 @jx/pinned-profile，别名没有生效');
  // 3. 外部依赖都在发行目录的 node_modules 里找得到。
  const externals = externalSpecifiers(code);
  const missing = externals.filter((specifier) => findPackage(packageNameOf(specifier), path.dirname(output), dist) === undefined);
  if (missing.length > 0) throw new Error(`构建出来的适配器有找不到的依赖：${missing.join('、')}（在 ${dist}/node_modules 里没有）`);
  return { output, esbuild, externals };
}

module.exports = { esbuildVersionFromLock, externalSpecifiers, packageNameOf, findPackage, buildModelAdapter, FALLBACK_ESBUILD };

if (require.main === module) {
  const target = process.argv[2];
  if (target === undefined || target === '') {
    console.error('用法：node scripts/build-model-adapter.js <发行目录>');
    process.exit(2);
  }
  try {
    const { output, esbuild, externals } = buildModelAdapter(target);
    console.log(`build-model-adapter: 用 esbuild ${esbuild} 构建了 ${output}（外部依赖 ${String(externals.length)} 个，都找得到）`);
  } catch (error) {
    console.error(`build-model-adapter: ${error instanceof Error ? error.message : String(error)}`);
    process.exit(1);
  }
}
