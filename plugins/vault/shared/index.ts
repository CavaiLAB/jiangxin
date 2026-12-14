export type VaultEnvironment = 'production' | 'staging' | 'development' | 'shared'
export type VaultCategory = 'model-provider' | 'mcp-connector' | 'env-config' | 'login-credential'

export interface VaultEntry {
  key: string
  value: string | null
  maskedValue: string
  isSecret: boolean
  comment?: string | null
}
export interface VaultEntryInput {
  key: string
  value?: string | null
  isSecret: boolean
  comment?: string | null
  keepExisting?: boolean
}
export interface VaultUpstreamRef {
  id: string
  label: string
  provider: string
  baseUrl: string
}
export interface VaultItem {
  id: string
  name: string
  category: VaultCategory
  environment: VaultEnvironment
  folderPath: string
  description: string
  targetUrl?: string | null
  providerPreset?: string | null
  tags: string[]
  referenceUri: string
  currentVersion: number
  revision: number
  createdAt: string
  updatedAt: string
  updatedBy: string
  lastRotatedAt?: string | null
  secretCount: number
  configCount: number
  entries: VaultEntry[]
  referencedBy: VaultUpstreamRef[]
}
export interface VaultOverview {
  items: VaultItem[]
  summary: {
    total: number
    byCategory: Record<string, number>
    byEnvironment: Record<string, number>
    linkedUpstreams: number
  }
}
export interface VaultItemInput {
  id: string
  name: string
  category: VaultCategory
  environment: VaultEnvironment
  entries: VaultEntryInput[]
  revision: number
  folderPath?: string
  description?: string
  targetUrl?: string | null
  providerPreset?: string | null
  tags?: string[]
  changeSummary?: string
}
export interface VaultUpstreamOption {
  id: string
  name: string
  category: VaultCategory
  environment: VaultEnvironment
  folderPath: string
  providerPreset?: string | null
  baseUrl?: string | null
  referenceUri: string
  currentVersion: number
  apiKeys: { id: string; name: string; maskedKey: string }[]
  managementBaseUrl?: string | null
  managementTokenMask?: string | null
}
export interface VaultVersionRecord {
  version: number
  summary: string
  changedKeys: string[]
  entryCount: number
  secretCount: number
  keys: { key: string; isSecret: boolean; maskedValue: string }[]
  createdAt: string
  createdBy: string
}
export interface VaultVersionHistory {
  itemId: string
  currentVersion: number
  revision: number
  versions: VaultVersionRecord[]
}
export interface VaultRevealResult {
  id: string
  version: number
  revealedAt: string
  values: Record<string, string>
}

export interface VaultApi {
  vaultItems?(signal?: AbortSignal): Promise<VaultOverview>
  vaultUpstreamOptions?(signal?: AbortSignal): Promise<VaultUpstreamOption[]>
  vaultVersions?(id: string, signal?: AbortSignal): Promise<VaultVersionHistory>
  saveVaultItem?(input: VaultItemInput, isUpdate?: boolean): Promise<void>
  rollbackVaultItem?(id: string, targetVersion: number, revision: number): Promise<void>
  revealVaultItem?(id: string, key?: string): Promise<VaultRevealResult>
  deleteVaultItem?(id: string, revision: number): Promise<void>
}
