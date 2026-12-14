import type { MarketplaceKind, MarketplaceOrigin } from '@jx/console-workbench'

export interface PluginCategoryDef {
  id: string
  label: string
  icon: string
  description: string
  defaultTags: readonly string[]
}

export interface TaxonomyBrowseItem {
  id: string
  label: string
  icon: string
  filterType: 'category' | 'tag'
  target: string
}

export interface TaxonomyBrowseGroup {
  id: 'topic' | 'department' | 'industry'
  title: string
  items: readonly TaxonomyBrowseItem[]
}

export interface DshMarketCuratedItem {
  id: string
  displayName: string
  kind: MarketplaceKind
  publisher: string
  origin: MarketplaceOrigin
  brandColor: string
  monogram: string
  category: string
  tags: readonly string[]
  summary: string
  /** 连接器服务地址（HTTP Streamable MCP） */
  serverUrl?: string
  /** 推荐鉴权方式 */
  authMode?: 'oauth_delegated' | 'static_credential' | 'none'
  /** 预置技能说明正文（当 kind === 'skill' 时用于一键生成） */
  skillPrompt?: string
  skillWhenToUse?: string
}

/**
 * 插件中心主分类定义（用于按分类分区展示与插件归类）。
 */
export const PLUGIN_CATEGORIES: readonly PluginCategoryDef[] = [
  {
    id: 'notes-memory',
    label: '笔记与记忆',
    icon: 'FileText',
    description: '连接团队知识库、会议纪要、项目空间与长期记忆上下文',
    defaultTags: ['笔记与记忆', '知识库', '文件和文档'],
  },
  {
    id: 'docs-files',
    label: '文件和文档',
    icon: 'FolderOpen',
    description: '检索、草拟与核对企业技术规范、工艺文档及共享云盘资料',
    defaultTags: ['文件和文档', '参考文档', '知识协同'],
  },
  {
    id: 'code-dev',
    label: '代码与研发',
    icon: 'Code2',
    description: '代码仓库检索、拉取请求评审、依赖分析与持续集成流水线',
    defaultTags: ['代码', '拉取请求', '工程'],
  },
  {
    id: 'workorders-tasks',
    label: '工单和任务',
    icon: 'ListChecks',
    description: '研发任务流转、缺陷追踪、现场异常工单与跨部门待办协同',
    defaultTags: ['工单和任务', '项目协同', '运营'],
  },
  {
    id: 'manufacturing-ops',
    label: '生产与制造',
    icon: 'Factory',
    description: '车间设备台账、MES/WMS 现场执行、工艺参数核对与质量巡检',
    defaultTags: ['制造业', '生产与工艺', '质量'],
  },
  {
    id: 'data-database',
    label: '数据库与数据',
    icon: 'Database',
    description: '结构化数据查询、报表指标分析、仓储库存与主数据检索',
    defaultTags: ['数据库', '数据', '报表分析'],
  },
  {
    id: 'automation-workflow',
    label: '自动化与工作流',
    icon: 'Workflow',
    description: '跨系统审批确认、定时巡检编排、事件触发与智能体协同动作',
    defaultTags: ['自动化与工作流', 'AI 模型与智能体', '效率'],
  },
  {
    id: 'design-media',
    label: '设计与媒体',
    icon: 'Palette',
    description: '界面设计稿解析、组件规范映射、图表生成与多媒体素材处理',
    defaultTags: ['设计与媒体', '设计', '产品'],
  },
  {
    id: 'messaging-collab',
    label: '邮件和消息',
    icon: 'Mail',
    description: '企业通知推送、群组播报、邮件摘要与客户沟通归档',
    defaultTags: ['邮件和消息', '客户支持', '沟通协同'],
  },
  {
    id: 'cloud-infra',
    label: '服务器与云',
    icon: 'Cloud',
    description: '集群监控、日志和错误排查、容器制品与云基础设施运维',
    defaultTags: ['服务器与云', '日志和错误', 'IT 与安全'],
  },
  {
    id: 'api-integration',
    label: 'API 与系统集成',
    icon: 'Braces',
    description: '把内部 HTTP 接口、ERP/CRM/OA 服务包装为受控智能体连接器',
    defaultTags: ['API', '系统集成', '工程'],
  },
] as const

const CATEGORY_MAP = new Map<string, PluginCategoryDef>(
  PLUGIN_CATEGORIES.map(cat => [cat.id, cat]),
)

export function getCategoryDef(categoryId?: string | null): PluginCategoryDef {
  if (categoryId && CATEGORY_MAP.has(categoryId)) {
    return CATEGORY_MAP.get(categoryId)!
  }
  return PLUGIN_CATEGORIES[1]! // 默认「文件和文档」
}

/**
 * 多维「类别与标签」全景浏览面板（对应主题 / 部门 / 行业三维分类检索）。
 */
export const TAXONOMY_BROWSE_GROUPS: readonly TaxonomyBrowseGroup[] = [
  {
    id: 'topic',
    title: '主题',
    items: [
      { id: 't-notes', label: '笔记与记忆', icon: 'FileText', filterType: 'category', target: 'notes-memory' },
      { id: 't-docs', label: '文件和文档', icon: 'FolderOpen', filterType: 'category', target: 'docs-files' },
      { id: 't-code', label: '代码', icon: 'Code2', filterType: 'category', target: 'code-dev' },
      { id: 't-pr', label: '拉取请求', icon: 'GitPullRequest', filterType: 'tag', target: '拉取请求' },
      { id: 't-tasks', label: '工单和任务', icon: 'ListChecks', filterType: 'category', target: 'workorders-tasks' },
      { id: 't-db', label: '数据库', icon: 'Database', filterType: 'category', target: 'data-database' },
      { id: 't-mail', label: '邮件和消息', icon: 'Mail', filterType: 'category', target: 'messaging-collab' },
      { id: 't-auto', label: '自动化与工作流', icon: 'Workflow', filterType: 'category', target: 'automation-workflow' },
      { id: 't-ai', label: 'AI 模型与智能体', icon: 'Bot', filterType: 'tag', target: 'AI 模型与智能体' },
      { id: 't-design', label: '设计与媒体', icon: 'Palette', filterType: 'category', target: 'design-media' },
      { id: 't-cloud', label: '服务器与云', icon: 'Cloud', filterType: 'category', target: 'cloud-infra' },
      { id: 't-api', label: 'API', icon: 'Braces', filterType: 'category', target: 'api-integration' },
      { id: 't-logs', label: '日志和错误', icon: 'FileWarning', filterType: 'tag', target: '日志和错误' },
      { id: 't-deps', label: '依赖项与软件包', icon: 'Package', filterType: 'tag', target: '依赖项与软件包' },
      { id: 't-ref', label: '参考文档', icon: 'BookOpen', filterType: 'tag', target: '参考文档' },
      { id: 't-fin-topic', label: '财务与报表', icon: 'BarChart3', filterType: 'tag', target: '报表分析' },
    ],
  },
  {
    id: 'department',
    title: '部门',
    items: [
      { id: 'd-eng', label: '工程', icon: 'Wrench', filterType: 'tag', target: '工程' },
      { id: 'd-mfg', label: '生产与工艺', icon: 'Factory', filterType: 'tag', target: '生产与工艺' },
      { id: 'd-qa', label: '质量', icon: 'ShieldCheck', filterType: 'tag', target: '质量' },
      { id: 'd-pm', label: '产品', icon: 'Layers', filterType: 'tag', target: '产品' },
      { id: 'd-design', label: '设计', icon: 'Palette', filterType: 'tag', target: '设计' },
      { id: 'd-data', label: '数据', icon: 'BarChart3', filterType: 'tag', target: '数据' },
      { id: 'd-supply', label: '供应链', icon: 'Truck', filterType: 'tag', target: '供应链' },
      { id: 'd-ops', label: '运营', icon: 'Activity', filterType: 'tag', target: '运营' },
      { id: 'd-fin', label: '财务', icon: 'Landmark', filterType: 'tag', target: '财务' },
      { id: 'd-legal', label: '法务', icon: 'Scale', filterType: 'tag', target: '法务' },
      { id: 'd-support', label: '客户支持', icon: 'Headphones', filterType: 'tag', target: '客户支持' },
      { id: 'd-it', label: 'IT 与安全', icon: 'Lock', filterType: 'tag', target: 'IT 与安全' },
    ],
  },
  {
    id: 'industry',
    title: '行业',
    items: [
      { id: 'i-mfg', label: '制造业', icon: 'Factory', filterType: 'category', target: 'manufacturing-ops' },
      { id: 'i-saas', label: '软件与 SaaS', icon: 'Laptop', filterType: 'tag', target: '软件与 SaaS' },
      { id: 'i-energy', label: '能源', icon: 'Zap', filterType: 'tag', target: '能源' },
      { id: 'i-logistics', label: '运输与物流', icon: 'Truck', filterType: 'tag', target: '运输与物流' },
      { id: 'i-research', label: '研究与学术', icon: 'GraduationCap', filterType: 'tag', target: '研究与学术' },
      { id: 'i-fin', label: '金融服务', icon: 'Landmark', filterType: 'tag', target: '金融服务' },
      { id: 'i-health', label: '医疗健康与生命科学', icon: 'HeartPulse', filterType: 'tag', target: '医疗健康与生命科学' },
      { id: 'i-biz', label: '商业与管理', icon: 'Building2', filterType: 'tag', target: '商业与管理' },
    ],
  },
] as const

/**
 * DSH Market 精选插件目录：支持管理员在「添加 -> 添加市场 -> 浏览 DSH Market 来源」中一键上架到企业目录。
 */
export const DSH_MARKET_CURATED_CATALOG: readonly DshMarketCuratedItem[] = [
  {
    id: 'notion',
    displayName: 'Notion',
    kind: 'connector',
    publisher: 'DSH Market',
    origin: 'official',
    brandColor: '#191919',
    monogram: 'N',
    category: 'notes-memory',
    tags: ['笔记与记忆', '文件和文档', '产品', '软件与 SaaS'],
    summary: '连接 Notion 工作空间，实时检索知识库文档、数据库条目并起草项目纪要',
    serverUrl: 'https://mcp.notion.com/mcp',
    authMode: 'oauth_delegated',
  },
  {
    id: 'github',
    displayName: 'GitHub',
    kind: 'connector',
    publisher: 'DSH Market',
    origin: 'official',
    brandColor: '#24292F',
    monogram: 'GH',
    category: 'code-dev',
    tags: ['代码', '拉取请求', '工程', '依赖项与软件包'],
    summary: '检索代码仓库、审查拉取请求（PR）、管理研发议题与流水线状态',
    serverUrl: 'https://api.githubcopilot.com/mcp/',
    authMode: 'oauth_delegated',
  },
  {
    id: 'linear',
    displayName: 'Linear',
    kind: 'connector',
    publisher: 'DSH Market',
    origin: 'official',
    brandColor: '#5E6AD2',
    monogram: 'LN',
    category: 'workorders-tasks',
    tags: ['工单和任务', '产品', '工程', '软件与 SaaS'],
    summary: '同步研发任务看板、迭代周期与项目路线图，自动创建和跟进问题单',
    serverUrl: 'https://mcp.linear.app/mcp',
    authMode: 'oauth_delegated',
  },
  {
    id: 'figma',
    displayName: 'Figma',
    kind: 'connector',
    publisher: 'DSH Market',
    origin: 'official',
    brandColor: '#F24E1E',
    monogram: 'FG',
    category: 'design-media',
    tags: ['设计与媒体', '设计', '产品'],
    summary: '读取界面设计画板、组件变体与样式令牌，辅助前端精准还原设计规范',
    serverUrl: 'https://mcp.figma.com/mcp',
    authMode: 'oauth_delegated',
  },
  {
    id: 'dsh-sop-audit-skill',
    displayName: '标准工艺与 SOP 审查技能',
    kind: 'skill',
    publisher: 'DSH Market',
    origin: 'official',
    brandColor: '#175CD3',
    monogram: 'SOP',
    category: 'manufacturing-ops',
    tags: ['生产与工艺', '质量', '制造业', '参考文档'],
    summary: '按工序卡逐项比对温度、扭矩与公差上下限，输出偏差分级与整改建议',
    skillWhenToUse: '当工程师上传现场工艺记录、首件检验单或询问 SOP 合规性时自动调用',
    skillPrompt:
      '1. 提取记录中的工序编号、实测参数值与基准公差。\n2. 逐项核对是否超出控制限，标注「合格 / 预警 / 超差」。\n3. 对超差项给出标准复检步骤与建议责任岗位。',
  },
  {
    id: 'dsh-meeting-brief-skill',
    displayName: '项目例会准备与决议纪要',
    kind: 'skill',
    publisher: 'DSH Market',
    origin: 'official',
    brandColor: '#0E7490',
    monogram: 'MB',
    category: 'notes-memory',
    tags: ['笔记与记忆', '商业与管理', '产品', '运营'],
    summary: '汇总上周未闭环事项、阻塞风险与待决策议题，一键生成结构化会前简报与会后纪要',
    skillWhenToUse: '当成员准备周例会、跨部门评审会或整理会议录音摘要时调用',
    skillPrompt:
      '1. 按「核心议题 / 上期行动项进展 / 当前阻塞风险 / 本次待拍板决策」四段输出会前简报。\n2. 会后整理每项决议的负责人、截止日期与交付物验收口径。',
  },
] as const

/**
 * 常用快捷标签建议池。
 */
export const SUGGESTED_PLUGIN_TAGS: readonly string[] = [
  '笔记与记忆',
  '文件和文档',
  '代码',
  '拉取请求',
  '工单和任务',
  '数据库',
  '自动化与工作流',
  'AI 模型与智能体',
  '设计与媒体',
  'API',
  '工程',
  '生产与工艺',
  '质量',
  '产品',
  '数据',
  '供应链',
  'IT 与安全',
  '制造业',
  '软件与 SaaS',
] as const

/**
 * 存量预置包与常见连接器的智能分类与标签兜底表（避免历史入库条目因默认列值全部堆在「文件和文档」）。
 */
const KNOWN_PACKAGE_TAXONOMY: Readonly<Record<string, { category: string; tags: readonly string[] }>> = {
  notion: { category: 'notes-memory', tags: ['笔记与记忆', '文件和文档', '产品'] },
  'notion-workspace-suite': { category: 'notes-memory', tags: ['笔记与记忆', '文件和文档', '知识库'] },
  github: { category: 'code-dev', tags: ['代码', '拉取请求', '工程'] },
  linear: { category: 'workorders-tasks', tags: ['工单和任务', '工程', '产品'] },
  figma: { category: 'design-media', tags: ['设计与媒体', '设计', '产品'] },
  'dev-tasks': { category: 'code-dev', tags: ['代码', '工单和任务', '工程'] },
  'enterprise-workbench': { category: 'manufacturing-ops', tags: ['制造业', '生产与工艺', '运营'] },
  'table-analytics': { category: 'data-database', tags: ['数据库', '数据', '报表分析'] },
  'doc-processing': { category: 'docs-files', tags: ['文件和文档', '参考文档', '质量'] },
  'model-services-builtin': { category: 'automation-workflow', tags: ['AI 模型与智能体', 'IT 与安全'] },
  'pending-confirmations': { category: 'workorders-tasks', tags: ['工单和任务', '自动化与工作流', '运营'] },
}

export function resolveEffectiveCategory(pkg: {
  id: string
  connectorId?: string | null
  displayName: string
  summary?: string
  category?: string | null
}): PluginCategoryDef {
  const rawId = pkg.id.replace(/^mcp-only:/, '').toLocaleLowerCase()
  const known = KNOWN_PACKAGE_TAXONOMY[rawId] ?? (pkg.connectorId ? KNOWN_PACKAGE_TAXONOMY[pkg.connectorId.toLocaleLowerCase()] : undefined)
  if (pkg.category && pkg.category !== 'docs-files' && CATEGORY_MAP.has(pkg.category)) {
    return CATEGORY_MAP.get(pkg.category)!
  }
  if (known && CATEGORY_MAP.has(known.category)) {
    return CATEGORY_MAP.get(known.category)!
  }
  if (pkg.category && CATEGORY_MAP.has(pkg.category) && rawId.includes('doc')) {
    return CATEGORY_MAP.get(pkg.category)!
  }
  const text = `${rawId} ${pkg.displayName} ${pkg.summary ?? ''}`.toLocaleLowerCase()
  if (/notion|笔记|纪要|记忆|wiki/.test(text)) return getCategoryDef('notes-memory')
  if (/git|代码|研发|开发|pr|pull/.test(text)) return getCategoryDef('code-dev')
  if (/mes|wms|车间|产线|设备|工艺|制造|sop|扭矩|夹具|质检/.test(text)) return getCategoryDef('manufacturing-ops')
  if (/工单|任务|待办|确认|linear|jira/.test(text)) return getCategoryDef('workorders-tasks')
  if (/表|数据|sql|database|指标|bi/.test(text)) return getCategoryDef('data-database')
  if (/figma|设计|画板|媒体/.test(text)) return getCategoryDef('design-media')
  if (/邮件|消息|通知|企微|钉钉/.test(text)) return getCategoryDef('messaging-collab')
  if (/云|集群|k3s|k8s|服务器|日志/.test(text)) return getCategoryDef('cloud-infra')
  if (/api|http|接口/.test(text)) return getCategoryDef('api-integration')
  return getCategoryDef(pkg.category)
}

export function resolveEffectiveTags(pkg: {
  id: string
  connectorId?: string | null
  displayName: string
  summary?: string
  category?: string | null
  tags?: readonly string[] | null
}): readonly string[] {
  if (pkg.tags && pkg.tags.length > 0) return pkg.tags
  const rawId = pkg.id.replace(/^mcp-only:/, '').toLocaleLowerCase()
  const known = KNOWN_PACKAGE_TAXONOMY[rawId] ?? (pkg.connectorId ? KNOWN_PACKAGE_TAXONOMY[pkg.connectorId.toLocaleLowerCase()] : undefined)
  if (known) return known.tags
  return resolveEffectiveCategory(pkg).defaultTags.slice(0, 2)
}

/**
 * 将后端返回的来源信息统一格式化为「来自 DSH Market / 企业自建 / 匠心内置」展示文案。
 */
export function resolvePublisherLabel(pkg: {
  publisher?: string | null
  isBuiltin?: boolean
  originBadge?: MarketplaceOrigin
}): string {
  const raw = pkg.publisher?.trim()
  if (raw) {
    if (/anthropic|claude/i.test(raw)) return 'DSH Market'
    if (raw === '官方精选' || raw === '官方') return 'DSH Market'
    return raw
  }
  if (pkg.isBuiltin) return '匠心内置'
  if (pkg.originBadge === 'official') return 'DSH Market'
  if (pkg.originBadge === 'community') return 'DSH Market 社区'
  return '企业自建'
}
