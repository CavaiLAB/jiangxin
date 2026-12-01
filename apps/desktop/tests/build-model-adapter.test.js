'use strict';

/**
 * 平台模型适配器的构建脚本（scripts/build-model-adapter.js）里的几样纯逻辑：
 * 从锁文件取 esbuild 的版本、和托管镜像的打法对得上、找产物的外部依赖。不联网，不跑 esbuild。
 * runtime/ 装好了（npm run runtime:install）的话，顺带核一下里面构建好的产物。
 */

const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { test } = require('node:test');

const { FALLBACK_ESBUILD, esbuildVersionFromLock, externalSpecifiers, findPackage, packageNameOf } = require('../scripts/build-model-adapter');
const { MODEL_ADAPTER_PATH } = require('../src/model-mode');

const REPO = path.resolve(__dirname, '..', '..', '..');

test('esbuild 的版本：先取锁文件 catalogs 里登记的，再取唯一的一个 esbuild 包，都没有给 undefined', () => {
  const withCatalog = [
    "lockfileVersion: '9.0'",
    'catalogs:',
    '  default:',
    "    '@deepseek-ai/cordis':",
    '      specifier: 4.1.0',
    '      version: 4.1.0',
    '    esbuild:',
    '      specifier: 0.28.2',
    '      version: 0.28.2',
    '    vite:',
    '      specifier: 8.3.8',
    '      version: 8.3.8',
    'packages:',
    '  esbuild@0.27.0:',
    '    resolution: {}',
    '  esbuild@0.28.2:',
    '    resolution: {}',
  ].join('\n');
  assert.equal(esbuildVersionFromLock(withCatalog), '0.28.2');
  assert.equal(esbuildVersionFromLock(['packages:', '  esbuild@0.26.1:', '    resolution: {}'].join('\n')), '0.26.1');
  assert.equal(esbuildVersionFromLock(['packages:', '  esbuild@0.26.1:', '  esbuild@0.27.0:'].join('\n')), undefined, '有几个版本又没有登记的：不猜');
  assert.equal(esbuildVersionFromLock("lockfileVersion: '9.0'\n"), undefined);
});

test('仓库的锁文件里登记了 esbuild，构建用的就是它', () => {
  const version = esbuildVersionFromLock(fs.readFileSync(path.join(REPO, 'pnpm-lock.yaml'), 'utf8'));
  assert.match(String(version), /^\d+\.\d+\.\d+$/);
  const catalog = /^ {2}esbuild: '([^']+)'$/m.exec(fs.readFileSync(path.join(REPO, 'pnpm-workspace.yaml'), 'utf8'))?.[1];
  assert.equal(version, catalog, '和工作区 catalog 里写的一致');
});

test('和托管镜像的打法对得上：同一份源码、同样的参数和别名；锁文件里没有时用镜像钉的版本', () => {
  const dockerfile = fs.readFileSync(path.join(REPO, 'apps', 'web', 'managed', 'Dockerfile'), 'utf8');
  const line = dockerfile.split('\n').find((item) => item.includes('esbuild') && item.includes('adapter.mjs'));
  assert.ok(line !== undefined, 'Dockerfile 里应当有构建适配器的那一行');
  assert.match(line, /COPY apps\/web\/managed\/adapter\.mjs|managed-src\/adapter\.mjs/);
  for (const flag of ['--bundle', '--platform=node', '--format=esm', '--packages=external', '--alias:@jx/pinned-profile=./node_modules/@deepseek-ai/dsh-llm-pi-ai/src/config.ts']) {
    assert.ok(line.includes(flag), flag);
  }
  assert.equal(/esbuild@(\d+\.\d+\.\d+)/.exec(line)?.[1], FALLBACK_ESBUILD);
  const script = fs.readFileSync(path.join(__dirname, '..', 'scripts', 'build-model-adapter.js'), 'utf8');
  for (const flag of ["'--bundle'", "'--platform=node'", "'--format=esm'", "'--packages=external'", "'./node_modules/@deepseek-ai/dsh-llm-pi-ai/src/config.ts'"]) {
    assert.ok(script.includes(flag), flag);
  }
});

test('找产物的外部依赖：只要裸名，按包名到 node_modules 里找，不出发行目录', () => {
  const code = [
    'import { readFileSync } from "node:fs";',
    'import { Service } from "@deepseek-ai/cordis";',
    "import z from '@deepseek-ai/schemastery';",
    'import { builtinProviders } from "@earendil-works/pi-ai/providers/all";',
    'import "side-effect-only";',
    'const lazy = () => import("@earendil-works/pi-ai/api/openai-completions.lazy");',
    'import local from "./local.js";',
    'import url from "file:///abs/x.js";',
  ].join('\n');
  assert.deepEqual(externalSpecifiers(code), [
    '@deepseek-ai/cordis', '@deepseek-ai/schemastery', '@earendil-works/pi-ai/api/openai-completions.lazy', '@earendil-works/pi-ai/providers/all', 'side-effect-only',
  ]);
  assert.equal(packageNameOf('@earendil-works/pi-ai/providers/all'), '@earendil-works/pi-ai');
  assert.equal(packageNameOf('side-effect-only/sub'), 'side-effect-only');

  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'jx-adapter-deps-'));
  try {
    const dist = path.join(root, 'dist');
    fs.mkdirSync(path.join(dist, 'node_modules', '@deepseek-ai', 'cordis'), { recursive: true });
    fs.writeFileSync(path.join(dist, 'node_modules', '@deepseek-ai', 'cordis', 'package.json'), '{}');
    // 发行目录外面的包不算：打进应用包的只有发行目录。
    fs.mkdirSync(path.join(root, 'node_modules', 'outside'), { recursive: true });
    fs.writeFileSync(path.join(root, 'node_modules', 'outside', 'package.json'), '{}');
    const from = path.join(dist, 'platform-models');
    fs.mkdirSync(from, { recursive: true });
    assert.equal(findPackage('@deepseek-ai/cordis', from, dist), path.join(dist, 'node_modules', '@deepseek-ai', 'cordis'));
    assert.equal(findPackage('outside', from, dist), undefined);
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test('runtime/ 里构建好的适配器（装了才查）：别名换掉了，外部依赖都在 runtime/node_modules 里', (t) => {
  const runtime = path.join(__dirname, '..', 'runtime');
  const output = path.join(runtime, MODEL_ADAPTER_PATH);
  if (!fs.existsSync(output)) {
    t.skip('runtime/ 里还没有构建好的适配器（npm run runtime:install 以后才有）');
    return;
  }
  const code = fs.readFileSync(output, 'utf8');
  assert.ok(!code.includes('@jx/pinned-profile'));
  assert.ok(code.includes("name = \"jx-workspace-models\"") || code.includes("name = 'jx-workspace-models'"));
  for (const specifier of externalSpecifiers(code)) {
    assert.ok(findPackage(packageNameOf(specifier), path.dirname(output), runtime) !== undefined, specifier);
  }
});
