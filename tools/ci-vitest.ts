// 隔离池每个来宾只有四个 vCPU。每个包内并行两个 jsdom 进程，覆盖率重放也使用相同的时限。
// 本地开发和外部 PR 的托管运行器沿用 Vitest 默认配置。
export const selfHosted = process.env.RUNNER_ENVIRONMENT === 'self-hosted'
export const runnerLimits = selfHosted ? { maxWorkers: 2, testTimeout: 15_000, hookTimeout: 15_000 } : {}
