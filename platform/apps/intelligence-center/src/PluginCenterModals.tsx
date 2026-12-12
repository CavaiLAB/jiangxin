import { useState } from 'react'
import { Button, Modal } from '@deepseek-ai/dsh-client-ui-primitives'
import {
  ArrowLeft, BookOpen, CheckCircle2, ChevronRight, FileJson, GitFork, Globe2,
  Info, KeyRound, Link2, Play, Plus, RefreshCw, ShieldAlert, ShieldCheck,
  Sparkles, Trash2, Upload, UserCheck, Wrench, X,
} from 'lucide-react'
import type {
  ApiMcpSpec, ApiMcpTestCallResult, ApiMcpToolDefinition, MarketplaceImportFile,
  MarketplacePackage, MarketplaceScanReport, MarketplaceSource, McpAuthMode,
  McpDeploymentMode, McpDiscoverResult, McpProbeResult, McpService, McpServiceInput,
  McpToolPolicy, OperationsApi, Organization, Role,
} from '@jx/console-workbench'
import {
  DSH_MARKET_CURATED_CATALOG, getCategoryDef, PLUGIN_CATEGORIES,
  resolveEffectiveCategory, resolveEffectiveTags, resolvePublisherLabel,
  SUGGESTED_PLUGIN_TAGS, type DshMarketCuratedItem,
} from './plugin-taxonomy'
import {
  deriveSkillSlug, extractZipEntries, normalizeUploadedSkillFiles,
  SKILL_QUICK_TEMPLATES, synthesizeQuickSkillPackage,
} from './skill-package-utils'
import { Badge, CheckList, FormValidationError, required, useAction } from '@jx/console-workbench'

function splitCsvList(raw: string): string[] {
  return raw.split(/[\n,;，；]+/).map(s => s.trim()).filter(Boolean)
}

function isWriteHttpMethod(method: string): boolean {
  const m = method.trim().toUpperCase()
  return m === 'POST' || m === 'PUT' || m === 'DELETE' || m === 'PATCH'
}

export function TagSelector({
  tags,
  onChange,
  suggested = SUGGESTED_PLUGIN_TAGS,
}: {
  tags: readonly string[]
  onChange(next: string[]): void
  suggested?: readonly string[]
}) {
  const [draft, setDraft] = useState('')

  function toggleTag(tag: string) {
    const clean = tag.trim()
    if (!clean) return
    if (tags.includes(clean)) {
      onChange(tags.filter(t => t !== clean))
    } else if (tags.length < 10) {
      onChange([...tags, clean])
    }
  }

  function addDraftTag() {
    const parts = splitCsvList(draft)
    if (!parts.length) return
    const merged = [...tags]
    for (const part of parts) {
      if (!merged.includes(part) && merged.length < 10) merged.push(part)
    }
    onChange(merged)
    setDraft('')
  }

  return (
    <div className="jx-plugin-tag-editor">
      <div className="jx-plugin-tag-selected">
        {tags.map(tag => (
          <span key={tag} className="jx-plugin-tag-chip" data-active="true">
            {tag}
            <button
              type="button"
              aria-label={`移除标签 ${tag}`}
              onClick={() => onChange(tags.filter(t => t !== tag))}
            >
              <X size={11} />
            </button>
          </span>
        ))}
        <div className="jx-plugin-tag-input-wrap">
          <input
            aria-label="新增自定义标签"
            value={draft}
            onChange={e => setDraft(e.target.value)}
            onKeyDown={e => {
              if (e.key === 'Enter') {
                e.preventDefault()
                addDraftTag()
              }
            }}
            placeholder={tags.length === 0 ? '输入标签回车添加，或点击下方常用标签' : '添加标签…'}
          />
          {draft.trim() && (
            <Button size="sm" variant="ghost" type="button" onClick={addDraftTag}>
              添加
            </Button>
          )}
        </div>
      </div>
      <div className="jx-plugin-tag-suggestions" aria-label="推荐分类标签">
        {suggested.slice(0, 12).map(tag => {
          const active = tags.includes(tag)
          return (
            <button
              key={tag}
              type="button"
              className="jx-plugin-tag-suggest"
              data-selected={active || undefined}
              onClick={() => toggleTag(tag)}
            >
              {active ? '✓ ' : '+ '}{tag}
            </button>
          )
        })}
      </div>
    </div>
  )
}

/* ── 1. 上传插件包弹窗（支持 .zip / .plugin / .skill / .md 复合插件与单技能） ── */

export function UploadPluginModal({
  api,
  hasTenant,
  close,
  onError,
  onSaved,
}: {
  api: Partial<OperationsApi>
  hasTenant: boolean
  close(): void
  onError(error: unknown): void
  onSaved(): void
}) {
  const { busy, error, run } = useAction(onError)
  const [dragging, setDragging] = useState(false)
  const [files, setFiles] = useState<MarketplaceImportFile[]>([])
  const [detectedName, setDetectedName] = useState('')
  const [detectedId, setDetectedId] = useState('')
  const [detectedKind, setDetectedKind] = useState<'connector' | 'skill' | 'app'>('skill')
  const [summary, setSummary] = useState('')
  const [category, setCategory] = useState('docs-files')
  const [tags, setTags] = useState<string[]>(['文件和文档'])
  const [publisher, setPublisher] = useState('企业自建')
  const [allowedIps, setAllowedIps] = useState('')
  const [autoEnable, setAutoEnable] = useState(true)
  const [submitForReview, setSubmitForReview] = useState(false)
  const [scanReport, setScanReport] = useState<MarketplaceScanReport | null>(null)
  const [parseNotice, setParseNotice] = useState('')

  async function handlePickedFiles(picked: FileList | File[]) {
    setParseNotice('')
    await run(async () => {
      const list = Array.from(picked)
      if (!list.length) return
      const rawEntries: MarketplaceImportFile[] = []
      for (const file of list) {
        if (/\.(zip|plugin|skill)$/i.test(file.name)) {
          const entries = await extractZipEntries(await file.arrayBuffer())
          rawEntries.push(...entries)
        } else {
          const relPath = (file as File & { webkitRelativePath?: string }).webkitRelativePath || file.name
          rawEntries.push({ path: relPath, content: await file.text() })
        }
      }
      const parsed = normalizeUploadedSkillFiles(rawEntries, list[0]?.name)
      setFiles(parsed.files)
      setDetectedName(parsed.displayName)
      setDetectedId(parsed.slug)
      setDetectedKind(parsed.primaryKind)
      setSummary(parsed.summary)

      const matchedCat = PLUGIN_CATEGORIES.find(c =>
        parsed.summary.toLocaleLowerCase().includes(c.label.toLocaleLowerCase())
        || parsed.slug.includes(c.id.split('-')[0] ?? ''),
      ) ?? (parsed.slug.includes('notion') ? getCategoryDef('notes-memory') : getCategoryDef('docs-files'))
      setCategory(matchedCat.id)
      setTags([...matchedCat.defaultTags.slice(0, 3)])

      const mcpCount = parsed.files.filter(f =>
        /(?:^|\/)(?:\.mcp\.json|mcp\.json|mcp_config\.json)$/i.test(f.path),
      ).length
      const skillCount = parsed.files.filter(f => /(?:^|\/)SKILL\.md$/i.test(f.path)).length
      const parts: string[] = [`已解析 ${parsed.files.length} 个文件`]
      if (mcpCount > 0) parts.push('含连接器配置（上架时将自动注册并绑定底层连接器）')
      if (skillCount > 0) parts.push(`含 ${skillCount} 项技能说明`)
      setParseNotice(parts.join(' · '))

      if (api.scanMarketplacePackage) {
        const report = await api.scanMarketplacePackage({
          files: parsed.files,
        })
        setScanReport(report)
      }
    })
  }

  return (
    <Modal
      open
      title="上传插件包"
      closeLabel="关闭"
      onClose={() => { if (!busy) close() }}
      className="jx-work-modal jx-work-modal-wide"
    >
      <div className="jx-work-form">
        <p className="jx-plugin-modal-lead">
          从 <code>.zip</code> 或 <code>.plugin</code> 压缩包添加插件（可同时包含连接器与技能），或直接上传 <code>.skill</code>、<code>SKILL.md</code>、<code>.md</code> 技能文件。
        </p>

        <div className="jx-plugin-trust-banner" role="note">
          <Info size={16} aria-hidden />
          <span>
            仅上传您信任的插件。DSH Market 不会控制自定义插件包的内部执行内容，系统将在上架前自动执行 5 道静态安全核验。
          </span>
        </div>

        <label
          className="jx-plugin-upload-zone"
          data-dragging={dragging || undefined}
          onDragOver={e => { e.preventDefault(); setDragging(true) }}
          onDragLeave={() => setDragging(false)}
          onDrop={e => {
            e.preventDefault()
            setDragging(false)
            if (e.dataTransfer.files?.length) void handlePickedFiles(e.dataTransfer.files)
          }}
        >
          <Upload size={22} aria-hidden />
          <strong>拖拽插件包或技能文件到此处，或点击浏览选择文件</strong>
          <small>支持一次选择压缩包（含 plugin.json / mcp_config.json / SKILL.md）或直接选择 .md 技能文档</small>
          <input
            aria-label="选择插件包或技能文件"
            type="file"
            multiple
            accept=".zip,.plugin,.skill,.md,.markdown,.json,.yaml,.yml,.txt"
            style={{ display: 'none' }}
            onChange={e => {
              if (e.target.files?.length) void handlePickedFiles(e.target.files)
            }}
          />
        </label>

        <div className="jx-plugin-upload-notes">
          <span>压缩包需包含 <code>plugin.json</code>（或 <code>.kun-plugin/plugin.json</code>）清单，或包含顶层 <code>SKILL.md</code>。</span>
          <span>若包内带有 <code>mcp_config.json</code> / <code>.mcp.json</code>，系统将自动创建连接器并完成 OAuth 发现注册。</span>
        </div>

        {files.length > 0 && (
          <div className="jx-deploy-box">
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 8 }}>
              <strong style={{ fontSize: 13 }}>{parseNotice}</strong>
              {scanReport && (
                <Badge tone={scanReport.passed ? 'green' : 'red'}>
                  {scanReport.passed ? '静态安全扫描已通过' : `发现 ${scanReport.errors.length} 项安全阻断`}
                </Badge>
              )}
            </div>

            {scanReport && !scanReport.passed && (
              <ul className="jx-plugin-error-list" role="alert">
                {scanReport.errors.map((err, idx) => <li key={idx}>{err}</li>)}
              </ul>
            )}

            <div className="jx-field-grid-2">
              <label>
                插件显示名称 *
                <input
                  aria-label="插件显示名称"
                  value={detectedName}
                  onChange={e => setDetectedName(e.target.value)}
                  placeholder="例如：Notion 协同套件"
                />
              </label>
              <label>
                所属类别 *
                <select
                  aria-label="插件所属类别"
                  value={category}
                  onChange={e => {
                    const nextCat = e.target.value
                    setCategory(nextCat)
                    const def = getCategoryDef(nextCat)
                    if (tags.length <= 1) setTags([...def.defaultTags.slice(0, 3)])
                  }}
                >
                  {PLUGIN_CATEGORIES.map(cat => (
                    <option key={cat.id} value={cat.id}>{cat.label}</option>
                  ))}
                </select>
              </label>
            </div>

            <div className="jx-field-grid-2">
              <label>
                插件标识（自动生成，可微调）
                <input
                  aria-label="插件标识"
                  value={detectedId}
                  onChange={e => setDetectedId(deriveSkillSlug(e.target.value))}
                  placeholder="notion-workspace-suite"
                />
              </label>
              <label>
                来源署名
                <input
                  aria-label="来源署名"
                  value={publisher}
                  onChange={e => setPublisher(e.target.value)}
                  placeholder="企业自建 或 DSH Market"
                />
              </label>
            </div>

            <label>
              一句话简介
              <input
                aria-label="插件一句话简介"
                value={summary}
                onChange={e => setSummary(e.target.value)}
                placeholder="简述该插件提供的连接能力或作业技能"
              />
            </label>

            <div>
              <span className="jx-field-title" style={{ display: 'block', marginBottom: 6 }}>分类标签（便于按主题、部门与行业检索）</span>
              <TagSelector tags={tags} onChange={setTags} />
            </div>

            {files.some(f => /(?:^|\/)(?:\.mcp\.json|mcp\.json|mcp_config\.json)$/i.test(f.path)) && (
              <label>
                内网单 IP 白名单（仅当包内连接器指向企业私网地址时填写，逗号分隔）
                <input
                  aria-label="包内连接器内网单 IP 白名单"
                  value={allowedIps}
                  onChange={e => setAllowedIps(e.target.value)}
                  placeholder="公网 HTTPS 服务无需填写；私网填精确单 IP 如 10.20.30.40"
                />
              </label>
            )}

            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 16 }}>
              {hasTenant && !submitForReview && (
                <label className="jx-tools" style={{ fontSize: 13 }}>
                  <input type="checkbox" checked={autoEnable} onChange={e => setAutoEnable(e.target.checked)} />
                  上架后立即在当前工作空间启用
                </label>
              )}
              {api.createMarketplaceSubmission && (
                <label className="jx-tools" style={{ fontSize: 13 }}>
                  <input type="checkbox" checked={submitForReview} onChange={e => setSubmitForReview(e.target.checked)} />
                  走审批流提交待审（由空间或平台管理员审核通过后发布）
                </label>
              )}
            </div>
          </div>
        )}

        {error && <p role="alert">{error}</p>}

        <div className="jx-form-actions">
          <Button type="button" variant="outline" disabled={busy} onClick={close}>取消</Button>
          <Button
            type="button"
            variant="primary"
            disabled={busy || files.length === 0 || (scanReport !== null && !scanReport.passed)}
            onClick={() => void run(async () => {
              if (!detectedName.trim()) throw new FormValidationError('请填写插件显示名称。')
              if (submitForReview) {
                await required(api.createMarketplaceSubmission)({
                  packageId: detectedId || deriveSkillSlug(detectedName),
                  displayName: detectedName.trim(),
                  version: scanReport?.detectedVersion || '1.0.0',
                  primaryKind: detectedKind,
                  originBadge: 'enterprise',
                  targetScope: hasTenant ? 'workspace_only' : 'enterprise_market',
                  summary: summary.trim() || detectedName.trim(),
                  category,
                  tags,
                  files,
                })
              } else {
                await required(api.importMarketplacePackage)({
                  id: detectedId || undefined,
                  displayName: detectedName.trim(),
                  summary: summary.trim() || detectedName.trim(),
                  originBadge: publisher.trim() === 'DSH Market' ? 'official' : 'enterprise',
                  category,
                  tags,
                  publisher: publisher.trim() || '企业自建',
                  allowedInternalIps: splitCsvList(allowedIps),
                  autoEnableForTenant: hasTenant && autoEnable,
                  files,
                })
              }
              onSaved()
              close()
            })}
          >
            {busy ? '正在处理…' : submitForReview ? '提交审核' : '上传并上架'}
          </Button>
        </div>
      </div>
    </Modal>
  )
}

/* ── 2. 添加 / 编辑自定义连接器弹窗（两步极简自动发现：单行 URL -> 自动识别 OAuth 2.1 / DCR） ── */

export function CustomConnectorModal({
  api,
  hasTenant,
  editingService,
  close,
  onError,
  onSaved,
}: {
  api: Partial<OperationsApi>
  hasTenant: boolean
  editingService?: McpService | null
  close(): void
  onError(error: unknown): void
  onSaved(): void
}) {
  const { busy, error, run } = useAction(onError)
  const isEditing = Boolean(editingService)
  const [step, setStep] = useState<'url' | 'confirm'>(isEditing ? 'confirm' : 'url')

  const [rawInput, setRawInput] = useState(
    editingService
      ? (editingService.installKind === 'http' && !editingService.hasSecret
        ? editingService.resourceUrl
        : (editingService.maskedMcpServersJson || editingService.resourceUrl))
      : '',
  )
  const [devAdvancedOpen, setDevAdvancedOpen] = useState(
    Boolean(editingService && (editingService.installKind !== 'http' || editingService.allowedInternalIps.length > 0)),
  )
  const [allowedIps, setAllowedIps] = useState(editingService?.allowedInternalIps.join(', ') ?? '')
  const [deploymentMode, setDeploymentMode] = useState<McpDeploymentMode>(
    editingService?.deploymentMode ?? 'direct',
  )

  const [discovered, setDiscovered] = useState<McpDiscoverResult | null>(null)
  const [connectorId, setConnectorId] = useState(editingService?.id ?? '')
  const [displayName, setDisplayName] = useState(editingService?.displayName ?? '')
  const [summary, setSummary] = useState(editingService?.summary ?? '')
  const [category, setCategory] = useState('api-integration')
  const [tags, setTags] = useState<string[]>(['API', '工程'])
  const [publisher, setPublisher] = useState(
    editingService?.origin === 'official' ? 'DSH Market' : '企业自建',
  )
  const [authMode, setAuthMode] = useState<McpAuthMode>(
    editingService?.authMode ?? 'none',
  )
  const [staticSecret, setStaticSecret] = useState('')
  const [credentialHeader, setCredentialHeader] = useState(editingService?.credentialHeader ?? 'Authorization')
  const [credentialPrefix, setCredentialPrefix] = useState(editingService?.credentialPrefix ?? 'Bearer ')
  const [manualOAuthOpen, setManualOAuthOpen] = useState(false)
  const [oauthClientId, setOAuthClientId] = useState(editingService?.oauth?.clientId ?? '')
  const [oauthClientSecret, setOAuthClientSecret] = useState('')
  const [oauthIssuer, setOAuthIssuer] = useState(editingService?.oauth?.issuer ?? '')
  const [oauthScopes, setOAuthScopes] = useState(editingService?.oauth?.scopes.join(', ') ?? '')
  const [autoEnable, setAutoEnable] = useState(editingService?.tenantEnabled ?? true)

  async function handleDiscoverContinue() {
    const trimmed = rawInput.trim()
    if (!trimmed) {
      onError(new FormValidationError('请输入连接器服务地址（例如 https://mcp.notion.com/mcp）。'))
      return
    }
    await run(async () => {
      if (api.discoverMcpService) {
        const res = await api.discoverMcpService({
          rawInput: trimmed,
          allowedInternalIps: splitCsvList(allowedIps),
        })
        setDiscovered(res)
        setConnectorId(res.suggestedId)
        setDisplayName(res.suggestedName)
        setSummary(res.suggestedSummary)
        setCategory(res.suggestedCategory || 'api-integration')
        setTags(res.suggestedTags.length > 0 ? [...res.suggestedTags] : [...getCategoryDef(res.suggestedCategory).defaultTags])
        setPublisher(res.suggestedPublisher || '企业自建')
        setAuthMode(res.recommendedAuthMode)
        if (res.discoveredIssuer) setOAuthIssuer(res.discoveredIssuer)
        if (res.discoveredScopes.length > 0) setOAuthScopes(res.discoveredScopes.join(', '))
        setManualOAuthOpen(res.manualClientIdRequired)
        if (res.installKind === 'npx' || res.installKind === 'uvx') {
          setDeploymentMode('on_demand')
        }
      } else {
        // 兼容未注入 discover 接口的静态演练场景
        const isNotion = trimmed.toLocaleLowerCase().includes('notion')
        setConnectorId(isNotion ? 'notion' : 'custom-connector')
        setDisplayName(isNotion ? 'Notion' : '自定义连接器')
        setSummary(isNotion ? '连接 Notion 工作空间，实时检索知识库文档与项目数据库' : '自定义外部工具连接器')
        setCategory(isNotion ? 'notes-memory' : 'api-integration')
        setTags(isNotion ? ['笔记与记忆', '文件和文档', '产品'] : ['API', '系统集成'])
        setPublisher(isNotion ? 'DSH Market' : '企业自建')
        setAuthMode(isNotion ? 'oauth_delegated' : 'none')
      }
      setStep('confirm')
    })
  }

  return (
    <Modal
      open
      title={isEditing ? `编辑连接器 · ${editingService!.displayName}` : '添加自定义连接器'}
      closeLabel="关闭"
      onClose={() => { if (!busy) close() }}
      className="jx-work-modal jx-work-modal-wide"
    >
      {step === 'url' ? (
        <div className="jx-work-form">
          <p className="jx-plugin-modal-lead">
            将智能体连接到尚未在目录中列出的工具，例如 Notion、GitHub 等公网远程服务，或贵司自主研发的内部 MCP 服务。
          </p>

          <div className="jx-plugin-url-row">
            <span className="jx-plugin-url-label">服务地址</span>
            <input
              aria-label="连接器服务地址"
              value={rawInput}
              onChange={e => setRawInput(e.target.value)}
              onKeyDown={e => {
                if (e.key === 'Enter' && !devAdvancedOpen) {
                  e.preventDefault()
                  void handleDiscoverContinue()
                }
              }}
              placeholder="https://mcp.notion.com/mcp"
              autoFocus
            />
          </div>

          <div className="jx-adv-panel">
            <button
              type="button"
              className="jx-adv-toggle"
              aria-expanded={devAdvancedOpen}
              onClick={() => setDevAdvancedOpen(v => !v)}
            >
              <span className="jx-adv-toggle-main">
                <ChevronRight size={15} className="jx-adv-chevron" aria-hidden />
                使用 npx / uvx 代码包、mcpServers JSON 或配置内网白名单 IP
              </span>
              <span className="jx-adv-toggle-meta">开发者选填</span>
            </button>
            {devAdvancedOpen && (
              <div className="jx-adv-body">
                <label>
                  多行配置或命令行（支持粘贴标准 <code>mcpServers</code> JSON、TOML 或 <code>npx -y @scope/pkg</code>）
                  <textarea
                    aria-label="连接器高级配置内容"
                    rows={5}
                    value={rawInput}
                    onChange={e => setRawInput(e.target.value)}
                    placeholder={'{\n  "mcpServers": {\n    "notion": {\n      "serverUrl": "https://mcp.notion.com/mcp"\n    }\n  }\n}'}
                  />
                </label>
                <label>
                  内网单 IP 白名单（仅访问企业私网地址时填写精确单 IP，逗号分隔）
                  <input
                    aria-label="内网单 IP 白名单"
                    value={allowedIps}
                    onChange={e => setAllowedIps(e.target.value)}
                    placeholder="公网 HTTPS 服务无需填写；私网填 10.20.30.40"
                  />
                </label>
              </div>
            )}
          </div>

          <p className="jx-plugin-legal-note">
            仅使用来自您信任提供方的连接器。DSH Market 不会控制外部开发者提供的工具能力，也无法保证外部接口后续不会变更。
          </p>

          {error && <p role="alert">{error}</p>}

          <div className="jx-form-actions">
            <Button type="button" variant="outline" disabled={busy} onClick={close}>取消</Button>
            <Button
              type="button"
              variant="primary"
              disabled={busy || !rawInput.trim()}
              onClick={() => void handleDiscoverContinue()}
            >
              {busy ? '正在自动探测协议…' : '继续'}
            </Button>
          </div>
        </div>
      ) : (
        <div className="jx-work-form">
          {discovered && (
            <div
              className="jx-plugin-discover-banner"
              data-status={discovered.reachabilityStatus}
              role="status"
            >
              {discovered.oauthSupported ? <ShieldCheck size={18} aria-hidden /> : <CheckCircle2 size={18} aria-hidden />}
              <div>
                <strong>
                  {discovered.suggestedName || displayName}
                  {' · '}
                  {discovered.installKind === 'http' ? discovered.resourceUrl : `${discovered.installKind.toUpperCase()} 沙箱代码包`}
                </strong>
                <p>{discovered.statusMessage}</p>
              </div>
            </div>
          )}

          {isEditing && (
            <label>
              服务地址或 <code>mcpServers</code> 配置（密钥已掩码保护，未改动 <code>******</code> 将自动保留原加密凭据）
              <textarea
                aria-label="连接器服务地址或配置"
                rows={rawInput.includes('\n') ? 6 : 2}
                value={rawInput}
                onChange={e => setRawInput(e.target.value)}
              />
            </label>
          )}

          <div className="jx-field-grid-2">
            <label>
              连接器名称 *
              <input
                aria-label="连接器名称"
                value={displayName}
                onChange={e => setDisplayName(e.target.value)}
                placeholder="例如：Notion"
              />
            </label>
            <label>
              所属类别 *
              <select
                aria-label="连接器所属类别"
                value={category}
                onChange={e => setCategory(e.target.value)}
              >
                {PLUGIN_CATEGORIES.map(cat => (
                  <option key={cat.id} value={cat.id}>{cat.label}</option>
                ))}
              </select>
            </label>
          </div>

          <div className="jx-field-grid-2">
            <label>
              连接器标识
              <input
                aria-label="连接器标识"
                value={connectorId}
                disabled={isEditing}
                onChange={e => setConnectorId(deriveSkillSlug(e.target.value))}
                placeholder="notion"
              />
            </label>
            <label>
              来源署名
              <input
                aria-label="连接器来源署名"
                value={publisher}
                onChange={e => setPublisher(e.target.value)}
                placeholder="DSH Market 或 企业自建"
              />
            </label>
          </div>

          <label>
            一句话简介
            <input
              aria-label="连接器简介"
              value={summary}
              onChange={e => setSummary(e.target.value)}
              placeholder="说明该连接器可访问的系统与主要能力"
            />
          </label>

          <div>
            <span className="jx-field-title" style={{ display: 'block', marginBottom: 6 }}>分类标签</span>
            <TagSelector tags={tags} onChange={setTags} />
          </div>

          {(discovered?.installKind ?? editingService?.installKind ?? 'http') === 'http' && (
            <div className="jx-deploy-box">
              <strong style={{ fontSize: 13 }}>成员访问与鉴权方式</strong>
              <div className="jx-plugin-auth-cards" role="radiogroup" aria-label="成员访问与鉴权方式">
                <button
                  type="button"
                  role="radio"
                  aria-checked={authMode === 'oauth_delegated'}
                  className="jx-plugin-auth-card"
                  onClick={() => setAuthMode('oauth_delegated')}
                >
                  <UserCheck size={17} aria-hidden />
                  <div>
                    <strong>员工个人账号登录（OAuth 2.1）</strong>
                    <small>
                      {discovered?.dynamicRegistrationSupported
                        ? '推荐 · 支持自动动态客户端注册，无需填写 Client ID，遵循每位员工自身权限边界'
                        : '每位员工在客户端点击连接时使用自己的账号登录授权'}
                    </small>
                  </div>
                </button>

                <button
                  type="button"
                  role="radio"
                  aria-checked={authMode === 'static_credential'}
                  className="jx-plugin-auth-card"
                  onClick={() => setAuthMode('static_credential')}
                >
                  <KeyRound size={17} aria-hidden />
                  <div>
                    <strong>企业统一共享密钥</strong>
                    <small>由管理员配置一把企业集成 Token（如 Internal Integration Secret），全员免登录直接调用</small>
                  </div>
                </button>

                <button
                  type="button"
                  role="radio"
                  aria-checked={authMode === 'none'}
                  className="jx-plugin-auth-card"
                  onClick={() => setAuthMode('none')}
                >
                  <Globe2 size={17} aria-hidden />
                  <div>
                    <strong>免鉴权或已在配置中内嵌密钥</strong>
                    <small>公开工具服务，或密钥已包含在 URL 查询串 / JSON 请求头中（后端自动剥离加密）</small>
                  </div>
                </button>
              </div>

              {authMode === 'static_credential' && (
                <div className="jx-field-grid-2" style={{ marginTop: 6 }}>
                  <label>
                    企业托管密钥（AES-256-GCM 加密入库，零明文回显）*
                    <input
                      aria-label="企业托管密钥"
                      type="password"
                      value={staticSecret}
                      onChange={e => setStaticSecret(e.target.value)}
                      placeholder={editingService?.hasSecret ? '已托管密钥，留空保持不变' : '粘贴 Bearer Token 或 API Key'}
                    />
                  </label>
                  <div className="jx-field-grid-2">
                    <label>
                      请求头名称
                      <input value={credentialHeader} onChange={e => setCredentialHeader(e.target.value)} placeholder="Authorization" />
                    </label>
                    <label>
                      前缀
                      <input value={credentialPrefix} onChange={e => setCredentialPrefix(e.target.value)} placeholder="Bearer " />
                    </label>
                  </div>
                </div>
              )}

              {authMode === 'oauth_delegated' && (
                <div className="jx-adv-panel" style={{ marginTop: 6 }}>
                  <button
                    type="button"
                    className="jx-adv-toggle"
                    aria-expanded={manualOAuthOpen}
                    onClick={() => setManualOAuthOpen(v => !v)}
                  >
                    <span className="jx-adv-toggle-main">
                      <ChevronRight size={14} className="jx-adv-chevron" aria-hidden />
                      {discovered?.manualClientIdRequired
                        ? '该服务未开放自动动态注册，请填写预注册的 OAuth Client ID'
                        : '手动指定预注册 OAuth Client ID（可选，留空由系统自动完成动态注册）'}
                    </span>
                  </button>
                  {manualOAuthOpen && (
                    <div className="jx-adv-body">
                      <div className="jx-field-grid-2">
                        <label>
                          OAuth Client ID
                          <input
                            aria-label="OAuth Client ID"
                            value={oauthClientId}
                            onChange={e => setOAuthClientId(e.target.value)}
                            placeholder="留空则调用上游 registration_endpoint 自动注册"
                          />
                        </label>
                        <label>
                          Client Secret（公开 PKCE 客户端留空）
                          <input
                            aria-label="OAuth Client Secret"
                            type="password"
                            value={oauthClientSecret}
                            onChange={e => setOAuthClientSecret(e.target.value)}
                            placeholder="机密客户端可填，自动加密保存"
                          />
                        </label>
                      </div>
                      <div className="jx-field-grid-2">
                        <label>
                          授权服务器 Issuer（留空自动发现）
                          <input value={oauthIssuer} onChange={e => setOAuthIssuer(e.target.value)} placeholder="https://mcp.notion.com" />
                        </label>
                        <label>
                          权限范围 Scopes（逗号分隔）
                          <input value={oauthScopes} onChange={e => setOAuthScopes(e.target.value)} placeholder="default" />
                        </label>
                      </div>
                      {discovered?.callbackUrl && (
                        <small style={{ color: 'var(--jx-muted)' }}>
                          平台标准 OAuth 回调地址：<code>{discovered.callbackUrl}</code>
                        </small>
                      )}
                    </div>
                  )}
                </div>
              )}
            </div>
          )}

          {((discovered?.installKind ?? editingService?.installKind) === 'npx' || (discovered?.installKind ?? editingService?.installKind) === 'uvx') && (
            <div className="jx-deploy-box">
              <label className="jx-tools" style={{ justifyContent: 'space-between' }}>
                <div>
                  <strong style={{ fontSize: 13 }}>开启常驻热备沙箱（极速响应模式）</strong>
                  <small style={{ display: 'block', color: 'var(--jx-muted)' }}>关闭则按需拉起无状态沙箱、空闲自动释放；开启则预热保持低延迟</small>
                </div>
                <input
                  type="checkbox"
                  checked={deploymentMode === 'warm'}
                  onChange={e => setDeploymentMode(e.target.checked ? 'warm' : 'on_demand')}
                />
              </label>
            </div>
          )}

          {isEditing && (
            <label>
              内网单 IP 白名单（访问私网地址时填精确单 IP，逗号分隔）
              <input
                aria-label="内网单 IP 白名单"
                value={allowedIps}
                onChange={e => setAllowedIps(e.target.value)}
                placeholder="公网 HTTPS 无需填写"
              />
            </label>
          )}

          {hasTenant && (
            <label className="jx-tools" style={{ fontSize: 13 }}>
              <input type="checkbox" checked={autoEnable} onChange={e => setAutoEnable(e.target.checked)} />
              立即在当前工作空间开通启用
            </label>
          )}

          {error && <p role="alert">{error}</p>}

          <div className="jx-form-actions">
            {!isEditing && (
              <Button type="button" variant="ghost" disabled={busy} icon={<ArrowLeft size={14} />} onClick={() => setStep('url')}>
                上一步
              </Button>
            )}
            <Button type="button" variant="outline" disabled={busy} onClick={close}>取消</Button>
            <Button
              type="button"
              variant="primary"
              disabled={busy || !displayName.trim()}
              onClick={() => void run(async () => {
                const payload: McpServiceInput = {
                  id: connectorId.trim() || undefined,
                  displayName: displayName.trim(),
                  summary: summary.trim() || displayName.trim(),
                  origin: publisher.trim() === 'DSH Market' ? 'official' : (editingService?.origin ?? 'enterprise'),
                  installKind: discovered?.installKind ?? editingService?.installKind,
                  deploymentMode: ((discovered?.installKind ?? editingService?.installKind) === 'npx' || (discovered?.installKind ?? editingService?.installKind) === 'uvx')
                    ? (deploymentMode === 'warm' ? 'warm' : 'on_demand')
                    : 'direct',
                  rawInput: rawInput.trim(),
                  authMode,
                  credentialHeader: authMode === 'static_credential' ? (credentialHeader.trim() || 'Authorization') : null,
                  credentialPrefix: authMode === 'static_credential' ? credentialPrefix : null,
                  secret: authMode === 'static_credential'
                    ? (staticSecret || null)
                    : (authMode === 'oauth_delegated' && oauthClientSecret ? oauthClientSecret : null),
                  oauthIssuer: authMode === 'oauth_delegated' && oauthIssuer.trim() ? oauthIssuer.trim() : null,
                  oauthClientId: authMode === 'oauth_delegated' && oauthClientId.trim() ? oauthClientId.trim() : null,
                  oauthTokenEndpointAuthMethod: authMode === 'oauth_delegated' && oauthClientId.trim()
                    ? (oauthClientSecret ? 'client_secret_post' : 'none')
                    : null,
                  oauthScopes: authMode === 'oauth_delegated' ? splitCsvList(oauthScopes) : undefined,
                  allowedInternalIps: splitCsvList(allowedIps),
                  category,
                  tags,
                  publisher: publisher.trim() || '企业自建',
                  syncToMarketplace: true,
                  autoEnableForTenant: hasTenant ? autoEnable : false,
                  expectedRevision: editingService?.revision ?? 0,
                }
                await required(api.saveMcpService)(payload, editingService?.id)
                onSaved()
                close()
              })}
            >
              {busy ? '正在上架…' : isEditing ? '保存连接器设置' : '立即上架'}
            </Button>
          </div>
        </div>
      )}
    </Modal>
  )
}

/* ── 3. 在线创建技能或 HTTP 接口插件弹窗 ── */

export function CreatePluginModal({
  api,
  hasTenant,
  initialMode = 'skill',
  editingApiService = null,
  close,
  onError,
  onSaved,
}: {
  api: Partial<OperationsApi>
  hasTenant: boolean
  initialMode?: 'skill' | 'api'
  editingApiService?: McpService | null
  close(): void
  onError(error: unknown): void
  onSaved(): void
}) {
  const { busy, error, run } = useAction(onError)
  const [mode, setMode] = useState<'skill' | 'api'>(editingApiService ? 'api' : initialMode)

  // 在线快写技能表单状态
  const [skillTitle, setSkillTitle] = useState('')
  const [skillWhen, setSkillWhen] = useState('')
  const [skillBody, setSkillBody] = useState('')
  const [skillCategory, setSkillCategory] = useState('manufacturing-ops')
  const [skillTags, setSkillTags] = useState<string[]>(['生产与工艺', '质量'])
  const [skillAutoEnable, setSkillAutoEnable] = useState(true)

  // HTTP 接口转连接器表单状态
  const [apiName, setApiName] = useState(editingApiService?.displayName ?? '')
  const [apiSummary, setApiSummary] = useState(editingApiService?.summary ?? '')
  const [apiCategory, setApiCategory] = useState('api-integration')
  const [apiTags, setApiTags] = useState<string[]>(['API', '系统集成'])
  const [baseUrl, setBaseUrl] = useState(editingApiService?.apiSpec?.baseUrl ?? editingApiService?.resourceUrl ?? '')
  const [authType, setAuthType] = useState<ApiMcpSpec['authType']>(editingApiService?.apiSpec?.authType ?? 'none')
  const [authHeaderName, setAuthHeaderName] = useState(editingApiService?.apiSpec?.authHeaderName ?? 'X-Api-Key')
  const [authQueryName, setAuthQueryName] = useState(editingApiService?.apiSpec?.authQueryName ?? 'api_key')
  const [apiSecret, setApiSecret] = useState('')
  const [allowedIps, setAllowedIps] = useState(editingApiService?.allowedInternalIps.join(', ') ?? '')
  const [tools, setTools] = useState<ApiMcpToolDefinition[]>(
    editingApiService?.apiSpec?.tools?.length
      ? editingApiService.apiSpec.tools
      : [{
        enabled: true,
        name: 'query_status',
        description: '查询业务单据或库存实时状态',
        method: 'GET',
        path: '/status',
        confirmRequired: false,
        parameters: [],
      }],
  )
  const [importTextOpen, setImportTextOpen] = useState(false)
  const [importText, setImportText] = useState('')
  const [testingToolName, setTestingToolName] = useState<string | null>(null)
  const [testArgsJson, setTestArgsJson] = useState('{}')
  const [testResult, setTestResult] = useState<ApiMcpTestCallResult | null>(null)
  const [apiAutoEnable, setApiAutoEnable] = useState(editingApiService?.tenantEnabled ?? true)

  async function applyOpenApiOrCurl(rawContent: string) {
    if (!rawContent.trim()) return
    await run(async () => {
      const parsed = await required(api.parseApiMcpDefinition)({ content: rawContent })
      if (parsed.suggestedName && !apiName.trim()) setApiName(parsed.suggestedName.slice(0, 50))
      if (parsed.suggestedBaseUrl) setBaseUrl(parsed.suggestedBaseUrl)
      if (parsed.suggestedAuthType && parsed.suggestedAuthType !== 'none') {
        setAuthType(parsed.suggestedAuthType)
        if (parsed.suggestedAuthHeaderName) setAuthHeaderName(parsed.suggestedAuthHeaderName)
        if (parsed.suggestedAuthQueryName) setAuthQueryName(parsed.suggestedAuthQueryName)
      }
      if (parsed.tools.length > 0) setTools(parsed.tools)
      setImportTextOpen(false)
      setImportText('')
    })
  }

  function updateTool(index: number, patch: Partial<ApiMcpToolDefinition>) {
    setTools(prev => prev.map((t, i) => i === index ? { ...t, ...patch } : t))
  }

  function buildApiSpec(): ApiMcpSpec {
    return {
      baseUrl: baseUrl.trim(),
      authType,
      authHeaderName: authType === 'api_key_header' ? authHeaderName.trim() : null,
      authQueryName: authType === 'api_key_query' ? authQueryName.trim() : null,
      tools,
    }
  }

  return (
    <Modal
      open
      title={editingApiService ? `编辑接口连接器 · ${editingApiService.displayName}` : '在线创建插件'}
      closeLabel="关闭"
      onClose={() => { if (!busy) close() }}
      className="jx-work-modal jx-work-modal-wide"
    >
      <div className="jx-work-form">
        {!editingApiService && (
          <div className="jx-plugin-mode-switch" role="tablist" aria-label="创建插件类型">
            <button
              type="button"
              role="tab"
              aria-selected={mode === 'skill'}
              onClick={() => setMode('skill')}
            >
              <Sparkles size={15} aria-hidden />
              <div>
                <strong>在线编写技能（Skill）</strong>
                <small>零代码填写触发时机与执行步骤，自动封装标准技能包</small>
              </div>
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={mode === 'api'}
              onClick={() => setMode('api')}
            >
              <Wrench size={15} aria-hidden />
              <div>
                <strong>HTTP 接口转连接器</strong>
                <small>导入 OpenAPI / curl，将业务 REST 接口零容器包装为连接器</small>
              </div>
            </button>
          </div>
        )}

        {mode === 'skill' ? (
          <>
            <div className="jx-tools" style={{ flexWrap: 'wrap', gap: 6 }}>
              <span style={{ fontSize: 12, color: 'var(--jx-muted)' }}>一键填入行业模板：</span>
              {Object.entries(SKILL_QUICK_TEMPLATES).map(([tplId, tpl]) => (
                <Button
                  key={tplId}
                  size="sm"
                  variant="outline"
                  type="button"
                  onClick={() => {
                    setSkillTitle(tpl.label)
                    setSkillWhen(tpl.trigger)
                    setSkillBody(tpl.body)
                  }}
                >
                  {tpl.label}
                </Button>
              ))}
            </div>

            <div className="jx-field-grid-2">
              <label>
                技能名称 *
                <input
                  aria-label="技能名称"
                  value={skillTitle}
                  onChange={e => setSkillTitle(e.target.value)}
                  placeholder="例如：首件检验公差判读规范"
                />
              </label>
              <label>
                所属类别 *
                <select
                  aria-label="技能所属类别"
                  value={skillCategory}
                  onChange={e => setSkillCategory(e.target.value)}
                >
                  {PLUGIN_CATEGORIES.map(cat => (
                    <option key={cat.id} value={cat.id}>{cat.label}</option>
                  ))}
                </select>
              </label>
            </div>

            <label>
              什么时候调用这项技能 *
              <input
                aria-label="什么时候调用这项技能"
                value={skillWhen}
                onChange={e => setSkillWhen(e.target.value)}
                placeholder="例如：当工程师上传首件测量记录或询问工艺参数是否超差时自动调用"
              />
            </label>

            <label>
              执行步骤与输出规则 *
              <textarea
                aria-label="执行步骤与输出规则"
                rows={6}
                value={skillBody}
                onChange={e => setSkillBody(e.target.value)}
                placeholder={'1. 提取记录中的关键尺寸与实测值。\n2. 对比公差上下限并标注合格或超差。\n3. 给出复检步骤与处理建议。'}
              />
            </label>

            <div>
              <span className="jx-field-title" style={{ display: 'block', marginBottom: 6 }}>分类标签</span>
              <TagSelector tags={skillTags} onChange={setSkillTags} />
            </div>

            {hasTenant && (
              <label className="jx-tools" style={{ fontSize: 13 }}>
                <input type="checkbox" checked={skillAutoEnable} onChange={e => setSkillAutoEnable(e.target.checked)} />
                创建后立即在当前工作空间启用
              </label>
            )}

            {error && <p role="alert">{error}</p>}

            <div className="jx-form-actions">
              <Button type="button" variant="outline" disabled={busy} onClick={close}>取消</Button>
              <Button
                type="button"
                variant="primary"
                disabled={busy || !skillTitle.trim() || !skillWhen.trim() || !skillBody.trim()}
                onClick={() => void run(async () => {
                  const built = synthesizeQuickSkillPackage({
                    displayName: skillTitle,
                    triggerDescription: skillWhen,
                    instructions: skillBody,
                  })
                  await required(api.importMarketplacePackage)({
                    id: built.slug,
                    displayName: skillTitle.trim(),
                    summary: built.summary,
                    originBadge: 'enterprise',
                    category: skillCategory,
                    tags: skillTags,
                    publisher: '企业自建',
                    autoEnableForTenant: hasTenant && skillAutoEnable,
                    files: built.files,
                  })
                  onSaved()
                  close()
                })}
              >
                {busy ? '正在生成并上架…' : '创建并上架技能'}
              </Button>
            </div>
          </>
        ) : (
          <>
            <div className="jx-deploy-box">
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 8 }}>
                <div>
                  <strong style={{ fontSize: 13 }}>快速导入 HTTP 接口定义</strong>
                  <small style={{ display: 'block', color: 'var(--jx-muted)' }}>支持上传 OpenAPI 3.0 / Swagger 2.0 JSON，或直接粘贴 curl 命令一键解析</small>
                </div>
                <div className="jx-tools">
                  <label className="jx-alert-link" style={{ cursor: 'pointer', display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                    <FileJson size={14} /> 上传 OpenAPI 文件
                    <input
                      type="file"
                      accept=".json,application/json"
                      style={{ display: 'none' }}
                      onChange={async e => {
                        const file = e.target.files?.[0]
                        if (file) await applyOpenApiOrCurl(await file.text())
                      }}
                    />
                  </label>
                  <Button size="sm" variant="outline" type="button" onClick={() => setImportTextOpen(v => !v)}>
                    粘贴 OpenAPI / curl
                  </Button>
                  <Button
                    size="sm"
                    variant="outline"
                    type="button"
                    icon={<Plus size={13} />}
                    onClick={() => setTools(prev => [
                      ...prev,
                      {
                        enabled: true,
                        name: `api_tool_${prev.length + 1}`,
                        description: '新建 HTTP 接口工具',
                        method: 'GET',
                        path: '/items',
                        confirmRequired: false,
                        parameters: [],
                      },
                    ])}
                  >
                    手动添加接口
                  </Button>
                </div>
              </div>

              {importTextOpen && (
                <div className="jx-work-form" style={{ marginTop: 6 }}>
                  <textarea
                    aria-label="粘贴 OpenAPI 或 curl 内容"
                    rows={4}
                    value={importText}
                    onChange={e => setImportText(e.target.value)}
                    placeholder="粘贴 openapi.json 全文，或粘贴一条 curl -X POST https://... 命令"
                  />
                  <div className="jx-tools">
                    <Button size="sm" variant="primary" type="button" disabled={busy || !importText.trim()} onClick={() => void applyOpenApiOrCurl(importText)}>
                      立即解析生成工具列表
                    </Button>
                  </div>
                </div>
              )}
            </div>

            <div className="jx-field-grid-2">
              <label>
                连接器名称 *
                <input
                  aria-label="接口连接器名称"
                  value={apiName}
                  onChange={e => setApiName(e.target.value)}
                  placeholder="例如：WMS 仓储库位查询服务"
                />
              </label>
              <label>
                基础地址 (Base URL) *
                <input
                  aria-label="基础地址"
                  value={baseUrl}
                  onChange={e => setBaseUrl(e.target.value)}
                  placeholder="https://wms-api.enterprise.internal/v1"
                />
              </label>
            </div>

            <div className="jx-field-grid-2">
              <label>
                所属类别 *
                <select aria-label="接口插件所属类别" value={apiCategory} onChange={e => setApiCategory(e.target.value)}>
                  {PLUGIN_CATEGORIES.map(cat => (
                    <option key={cat.id} value={cat.id}>{cat.label}</option>
                  ))}
                </select>
              </label>
              <label>
                下游 API 统一鉴权
                <select aria-label="下游 API 统一鉴权" value={authType} onChange={e => setAuthType(e.target.value as ApiMcpSpec['authType'])}>
                  <option value="none">免鉴权</option>
                  <option value="bearer">Bearer Token (Authorization)</option>
                  <option value="api_key_header">API Key 请求头</option>
                  <option value="api_key_query">API Key 查询参数</option>
                  <option value="basic">Basic Auth (用户名:口令)</option>
                </select>
              </label>
            </div>

            {authType !== 'none' && (
              <div className="jx-field-grid-2">
                <label>
                  鉴权密钥（加密入库，零明文回显）*
                  <input
                    aria-label="下游鉴权密钥"
                    type="password"
                    value={apiSecret}
                    onChange={e => setApiSecret(e.target.value)}
                    placeholder={editingApiService?.hasSecret ? '已托管密钥，留空保持不变' : '输入访问令牌或密钥'}
                  />
                </label>
                {authType === 'api_key_header' ? (
                  <label>请求头名称<input aria-label="API Key 请求头名称" value={authHeaderName} onChange={e => setAuthHeaderName(e.target.value)} placeholder="X-Api-Key" /></label>
                ) : authType === 'api_key_query' ? (
                  <label>查询参数名<input aria-label="API Key 查询参数名" value={authQueryName} onChange={e => setAuthQueryName(e.target.value)} placeholder="api_key" /></label>
                ) : (
                  <label>内网单 IP 白名单<input aria-label="API 内网单 IP 白名单" value={allowedIps} onChange={e => setAllowedIps(e.target.value)} placeholder="私网接口填精确单 IP" /></label>
                )}
              </div>
            )}

            {(authType === 'none' || authType === 'api_key_header' || authType === 'api_key_query') && (
              <div className="jx-field-grid-2">
                <label>
                  一句话简介
                  <input aria-label="API 服务描述" value={apiSummary} onChange={e => setApiSummary(e.target.value)} placeholder="说明该组 API 面向的业务系统与数据范围" />
                </label>
                <label>
                  内网单 IP 白名单（访问私网接口时填精确单 IP）
                  <input aria-label="API 内网单 IP 白名单" value={allowedIps} onChange={e => setAllowedIps(e.target.value)} placeholder="例如 10.20.30.15" />
                </label>
              </div>
            )}

            <div>
              <span className="jx-field-title" style={{ display: 'block', marginBottom: 6 }}>分类标签</span>
              <TagSelector tags={apiTags} onChange={setApiTags} />
            </div>

            <div className="jx-deploy-box">
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <strong style={{ fontSize: 13 }}>
                  工具映射清单（已启用 {tools.filter(t => t.enabled).length} / {tools.length} 个接口）
                </strong>
                <small style={{ color: 'var(--jx-muted)' }}>写操作默认开启人工确认保护</small>
              </div>
              <div style={{ display: 'grid', gap: 8, maxHeight: 220, overflowY: 'auto' }}>
                {tools.map((tool, idx) => (
                  <div className="jx-api-tool-card" key={idx}>
                    <div className="jx-api-tool-head">
                      <input
                        type="checkbox"
                        aria-label={`启用工具 ${tool.name}`}
                        checked={tool.enabled}
                        onChange={e => updateTool(idx, { enabled: e.target.checked })}
                      />
                      <select
                        aria-label={`请求方法 ${idx + 1}`}
                        value={tool.method}
                        onChange={e => {
                          const nextMethod = e.target.value as ApiMcpToolDefinition['method']
                          updateTool(idx, {
                            method: nextMethod,
                            confirmRequired: isWriteHttpMethod(nextMethod) ? true : tool.confirmRequired,
                          })
                        }}
                      >
                        <option value="GET">GET</option>
                        <option value="POST">POST</option>
                        <option value="PUT">PUT</option>
                        <option value="DELETE">DELETE</option>
                        <option value="PATCH">PATCH</option>
                      </select>
                      <input
                        aria-label={`接口路径 ${idx + 1}`}
                        value={tool.path}
                        onChange={e => updateTool(idx, { path: e.target.value })}
                        placeholder="/orders/{id}"
                      />
                      <input
                        aria-label={`工具名称 ${idx + 1}`}
                        value={tool.name}
                        onChange={e => updateTool(idx, { name: e.target.value })}
                        placeholder="英文工具名"
                      />
                      <label className="jx-tools" style={{ fontSize: 12 }}>
                        <input
                          type="checkbox"
                          checked={tool.confirmRequired}
                          onChange={e => updateTool(idx, { confirmRequired: e.target.checked })}
                        />
                        需人工确认
                      </label>
                      <div className="jx-tools">
                        {api.testApiMcpTool && (
                          <Button size="sm" variant="outline" type="button" icon={<Play size={12} />} onClick={() => {
                            setTestingToolName(tool.name)
                            setTestResult(null)
                          }}>试调</Button>
                        )}
                        {tools.length > 1 && (
                          <Button size="sm" variant="ghost" type="button" aria-label={`删除接口 ${tool.name}`} icon={<Trash2 size={13} />}
                            onClick={() => setTools(prev => prev.filter((_, i) => i !== idx))} />
                        )}
                      </div>
                    </div>
                    <input
                      aria-label={`工具说明 ${idx + 1}`}
                      value={tool.description}
                      onChange={e => updateTool(idx, { description: e.target.value })}
                      placeholder="给智能体识别的工具触发时机与作用说明"
                    />
                  </div>
                ))}
              </div>
            </div>

            {testingToolName && (
              <div className="jx-deploy-box" role="region" aria-label="接口在线试调">
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                  <strong style={{ fontSize: 13 }}>在线试调工具：<code>{testingToolName}</code></strong>
                  <Button size="sm" variant="ghost" type="button" onClick={() => setTestingToolName(null)}>收起</Button>
                </div>
                <label>
                  测试参数 JSON
                  <input aria-label="测试参数 JSON" value={testArgsJson} onChange={e => setTestArgsJson(e.target.value)} placeholder='例如 {"binCode": "BIN-01"}' />
                </label>
                <div className="jx-tools">
                  <Button size="sm" variant="primary" type="button" disabled={busy} onClick={() => void run(async () => {
                    const parsedArgs = JSON.parse(testArgsJson || '{}') as Record<string, unknown>
                    const res = await required(api.testApiMcpTool)({
                      toolName: testingToolName,
                      arguments: parsedArgs,
                      draftSpec: buildApiSpec(),
                      draftSecret: apiSecret || null,
                      allowedInternalIps: splitCsvList(allowedIps),
                    }, editingApiService?.id)
                    setTestResult(res)
                  })}>发送试调请求</Button>
                </div>
                {testResult && (
                  <div>
                    <Badge tone={testResult.isError ? 'red' : 'green'}>
                      HTTP {testResult.httpStatus} · {testResult.durationMs}ms
                    </Badge>
                    <pre className="jx-audit-json" style={{ marginTop: 6 }}>{testResult.outputText}</pre>
                  </div>
                )}
              </div>
            )}

            {hasTenant && !editingApiService && (
              <label className="jx-tools" style={{ fontSize: 13 }}>
                <input type="checkbox" checked={apiAutoEnable} onChange={e => setApiAutoEnable(e.target.checked)} />
                创建后立即在当前工作空间启用
              </label>
            )}

            {error && <p role="alert">{error}</p>}

            <div className="jx-form-actions">
              <Button type="button" variant="outline" disabled={busy} onClick={close}>取消</Button>
              <Button
                type="button"
                variant="primary"
                disabled={busy || !apiName.trim() || !baseUrl.trim()}
                onClick={() => void run(async () => {
                  await required(api.saveMcpService)({
                    id: editingApiService?.id,
                    displayName: apiName.trim(),
                    summary: apiSummary.trim() || apiName.trim(),
                    origin: editingApiService?.origin ?? 'enterprise',
                    installKind: 'api_to_mcp',
                    deploymentMode: 'direct',
                    apiSpec: buildApiSpec(),
                    secret: apiSecret || null,
                    allowedInternalIps: splitCsvList(allowedIps),
                    category: apiCategory,
                    tags: apiTags,
                    publisher: '企业自建',
                    syncToMarketplace: true,
                    autoEnableForTenant: hasTenant && apiAutoEnable,
                    expectedRevision: editingApiService?.revision ?? 0,
                  }, editingApiService?.id)
                  onSaved()
                  close()
                })}
              >
                {busy ? '正在生成…' : editingApiService ? '保存接口连接器' : '创建并上架连接器'}
              </Button>
            </div>
          </>
        )}
      </div>
    </Modal>
  )
}

/* ── 4. 添加市场弹窗（浏览 DSH Market 来源 + 从仓库添加） ── */

export function AddMarketplaceModal({
  api,
  hasTenant,
  sources,
  existingIds,
  close,
  onError,
  onSaved,
}: {
  api: Partial<OperationsApi>
  hasTenant: boolean
  sources: readonly MarketplaceSource[]
  existingIds: ReadonlySet<string>
  close(): void
  onError(error: unknown): void
  onSaved(): void
}) {
  const { busy, error, run } = useAction(onError)
  const [view, setView] = useState<'chooser' | 'dsh-market' | 'repo'>('chooser')
  const [marketSearch, setMarketSearch] = useState('')
  const [addingId, setAddingId] = useState<string | null>(null)
  const [addedLocalIds, setAddedLocalIds] = useState<string[]>([])

  // 仓库市场源表单
  const [repoId, setRepoId] = useState('')
  const [repoName, setRepoName] = useState('')
  const [repoUrl, setRepoUrl] = useState('')
  const [repoTrust, setRepoTrust] = useState('verified_enterprise')

  async function onboardCuratedItem(item: DshMarketCuratedItem) {
    setAddingId(item.id)
    try {
      await run(async () => {
        if (item.kind === 'connector' && item.serverUrl) {
          await required(api.saveMcpService)({
            id: item.id,
            displayName: item.displayName,
            summary: item.summary,
            origin: item.origin,
            rawInput: item.serverUrl,
            authMode: item.authMode ?? 'oauth_delegated',
            category: item.category,
            tags: [...item.tags],
            publisher: item.publisher,
            syncToMarketplace: true,
            autoEnableForTenant: hasTenant,
          })
        } else if (item.kind === 'skill' && item.skillPrompt) {
          const built = synthesizeQuickSkillPackage({
            displayName: item.displayName,
            triggerDescription: item.skillWhenToUse || item.summary,
            instructions: item.skillPrompt,
          })
          await required(api.importMarketplacePackage)({
            id: item.id,
            displayName: item.displayName,
            summary: item.summary,
            originBadge: item.origin,
            brandColor: item.brandColor,
            category: item.category,
            tags: [...item.tags],
            publisher: item.publisher,
            autoEnableForTenant: hasTenant,
            files: built.files,
          })
        }
        setAddedLocalIds(prev => [...prev, item.id])
        onSaved()
      })
    } finally {
      setAddingId(null)
    }
  }

  const q = marketSearch.trim().toLocaleLowerCase()
  const filteredCurated = DSH_MARKET_CURATED_CATALOG.filter(item =>
    !q || [item.displayName, item.summary, ...item.tags].some(t => t.toLocaleLowerCase().includes(q)),
  )

  return (
    <Modal
      open
      title={view === 'chooser' ? '添加市场' : view === 'dsh-market' ? '浏览 DSH Market 来源' : '从仓库添加插件市场'}
      closeLabel="关闭"
      onClose={() => { if (!busy) close() }}
      className={view === 'chooser' ? 'jx-work-modal' : 'jx-work-modal jx-work-modal-wide'}
    >
      {view === 'chooser' && (
        <div className="jx-work-form">
          <div className="jx-market-source-cards">
            <button
              type="button"
              className="jx-market-source-card"
              onClick={() => setView('dsh-market')}
            >
              <span className="jx-market-source-icon" aria-hidden><BookOpen size={20} /></span>
              <div className="jx-market-source-copy">
                <strong>浏览 DSH Market 来源</strong>
                <small>来自 DSH Market 及合作伙伴的精选插件市场</small>
              </div>
              <ChevronRight size={16} className="jx-market-source-arrow" aria-hidden />
            </button>

            <button
              type="button"
              className="jx-market-source-card"
              onClick={() => setView('repo')}
            >
              <span className="jx-market-source-icon" aria-hidden><GitFork size={20} /></span>
              <div className="jx-market-source-copy">
                <strong>从仓库添加</strong>
                <small>从 Git 仓库或企业制品源 URL 同步插件市场</small>
              </div>
              <ChevronRight size={16} className="jx-market-source-arrow" aria-hidden />
            </button>
          </div>

          <div className="jx-form-actions">
            <Button type="button" variant="outline" onClick={close}>取消</Button>
          </div>
        </div>
      )}

      {view === 'dsh-market' && (
        <div className="jx-work-form">
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 10 }}>
            <Button size="sm" variant="ghost" type="button" icon={<ArrowLeft size={14} />} onClick={() => setView('chooser')}>
              返回来源选择
            </Button>
            <input
              aria-label="搜索 DSH Market 精选插件"
              value={marketSearch}
              onChange={e => setMarketSearch(e.target.value)}
              placeholder="搜索 Notion、GitHub、Linear、工艺技能…"
              style={{ maxWidth: 280 }}
            />
          </div>

          <div className="jx-dsh-curated-list" role="list" aria-label="DSH Market 精选插件列表">
            {filteredCurated.map(item => {
              const isAdded = existingIds.has(item.id) || addedLocalIds.includes(item.id)
              const cat = getCategoryDef(item.category)
              return (
                <div key={item.id} className="jx-dsh-curated-item" role="listitem">
                  <span className="jx-plugin-brand-tile" style={{ background: item.brandColor }} aria-hidden>
                    {item.monogram}
                  </span>
                  <div className="jx-dsh-curated-body">
                    <div className="jx-plugin-row-title">
                      <strong>{item.displayName}</strong>
                      <ShieldCheck size={14} className="jx-verified-icon" aria-label="已认证" />
                      <Badge tone="neutral">{cat.label}</Badge>
                    </div>
                    <p>{item.summary}</p>
                    <div className="jx-plugin-row-meta">
                      <span>{item.kind === 'connector' ? '连接器' : '技能'} · 来自 {item.publisher}</span>
                      {item.tags.slice(0, 3).map(tag => (
                        <span key={tag} className="jx-plugin-mini-tag">{tag}</span>
                      ))}
                    </div>
                  </div>
                  <div className="jx-dsh-curated-action">
                    {isAdded ? (
                      <Badge tone="green">已上架</Badge>
                    ) : (
                      <Button
                        size="sm"
                        variant="primary"
                        type="button"
                        disabled={busy}
                        onClick={() => void onboardCuratedItem(item)}
                      >
                        {addingId === item.id ? '正在上架…' : '一键上架'}
                      </Button>
                    )}
                  </div>
                </div>
              )
            })}
          </div>

          {error && <p role="alert">{error}</p>}

          <div className="jx-form-actions">
            <Button type="button" variant="outline" onClick={close}>完成</Button>
          </div>
        </div>
      )}

      {view === 'repo' && (
        <div className="jx-work-form">
          <div>
            <Button size="sm" variant="ghost" type="button" icon={<ArrowLeft size={14} />} onClick={() => setView('chooser')}>
              返回来源选择
            </Button>
          </div>

          <div className="jx-deploy-box">
            <strong style={{ fontSize: 13 }}>登记新的 Git 仓库或制品市场源</strong>
            <div className="jx-field-grid-2">
              <label>
                市场源名称 *
                <input
                  aria-label="市场源名称"
                  value={repoName}
                  onChange={e => {
                    setRepoName(e.target.value)
                    if (!repoId) setRepoId(deriveSkillSlug(e.target.value))
                  }}
                  placeholder="例如：集团研发插件仓库"
                />
              </label>
              <label>
                市场源标识 *
                <input
                  aria-label="市场源标识"
                  value={repoId}
                  onChange={e => setRepoId(deriveSkillSlug(e.target.value))}
                  placeholder="corp-plugins-git"
                />
              </label>
            </div>
            <div className="jx-field-grid-2">
              <label>
                仓库或制品源 URL *
                <input
                  aria-label="仓库或制品源 URL"
                  value={repoUrl}
                  onChange={e => setRepoUrl(e.target.value)}
                  placeholder="https://git.enterprise.internal/ai/plugins.git"
                />
              </label>
              <label>
                默认信任级别
                <select aria-label="默认信任级别" value={repoTrust} onChange={e => setRepoTrust(e.target.value)}>
                  <option value="verified_enterprise">企业核验信任</option>
                  <option value="verified_official">DSH Market 签名信任</option>
                  <option value="sandbox_declarative">受控声明式沙箱</option>
                </select>
              </label>
            </div>
            <div className="jx-tools">
              <Button
                size="sm"
                variant="primary"
                type="button"
                disabled={busy || !repoName.trim() || !repoUrl.trim()}
                onClick={() => void run(async () => {
                  await required(api.saveMarketplaceSource)({
                    id: repoId || deriveSkillSlug(repoName),
                    displayName: repoName.trim(),
                    sourceType: repoUrl.startsWith('oci://') ? 'oci' : 'https',
                    location: repoUrl.trim(),
                    defaultTrustLevel: repoTrust,
                    enabled: true,
                    expectedRevision: 0,
                  })
                  setRepoId('')
                  setRepoName('')
                  setRepoUrl('')
                  onSaved()
                })}
              >
                {busy ? '正在添加…' : '添加仓库源'}
              </Button>
            </div>
          </div>

          {sources.length > 0 && (
            <div className="jx-deploy-box">
              <strong style={{ fontSize: 13 }}>当前已接入的市场来源（{sources.length}）</strong>
              <div style={{ display: 'grid', gap: 8 }}>
                {sources.map(src => (
                  <div key={src.id} className="jx-source-list-row">
                    <div>
                      <strong>{src.id === 'official' ? 'DSH Market 精选源' : src.displayName}</strong>
                      <small style={{ display: 'block', color: 'var(--jx-muted)' }}>
                        <code>{src.id}</code> · {src.location || '平台内置精选源'}
                      </small>
                    </div>
                    <div className="jx-tools">
                      <Badge tone={src.enabled ? 'green' : 'neutral'}>{src.enabled ? '已启用' : '已停用'}</Badge>
                      {api.saveMarketplaceSource && src.id !== 'official' && (
                        <Button
                          size="sm"
                          variant="outline"
                          type="button"
                          disabled={busy}
                          onClick={() => void run(async () => {
                            await required(api.saveMarketplaceSource)({
                              displayName: src.displayName,
                              sourceType: src.sourceType,
                              location: src.location,
                              defaultTrustLevel: src.defaultTrustLevel,
                              enabled: !src.enabled,
                              expectedRevision: src.revision,
                            }, src.id)
                            onSaved()
                          })}
                        >
                          {src.enabled ? '停用' : '启用'}
                        </Button>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {error && <p role="alert">{error}</p>}

          <div className="jx-form-actions">
            <Button type="button" variant="outline" onClick={close}>关闭</Button>
          </div>
        </div>
      )}
    </Modal>
  )
}

/* ── 5. 插件详情与统一设置弹窗（分类标签、空间范围、底层连接器与工具核准、下架移除） ── */

export function PluginSettingsModal({
  api,
  tenant,
  pkg,
  linkedService,
  organizations,
  roles,
  close,
  onError,
  onSaved,
  onEditConnector,
}: {
  api: Partial<OperationsApi>
  tenant?: string
  pkg: MarketplacePackage
  linkedService?: McpService | null
  organizations: readonly Organization[]
  roles: readonly Role[]
  close(): void
  onError(error: unknown): void
  onSaved(): void
  onEditConnector(service: McpService): void
}) {
  const { busy, error, run } = useAction(onError)
  const [displayName, setDisplayName] = useState(pkg.displayName)
  const [summary, setSummary] = useState(pkg.summary)
  const [category, setCategory] = useState(() => resolveEffectiveCategory(pkg).id)
  const [tags, setTags] = useState<string[]>(() => [...resolveEffectiveTags(pkg)])
  const [publisher, setPublisher] = useState(resolvePublisherLabel(pkg))
  const [status, setStatus] = useState(pkg.status)

  // 工作区范围策略状态
  const [enabled, setEnabled] = useState(pkg.isBuiltin || Boolean(pkg.tenantPolicy?.enabled ?? linkedService?.tenantEnabled))
  const [deliveryMode, setDeliveryMode] = useState(pkg.tenantPolicy?.deliveryMode ?? 'catalog_optional')
  const [scopeMode, setScopeMode] = useState(pkg.tenantPolicy?.scopeMode ?? 'all_members')
  const [orgIds, setOrgIds] = useState<string[]>(pkg.tenantPolicy?.allowedOrgIds ? [...pkg.tenantPolicy.allowedOrgIds] : [])
  const [includeSubOrgs, setIncludeSubOrgs] = useState(pkg.tenantPolicy?.includeSubOrgs ?? true)
  const [roleIds, setRoleIds] = useState<string[]>(pkg.tenantPolicy?.allowedRoleIds ? [...pkg.tenantPolicy.allowedRoleIds] : [])

  // 高级工具探测与核准状态
  const [toolsPanelOpen, setToolsPanelOpen] = useState(Boolean(linkedService?.reviewNeeded))
  const [probeResult, setProbeResult] = useState<McpProbeResult | null>(null)
  const [toolPolicies, setToolPolicies] = useState<McpToolPolicy[]>(
    linkedService?.tools ? [...linkedService.tools] : [],
  )
  const [allowedDomains, setAllowedDomains] = useState(linkedService?.mcpAppsPolicy.allowedDomains.join(', ') ?? '')
  const [confirmDelete, setConfirmDelete] = useState(false)

  const isStandaloneVirtualPkg = pkg.id.startsWith('mcp-only:')

  return (
    <Modal
      open
      title={`插件设置 · ${pkg.displayName}`}
      closeLabel="关闭"
      onClose={() => { if (!busy) close() }}
      className="jx-work-modal jx-work-modal-wide"
    >
      <div className="jx-work-form">
        <div className="jx-plugin-settings-hero">
          <span className="jx-plugin-brand-tile" style={{ background: pkg.brandColor || '#175CD3' }} aria-hidden>
            {Array.from(pkg.displayName.trim())[0]?.toUpperCase() || 'P'}
          </span>
          <div style={{ flex: 1, minWidth: 0 }}>
            <div className="jx-plugin-row-title">
              <strong>{pkg.displayName}</strong>
              {pkg.verified && <ShieldCheck size={15} className="jx-verified-icon" aria-label="已验证" />}
              <Badge tone="blue">{getCategoryDef(category).label}</Badge>
              {pkg.isBuiltin && <Badge tone="amber">系统内置</Badge>}
            </div>
            <small style={{ color: 'var(--jx-muted)', display: 'block', marginTop: 2 }}>
              标识 <code>{linkedService?.id ?? pkg.id}</code> · 版本 <code>v{pkg.latestVersion}</code> · 来自 {resolvePublisherLabel(pkg)}
            </small>
          </div>
          {linkedService && !pkg.isBuiltin && (
            <Button size="sm" variant="outline" type="button" icon={<Link2 size={13} />} onClick={() => onEditConnector(linkedService)}>
              修改连接地址或凭据
            </Button>
          )}
        </div>

        {/* 区块一：当前工作空间启用与组织/角色可见范围 */}
        {tenant && !pkg.isBuiltin && (
          <div className="jx-deploy-box">
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 8 }}>
              <div>
                <strong style={{ fontSize: 13 }}>当前工作空间启用与分发范围</strong>
                <small style={{ display: 'block', color: 'var(--jx-muted)' }}>控制本空间成员能否在客户端看到并使用该插件</small>
              </div>
              <label className="jx-tools" style={{ fontSize: 13, fontWeight: 600 }}>
                <input type="checkbox" checked={enabled} onChange={e => setEnabled(e.target.checked)} />
                在当前空间启用
              </label>
            </div>

            {enabled && !isStandaloneVirtualPkg && (
              <>
                <div className="jx-field-grid-2">
                  <label>
                    客户端下发模式
                    <select aria-label="客户端下发模式" value={deliveryMode} onChange={e => setDeliveryMode(e.target.value as 'catalog_optional' | 'mandatory_push')}>
                      <option value="catalog_optional">目录可选（成员按需启用）</option>
                      <option value="mandatory_push">默认强制下发（自动出现在成员侧栏）</option>
                    </select>
                  </label>
                  <label>
                    可用成员范围
                    <select aria-label="可用成员范围" value={scopeMode} onChange={e => setScopeMode(e.target.value as 'all_members' | 'scoped')}>
                      <option value="all_members">本空间全员可用</option>
                      <option value="scoped">仅限指定部门或角色可用</option>
                    </select>
                  </label>
                </div>

                {scopeMode === 'scoped' && (
                  <div className="jx-deploy-box" style={{ background: 'var(--jx-surface)' }}>
                    <label className="jx-tools" style={{ fontSize: 12.5 }}>
                      <input type="checkbox" checked={includeSubOrgs} onChange={e => setIncludeSubOrgs(e.target.checked)} />
                      包含所选部门的全部下级子部门
                    </label>
                    <div className="jx-field-grid-2">
                      <div>
                        <strong style={{ fontSize: 12.5 }}>允许的组织部门（已选 {orgIds.length}）</strong>
                        <CheckList
                          label="允许的组织部门"
                          items={organizations.map(o => ({ id: o.id, name: `${o.name} (${o.code})` }))}
                          values={orgIds}
                          change={setOrgIds}
                        />
                      </div>
                      <div>
                        <strong style={{ fontSize: 12.5 }}>允许的角色（已选 {roleIds.length}）</strong>
                        <CheckList
                          label="允许的角色"
                          items={roles.map(r => ({ id: r.id, name: `${r.name} (${r.code})` }))}
                          values={roleIds}
                          change={setRoleIds}
                        />
                      </div>
                    </div>
                  </div>
                )}
              </>
            )}

            <div className="jx-tools">
              <Button
                size="sm"
                variant="primary"
                type="button"
                disabled={busy}
                onClick={() => void run(async () => {
                  if (isStandaloneVirtualPkg && linkedService) {
                    await required(api.setMcpTenantEnabled)(linkedService.id, tenant, {
                      enabled,
                      expectedRevision: linkedService.tenantRevision,
                    })
                  } else {
                    if (scopeMode === 'scoped' && enabled && orgIds.length === 0 && roleIds.length === 0) {
                      throw new FormValidationError('选择指定范围时，请至少勾选一个部门或角色。')
                    }
                    await required(api.saveTenantPluginPolicy)(tenant, pkg.id, {
                      enabled,
                      deliveryMode,
                      scopeMode,
                      allowedOrgIds: orgIds,
                      includeSubOrgs,
                      allowedRoleIds: roleIds,
                      expectedRevision: pkg.tenantPolicy?.revision ?? 0,
                    })
                  }
                  onSaved()
                  close()
                })}
              >
                保存空间开通范围
              </Button>
            </div>
          </div>
        )}

        {/* 区块二：分类、标签与目录元信息 */}
        {!pkg.isBuiltin && !isStandaloneVirtualPkg && (
          <div className="jx-deploy-box">
            <strong style={{ fontSize: 13 }}>类别、标签与目录信息</strong>
            <div className="jx-field-grid-2">
              <label>
                显示名称
                <input aria-label="显示名称" value={displayName} onChange={e => setDisplayName(e.target.value)} />
              </label>
              <label>
                所属类别
                <select aria-label="所属类别" value={category} onChange={e => setCategory(e.target.value)}>
                  {PLUGIN_CATEGORIES.map(cat => (
                    <option key={cat.id} value={cat.id}>{cat.label}</option>
                  ))}
                </select>
              </label>
            </div>
            <div className="jx-field-grid-2">
              <label>
                来源署名
                <input aria-label="来源署名" value={publisher} onChange={e => setPublisher(e.target.value)} />
              </label>
              <label>
                目录状态
                <select aria-label="目录状态" value={status} onChange={e => setStatus(e.target.value as MarketplacePackage['status'])}>
                  <option value="listed">正常上架展示</option>
                  <option value="unlisted">从目录隐藏</option>
                </select>
              </label>
            </div>
            <label>
              一句话简介
              <input aria-label="一句话简介" value={summary} onChange={e => setSummary(e.target.value)} />
            </label>
            <div>
              <span className="jx-field-title" style={{ display: 'block', marginBottom: 6 }}>分类标签</span>
              <TagSelector tags={tags} onChange={setTags} />
            </div>
            <div className="jx-tools">
              <Button
                size="sm"
                variant="outline"
                type="button"
                disabled={busy || !displayName.trim()}
                onClick={() => void run(async () => {
                  await required(api.updateMarketplacePackage)(pkg.id, {
                    displayName: displayName.trim(),
                    summary: summary.trim(),
                    category,
                    tags,
                    publisher: publisher.trim() || '企业自建',
                    status,
                    expectedRevision: pkg.revision,
                  })
                  onSaved()
                  close()
                })}
              >
                保存分类与基础信息
              </Button>
            </div>
          </div>
        )}

        {/* 区块三：底层连接器高级工具探测与安全策略 */}
        {linkedService && (
          <div className="jx-adv-panel">
            <button
              type="button"
              className="jx-adv-toggle"
              aria-expanded={toolsPanelOpen}
              onClick={() => setToolsPanelOpen(v => !v)}
            >
              <span className="jx-adv-toggle-main">
                <ChevronRight size={15} className="jx-adv-chevron" aria-hidden />
                高级工具清单与安全策略（已记录 {toolPolicies.length} 个工具）
                {linkedService.reviewNeeded && <Badge tone="amber">Schema 变更待核准</Badge>}
              </span>
              <span className="jx-adv-toggle-meta">
                {linkedService.authMode === 'oauth_delegated' ? 'OAuth 2.1 个人授权' : linkedService.authMode === 'static_credential' ? '企业统一密钥' : '直连/沙箱'}
              </span>
            </button>
            {toolsPanelOpen && (
              <div className="jx-adv-body">
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 8 }}>
                  <small style={{ color: 'var(--jx-muted)' }}>
                    服务地址：<code>{linkedService.resourceUrl}</code>
                    {linkedService.oauth?.clientId && <> · Client ID: <code>{linkedService.oauth.clientId}</code></>}
                  </small>
                  {api.probeMcpService && (
                    <Button
                      size="sm"
                      variant="outline"
                      type="button"
                      disabled={busy}
                      icon={<RefreshCw size={13} />}
                      onClick={() => void run(async () => {
                        const res = await required(api.probeMcpService)(linkedService.id)
                        setProbeResult(res)
                        setToolPolicies([...res.tools])
                      })}
                    >
                      在线探测工具列表
                    </Button>
                  )}
                </div>

                {toolPolicies.length > 0 && (
                  <div style={{ display: 'grid', gap: 6, maxHeight: 200, overflowY: 'auto' }}>
                    {toolPolicies.map((tool, idx) => (
                      <div key={tool.name} className="jx-source-list-row">
                        <div>
                          <code>{tool.name}</code>
                          {tool.description && <small style={{ display: 'block', color: 'var(--jx-muted)' }}>{tool.description}</small>}
                        </div>
                        <div className="jx-tools" style={{ fontSize: 12 }}>
                          <label className="jx-tools">
                            <input
                              type="checkbox"
                              checked={tool.modelEnabled}
                              onChange={e => setToolPolicies(prev => prev.map((t, i) => i === idx ? { ...t, modelEnabled: e.target.checked } : t))}
                            />
                            允许调用
                          </label>
                          <label className="jx-tools">
                            <input
                              type="checkbox"
                              checked={tool.confirmRequired}
                              onChange={e => setToolPolicies(prev => prev.map((t, i) => i === idx ? { ...t, confirmRequired: e.target.checked } : t))}
                            />
                            需人工确认
                          </label>
                        </div>
                      </div>
                    ))}
                  </div>
                )}

                <label>
                  内嵌视图 CSP 外部资源域名白名单（逗号分隔，仅含 ui:// 视图插件需配置）
                  <input
                    aria-label="CSP 外部资源域名白名单"
                    value={allowedDomains}
                    onChange={e => setAllowedDomains(e.target.value)}
                    placeholder="https://cdn.enterprise.internal"
                  />
                </label>

                {api.saveMcpPolicy && (probeResult?.snapshotId || linkedService.approvedSnapshotId) && (
                  <div className="jx-tools">
                    <Button
                      size="sm"
                      variant="primary"
                      type="button"
                      disabled={busy}
                      onClick={() => void run(async () => {
                        await required(api.saveMcpPolicy)(linkedService.id, {
                          snapshotId: probeResult?.snapshotId ?? linkedService.approvedSnapshotId,
                          tools: toolPolicies,
                          mcpAppsPolicy: {
                            allowedDomains: splitCsvList(allowedDomains),
                            allowedFrameDomains: linkedService.mcpAppsPolicy.allowedFrameDomains,
                            allowedBaseUriDomains: linkedService.mcpAppsPolicy.allowedBaseUriDomains,
                          },
                          expectedRevision: linkedService.revision,
                        })
                        onSaved()
                        close()
                      })}
                    >
                      核准并锁定工具安全策略
                    </Button>
                  </div>
                )}
              </div>
            )}
          </div>
        )}

        {/* 区块四：移除插件 */}
        {!pkg.isBuiltin && (api.deleteMarketplacePackage || (linkedService && api.deleteMcpService)) && (
          <div className="jx-plugin-danger-bar">
            <div>
              <strong>从企业目录移除</strong>
              <small>移除后成员将无法新装该插件，关联连接器的托管密钥与沙箱也将同步清理。</small>
            </div>
            {!confirmDelete ? (
              <Button size="sm" variant="outline" type="button" icon={<Trash2 size={13} />} onClick={() => setConfirmDelete(true)}>
                下架并移除
              </Button>
            ) : (
              <div className="jx-tools">
                <Button size="sm" variant="ghost" type="button" onClick={() => setConfirmDelete(false)}>取消</Button>
                <Button
                  size="sm"
                  variant="primary"
                  type="button"
                  disabled={busy}
                  onClick={() => void run(async () => {
                    if (!isStandaloneVirtualPkg && api.deleteMarketplacePackage) {
                      await api.deleteMarketplacePackage(pkg.id)
                    } else if (linkedService && api.deleteMcpService) {
                      await api.deleteMcpService(linkedService.id)
                    }
                    onSaved()
                    close()
                  })}
                >
                  确认永久移除
                </Button>
              </div>
            )}
          </div>
        )}

        {error && <p role="alert">{error}</p>}

        <div className="jx-form-actions">
          <Button type="button" variant="outline" disabled={busy} onClick={close}>关闭</Button>
        </div>
      </div>
    </Modal>
  )
}

/* ── 6. 成员提交插件审核与安全报告查看弹窗 ── */

export function SubmissionReviewModal({
  api,
  submissionId,
  displayName,
  approve,
  close,
  onError,
  onSaved,
}: {
  api: Partial<OperationsApi>
  submissionId: string
  displayName: string
  approve: boolean
  close(): void
  onError(error: unknown): void
  onSaved(): void
}) {
  const { busy, error, run } = useAction(onError)
  const [note, setNote] = useState('')

  return (
    <Modal
      open
      title={(approve ? '批准上架 · ' : '驳回提交 · ') + displayName}
      closeLabel="关闭"
      onClose={() => { if (!busy) close() }}
      className="jx-work-modal"
    >
      <div className="jx-work-form">
        <p style={{ margin: 0, fontSize: 13, color: 'var(--jx-muted)' }}>
          {approve
            ? '批准后，该插件将自动签名上架并立即可供目标空间成员选用。'
            : '驳回后，提交人将在通知中心收到审核意见以便修改后重新提交。'}
        </p>
        <label>
          审核意见
          <input
            aria-label="审核意见"
            value={note}
            onChange={e => setNote(e.target.value)}
            placeholder={approve ? '安全核验通过，准予上架' : '请移除外部未授权域名后重新提交'}
          />
        </label>
        {error && <p role="alert">{error}</p>}
        <div className="jx-form-actions">
          <Button type="button" variant="outline" disabled={busy} onClick={close}>取消</Button>
          <Button
            type="button"
            variant="primary"
            disabled={busy}
            onClick={() => void run(async () => {
              await required(api.reviewMarketplaceSubmission)(submissionId, approve, note.trim() || undefined)
              onSaved()
              close()
            })}
          >
            {busy ? '正在提交…' : approve ? '确认批准上架' : '确认驳回'}
          </Button>
        </div>
      </div>
    </Modal>
  )
}
