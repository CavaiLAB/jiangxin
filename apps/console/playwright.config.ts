import { defineConfig, devices } from '@playwright/test'

// 认证页对真实的 Kun 身份服务跑浏览器流程（README「验收」）：Kun 的联调环境（scripts/dev-shell.sh up）先起好，身份服务托管本应用的构建产物；
// 这里不起服务器。地址与 Kun 检出的位置都从环境变量读，缺省是联调环境的缺省端口：
//   JX_AUTH_E2E_RP        依赖方（网关 BFF）的地址，缺省 https://localhost:5443（自签名证书）；
//   JX_AUTH_E2E_IDENTITY  身份服务的地址，缺省 http://127.0.0.1:5090；
//   JX_AUTH_E2E_KUN_ROOT  Kun 的检出目录，运行时从那里读种子账号（口令不抄进本仓库）；
//   JX_AUTH_E2E_SHOTS     截图输出目录（只有 shots 用），缺省 test-results/shots。
// 口令不外露（种子账号的口令和现场生成的临时口令都只在内存里）：
//   - 不录 trace 和视频：里面会有填进表单的口令（trace 里填表那一步的标题就是 Fill "值"）；
//   - 失败截图里口令框是掩码：用例不点「显示密码」；
//   - 填口令一律经 auth/e2e/secret.ts 的 fillSecret：Playwright 的调用日志记着 fill("值")，填失败时报错信息原样带着口令，
//     fillSecret 先把报错的 message 与 stack 里的口令换成 *** 再抛，终端和报告里看到的是 ***；
//   - 报告只用 list：它缺省不打印步骤标题（不要设 PLAYWRIGHT_LIST_PRINT_STEPS），也不生成 HTML 报告。
export default defineConfig({
  testDir: './auth/e2e',
  fullyParallel: false,
  workers: 1,
  retries: 0,
  timeout: 180_000,
  expect: { timeout: 15_000 },
  forbidOnly: !!process.env.CI,
  reporter: 'list',
  outputDir: './test-results/playwright',
  use: {
    baseURL: (process.env.JX_AUTH_E2E_RP ?? 'https://localhost:5443').replace(/\/$/, ''),
    locale: 'zh-CN',
    ignoreHTTPSErrors: true,
    trace: 'off',
    video: 'off',
    screenshot: 'only-on-failure',
  },
  projects: [
    { name: 'channels', testMatch: /channels\.spec\.ts$/, use: { ...devices['Desktop Chrome'], viewport: { width: 1440, height: 900 } } },
    { name: 'flows', testMatch: /flows\.spec\.ts$/, use: { ...devices['Desktop Chrome'], viewport: { width: 1440, height: 1000 } } },
    { name: 'shots', testMatch: /shots\.spec\.ts$/, use: { ...devices['Desktop Chrome'] } },
    { name: 'compact', testMatch: /compact\.spec\.ts$/, use: { ...devices['Desktop Chrome'] } },
  ],
})
