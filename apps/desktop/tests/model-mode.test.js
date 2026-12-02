'use strict';

/**
 * 模型用哪里的：三种情况（直连 JX_MODEL_BASE_URL、平台、假模型）各自生成的补丁和给 DSH 的环境变量。
 * 纯逻辑：在系统临时目录里搭一个假的发行目录和状态目录，不启动 Electron，也不启动 DSH。
 */

const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { test } = require('node:test');

const { planLaunch } = require('../src/launch');
const {
  BROKER_ENV, MODEL_ADAPTER_PATH, MODEL_ADAPTER_ROW, PLATFORM_DISABLED_ROWS, attachModelBroker, decideModelMode, ignoresModelBaseUrl, locateModelAdapter, reloadAfterSignIn,
} = require('../src/model-mode');
const { renderShellOverlay } = require('../src/overlay');

test('定模式：设了 JX_MODEL_BASE_URL 就直连；否则配置了平台就是平台模式；都没有是假模型', () => {
  assert.equal(decideModelMode({ modelBaseUrl: 'https://gateway.example.test/v1', platformConfigured: true }), 'base-url');
  assert.equal(decideModelMode({ modelBaseUrl: 'http://127.0.0.1:3192/v1', platformConfigured: false }), 'base-url');
  assert.equal(decideModelMode({ modelBaseUrl: undefined, platformConfigured: true }), 'platform');
  assert.equal(decideModelMode({ modelBaseUrl: '  ', platformConfigured: true }), 'platform', '空的地址等于没给');
  assert.equal(decideModelMode({ modelBaseUrl: undefined, platformConfigured: false }), 'mock');
  assert.equal(decideModelMode({ modelBaseUrl: '', platformConfigured: false }), 'mock');
});

test('定模式：打包的应用里预置了平台地址时不认 JX_MODEL_BASE_URL，照平台模式走', () => {
  const preset = { platformPreset: true };
  assert.equal(decideModelMode({ modelBaseUrl: 'https://gateway.example.test/v1', platformConfigured: true, ...preset }), 'platform');
  assert.equal(ignoresModelBaseUrl({ modelBaseUrl: 'https://gateway.example.test/v1', ...preset }), true, '给了又不认：要记日志');
  // 平台地址的配置不可用（比如运行时覆盖写错了）时也不认，按没有平台处理，不退回直连。
  assert.equal(decideModelMode({ modelBaseUrl: 'https://gateway.example.test/v1', platformConfigured: false, ...preset }), 'mock');
  // 没给就谈不上忽略。
  assert.equal(decideModelMode({ modelBaseUrl: undefined, platformConfigured: true, ...preset }), 'platform');
  assert.equal(ignoresModelBaseUrl({ modelBaseUrl: undefined, ...preset }), false);
  assert.equal(ignoresModelBaseUrl({ modelBaseUrl: '  ', ...preset }), false, '空白等于没给');
  // 不是预置了平台地址的打包应用（开发启动、没预置的本机构建）：照旧认。
  assert.equal(decideModelMode({ modelBaseUrl: 'https://gateway.example.test/v1', platformConfigured: true, platformPreset: false }), 'base-url');
  assert.equal(ignoresModelBaseUrl({ modelBaseUrl: 'https://gateway.example.test/v1', platformPreset: false }), false);
  assert.equal(ignoresModelBaseUrl({ modelBaseUrl: 'https://gateway.example.test/v1' }), false, '不给这个参数等于不是');
});

test('壳的补丁：平台模式只停三行、插入适配器（绝对路径）；别的模式没有这几行', () => {
  const plain = renderShellOverlay({ documentsDir: '/state/documents' });
  assert.doesNotMatch(plain, /llm-pi-ai|agent-default-model|ui-settings-models|insert:|jx-workspace-models/);

  const adapter = '/opt/匠心 runtime/platform-models/adapter.mjs';
  const yaml = renderShellOverlay({ documentsDir: '/state/documents', modelAdapter: adapter });
  assert.match(yaml, /^- id: workspace-controller$/m, '默认工作区那一行照旧');
  assert.deepEqual(PLATFORM_DISABLED_ROWS, ['llm-pi-ai', 'agent-default-model', 'ui-settings-models']);
  for (const id of PLATFORM_DISABLED_ROWS) assert.match(yaml, new RegExp(`^- id: ${id}\\n {2}disabled: true$`, 'm'), id);
  // 只停这三行：config-editor 和插件管理那几行这一步不动。
  const disabled = [...yaml.matchAll(/^- id: ([\w-]+)\n {2}disabled: true$/gm)].map((match) => match[1]);
  assert.deepEqual(disabled, PLATFORM_DISABLED_ROWS);
  assert.doesNotMatch(yaml, /config-editor|plugin-manager/);
  // 适配器那一行：和托管实例是同一个编号，name 写绝对路径（JSON 字符串也是合法的 YAML 双引号字符串）。
  assert.equal(MODEL_ADAPTER_ROW, 'jx-workspace-models');
  assert.match(yaml, new RegExp(`^- insert:\\n {4}- id: jx-workspace-models\\n {6}name: ${JSON.stringify(adapter).replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}$`, 'm'));
  assert.throws(() => renderShellOverlay({ documentsDir: '/state/documents', modelAdapter: 'platform-models/adapter.mjs' }), /绝对路径/);
});

test('平台模式少了适配器：报错说清楚怎么办，不退回假模型', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'jx-model-mode-'));
  try {
    assert.throws(() => locateModelAdapter(dir), /没有平台模型适配器.*runtime:install/s);
    fs.mkdirSync(path.join(dir, path.dirname(MODEL_ADAPTER_PATH)), { recursive: true });
    fs.writeFileSync(path.join(dir, MODEL_ADAPTER_PATH), 'export {}\n');
    assert.equal(locateModelAdapter(dir), path.join(dir, 'platform-models', 'adapter.mjs'));
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

/**
 * 搭一个假的发行目录（DSH 的包只有清单和一个空入口）和一个状态目录。
 * @param {{ adapter: boolean }} options
 */
function fakeLayout({ adapter }) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'jx-model-mode-'));
  const dist = path.join(root, 'dist');
  const write = (/** @type {string} */ file, /** @type {string} */ content) => {
    fs.mkdirSync(path.dirname(path.join(dist, file)), { recursive: true });
    fs.writeFileSync(path.join(dist, file), content);
  };
  write('package.json', JSON.stringify({ name: 'dist', dependencies: { '@deepseek-ai/dsh': '0.2.2-rc.5' } }));
  write('node_modules/@deepseek-ai/dsh/package.json', JSON.stringify({ version: '0.2.2-rc.5', bin: { dsh: 'lib/bin.js' } }));
  write('node_modules/@deepseek-ai/dsh/lib/bin.js', '');
  write('patches/10-model-route.yml', '[]\n');
  if (adapter) write(MODEL_ADAPTER_PATH, 'export {}\n');
  return { root, dist, state: path.join(root, 'state') };
}

/**
 * @param {ReturnType<typeof fakeLayout>} layout
 * @param {Record<string, string>} extraEnv
 * @param {boolean} platformConfigured
 * @param {{ isPackaged?: boolean, bakedPlatform?: unknown }} [build] 打包了没有、包里预置的平台地址。缺省是开发启动
 */
function plan(layout, extraEnv, platformConfigured, build = {}) {
  return planLaunch({
    env: {
      HOME: os.homedir(),
      PATH: '/usr/bin:/bin',
      JX_DESKTOP_STATE_DIR: layout.state,
      JX_DISTRIBUTION_DIR: layout.dist,
      // 父环境里就算有这两个，也不能传给 DSH：只由壳在平台模式下给。
      JX_MODEL_BROKER: 'http://127.0.0.1:9/from-parent/',
      JX_MODEL_TICKET_FILE: '/tmp/from-parent-ticket',
      JX_DESKTOP_PASS_ENV: 'JX_MODEL_BROKER,JX_MODEL_TICKET_FILE',
      ...extraEnv,
    },
    isPackaged: build.isPackaged ?? false,
    resourcesPath: '',
    appDir: path.join(layout.root, 'app'),
    bakedStateRoot: undefined,
    electronBinary: '/not/used/Electron',
    platformConfigured,
    bakedPlatform: build.bakedPlatform,
  });
}

test('三种模式各自的补丁和环境变量', () => {
  const layout = fakeLayout({ adapter: true });
  try {
    const overlayOf = (/** @type {ReturnType<typeof planLaunch>} */ launch) => fs.readFileSync(launch.overlayFile, 'utf8');

    // 1. 设了 JX_MODEL_BASE_URL：直连，和以前一样。配置了平台也不改。
    const direct = plan(layout, { JX_MODEL_BASE_URL: 'https://gateway.example.test/v1', JX_MODEL_API_KEY: 'test-key-not-a-secret' }, true);
    assert.equal(direct.model.mode, 'base-url');
    assert.equal(direct.model.adapter, undefined);
    assert.doesNotMatch(overlayOf(direct), /jx-workspace-models|llm-pi-ai/);
    assert.equal(direct.hostOptions.env.JX_MODEL_BASE_URL, 'https://gateway.example.test/v1');
    assert.equal(direct.hostOptions.env.JX_MODEL_API_KEY, 'test-key-not-a-secret');
    assert.equal(BROKER_ENV.url in direct.hostOptions.env, false);
    assert.equal(BROKER_ENV.ticketFile in direct.hostOptions.env, false);

    // 2. 没设 JX_MODEL_BASE_URL、配置了平台：平台模式。补丁停三行、插入适配器；中转的地址等它起来再补。
    const platform = plan(layout, {}, true);
    assert.equal(platform.model.mode, 'platform');
    assert.equal(platform.model.adapter, path.join(layout.dist, 'platform-models', 'adapter.mjs'));
    assert.equal(platform.model.ticketFile, path.join(layout.state, 'run', 'model-ticket'));
    const yaml = overlayOf(platform);
    for (const id of PLATFORM_DISABLED_ROWS) assert.match(yaml, new RegExp(`^- id: ${id}\\n {2}disabled: true$`, 'm'));
    assert.ok(yaml.includes(`name: ${JSON.stringify(platform.model.adapter)}`));
    assert.equal(platform.hostOptions.patches.at(-1), platform.overlayFile, '壳的补丁最后叠');
    assert.equal(BROKER_ENV.url in platform.hostOptions.env, false, '父环境和点名的都不传');
    assert.equal(BROKER_ENV.ticketFile in platform.hostOptions.env, false);
    assert.equal('JX_MODEL_BASE_URL' in platform.hostOptions.env, false);
    attachModelBroker(platform.hostOptions.env, { url: 'http://127.0.0.1:50123/', ticketFile: platform.model.ticketFile });
    assert.equal(platform.hostOptions.env.JX_MODEL_BROKER, 'http://127.0.0.1:50123/');
    assert.equal(platform.hostOptions.env.JX_MODEL_TICKET_FILE, platform.model.ticketFile);
    // 状态目录一样由壳写死。
    assert.equal(platform.hostOptions.env.DSH_HOME, path.join(layout.state, 'dsh-home'));

    // 3. 两样都没有：假模型，和以前一样。
    const mock = plan(layout, {}, false);
    assert.equal(mock.model.mode, 'mock');
    assert.doesNotMatch(overlayOf(mock), /jx-workspace-models|llm-pi-ai/);
    assert.equal(BROKER_ENV.url in mock.hostOptions.env, false);
    assert.equal('JX_MODEL_BASE_URL' in mock.hostOptions.env, false);
  } finally {
    fs.rmSync(layout.root, { recursive: true, force: true });
  }
});

test('打包的应用里预置了平台地址：设了 JX_MODEL_BASE_URL 也照平台模式走，这个变量不传给 DSH', () => {
  const layout = fakeLayout({ adapter: true });
  try {
    const baked = { issuer: 'https://id.example.test', gateway: 'https://platform.example.test' };
    const direct = { JX_MODEL_BASE_URL: 'https://gateway.example.test/v1', JX_MODEL_API_KEY: 'test-key-not-a-secret' };
    // 点名透传也不传。
    const named = { ...direct, JX_DESKTOP_PASS_ENV: 'JX_MODEL_BASE_URL,JX_MODEL_BROKER' };

    const packaged = plan(layout, named, true, { isPackaged: true, bakedPlatform: baked });
    assert.equal(packaged.model.mode, 'platform');
    assert.equal(packaged.model.ignoredModelBaseUrl, true, 'main.js 据此在日志里记一行');
    assert.equal(packaged.model.adapter, path.join(layout.dist, 'platform-models', 'adapter.mjs'));
    assert.equal('JX_MODEL_BASE_URL' in packaged.hostOptions.env, false);
    assert.equal(BROKER_ENV.url in packaged.hostOptions.env, false);
    assert.match(fs.readFileSync(packaged.overlayFile, 'utf8'), /jx-workspace-models/);

    // 平台地址的配置不可用时按没有平台处理（假模型），也不退回直连。
    const broken = plan(layout, direct, false, { isPackaged: true, bakedPlatform: baked });
    assert.equal(broken.model.mode, 'mock');
    assert.equal(broken.model.ignoredModelBaseUrl, true);
    assert.equal('JX_MODEL_BASE_URL' in broken.hostOptions.env, false);

    // 没给这个变量：平台模式，不用记日志。
    const plain = plan(layout, {}, true, { isPackaged: true, bakedPlatform: baked });
    assert.equal(plain.model.mode, 'platform');
    assert.equal(plain.model.ignoredModelBaseUrl, false);

    // 开发启动（没打包）照旧认，哪怕带着同样的预置。
    const dev = plan(layout, direct, true, { isPackaged: false, bakedPlatform: baked });
    assert.equal(dev.model.mode, 'base-url');
    assert.equal(dev.model.ignoredModelBaseUrl, false);
    assert.equal(dev.hostOptions.env.JX_MODEL_BASE_URL, 'https://gateway.example.test/v1');

    // 打包了但没预置平台地址（本机构建）：照旧认。
    const local = plan(layout, direct, true, { isPackaged: true, bakedPlatform: undefined });
    assert.equal(local.model.mode, 'base-url');
    assert.equal(local.model.ignoredModelBaseUrl, false);
    assert.equal(local.hostOptions.env.JX_MODEL_BASE_URL, 'https://gateway.example.test/v1');
  } finally {
    fs.rmSync(layout.root, { recursive: true, force: true });
  }
});

test('平台模式但发行目录里没有适配器：拉起前就报错', () => {
  const layout = fakeLayout({ adapter: false });
  try {
    assert.throws(() => plan(layout, {}, true), /没有平台模型适配器/);
    // 直连和假模型不需要适配器。
    assert.equal(plan(layout, { JX_MODEL_BASE_URL: 'http://127.0.0.1:3192/v1' }, true).model.mode, 'base-url');
    assert.equal(plan(layout, {}, false).model.mode, 'mock');
  } finally {
    fs.rmSync(layout.root, { recursive: true, force: true });
  }
});

test('什么时候重新载入 DSH 的界面：只在平台模式下、界面已经开着、刚登录上的时候', () => {
  const at = (/** @type {Partial<Parameters<typeof reloadAfterSignIn>[0]>} */ change) => reloadAfterSignIn({
    mode: 'platform', previous: 'signingIn', status: 'signedIn', showingDsh: true, ...change,
  });
  assert.equal(at({}), true, '先不登录进了界面，后来从菜单登录上');
  assert.equal(at({ previous: 'signedOut' }), true);
  assert.equal(at({ showingDsh: false }), false, '在启动页上登录：界面之后才装载');
  assert.equal(at({ previous: 'signedIn' }), false, '续期以后展示的信息变了，不算刚登录上');
  assert.equal(at({ status: 'signedOut', previous: 'signedIn' }), false, '退出登录、登录失效不重新载入');
  assert.equal(at({ status: 'signingIn', previous: 'signedOut' }), false);
  assert.equal(at({ mode: 'base-url' }), false, '直连别的模型地址时和登录无关');
  assert.equal(at({ mode: 'mock' }), false);
});
