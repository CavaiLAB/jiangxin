import { createElement } from 'react'
import { cleanup, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'
// 一行不改地直接引入为 DSH 编写的企业界面插件样板浏览器一半。
import * as workbenchClient from '../../../plugins/enterprise-workbench/src/client/index.tsx'
import { createStandaloneHost } from '../src/standalone/host.ts'
import { applyThemeScheme } from '../src/standalone/theme.ts'

afterEach(() => {
  cleanup()
  delete document.body.dataset.dsDarkTheme
  delete document.documentElement.dataset.theme
  document.querySelector('svg[data-dsh-icon-sprite]')?.remove()
})

describe('独立宿主与 DSH 插件兼容性验收', () => {
  it('样板插件 enterprise-workbench 的浏览器一半一行不改装进独立宿主，能显示并交互', async () => {
    const samplePage = {
      rows: [
        {
          id: 'EQ-001',
          name: '五轴加工中心',
          category: '数控机床',
          workshop: '焊装车间',
          status: 'running',
          lastMaintainedOn: '2026-11-10',
          runtimeHours: 1420,
        },
        {
          id: 'EQ-002',
          name: '视觉质检工站',
          category: '检测设备',
          workshop: '总装车间',
          status: 'fault',
          lastMaintainedOn: null,
          runtimeHours: 380,
        },
      ],
      total: 2,
      countByStatus: { running: 1, standby: 0, maintenance: 0, fault: 1, retired: 0 },
      options: { workshops: ['焊装车间', '总装车间'], categories: ['数控机床', '检测设备'] },
      generatedAt: '2026-11-30T12:00:00Z',
    }
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => samplePage,
    }))

    const host = createStandaloneHost({ locale: 'zh', theme: 'light' })
    await host.ctx.plugin(workbenchClient)

    // 1. 图标精灵已挂载且不带内联 style 属性（遵守严格 CSP）
    const sprite = document.querySelector('svg[data-dsh-icon-sprite]')
    expect(sprite).not.toBeNull()
    expect(sprite?.getAttribute('style')).toBeNull()

    // 2. 侧栏与主区域插槽均已按 DSH 约定注册
    const navEntries = host.slots.list('sidebar.panellist')
    const mainEntries = host.slots.list('main')
    expect(navEntries).toHaveLength(1)
    expect(mainEntries).toHaveLength(1)
    expect(navEntries[0]!.descriptor.label?.()).toBe('设备台账')

    // 3. 原样渲染样板插件的主面板
    const mainEntry = mainEntries[0]!
    const props = host.slots.resolveProps(mainEntry)
    render(createElement(mainEntry.Component, props))

    await waitFor(() => {
      expect(screen.getByText('五轴加工中心')).toBeTruthy()
      expect(screen.getByText('视觉质检工站')).toBeTruthy()
    })

    // 4. 点开 DSH Modal 导出弹窗，验证原生控件和 PortalContainer 正常工作
    const user = userEvent.setup()
    await user.click(screen.getByRole('button', { name: '导出 CSV' }))
    expect(await screen.findByRole('dialog')).toBeTruthy()

    host.dispose()
  })

  it('深浅色切换同步到 body[data-ds-dark-theme]', () => {
    const offLight = applyThemeScheme('light')
    expect(document.body.hasAttribute('data-ds-dark-theme')).toBe(false)
    offLight()

    const offDark = applyThemeScheme('dark')
    expect(document.body.hasAttribute('data-ds-dark-theme')).toBe(true)
    offDark()
  })

  it('支持登录界面、初始化向导与单机/集群初始化形态插件注册及热卸载', () => {
    const host = createStandaloneHost({ mountSprite: false })
    const disposeLogin = host.authLogin.register({
      id: 'auth-login',
      kunPluginId: 'kun.identity.auth.ui',
      CardView: () => null,
      ConsoleView: () => null,
    })
    const disposeSetup = host.authSetup.register({
      id: 'auth-setup',
      kunPluginId: 'kun.identity.setup',
      View: () => null,
    })
    const disposeCluster = host.authSetupProfiles.register({
      id: 'cluster',
      order: 20,
      kunPluginId: 'kun.identity.setup.cluster',
      label: () => '集群版',
      summary: () => 'K3s / K8s 多副本部署',
      createInitialConfig: () => ({ profile: 'cluster' }),
      validate: () => null,
      View: () => null,
    })
    const disposeStandalone = host.authSetupProfiles.register({
      id: 'standalone',
      order: 10,
      kunPluginId: 'kun.identity.setup.standalone',
      label: () => '单机版',
      summary: () => '单节点快速部署',
      createInitialConfig: () => ({ profile: 'standalone' }),
      validate: () => null,
      View: () => null,
    })

    expect(host.authLogin.current()?.kunPluginId).toBe('kun.identity.auth.ui')
    expect(host.authSetup.current()?.kunPluginId).toBe('kun.identity.setup')
    expect(host.authSetupProfiles.list().map(p => p.id)).toEqual(['standalone', 'cluster'])
    expect(host.authSetupProfiles.get('standalone')?.kunPluginId).toBe('kun.identity.setup.standalone')

    disposeStandalone()
    expect(host.authSetupProfiles.list().map(p => p.id)).toEqual(['cluster'])
    disposeCluster()
    disposeSetup()
    disposeLogin()
    expect(host.authLogin.current()).toBeUndefined()
    expect(host.authSetup.current()).toBeUndefined()
    host.dispose()
  })
})
