import { screen, waitFor } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { apiError, fakeApi } from './fake-identity.ts'
import { AUTHORIZE, renderAt, spyNavigation } from './render.tsx'

const setup = '/login/setup?ReturnUrl=' + encodeURIComponent(AUTHORIZE)

describe('超级管理员首次设置（严格先配置基础环境再创建账号）', () => {
  it('未验证基础环境前禁止创建超级管理员；数据库探测失败时阻断，探测通过后解锁第二步创建账号', async () => {
    const navigation = spyNavigation()
    let pgHealthy = false
    const api = fakeApi({
      firstRun: async () => 'local',
      probeSetupConnection: async input => ({
        ok: pgHealthy,
        target: input.target,
        latencyMs: 12,
        detail: pgHealthy ? 'PostgreSQL 16 ready' : 'ECONNREFUSED pg.internal:5432',
      }),
    })
    const { user } = renderAt(setup, api)

    // 第 1 步仅显示基础环境配置，尚未显示超级管理员用户名输入框
    expect(await screen.findByRole('heading', { name: '配置基础环境' })).toBeTruthy()
    expect(screen.queryByLabelText('用户名')).toBeNull()

    await user.type(await screen.findByLabelText('数据库主机'), 'pg.internal')
    await user.type(screen.getByLabelText('数据库密码'), 'pg-secret-pass')

    // 数据库未就绪时点击「验证连接并下一步」被拦截在第 1 步
    await user.click(screen.getByRole('button', { name: '验证连接并下一步' }))
    expect(await screen.findByText(/连接失败：ECONNREFUSED/)).toBeTruthy()
    expect(screen.queryByLabelText('用户名')).toBeNull()

    // 数据库恢复连通后进入第 2 步
    pgHealthy = true
    await user.click(screen.getByRole('button', { name: '验证连接并下一步' }))
    expect(await screen.findByRole('heading', { name: '创建超级管理员' })).toBeTruthy()
    expect(screen.getByTestId('setup-infra-verified')).toBeTruthy()

    await user.type(screen.getByLabelText('用户名'), 'newadmin')
    await user.type(screen.getByLabelText('创建密码'), 'My-First-Password')
    await user.type(screen.getByLabelText('确认密码'), 'different')
    await user.click(screen.getByRole('button', { name: '创建超级管理员' }))
    expect(api.createFirstOperator).not.toHaveBeenCalled()

    await user.clear(screen.getByLabelText('确认密码'))
    await user.type(screen.getByLabelText('确认密码'), 'My-First-Password')
    await user.click(screen.getByRole('button', { name: '创建超级管理员' }))
    expect(api.createFirstOperator).toHaveBeenCalledWith(
      expect.objectContaining({
        username: 'newadmin',
        password: 'My-First-Password',
        bootstrap: expect.objectContaining({
          profile: 'standalone',
          postgres: expect.objectContaining({ host: 'pg.internal', port: 5432, database: 'jiangxin', username: 'jx_admin', password: 'pg-secret-pass' }),
        }),
      }),
      expect.any(AbortSignal),
    )
    expect(await screen.findByRole('heading', { name: '初始化已完成' })).toBeTruthy()
    await user.click(screen.getByRole('button', { name: '前往账号登录' }))
    expect(navigation.replace).toHaveBeenCalledWith('/login?ReturnUrl=' + encodeURIComponent(AUTHORIZE))
  })

  it('远程安装需在第一步填写安装密钥并通过探测，若提交账号时已被另一窗口初始化则退出创建流程', async () => {
    const api = fakeApi({
      firstRun: async () => 'key',
      createFirstOperator: async () => { throw apiError(409, 'CONFLICT') },
    })
    const { user } = renderAt(setup, api)
    await screen.findByRole('heading', { name: '配置基础环境' })
    await user.type(await screen.findByLabelText('数据库主机'), 'pg.internal')
    await user.type(screen.getByLabelText('安装密钥'), 'local-installation-proof')
    await user.click(screen.getByRole('button', { name: '验证连接并下一步' }))

    expect(api.probeSetupConnection).toHaveBeenCalledWith(
      expect.objectContaining({ target: 'postgres', setupKey: 'local-installation-proof' }),
      undefined,
    )

    await user.type(await screen.findByLabelText('用户名'), 'newadmin')
    await user.type(screen.getByLabelText('创建密码'), 'ExamplePassword')
    await user.type(screen.getByLabelText('确认密码'), 'ExamplePassword')
    await user.click(screen.getByRole('button', { name: '创建超级管理员' }))
    expect(await screen.findByRole('heading', { name: '初始化已完成' })).toBeTruthy()
    expect(screen.queryByLabelText('安装密钥')).toBeNull()
  })

  it('已初始化的安装直接返回正常登录', async () => {
    const navigation = spyNavigation()
    renderAt(setup, fakeApi())
    await waitFor(() => expect(navigation.replace).toHaveBeenCalledWith('/login?ReturnUrl=' + encodeURIComponent(AUTHORIZE)))
    expect(screen.queryByRole('button', { name: '创建超级管理员' })).toBeNull()
  })

  it('单机环境支持粘贴连接字符串一键解析，并通过目录选择弹窗点选或新建数据目录（无需手写路径）', async () => {
    const api = fakeApi({
      readSetupStatus: async () => ({
        state: 'local',
        databaseConfigured: false,
        defaultProfile: 'standalone',
        profiles: ['standalone', 'cluster'],
      }),
    })
    const { user } = renderAt(setup, api)
    expect(await screen.findByTestId('setup-profile-standalone')).toBeTruthy()

    // 1. 粘贴 PostgreSQL URI 连接字符串自动解析填入主机、端口、库名、用户名、密码、SSL 模式
    await user.type(
      screen.getByLabelText('连接字符串快捷填入（选填）'),
      'postgresql://standalone_user:PgPass_2026@pg-node.internal:15432/jx_standalone?sslmode=prefer',
    )
    expect((screen.getByLabelText('数据库主机') as HTMLInputElement).value).toBe('pg-node.internal')
    expect((screen.getByLabelText('数据库端口') as HTMLInputElement).value).toBe('15432')
    expect((screen.getByLabelText('数据库名称') as HTMLInputElement).value).toBe('jx_standalone')
    expect((screen.getByLabelText('数据库用户名') as HTMLInputElement).value).toBe('standalone_user')

    // 2. 开启可选 Redis 并粘贴连接字符串自动解析
    await user.click(screen.getByRole('checkbox', { name: /启用外部 Redis/ }))
    await user.type(
      screen.getByLabelText('Redis 连接字符串快捷填入（选填）'),
      'redis://:RedisPass_99@redis-node.internal:16379/0',
    )
    expect((screen.getByLabelText('Redis 主机') as HTMLInputElement).value).toBe('redis-node.internal')
    expect((screen.getByLabelText('Redis 端口') as HTMLInputElement).value).toBe('16379')

    // 3. 数据目录输入框为只读，通过「选择目录…」弹窗浏览快捷位置并新建子文件夹
    const dirInput = screen.getByLabelText('服务数据存储路径') as HTMLInputElement
    expect(dirInput.readOnly).toBe(true)
    await user.click(screen.getByRole('button', { name: '选择目录…' }))
    expect(await screen.findByRole('dialog', { name: '选择本地数据存储目录' })).toBeTruthy()
    await user.click(screen.getByRole('button', { name: '/data 数据盘' }))
    await waitFor(() => expect(screen.getByTestId('dir-picker-current').textContent).toBe('/data'))
    await user.type(screen.getByLabelText(/输入新建文件夹名称/), 'jiangxin-standalone')
    await user.click(screen.getByRole('button', { name: '新建文件夹' }))
    await waitFor(() => expect(screen.getByTestId('dir-picker-current').textContent).toBe('/data/jiangxin-standalone'))
    await user.click(screen.getByRole('button', { name: '选择此目录' }))
    expect(dirInput.value).toBe('/data/jiangxin-standalone')

    // 4. 验证连接通过后进入第 2 步并创建超级管理员
    await user.click(screen.getByRole('button', { name: '验证连接并下一步' }))
    await user.type(await screen.findByLabelText('用户名'), 'opsadmin')
    await user.type(screen.getByLabelText('创建密码'), 'My-Strong-Pass-01')
    await user.type(screen.getByLabelText('确认密码'), 'My-Strong-Pass-01')
    await user.click(screen.getByRole('button', { name: '创建超级管理员' }))

    expect(api.createFirstOperator).toHaveBeenCalledWith(
      expect.objectContaining({
        username: 'opsadmin',
        password: 'My-Strong-Pass-01',
        bootstrap: expect.objectContaining({
          profile: 'standalone',
          postgres: expect.objectContaining({
            host: 'pg-node.internal',
            port: 15432,
            database: 'jx_standalone',
            username: 'standalone_user',
            password: 'PgPass_2026',
            sslMode: 'prefer',
          }),
          redis: expect.objectContaining({
            enabled: true,
            host: 'redis-node.internal',
            port: 16379,
            password: 'RedisPass_99',
          }),
          site: expect.objectContaining({ dataDirectory: '/data/jiangxin-standalone' }),
        }),
      }),
      expect.any(AbortSignal),
    )
    expect(await screen.findByRole('heading', { name: '初始化已完成' })).toBeTruthy()
  })

  it('可切换至集团 / 集群环境，仅需验证高可用 PostgreSQL 与共享 Redis 即可进入第二步创建超级管理员', async () => {
    const api = fakeApi({
      readSetupStatus: async () => ({
        state: 'local',
        databaseConfigured: false,
        defaultProfile: 'standalone',
        profiles: ['standalone', 'cluster'],
      }),
    })
    const { user } = renderAt(setup, api)
    await screen.findByTestId('setup-profile-standalone')
    await user.click(screen.getByRole('radio', { name: /集团 \/ 集群环境/ }))
    expect(await screen.findByTestId('setup-profile-cluster')).toBeTruthy()

    await user.type(
      screen.getByLabelText('连接字符串快捷填入（选填）'),
      'Host=pg-ha.kun-system.svc;Port=5432;Database=jiangxin_prod;Username=jx_cluster;Password=ClusterPg_2026;SSL Mode=Require',
    )
    await user.type(
      screen.getByLabelText('Redis 连接字符串快捷填入（选填）'),
      'redis-ha.kun-system.svc:6379,password=ClusterRedis_2026,defaultDatabase=0',
    )

    await user.click(screen.getByRole('button', { name: '验证连接并下一步' }))
    expect(await screen.findByRole('heading', { name: '创建超级管理员' })).toBeTruthy()

    // 支持返回第一步查看或修改，再重新验证进入第二步
    await user.click(screen.getByRole('button', { name: '返回修改' }))
    expect(await screen.findByRole('heading', { name: '配置基础环境' })).toBeTruthy()
    await user.click(screen.getByRole('button', { name: '验证连接并下一步' }))

    await user.type(await screen.findByLabelText('用户名'), 'clusterops')
    await user.type(screen.getByLabelText('创建密码'), 'Cluster-Pass-2026')
    await user.type(screen.getByLabelText('确认密码'), 'Cluster-Pass-2026')
    await user.click(screen.getByRole('button', { name: '创建超级管理员' }))

    expect(api.createFirstOperator).toHaveBeenCalledWith(
      expect.objectContaining({
        username: 'clusterops',
        bootstrap: expect.objectContaining({
          profile: 'cluster',
          postgres: expect.objectContaining({
            host: 'pg-ha.kun-system.svc',
            database: 'jiangxin_prod',
            username: 'jx_cluster',
            password: 'ClusterPg_2026',
            sslMode: 'require',
          }),
          redis: expect.objectContaining({
            enabled: true,
            host: 'redis-ha.kun-system.svc',
            port: 6379,
            password: 'ClusterRedis_2026',
          }),
        }),
      }),
      expect.any(AbortSignal),
    )
    expect(await screen.findByRole('heading', { name: '初始化已完成' })).toBeTruthy()
  })
})

it('推荐路径由服务端提供，分段导航可回根，取消和 Esc 保留选择并归还焦点', async () => {
  const home = '/Users/installer/.jiangxin/data'
  const api = fakeApi({readSetupStatus: async () => ({
    state: 'local', profiles: ['standalone'], defaultDataDirectory: home, databaseConfigured: false,
  })})
  const {user} = renderAt(setup, api)
  const button = (name: string) => screen.getByRole('button', {name})
  const path = await screen.findByLabelText('服务数据存储路径') as HTMLInputElement
  expect(path.value).toBe(home)
  expect(path.title).toBe(home)
  expect(screen.getAllByText('本地数据与存储目录')).toHaveLength(1)
  const open = button('选择目录…')
  await user.click(open)
  await user.click(await screen.findByRole('button', {name: '.jiangxin'}))
  expect(screen.getByTestId('dir-picker-current').textContent).toBe('/Users/installer/.jiangxin')
  await user.click(button('上一级'))
  expect(screen.getByTestId('dir-picker-current').textContent).toBe('/Users/installer')
  await user.click(button('/'))
  expect((button('上一级') as HTMLButtonElement).disabled).toBe(true)
  await user.keyboard('{Escape}')
  await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
  await waitFor(() => expect(document.activeElement).toBe(open))
  expect(path.value).toBe(home)
  await user.click(open)
  await user.click(button('关闭'))
  expect(path.value).toBe(home)
  expect(api.createFirstOperator).not.toHaveBeenCalled()
})

it('密钥安装只显示服务端允许的路径，创建文件夹按 Enter 不会提交外层表单', async () => {
  const api = fakeApi({
    firstRun: async () => 'key',
    browseSetupDirectories: async ({createName}) => {
      const current = createName ? '/mnt/data/' + createName : '/mnt/data'
      return {current, parent: createName ? '/mnt/data' : null,
        presets:[{label:'交付盘', path:'/mnt/data'}], directories:[],
        breadcrumbs:[{name:'data', path:'/mnt/data'}, ...(createName ? [{name:createName, path:current}] : [])]}
    },
  })
  const {user} = renderAt(setup,api)
  await user.type(await screen.findByLabelText('安装密钥'),'installer-proof')
  await user.click(screen.getByRole('button', {name:'选择目录…'}))
  expect(await screen.findByRole('button',{name:'交付盘'})).toBeTruthy()
  expect(screen.queryByRole('button',{name:'mnt'})).toBeNull()
  expect(screen.queryByRole('button',{name:'/'})).toBeNull()
  expect((screen.getByRole('button',{name:'上一级'}) as HTMLButtonElement).disabled).toBe(true)
  await user.type(screen.getByLabelText(/输入新建文件夹名称/),'work{Enter}')
  await waitFor(()=>expect(screen.getByTestId('dir-picker-current').textContent).toBe('/mnt/data/work'))
  expect(api.browseSetupDirectories).toHaveBeenLastCalledWith(
    {path:'/mnt/data',createName:'work',setupKey:'installer-proof'},expect.any(AbortSignal))
  expect(api.probeSetupConnection).not.toHaveBeenCalled()
  await user.click(screen.getByRole('button',{name:'选择此目录'}))
  expect((screen.getByLabelText('服务数据存储路径') as HTMLInputElement).value).toBe('/mnt/data/work')
})
