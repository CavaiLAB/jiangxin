import { describe, expect, it, vi } from 'vitest'
import { isRequestAborted } from '../src/contracts/api.ts'
import {
  defaultWebLoginMethod, parsePostgresConnectionString as postgres, parseRedisConnectionString as redis,
  type AuthChannelDescriptor, type AuthSetupProfileDescriptor,
} from '../src/contracts/auth.ts'
import { createStandaloneHost } from '../src/standalone/host.ts'

describe('认证插件装配与替换', () => {
  it('渠道按顺序和位置展示，同名替换后卸载旧实例不误删当前入口', () => {
    const host = createStandaloneHost()
    const channels = host.authChannels
    const refresh = vi.fn()
    const unsubscribe = channels.subscribe(refresh)
    const password: AuthChannelDescriptor = { id: 'password', order: 2, placement: 'tab',
      label: () => '密码', available: () => true, View: () => null }
    const removeOld = channels.register(password)
    const removeMail = channels.register({ ...password, id: 'email', order: 1, placement: 'secondary' })
    expect(channels.list().map(c => c.id)).toEqual(['email', 'password'])
    expect(channels.list('tab')).toEqual([password])
    const latest = { ...password, order: 0 }
    const removeLatest = channels.register(latest)
    removeOld()
    removeOld()
    expect(channels.get('password')).toBe(latest)
    expect(channels.list()[0]).toBe(latest)
    expect(refresh).toHaveBeenCalledTimes(3)
    unsubscribe()
    removeMail()
    removeLatest()
    expect(channels.list()).toEqual([])
    expect(refresh).toHaveBeenCalledTimes(3)
    host.dispose()
  })

  it('首启配置与登录视图可独立重装，迟到的释放不影响新实例', () => {
    const host = createStandaloneHost()
    const profiles = host.authSetupProfiles
    const profile: AuthSetupProfileDescriptor = {
      id: 'standalone', order: 10, kunPluginId: 'kun.identity.setup.standalone',
      label: () => '单机', summary: () => '', createInitialConfig: () => ({ profile: 'standalone' }),
      validate: () => null, View: () => null,
    }
    const changed = vi.fn()
    const stop = profiles.subscribe(changed)
    const first = profiles.register(profile)
    const next = { ...profile, order: 5 }
    const second = profiles.register(next)
    const third = profiles.register({ ...profile, id: 'alternate' })
    first()
    expect(profiles.get(profile.id)).toBe(next)
    expect(profiles.list().map(p => p.id)).toEqual(['standalone', 'alternate'])
    stop()
    second()
    second()
    third()
    expect(changed).toHaveBeenCalledTimes(3)
    expect(profiles.list()).toEqual([])
    const view = { id: 'login', kunPluginId: 'kun.identity.login', CardView: () => null, ConsoleView: () => null }
    const onView = vi.fn()
    const unlisten = host.authLogin.subscribe(onView)
    const a = host.authLogin.register(view)
    const replacement = { ...view }
    const b = host.authLogin.register(replacement)
    a()
    expect(host.authLogin.current()).toBe(replacement)
    b()
    b()
    expect(host.authLogin.current()).toBeUndefined()
    expect(onView).toHaveBeenCalledTimes(3)
    unlisten()
    host.dispose()
  })

  it('首选方式仅在开放的渠道内选择，没配置微信时遵从目录顺序', () => {
    expect(defaultWebLoginMethod(['email', 'wechat', 'password'])).toBe('wechat')
    expect(defaultWebLoginMethod(['email', 'password'], true)).toBe('password')
    expect(defaultWebLoginMethod(['email', 'password'])).toBe('email')
    expect(defaultWebLoginMethod([])).toBeUndefined()
  })

  it('取消请求静默处理，独立超时和实际网络错误不被误判', () => {
    const cancel = new DOMException('left page', 'AbortError')
    expect(isRequestAborted(cancel)).toBe(true)
    expect(isRequestAborted({ cause: { cause: { name: 'AbortError' } } })).toBe(true)
    const request = new AbortController()
    const failed = new TypeError('network')
    expect(isRequestAborted(failed, request.signal)).toBe(false)
    request.abort()
    expect(isRequestAborted(failed, request.signal)).toBe(true)
    expect(isRequestAborted(new DOMException('deadline', 'TimeoutError'))).toBe(false)
    const cyclic: { cause?: unknown } = {}
    cyclic.cause = cyclic
    expect(isRequestAborted(cyclic)).toBe(false)
  })
})

describe('单机首启连接串', () => {
  it('PostgreSQL 解析地址、编码值和加密选项，非法输入不产生隐式主机', () => {
    expect(postgres('postgresql://demo:local%21@db:6543/my%20data?sslmode=verify-full')).toEqual({
      host: 'db', port: 6543, database: 'my data', username: 'demo', password: 'local!', sslMode: 'require',
    })
    expect(postgres('postgres://db?ssl=false')).toEqual({ host: 'db', port: 5432, sslMode: 'disable' })
    expect(postgres('postgres://db?sslmode=prefer')?.sslMode).toBe('prefer')
    expect(postgres('Data Source=db;Port=99999;User Id=demo;Pwd=;Initial Catalog=app;SSL Mode=Require;ignored;')).toEqual({
      host: 'db', username: 'demo', password: '', database: 'app', sslMode: 'require',
    })
    expect(postgres('server=db;port=7432;uid=local;sslmode=disable')).toEqual({
      host: 'db', port: 7432, username: 'local', sslMode: 'disable',
    })
    for (const invalid of ['', 'postgres://', 'postgresql://db/%GG', 'username=;port=15', 'missing']) {
      expect(postgres(invalid)).toBeNull()
    }
  })
  it('Redis URL 与连接选项保留 TLS 和授权的数据库编号', () => {
    expect(redis('rediss://:local%21@cache:6380/3')).toEqual({
      host: 'cache', port: 6380, enabled: true, database: 3, password: 'local!', useTls: true,
    })
    expect(redis('redis://cache/16')).toEqual({ host: 'cache', port: 6379, enabled: true, useTls: false })
    expect(redis('cache:6381,ssl=1,defaultDatabase=0,password=,ignore')).toEqual({
      host: 'cache', port: 6381, enabled: true, database: 0, password: '', useTls: true,
    })
    expect(redis('[::1],ssl=false,defaultDatabase=-1')).toEqual({ host: '[::1]', port: 6379, enabled: true, useTls: false })
    for (const invalid of ['', ',,', 'ssl=true', 'redis://', 'redis://cache:99999']) expect(redis(invalid)).toBeNull()
  })
})
