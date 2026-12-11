import type { MarketplaceImportFile, MarketplaceKind } from '../operations-types'

export interface NormalizedPackageDraft {
  slug: string
  displayName: string
  summary: string
  version: string
  primaryKind: MarketplaceKind
  files: MarketplaceImportFile[]
  notes: string[]
}

export const SKILL_QUICK_TEMPLATES: Record<'sop' | 'report' | 'troubleshoot', { label: string; trigger: string; body: string }> = {
  sop: {
    label: 'SOP 规程核对',
    trigger: '当用户上传工序实测记录、巡检表或要求对照企业 SOP 核验参数合规性时调用',
    body: [
      '1. 读取用户提供的实测记录或关联工单数据，识别工序编号与关键控制项。',
      '2. 逐项比对标准公差上下限，清晰标出正常项、临界预警项与超标项。',
      '3. 输出结构化整改建议；涉及锁批、停机或正式写入业务系统前，必须先等待人工确认。',
    ].join('\n'),
  },
  report: {
    label: '数据报表透视',
    trigger: '当用户要求汇总生产日报、班次良率报表或分析多维业务表格波动时调用',
    body: [
      '1. 自动校验表格时间范围、统计口径与缺失值，说明清洗规则。',
      '2. 按部门、产线或品类输出核心指标汇总表与环比变化趋势。',
      '3. 提炼波动最显著的前 3 项关键发现，并附原始数据出处。',
    ].join('\n'),
  },
  troubleshoot: {
    label: '故障排查指引',
    trigger: '当用户询问设备报警代码、异常停机原因或现场应急处置步骤时调用',
    body: [
      '1. 根据报警代码或故障现象检索历史案例与随包维修手册。',
      '2. 按「安全断电/防护确认 → 快速点检项 → 根因定位 → 恢复验证」顺序给出分步指引。',
      '3. 严禁跳过安全联锁检查步骤，高风险拆装操作须提示持证工程师复核。',
    ].join('\n'),
  },
}

const SLUG_RE = /^[a-z][a-z0-9-]{1,39}$/

function fnv1aHex(input: string): string {
  let hash = 0x811c9dc5
  for (let i = 0; i < input.length; i++) {
    hash ^= input.charCodeAt(i)
    hash = Math.imul(hash, 0x01000193)
  }
  return (hash >>> 0).toString(16).padStart(8, '0').slice(0, 6)
}

/**
 * 从任意中英文名称生成符合后端校验契约的 kebab-case 技能标识（2~40 字符）。
 */
export function deriveSkillSlug(rawName: string, fallbackPrefix = 'skill'): string {
  const trimmed = rawName.trim()
  if (!trimmed) return `${fallbackPrefix}-custom`

  const ascii = trimmed
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')

  let candidate = ascii
  if (!candidate || candidate.length < 2) {
    candidate = `${fallbackPrefix}-${fnv1aHex(trimmed)}`
  } else if (/^[0-9]/.test(candidate)) {
    candidate = `${fallbackPrefix}-${candidate}`
  }

  if (candidate === 'admin') candidate = 'skill-admin'
  if (candidate.length > 40) candidate = candidate.slice(0, 40).replace(/-+$/g, '')
  return SLUG_RE.test(candidate) ? candidate : `${fallbackPrefix}-${fnv1aHex(trimmed)}`
}

export function cleanTextContent(raw: string): string {
  return raw.replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n')
}

function isIgnoredArchivePath(filePath: string): boolean {
  const norm = filePath.replace(/\\/g, '/').replace(/^\/+/, '')
  if (!norm || norm.endsWith('/')) return true
  const parts = norm.split('/')
  return parts.some(p =>
    p === '__MACOSX' ||
    p === '.git' ||
    p === 'node_modules' ||
    p === '.DS_Store' ||
    p === 'Thumbs.db' ||
    p.startsWith('._'),
  )
}

async function inflateRawBytes(compressed: Uint8Array): Promise<Uint8Array> {
  if (typeof DecompressionStream === 'undefined') {
    throw new Error('当前浏览器环境不支持原生 ZIP 解压，请直接拖入解压后的文件夹或 Markdown 文件。')
  }
  const ds = new DecompressionStream('deflate-raw')
  const writer = ds.writable.getWriter()
  void writer.write(new Uint8Array(compressed))
  void writer.close()

  const reader = ds.readable.getReader()
  const chunks: Uint8Array[] = []
  let total = 0
  while (true) {
    const { done, value } = await reader.read()
    if (done) break
    chunks.push(value)
    total += value.byteLength
    if (total > 4 * 1024 * 1024) {
      throw new Error('解压后的单个文件体积超过 4MB 安全上限。')
    }
  }
  const merged = new Uint8Array(total)
  let offset = 0
  for (const chunk of chunks) {
    merged.set(chunk, offset)
    offset += chunk.byteLength
  }
  return merged
}

/**
 * 使用浏览器原生 DataView + DecompressionStream('deflate-raw') 解压 .zip 包内的文本文件，零第三方依赖。
 */
export async function extractZipEntries(buffer: ArrayBuffer): Promise<MarketplaceImportFile[]> {
  const bytes = new Uint8Array(buffer)
  const view = new DataView(buffer)

  // 从尾部逆向查找 End of Central Directory (0x06054b50)
  let eocdOffset = -1
  const minSearch = Math.max(0, bytes.length - 65557)
  for (let i = bytes.length - 22; i >= minSearch; i--) {
    if (view.getUint32(i, true) === 0x06054b50) {
      eocdOffset = i
      break
    }
  }
  if (eocdOffset < 0) {
    throw new Error('无法识别的 .zip 压缩包格式。')
  }

  const totalEntries = view.getUint16(eocdOffset + 10, true)
  const cdOffset = view.getUint32(eocdOffset + 16, true)
  const decoder = new TextDecoder('utf-8', { fatal: false })

  const extracted: MarketplaceImportFile[] = []
  let ptr = cdOffset

  for (let idx = 0; idx < totalEntries && ptr + 46 <= bytes.length; idx++) {
    if (view.getUint32(ptr, true) !== 0x02014b50) break

    const compressionMethod = view.getUint16(ptr + 10, true)
    const compressedSize = view.getUint32(ptr + 20, true)
    const uncompressedSize = view.getUint32(ptr + 24, true)
    const fileNameLen = view.getUint16(ptr + 28, true)
    const extraLen = view.getUint16(ptr + 30, true)
    const commentLen = view.getUint16(ptr + 32, true)
    const externalAttrs = view.getUint32(ptr + 38, true)
    const localHeaderOffset = view.getUint32(ptr + 42, true)

    const rawNameBytes = bytes.subarray(ptr + 46, ptr + 46 + fileNameLen)
    const entryPath = decoder.decode(rawNameBytes).replace(/\\/g, '/')
    ptr += 46 + fileNameLen + extraLen + commentLen

    // Unix symlink mode: (externalAttrs >>> 16) & 0o170000 === 0o120000
    const unixType = (externalAttrs >>> 16) & 0o170000
    if (unixType === 0o120000) {
      extracted.push({ path: entryPath, content: '', isSymlink: true })
      continue
    }

    if (isIgnoredArchivePath(entryPath)) continue
    if (uncompressedSize > 2 * 1024 * 1024) continue
    if (localHeaderOffset + 30 > bytes.length || view.getUint32(localHeaderOffset, true) !== 0x04034b50) {
      continue
    }

    const localNameLen = view.getUint16(localHeaderOffset + 26, true)
    const localExtraLen = view.getUint16(localHeaderOffset + 28, true)
    const dataStart = localHeaderOffset + 30 + localNameLen + localExtraLen
    const rawSlice = bytes.subarray(dataStart, dataStart + compressedSize)

    let rawContentBytes: Uint8Array
    if (compressionMethod === 0) {
      rawContentBytes = rawSlice
    } else if (compressionMethod === 8) {
      rawContentBytes = await inflateRawBytes(rawSlice)
    } else {
      throw new Error(`压缩包内文件 ${entryPath} 使用了不支持的压缩算法 (${compressionMethod})。`)
    }

    // 跳过含空字节的二进制文件（如图片缩略图）
    if (rawContentBytes.includes(0)) continue

    extracted.push({
      path: entryPath,
      content: cleanTextContent(decoder.decode(rawContentBytes)),
    })
  }

  if (extracted.length === 0) {
    throw new Error('压缩包内未找到可识别的技能 Markdown 或清单文本文件。')
  }
  return extracted
}

function parseYamlFrontmatter(markdown: string): {
  meta: Record<string, string>
  body: string
  hasFrontmatter: boolean
} {
  const cleaned = cleanTextContent(markdown)
  if (!cleaned.startsWith('---\n')) {
    return { meta: {}, body: cleaned, hasFrontmatter: false }
  }
  const closingIdx = cleaned.indexOf('\n---', 4)
  if (closingIdx < 0) {
    return { meta: {}, body: cleaned, hasFrontmatter: false }
  }
  const yamlBlock = cleaned.slice(4, closingIdx)
  const rest = cleaned.slice(closingIdx + 4).replace(/^\n+/, '')
  const meta: Record<string, string> = {}
  for (const line of yamlBlock.split('\n')) {
    const colon = line.indexOf(':')
    if (colon <= 0) continue
    const key = line.slice(0, colon).trim()
    const val = line.slice(colon + 1).trim().replace(/^['"]|['"]$/g, '')
    if (key && val) meta[key] = val
  }
  return { meta, body: rest, hasFrontmatter: true }
}

function extractHeadingAndFirstParagraph(markdownBody: string): { heading: string | null; paragraph: string | null } {
  let heading: string | null = null
  let paragraph: string | null = null
  for (const rawLine of markdownBody.split('\n')) {
    const line = rawLine.trim()
    if (!line) continue
    if (line.startsWith('#')) {
      if (!heading) heading = line.replace(/^#+\s*/, '').trim()
      continue
    }
    if (!paragraph) {
      paragraph = line.replace(/^[-*0-9.)\s]+/, '').trim().slice(0, 140)
    }
    if (heading && paragraph) break
  }
  return { heading, paragraph }
}

function yamlSafeSingleLine(text: string): string {
  const compact = text.replace(/\s+/g, ' ').trim()
  if (/[:#[\]{}&*!|>'"%@`]/.test(compact)) {
    return `"${compact.replace(/\\/g, '\\\\').replace(/"/g, '\\"')}"`
  }
  return compact
}

function stripRedundantTopFolder(files: MarketplaceImportFile[]): { files: MarketplaceImportFile[]; stripped: boolean } {
  if (files.length === 0) return { files, stripped: false }
  const firstSegments = new Set<string>()
  for (const f of files) {
    const segs = f.path.split('/')
    if (segs.length < 2) return { files, stripped: false }
    firstSegments.add(segs[0]!)
  }
  if (firstSegments.size !== 1) return { files, stripped: false }
  const top = Array.from(firstSegments)[0]!
  const standardRoots = new Set(['.qian-plugin', '.claude-plugin', 'skills', 'ui', 'references', 'scripts'])
  if (standardRoots.has(top)) return { files, stripped: false }

  return {
    stripped: true,
    files: files.map(f => ({ ...f, path: f.path.slice(top.length + 1) })),
  }
}

/**
 * 智能纠偏任意拖入的文件集合（裸 .md、套了多层文件夹的 .zip、标准社区技能目录），
 * 自动补齐缺失的 YAML Frontmatter、标准 skills/<slug>/SKILL.md 路径与 .qian-plugin/plugin.json。
 */
export function normalizeUploadedSkillFiles(
  rawFiles: MarketplaceImportFile[],
  fallbackFileName?: string,
): NormalizedPackageDraft {
  const notes: string[] = []
  let files: MarketplaceImportFile[] = []

  for (const f of rawFiles) {
    const normPath = f.path.replace(/\\/g, '/').replace(/^(\.\/|\/)+/, '').trim()
    if (f.isSymlink) {
      files.push({ path: normPath || 'symlink', content: '', isSymlink: true })
      continue
    }
    if (isIgnoredArchivePath(normPath)) continue
    files.push({ path: normPath, content: cleanTextContent(f.content) })
  }

  if (files.length === 0) {
    throw new Error('未检测到有效的插件或技能文本文件。')
  }

  const strippedResult = stripRedundantTopFolder(files)
  if (strippedResult.stripped) {
    files = strippedResult.files
    notes.push('已自动剥离压缩包外层冗余文件夹')
  }

  const hasStandardSkillPath = files.some(f => /^skills\/[a-z0-9-]+\/SKILL\.md$/.test(f.path))
  const hasMcpJson = files.some(f => f.path === '.mcp.json' || f.path === 'mcp.json' || f.path === 'mcp_config.json')
  const hasManifest = files.some(f =>
    f.path === '.qian-plugin/plugin.json' || f.path === '.claude-plugin/plugin.json' || f.path === 'plugin.json',
  )

  // 场景 A：用户只拖入了一个裸 Markdown（如「设备点检规范.md」或顶层「SKILL.md」）加若干参考资料
  if (!hasStandardSkillPath && !hasMcpJson) {
    const rootSkillIdx = files.findIndex(f =>
      f.path.toLowerCase() === 'skill.md' || f.path.toLowerCase().endsWith('.md'),
    )
    if (rootSkillIdx >= 0) {
      const targetMd = files[rootSkillIdx]!
      const rawBaseName = (fallbackFileName ?? targetMd.path.split('/').pop() ?? 'custom-skill')
        .replace(/\.(zip|md|markdown)$/i, '')
      const parsed = parseYamlFrontmatter(targetMd.content)
      const { heading, paragraph } = extractHeadingAndFirstParagraph(parsed.body)

      const displayName =
        parsed.meta.title ||
        heading ||
        (rawBaseName.toLowerCase() !== 'skill' ? rawBaseName : '') ||
        parsed.meta.name ||
        '自定义业务技能'
      const slug = SLUG_RE.test(parsed.meta.name ?? '')
        ? parsed.meta.name!
        : deriveSkillSlug(parsed.meta.name || displayName)
      const summary =
        parsed.meta.description ||
        paragraph ||
        `执行「${displayName}」标准业务规程与辅助分析`

      const normalizedSkillMd = [
        '---',
        `name: ${slug}`,
        `description: ${yamlSafeSingleLine(summary)}`,
        '---',
        '',
        parsed.body.trim() || `# ${displayName}\n\n请按照「${displayName}」要求执行任务。`,
        '',
      ].join('\n')

      const rebuilt: MarketplaceImportFile[] = [
        {
          path: '.qian-plugin/plugin.json',
          content: JSON.stringify(
            { id: slug, name: displayName, version: '1.0.0', description: summary },
            null,
            2,
          ),
        },
        {
          path: `skills/${slug}/SKILL.md`,
          content: normalizedSkillMd,
        },
      ]

      files.forEach((other, idx) => {
        if (idx === rootSkillIdx) return
        if (other.path === '.qian-plugin/plugin.json' || other.path === 'plugin.json') return
        const subPath = other.path.startsWith('references/') || other.path.startsWith('scripts/')
          ? `skills/${slug}/${other.path}`
          : `skills/${slug}/references/${other.path.split('/').pop()}`
        rebuilt.push({ ...other, path: subPath })
      })

      if (!parsed.hasFrontmatter) {
        notes.push('已自动提取标题与摘要并补齐 SKILL.md 元数据头')
      }
      notes.push(`已自动规范化目录为 skills/${slug}/SKILL.md`)

      return {
        slug,
        displayName,
        summary,
        version: '1.0.0',
        primaryKind: 'skill',
        files: rebuilt,
        notes,
      }
    }
  }

  // 场景 B：已经是标准目录包（skills/<slug>/SKILL.md 或 .mcp.json 或 plugin.json）
  let detectedSlug = ''
  let detectedName = ''
  let detectedSummary = ''
  let detectedVersion = '1.0.0'
  let primaryKind: MarketplaceKind = hasMcpJson ? 'connector' : 'skill'

  const manifestFile = files.find(f =>
    f.path === '.qian-plugin/plugin.json' || f.path === '.claude-plugin/plugin.json' || f.path === 'plugin.json',
  )
  if (manifestFile) {
    try {
      const m = JSON.parse(manifestFile.content) as Record<string, unknown>
      const rawId = typeof m.id === 'string' ? m.id : (typeof m.name === 'string' ? m.name : '')
      if (rawId) detectedSlug = SLUG_RE.test(rawId.trim()) ? rawId.trim() : deriveSkillSlug(rawId)
      const rawDisplay = typeof m.displayName === 'string'
        ? m.displayName
        : (typeof m.title === 'string' ? m.title : (typeof m.name === 'string' ? m.name : ''))
      if (rawDisplay) detectedName = rawDisplay.trim()
      if (typeof m.description === 'string') detectedSummary = m.description.trim()
      if (typeof m.version === 'string' && m.version.trim()) detectedVersion = m.version.trim()
      if (Array.isArray(m.pages) && m.pages.length > 0) primaryKind = 'app'
      if (Array.isArray(m.uiPages) && m.uiPages.length > 0) primaryKind = 'app'
    } catch {
      // 清单语法问题交由后端扫描门禁精确提示
    }
  }

  const skillEntryIdx = files.findIndex(f => /^skills\/([a-z0-9-]+)\/SKILL\.md$/.test(f.path))
  if (skillEntryIdx >= 0) {
    const skillFile = files[skillEntryIdx]!
    const folderSlug = skillFile.path.split('/')[1]!
    const parsed = parseYamlFrontmatter(skillFile.content)
    const { heading, paragraph } = extractHeadingAndFirstParagraph(parsed.body)

    if (!detectedSlug) detectedSlug = folderSlug
    if (!detectedName) detectedName = heading || parsed.meta.name || folderSlug
    if (!detectedSummary) detectedSummary = parsed.meta.description || paragraph || `提供 ${detectedName} 技能指引`

    if (!parsed.hasFrontmatter || !parsed.meta.name || !parsed.meta.description) {
      files[skillEntryIdx] = {
        ...skillFile,
        content: [
          '---',
          `name: ${folderSlug}`,
          `description: ${yamlSafeSingleLine(detectedSummary)}`,
          '---',
          '',
          parsed.body.trim(),
          '',
        ].join('\n'),
      }
      notes.push(`已自动补齐 ${skillFile.path} 缺失的 Frontmatter 字段`)
    }
  }

  const finalSlug = detectedSlug || deriveSkillSlug(fallbackFileName?.replace(/\.(zip|plugin|skill)$/i, '') || 'custom-plugin')
  const finalName = detectedName || finalSlug
  const finalSummary = detectedSummary || `${finalName} 企业扩展包`

  if (!hasManifest) {
    files = [
      {
        path: '.qian-plugin/plugin.json',
        content: JSON.stringify(
          { id: finalSlug, name: finalName, version: detectedVersion, description: finalSummary },
          null,
          2,
        ),
      },
      ...files,
    ]
    notes.push('已自动生成标准 .qian-plugin/plugin.json 清单')
  }

  return {
    slug: finalSlug,
    displayName: finalName,
    summary: finalSummary,
    version: detectedVersion,
    primaryKind,
    files,
    notes,
  }
}

/**
 * 将「三格白话快写」输入自动合成为 100% 符合五道安全门禁契约的标准技能包文件列表。
 */
export function synthesizeQuickSkillPackage(input: {
  displayName: string
  slug?: string
  triggerDescription: string
  instructions: string
  version?: string
  attachments?: MarketplaceImportFile[]
}): NormalizedPackageDraft {
  const displayName = input.displayName.trim() || '未命名业务技能'
  const slug = input.slug && SLUG_RE.test(input.slug.trim())
    ? input.slug.trim()
    : deriveSkillSlug(input.slug || displayName)
  const summary = input.triggerDescription.trim() || `当用户需要执行「${displayName}」相关任务时调用`
  const version = input.version?.trim() || '1.0.0'
  const body = cleanTextContent(input.instructions).trim() || `请遵循「${displayName}」标准步骤执行并输出结论。`

  const skillMarkdown = [
    '---',
    `name: ${slug}`,
    `description: ${yamlSafeSingleLine(summary)}`,
    '---',
    '',
    `# ${displayName}`,
    '',
    body,
    '',
  ].join('\n')

  const files: MarketplaceImportFile[] = [
    {
      path: '.qian-plugin/plugin.json',
      content: JSON.stringify(
        { id: slug, name: displayName, version, description: summary },
        null,
        2,
      ),
    },
    {
      path: `skills/${slug}/SKILL.md`,
      content: skillMarkdown,
    },
  ]

  for (const att of input.attachments ?? []) {
    const safeFileName = (att.path.split('/').pop() ?? 'reference.md')
      .replace(/[^A-Za-z0-9._\u4e00-\u9fa5-]/g, '_')
    files.push({
      path: `skills/${slug}/references/${safeFileName}`,
      content: cleanTextContent(att.content),
    })
  }

  return {
    slug,
    displayName,
    summary,
    version,
    primaryKind: 'skill',
    files,
    notes: [],
  }
}
