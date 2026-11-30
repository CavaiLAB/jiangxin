import { defineConfig, devices } from '@playwright/test'

// 认证页对真实的 Kun 身份服务跑浏览器流程（README「验收」）：Kun 的联调环境（scripts/dev-shell.sh up）先起好，身份服务托管本应用的构建产物；
// 这里不起服务器。地址与 Kun 检出的位置都从环境变量读，缺省是联调环境的缺省端口：
//   JX_AUTH_E2E_RP        依赖方（网关 BFF）的地址，缺省 https://localhost:5443（自签名证书）；
//   JX_AUTH_E2E_IDENTITY  身份服务的地址，缺省 http://127.0.0.1:5090；
//   JX_AUTH_E2E_KUN_ROOT  Kun 的检出目录，运行时从那里读种子账号（口令不抄进本仓库）；
//   JX_AUTH_E2E_SHOTS     截图输出目录（只有 shots 用），缺省 test-results/shots。
// 不录 trace 和视频：里面会有填进表单的口令。失败截图里口令框是掩码。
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
  ],
})
