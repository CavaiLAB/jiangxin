import { useState } from 'react'
import { Button, Modal, Switch } from '@deepseek-ai/dsh-client-ui-primitives'
import { ArrowUpCircle, Check, Copy, Cpu, Layers, Pencil, Plus, Puzzle, RefreshCw, ServerCog, ShieldCheck } from 'lucide-react'
import type { JxPageProps } from '@jx/platform/contracts'
import type {
  DshPluginCategory, DshPluginPolicyItem, DshReleaseChannel, DshReleaseEntry, DshReleaseStatus,
  DshRuntimeDocument, DshRuntimeView, DshSandboxMode, DshTelemetryPrivacyLevel, OperationsApi,
} from '@jx/console-workbench'
import {
  Badge, CheckList, field, ReadStatus, required, Segments, SpacePicker, Table,
  useAction, useRead, useSpace, WorkbenchForm, Workspace,
} from '@jx/console-workbench'

const tabs = [
  { id: 'releases', label: '版本矩阵与灰度升级' },
  { id: 'plugins', label: '默认启用插件（免用户配置）' },
  { id: 'sandbox', label: 'Jx-Sandbox 装配与补丁预览' },
] as const

const categoryLabels: Record<DshPluginCategory, string> = {
  core: '核心底座',
  profile: '个人资料',
  insights: '上下文洞察',
  app: '工作台应用',
  connector: '连接器集成',
}

const sandboxModeLabels: Record<DshSandboxMode, string> = {
  embedded_workstation: '单容器工作桌面内置 DSH（Jx-Sandbox 融合态）',
  standalone_container: '独立 DSH 运行时容器',
  hybrid: '按空间混合调度',
}

const releaseStatusTones: Record<DshReleaseStatus, 'green' | 'amber' | 'neutral'> = {
  active: 'green',
  canary: 'amber',
  deprecated: 'neutral',
}

const releaseStatusLabels: Record<DshReleaseStatus, string> = {
  active: '生产可用',
  canary: '灰度候选',
  deprecated: '已归档',
}

const fallbackPolicy: DshRuntimeDocument = {
  defaultVersion: '0.2.2-rc.5',
  minCompatibleVersion: '0.2.2-rc.5',
  canaryVersion: null,
  canaryTenants: [],
  canarySubjects: [],
  releases: [
    {
      version: '0.2.2-rc.5',
      channel: 'stable-rc',
      status: 'active',
      sandboxTemplate: 'jx-sandbox-workstation-dsh-0-2-2-rc5',
      sandboxImage: 'jx-sandbox:workstation-dsh-0.2.2-rc.5',
      desktopDownloadUrl: null,
      desktopSha256: null,
      releaseNotes: '平台基线钉死版本，内置品牌主题、个人资料与零外联上下文洞察插件',
      publishedAt: '2026-12-10',
    },
  ],
  sandbox: {
    mode: 'embedded_workstation',
    dshPort: 3180,
    desktopVerifyPort: 6081,
    idlePauseMinutes: 30,
    maxInstances: 200,
    disableUserPluginInstall: true,
  },
  plugins: [
    {
      id: 'jx-brand-theme',
      packageName: '@jx/brand-theme',
      displayName: '匠心品牌主题',
      category: 'core',
      summary: '替换界面品牌名称、标识、主题配色与系统提示词身份说明',
      entryPath: '../node_modules/@jx/brand-theme/lib/index.js',
      preseededInDistribution: true,
      mandatory: true,
      defaultEnabled: true,
      locked: true,
      defaultConfig: null,
    },
    {
      id: 'jx-desktop-account',
      packageName: '@jx/desktop-account',
      displayName: '客户端账号与额度栏',
      category: 'core',
      summary: '侧栏底部展示已登录成员、所属工作空间、额度概览与退出入口',
      entryPath: '../node_modules/@jx/desktop-account/lib/index.js',
      preseededInDistribution: true,
      mandatory: true,
      defaultEnabled: true,
      locked: true,
      defaultConfig: null,
    },
    {
      id: 'jx-user-profile',
      packageName: '@jx/user-profile',
      displayName: '个人资料与上下文洞察大盘',
      category: 'profile',
      summary: '在单一侧栏入口免配置整合展示个人累计 Token、使用峰值、最长任务用时、连续天数、精选作品、全年圆点热力图、热门插件、推理/技能洞察及跨会话上下文组成大盘',
      entryPath: '../node_modules/@jx/user-profile/lib/index.js',
      preseededInDistribution: true,
      mandatory: false,
      defaultEnabled: true,
      locked: true,
      defaultConfig: { visibilityDefault: 'private', showQuotaCard: true, enableFeaturedWorks: true },
    },
    {
      id: 'jx-context-insights',
      packageName: '@jx/context-insights',
      displayName: '单会话上下文与编队页签（dsh-context 净化版）',
      category: 'insights',
      summary: '基于 dsh-context 剥离外联与商业推广后内置集成，默认在单会话顶栏提供「上下文 / 编队」页签（全局大盘已整合至个人资料页）',
      entryPath: '../node_modules/@jx/context-insights/lib/index.js',
      preseededInDistribution: true,
      mandatory: false,
      defaultEnabled: true,
      locked: true,
      defaultConfig: { defaultPlacement: 'tab', showOverviewPanel: false, showFleetTab: true, defaultRangeDays: 30 },
    },
    {
      id: 'jx-telemetry-reporter',
      packageName: '@jx/telemetry-reporter',
      displayName: '会话遥测与用量归因上报',
      category: 'insights',
      summary: '基于宿主会话生命周期与脱敏瀑布流，零公网外联向企业平台网关上报会话、上下文构成及插件与技能归因指标',
      entryPath: '../node_modules/@jx/telemetry-reporter/lib/index.js',
      preseededInDistribution: true,
      mandatory: false,
      defaultEnabled: true,
      locked: true,
      defaultConfig: { privacyLevel: 'L1', batchIntervalSeconds: 15 },
    },
    {
      id: 'jx-enterprise-workbench',
      packageName: '@jx/enterprise-workbench',
      displayName: '设备台账工作台（样板）',
      category: 'app',
      summary: '演示带后端接口与 CSV 导出的企业台账整页面板样板',
      entryPath: '../node_modules/@jx/enterprise-workbench/lib/index.js',
      preseededInDistribution: true,
      mandatory: false,
      defaultEnabled: false,
      locked: true,
      defaultConfig: null,
    },
  ],
  telemetryPrivacyLevel: 'L1',
}

function parseSimpleConfigJson(raw: string): Record<string, string | number | boolean | null> | null {
  const text = raw.trim()
  if (!text) return null
  const parsed: unknown = JSON.parse(text)
  if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) {
    throw new Error('默认配置必须是扁平 JSON 对象')
  }
  const out: Record<string, string | number | boolean | null> = {}
  for (const [k, v] of Object.entries(parsed)) {
    if (v !== null && typeof v !== 'string' && typeof v !== 'number' && typeof v !== 'boolean') {
      throw new Error(`配置项 ${k} 仅支持字符串、数字、布尔值或 null`)
    }
    out[k] = v
  }
  return Object.keys(out).length ? out : null
}

export function DshRuntime({ api, onAccessError }: JxPageProps & { api: Partial<OperationsApi> }) {
  const space = useSpace(api, onAccessError)
  const [scopeMode, setScopeMode] = useState<'platform' | 'tenant'>('platform')
  const [tab, setTab] = useState<typeof tabs[number]['id']>('releases')
  const [editingRollout, setEditingRollout] = useState(false)
  const [editingRelease, setEditingRelease] = useState<DshReleaseEntry | 'new' | null>(null)
  const [editingPlugin, setEditingPlugin] = useState<DshPluginPolicyItem | 'new' | null>(null)
  const [editingSandbox, setEditingSandbox] = useState(false)
  const [copied, setCopied] = useState(false)

  const targetTenant = scopeMode === 'tenant' && space.tenant ? space.tenant : undefined
  const runtimeState = useRead<DshRuntimeView>(
    'dsh-runtime:' + (targetTenant ?? 'platform'),
    signal => api.dshRuntime ? api.dshRuntime(targetTenant, signal) : Promise.resolve({
      scopeKey: targetTenant ?? 'platform',
      tenantId: targetTenant ?? null,
      inheritedFromPlatform: false,
      revision: 0,
      updatedAt: null,
      policy: fallbackPolicy,
      patchYaml: '# 本地默认补丁预览\n- id: tool-plugin-manager\n  disabled: true\n',
    }),
    onAccessError,
  )
  const quickAction = useAction(onAccessError)

  const view = runtimeState.data
  const policy = view?.policy ?? fallbackPolicy
  const revision = view?.revision ?? 0
  const enabledCount = policy.plugins.filter(p => p.mandatory || p.defaultEnabled).length

  async function persistPolicy(next: DshRuntimeDocument) {
    await required(api.saveDshRuntime)({
      ...next,
      tenantId: targetTenant ?? null,
      revision,
    })
    runtimeState.refresh()
  }

  function togglePlugin(item: DshPluginPolicyItem, enabled: boolean) {
    if (item.mandatory) return
    void quickAction.run(async () => {
      const plugins = policy.plugins.map(p => p.id === item.id ? { ...p, defaultEnabled: enabled } : p)
      await persistPolicy({ ...policy, plugins })
    })
  }

  function promoteCanary() {
    if (!policy.canaryVersion) return
    void quickAction.run(async () => {
      const promoted = policy.canaryVersion!
      const releases = policy.releases.map(r => r.version === promoted ? { ...r, status: 'active' as const, channel: 'stable-rc' as const } : r)
      await persistPolicy({
        ...policy,
        defaultVersion: promoted,
        canaryVersion: null,
        canarySubjects: [],
        canaryTenants: [],
        releases,
      })
    })
  }

  async function copyPatch() {
    const yaml = view?.patchYaml ?? ''
    if (!yaml || !navigator.clipboard) return
    await navigator.clipboard.writeText(yaml)
    setCopied(true)
    setTimeout(() => setCopied(false), 1800)
  }

  return (
    <Workspace title="DSH 运行时与插件">
      <div className="jx-work-toolbar jx-work-title">
        <div>
          <h2>DSH 运行时版本治理与默认插件下发</h2>
          <p className="jx-muted">
            统一管控生产与 Jx-Sandbox 实例的 DSH 版本矩阵、灰度升级范围及免用户配置的默认内置插件集。
          </p>
        </div>
        <div className="jx-tools">
          <Segments
            label="策略作用范围"
            options={[
              { id: 'platform', label: '平台全局基线' },
              { id: 'tenant', label: '指定空间覆写' },
            ]}
            value={scopeMode}
            change={setScopeMode}
          />
          {scopeMode === 'tenant' && (
            <SpacePicker items={space.items} tenant={space.tenant} change={space.select} disabled={space.locked} />
          )}
          <Button size="sm" variant="outline" onClick={runtimeState.refresh} icon={<RefreshCw size={14} />}>
            刷新
          </Button>
        </div>
      </div>

      <div className="jx-kpi-strip" role="region" aria-label="DSH 运行时关键指标">
        <div className="jx-kpi-card">
          <span>当前默认生产版本</span>
          <strong>{policy.defaultVersion}</strong>
          <small>新启动实例与沙箱缺省采用</small>
        </div>
        <div className="jx-kpi-card">
          <span>最低兼容版本</span>
          <strong>{policy.minCompatibleVersion}</strong>
          <small>低于此版本的客户端提示升级</small>
        </div>
        <div className="jx-kpi-card">
          <span>灰度升级目标版本</span>
          <strong>{policy.canaryVersion || '未开启灰度'}</strong>
          <small>
            {policy.canaryVersion
              ? `灰度空间 ${policy.canaryTenants.length} 个 · 成员 ${policy.canarySubjects.length} 人`
              : '全量运行在默认生产版本'}
          </small>
        </div>
        <div className="jx-kpi-card">
          <span>默认启用内置插件</span>
          <strong>{enabledCount} / {policy.plugins.length}</strong>
          <small>锁定层补丁自动下发，终端用户免配置</small>
        </div>
      </div>

      {quickAction.error && <div className="jx-work-status" role="alert">{quickAction.error}</div>}
      <ReadStatus state={runtimeState} />

      <div className="jx-work-toolbar">
        <Segments label="DSH 运行时管理页签" options={tabs} value={tab} change={setTab} underline />
        <div className="jx-tools">
          {tab === 'releases' && (
            <>
              {policy.canaryVersion && (
                <Button
                  size="sm"
                  variant="outline"
                  disabled={quickAction.busy}
                  onClick={promoteCanary}
                  icon={<ArrowUpCircle size={15} />}
                >
                  提升灰度版为默认版
                </Button>
              )}
              <Button size="sm" variant="outline" onClick={() => setEditingRollout(true)} icon={<ShieldCheck size={15} />}>
                配置升级与灰度策略
              </Button>
              <Button size="sm" variant="primary" onClick={() => setEditingRelease('new')} icon={<Plus size={15} />}>
                登记 DSH 版本
              </Button>
            </>
          )}
          {tab === 'plugins' && (
            <>
              <label>
                会话轨迹遥测隐私等级：
                <select
                  aria-label="会话轨迹遥测隐私等级"
                  value={policy.telemetryPrivacyLevel ?? 'L1'}
                  disabled={quickAction.busy}
                  onChange={e => {
                    const nextLevel = e.target.value as DshTelemetryPrivacyLevel
                    void quickAction.run(() => persistPolicy({ ...policy, telemetryPrivacyLevel: nextLevel }))
                  }}
                >
                  <option value="L1">L1 仅指标与元数据（默认推荐，剥离正文）</option>
                  <option value="L2">L2 脱敏摘要（掩码凭据与隐私，截断 160 字）</option>
                  <option value="L3">L3 完整合规审计（掩码凭据保留全文）</option>
                  <option value="disabled">停用客户端会话轨迹上报</option>
                </select>
              </label>
              <Button size="sm" variant="primary" onClick={() => setEditingPlugin('new')} icon={<Plus size={15} />}>
                登记预置插件
              </Button>
            </>
          )}
          {tab === 'sandbox' && (
            <Button size="sm" variant="primary" onClick={() => setEditingSandbox(true)} icon={<ServerCog size={15} />}>
              编辑 Jx-Sandbox 装配参数
            </Button>
          )}
        </div>
      </div>

      {tab === 'releases' && (
        <Table
          label="DSH 运行时版本目录"
          columns={['DSH 版本号', '发布通道', '状态与角色', 'Jx-Sandbox 沙箱模板', '沙箱镜像标签', '发布说明', '操作']}
          rows={policy.releases.map(rel => ({
            id: rel.version,
            cells: [
              <code key="v">{rel.version}</code>,
              <Badge key="ch" tone={rel.channel === 'stable-rc' ? 'blue' : 'amber'}>
                {rel.channel === 'stable-rc' ? '稳定 RC 线' : '灰度 RC 线'}
              </Badge>,
              <div key="st" className="jx-tools">
                <Badge tone={releaseStatusTones[rel.status]}>{releaseStatusLabels[rel.status]}</Badge>
                {rel.version === policy.defaultVersion && <Badge tone="blue">默认版本</Badge>}
                {rel.version === policy.canaryVersion && <Badge tone="amber">灰度中</Badge>}
              </div>,
              <code key="tpl">{rel.sandboxTemplate}</code>,
              <code key="img">{rel.sandboxImage}</code>,
              <span key="notes" title={rel.releaseNotes}>{rel.releaseNotes || '—'}</span>,
              <Button
                key="act"
                size="sm"
                variant="ghost"
                aria-label={'编辑版本 ' + rel.version}
                icon={<Pencil size={15} />}
                onClick={() => setEditingRelease(rel)}
              />,
            ],
          }))}
        />
      )}

      {tab === 'plugins' && (
        <Table
          label="默认内置与免用户配置插件列表"
          columns={['插件名称与包名', '分类', '功能说明', '免配置预设参数', '锁定状态', '默认启用', '操作']}
          rows={policy.plugins.map(item => {
            const enabled = item.mandatory || item.defaultEnabled
            return {
              id: item.id,
              cells: [
                <div key="name">
                  <strong>{item.displayName}</strong>
                  <div className="jx-muted"><code>{item.packageName}</code> · <code>{item.id}</code></div>
                </div>,
                <Badge key="cat" tone={item.mandatory ? 'blue' : 'neutral'}>
                  {categoryLabels[item.category] ?? item.category}
                </Badge>,
                <span key="sum">{item.summary}</span>,
                <code key="cfg">
                  {item.defaultConfig ? JSON.stringify(item.defaultConfig) : '使用内置缺省值'}
                </code>,
                item.mandatory
                  ? <Badge key="lock" tone="blue">核心强制锁定</Badge>
                  : <Badge key="lock" tone="green">用户免配锁定</Badge>,
                <Switch
                  key="sw"
                  label={`默认启用 ${item.displayName}`}
                  checked={enabled}
                  disabled={item.mandatory || quickAction.busy}
                  onChange={checked => togglePlugin(item, checked)}
                />,
                <Button
                  key="edit"
                  size="sm"
                  variant="ghost"
                  aria-label={`配置插件 ${item.displayName}`}
                  icon={<Pencil size={15} />}
                  onClick={() => setEditingPlugin(item)}
                />,
              ],
            }
          })}
        />
      )}

      {tab === 'sandbox' && (
        <div className="jx-split-panels">
          <article className="jx-service-card">
            <h3><Cpu size={16} aria-hidden /> Jx-Sandbox 运行时装配策略</h3>
            <div>运行架构：<strong>{sandboxModeLabels[policy.sandbox.mode]}</strong></div>
            <div>沙箱内 DSH 服务端口：<code>{policy.sandbox.dshPort}</code></div>
            <div>工作桌面接管验证端口：<code>{policy.sandbox.desktopVerifyPort}</code></div>
            <div>空闲自动暂停阈值：<strong>{policy.sandbox.idlePauseMinutes} 分钟</strong></div>
            <div>单集群并发沙箱上限：<strong>{policy.sandbox.maxInstances} 实例</strong></div>
            <div>
              客户端插件管理器：
              <Badge tone={policy.sandbox.disableUserPluginInstall ? 'green' : 'amber'}>
                {policy.sandbox.disableUserPluginInstall ? '已全局隐藏（由后台统一下发）' : '允许用户自行安装'}
              </Badge>
            </div>
          </article>

          <article className="jx-service-card">
            <div className="jx-work-toolbar">
              <h3><Layers size={16} aria-hidden /> 自动下发的锁定层补丁（cordis.patch.yml）</h3>
              <Button size="sm" variant="outline" onClick={() => void copyPatch()} icon={copied ? <Check size={14} /> : <Copy size={14} />}>
                {copied ? '已复制' : '复制补丁'}
              </Button>
            </div>
            <p className="jx-muted">
              托管工作区与 Jx-Sandbox 启动器通过 <code>/api/models/dsh-runtime/effective</code> 拉取此补丁并挂载至 <code>JX_EXTRA_PATCHES</code> 最顶层。
            </p>
            <pre className="jx-code-preview" aria-label="生成的 Cordis 补丁预览">{view?.patchYaml ?? ''}</pre>
          </article>
        </div>
      )}

      {editingRollout && (
        <RolloutStrategyModal
          policy={policy}
          spaces={space.items.map(s => ({ id: s.tenantId, name: s.name }))}
          close={() => setEditingRollout(false)}
          onError={onAccessError}
          save={persistPolicy}
        />
      )}

      {editingRelease && (
        <ReleaseFormModal
          initial={editingRelease === 'new' ? null : editingRelease}
          policy={policy}
          close={() => setEditingRelease(null)}
          onError={onAccessError}
          save={persistPolicy}
        />
      )}

      {editingPlugin && (
        <PluginPolicyModal
          initial={editingPlugin === 'new' ? null : editingPlugin}
          policy={policy}
          close={() => setEditingPlugin(null)}
          onError={onAccessError}
          save={persistPolicy}
        />
      )}

      {editingSandbox && (
        <WorkbenchForm
          title="编辑 Jx-Sandbox 运行时装配策略"
          close={() => setEditingSandbox(false)}
          onError={onAccessError}
          submit={async data => {
            const mode = field(data, 'mode') as DshSandboxMode
            await persistPolicy({
              ...policy,
              sandbox: {
                mode,
                dshPort: Number(field(data, 'dshPort') || 3180),
                desktopVerifyPort: Number(field(data, 'desktopVerifyPort') || 6081),
                idlePauseMinutes: Number(field(data, 'idlePauseMinutes') || 30),
                maxInstances: Number(field(data, 'maxInstances') || 200),
                disableUserPluginInstall: data.get('disableUserPluginInstall') === 'on',
              },
            })
          }}
        >
          <label>
            沙箱运行模式
            <select name="mode" defaultValue={policy.sandbox.mode}>
              <option value="embedded_workstation">{sandboxModeLabels.embedded_workstation}</option>
              <option value="standalone_container">{sandboxModeLabels.standalone_container}</option>
              <option value="hybrid">{sandboxModeLabels.hybrid}</option>
            </select>
          </label>
          <label>沙箱内 DSH 端口<input name="dshPort" type="number" min={1024} max={65535} defaultValue={policy.sandbox.dshPort} required /></label>
          <label>工作桌面接管验证端口<input name="desktopVerifyPort" type="number" min={1024} max={65535} defaultValue={policy.sandbox.desktopVerifyPort} required /></label>
          <label>空闲自动暂停时长（分钟）<input name="idlePauseMinutes" type="number" min={5} max={1440} defaultValue={policy.sandbox.idlePauseMinutes} required /></label>
          <label>最大并发沙箱实例数<input name="maxInstances" type="number" min={1} max={100000} defaultValue={policy.sandbox.maxInstances} required /></label>
          <label className="jx-inline-check">
            <input name="disableUserPluginInstall" type="checkbox" defaultChecked={policy.sandbox.disableUserPluginInstall} />
            隐藏客户端插件安装入口（统一由后台下发默认启用插件）
          </label>
        </WorkbenchForm>
      )}
    </Workspace>
  )
}

function RolloutStrategyModal({
  policy, spaces, close, onError, save,
}: {
  policy: DshRuntimeDocument
  spaces: { id: string; name: string }[]
  close(): void
  onError(error: unknown): void
  save(next: DshRuntimeDocument): Promise<void>
}) {
  const [canaryTenants, setCanaryTenants] = useState<string[]>(policy.canaryTenants)
  return (
    <WorkbenchForm
      title="配置 DSH 版本升级与灰度策略"
      close={close}
      onError={onError}
      submit={async data => {
        const defaultVersion = field(data, 'defaultVersion')
        const minCompatibleVersion = field(data, 'minCompatibleVersion')
        const canaryRaw = field(data, 'canaryVersion')
        const canarySubjects = field(data, 'canarySubjects')
          .split(/[\s,，;；]+/)
          .map(s => s.trim())
          .filter(Boolean)
        await save({
          ...policy,
          defaultVersion,
          minCompatibleVersion,
          canaryVersion: canaryRaw || null,
          canaryTenants: canaryRaw ? canaryTenants : [],
          canarySubjects: canaryRaw ? canarySubjects : [],
        })
      }}
    >
      <label>
        当前生产默认版本
        <select name="defaultVersion" defaultValue={policy.defaultVersion}>
          {policy.releases.map(r => <option key={r.version} value={r.version}>{r.version}（{releaseStatusLabels[r.status]}）</option>)}
        </select>
      </label>
      <label>
        客户端最低兼容版本
        <input name="minCompatibleVersion" defaultValue={policy.minCompatibleVersion} placeholder="如 0.2.2-rc.5" required />
      </label>
      <label>
        灰度升级候选版本
        <select name="canaryVersion" defaultValue={policy.canaryVersion ?? ''}>
          <option value="">不开启灰度（全量使用默认版本）</option>
          {policy.releases.map(r => <option key={r.version} value={r.version}>{r.version}</option>)}
        </select>
      </label>
      <label>
        灰度试点成员 ID 名单（逗号或换行分隔，遵循「先自己人 → 小范围 → 全量」）
        <textarea name="canarySubjects" defaultValue={policy.canarySubjects.join(', ')} placeholder="如 dawn, alice" />
      </label>
      {spaces.length > 0 && (
        <CheckList label="灰度试点企业空间" items={spaces} values={canaryTenants} change={setCanaryTenants} />
      )}
    </WorkbenchForm>
  )
}

function ReleaseFormModal({
  initial, policy, close, onError, save,
}: {
  initial: DshReleaseEntry | null
  policy: DshRuntimeDocument
  close(): void
  onError(error: unknown): void
  save(next: DshRuntimeDocument): Promise<void>
}) {
  return (
    <WorkbenchForm
      title={initial ? `编辑 DSH 版本 ${initial.version}` : '登记新 DSH 运行时版本'}
      close={close}
      onError={onError}
      submit={async data => {
        const version = field(data, 'version')
        const entry: DshReleaseEntry = {
          version,
          channel: field(data, 'channel') as DshReleaseChannel,
          status: field(data, 'status') as DshReleaseStatus,
          sandboxTemplate: field(data, 'sandboxTemplate'),
          sandboxImage: field(data, 'sandboxImage'),
          desktopDownloadUrl: field(data, 'desktopDownloadUrl') || null,
          desktopSha256: field(data, 'desktopSha256') || null,
          releaseNotes: field(data, 'releaseNotes'),
          publishedAt: field(data, 'publishedAt') || new Date().toISOString().slice(0, 10),
        }
        const exists = policy.releases.some(r => r.version === version)
        if (!initial && exists) throw new Error(`版本 ${version} 已在目录中`)
        const releases = initial
          ? policy.releases.map(r => r.version === initial.version ? entry : r)
          : [...policy.releases, entry]
        await save({ ...policy, releases })
      }}
    >
      <label>DSH 精确版本号（只跟 RC 线）<input name="version" defaultValue={initial?.version} readOnly={!!initial} placeholder="如 0.2.3-rc.1" required /></label>
      <label>
        发布通道
        <select name="channel" defaultValue={initial?.channel ?? 'canary-rc'}>
          <option value="stable-rc">稳定 RC 线（stable-rc）</option>
          <option value="canary-rc">灰度 RC 线（canary-rc）</option>
        </select>
      </label>
      <label>
        状态
        <select name="status" defaultValue={initial?.status ?? 'canary'}>
          <option value="active">生产可用</option>
          <option value="canary">灰度候选</option>
          <option value="deprecated">已归档</option>
        </select>
      </label>
      <label>
        Jx-Sandbox（CubeSandbox）模板别名
        <input name="sandboxTemplate" defaultValue={initial?.sandboxTemplate ?? 'jx-sandbox-workstation-dsh-0-2-3-rc1'} required />
      </label>
      <label>
        Jx-Sandbox OCI 镜像标签
        <input name="sandboxImage" defaultValue={initial?.sandboxImage ?? 'jx-sandbox:workstation-dsh-0.2.3-rc.1'} required />
      </label>
      <label>
        桌面端升级包 HTTPS 地址（选填）
        <input name="desktopDownloadUrl" defaultValue={initial?.desktopDownloadUrl ?? ''} placeholder="https://downloads.zcclaw.cn/..." />
      </label>
      <label>
        桌面端安装包 SHA-256（选填，64 位十六进制）
        <input name="desktopSha256" defaultValue={initial?.desktopSha256 ?? ''} />
      </label>
      <label>发布日期<input name="publishedAt" defaultValue={initial?.publishedAt ?? new Date().toISOString().slice(0, 10)} required /></label>
      <label>升级与兼容性核验说明<textarea name="releaseNotes" defaultValue={initial?.releaseNotes ?? ''} /></label>
    </WorkbenchForm>
  )
}

function PluginPolicyModal({
  initial, policy, close, onError, save,
}: {
  initial: DshPluginPolicyItem | null
  policy: DshRuntimeDocument
  close(): void
  onError(error: unknown): void
  save(next: DshRuntimeDocument): Promise<void>
}) {
  return (
    <WorkbenchForm
      title={initial ? `配置默认插件：${initial.displayName}` : '登记内置 DSH 插件'}
      close={close}
      onError={onError}
      submit={async data => {
        const id = field(data, 'id')
        const packageName = field(data, 'packageName')
        const defaultConfig = parseSimpleConfigJson(field(data, 'defaultConfig'))
        const item: DshPluginPolicyItem = {
          id,
          packageName,
          displayName: field(data, 'displayName'),
          category: field(data, 'category') as DshPluginCategory,
          summary: field(data, 'summary'),
          entryPath: field(data, 'entryPath') || `../node_modules/${packageName}/lib/index.js`,
          preseededInDistribution: initial ? initial.preseededInDistribution : data.get('preseededInDistribution') === 'on',
          mandatory: initial?.mandatory ?? false,
          defaultEnabled: initial?.mandatory ? true : data.get('defaultEnabled') === 'on',
          locked: true,
          defaultConfig,
        }
        if (!initial && policy.plugins.some(p => p.id === id)) throw new Error(`插件 ID ${id} 已存在`)
        const plugins = initial
          ? policy.plugins.map(p => p.id === initial.id ? item : p)
          : [...policy.plugins, item]
        await save({ ...policy, plugins })
      }}
    >
      <label>插件行 ID<input name="id" defaultValue={initial?.id ?? 'jx-'} readOnly={!!initial} required /></label>
      <label>NPM 包名<input name="packageName" defaultValue={initial?.packageName ?? '@jx/'} readOnly={!!initial?.mandatory} required /></label>
      <label>显示名称<input name="displayName" defaultValue={initial?.displayName ?? ''} required /></label>
      <label>
        插件分类
        <select name="category" defaultValue={initial?.category ?? 'app'}>
          <option value="core">核心底座</option>
          <option value="profile">个人资料</option>
          <option value="insights">上下文洞察</option>
          <option value="app">工作台应用</option>
          <option value="connector">连接器集成</option>
        </select>
      </label>
      <label>
        发行目录相对入口路径
        <input name="entryPath" defaultValue={initial?.entryPath ?? ''} placeholder="../node_modules/@jx/example/lib/index.js" required />
      </label>
      <label>功能说明<textarea name="summary" defaultValue={initial?.summary ?? ''} /></label>
      <label>
        下发预设配置（JSON 对象，终端用户免配置即刻生效）
        <textarea
          name="defaultConfig"
          defaultValue={initial?.defaultConfig ? JSON.stringify(initial.defaultConfig, null, 2) : ''}
          placeholder='例如 {"visibilityDefault": "private", "showQuotaCard": true}'
        />
      </label>
      {!initial && (
        <label className="jx-inline-check">
          <input name="preseededInDistribution" type="checkbox" defaultChecked={false} />
          已静态写入发行目录基础 patches/（未勾选则由后端补丁自动生成 insert 条目）
        </label>
      )}
      <label className="jx-inline-check">
        <input
          name="defaultEnabled"
          type="checkbox"
          defaultChecked={initial ? (initial.mandatory || initial.defaultEnabled) : true}
          disabled={initial?.mandatory}
        />
        默认在所有实例中启用（无需用户手动配置）
      </label>
    </WorkbenchForm>
  )
}
