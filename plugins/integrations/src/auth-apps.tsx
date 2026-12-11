import { useEffect, useId, useMemo, useState } from 'react'
import {
  AppWindow, ArrowLeft, Boxes, Building2, Check, CheckCircle2, CircleAlert,
  Code2, Copy, ExternalLink, Globe, KeyRound, Laptop, Mail, PanelLeftClose, PanelLeftOpen, Play, Plus, QrCode,
  RefreshCw, RotateCw, Search, ShieldCheck, Smartphone, Terminal, Trash2, User,
} from 'lucide-react'
import { Button, Modal, SegmentedTabs, Switch, Tag, type SegmentedTab } from '@deepseek-ai/dsh-client-ui-primitives'
import { RequestError, type JxPageProps } from '@jx/platform/contracts'
import { Field, FieldDescription, FieldError, FieldLabel, FormInput, Notice, NoticeDescription, Spinner, Textarea } from '@jx/ui-kit'
import { AuthCardPreviewCanvas } from './auth-preview-card.tsx'
import {
  loginMethodNames,
  type CreateOidcApplicationInput, type EnterpriseProfile, type IntegrationsApi, type LoginMethodId,
  type LoginMethodSettings, type LoginSurface, type OidcAppKind, type OidcApplication, type OidcApplicationsOverview, type OidcAudienceMode,
} from './integration-types.ts'

type WizardStep = 1 | 2 | 3
type DetailTab = 'quickstart' | 'settings'
type FrameworkId = 'nextjs' | 'spa' | 'nodejs' | 'python' | 'dotnet'

const SANDBOX_STORAGE_KEY = 'jx.oidc.sandbox.pkce'

const appKindMeta: Record<OidcAppKind, {
  label: string
  badge: string
  summary: string
  defaultRedirect: string
}> = {
  web: {
    label: 'Web 服务端应用',
    badge: 'Client Secret + PKCE',
    summary: '拥有后端服务（Next.js、Node.js、Python、Go、.NET、Java），通过服务端安全保管密钥换取令牌。',
    defaultRedirect: 'http://localhost:3000/api/auth/callback',
  },
  spa: {
    label: '前端单页应用 (SPA)',
    badge: '公开客户端 · 跨域 PKCE',
    summary: '纯浏览器前端应用（React、Vue、Vite），无需服务端密钥，自动按回调域名开通令牌与用户信息接口 CORS。',
    defaultRedirect: 'http://localhost:5173/auth/callback',
  },
  native: {
    label: '桌面端 / 命令行工具',
    badge: '本机回环 127.0.0.1',
    summary: 'Electron、Tauri、移动或 CLI 本地工具，使用本机回环地址（支持动态随机端口）与 S256 PKCE 完成登录。',
    defaultRedirect: 'http://127.0.0.1/callback',
  },
}

const wizardMethodCatalog: ReadonlyArray<{
  id: LoginMethodId
  title: string
  detail: string
  Icon: typeof Mail
}> = [
  { id: 'email', title: '电子邮箱验证码', detail: '发送 6 位邮件验证码登录，支持限制本企业邮箱后缀', Icon: Mail },
  { id: 'sms', title: '手机号短信验证码', detail: '通过阿里云或腾讯云短信发送 6 位验证码快速登录', Icon: Smartphone },
  { id: 'password', title: '用户名与密码', detail: '支持用户名、已验证邮箱或手机号配合密码登录', Icon: User },
  { id: 'wechat', title: '微信扫码快速登录', detail: '打开企业微信小程序扫码，支持已绑定员工一键快登', Icon: QrCode },
  { id: 'sso', title: '企业单点登录 (SSO)', detail: '跳转至企业自有 OIDC 统一身份源完成认证', Icon: Building2 },
]

export function authAppsError(e: unknown): string {
  if (!(e instanceof RequestError)) return '请求失败，请检查网络连接后重试。'
  const fields: Record<string, string> = {
    name: '请填写有效的应用名称（1–80 个字符）。',
    appKind: '请选择有效的应用技术架构类型。',
    audienceMode: '请选择有效的应用目标用户形态。',
    clientId: 'Client ID 仅支持小写字母开头（3–48 位小写字母、数字、下划线或连字符），且不能与已有应用重复。',
    redirectUris: '请至少填写一个合法的回调地址（Web/SPA 支持 https:// 或本机 localhost/127.0.0.1；桌面端仅支持 http://127.0.0.1 或 http://[::1] 且不带查询参数）。',
    postLogoutRedirectUris: '退出回跳地址格式不合法，请使用 https:// 或本机 localhost/127.0.0.1 地址。',
    allowedMethods: '请至少为应用勾选一种允许的登录方式。',
    limit: '动态创建的接入应用数量已达上限（128 个）。',
  }
  const hint = fields[e.pointer.slice(2)]
  if (hint) return hint
  if (e.status === 401) return '会话已过期，请重新登录。'
  if (e.status === 403) return '此账号没有平台管理权限。'
  if (e.status === 404) return '目标接入应用不存在，或当前运行宿主尚未加载应用接入服务。'
  if (e.status === 409) return '该 Client ID 已被占用，请更换后重试。'
  return e.status === 400 ? '请核对填写的应用参数。' : '应用接入服务暂时不可用，请稍后重试。'
}

function parseUriLines(raw: string): string[] {
  const seen = new Set<string>()
  for (const part of raw.split(/[\n,，\s]+/)) {
    const trimmed = part.trim()
    if (trimmed && !seen.has(trimmed)) seen.add(trimmed)
  }
  return [...seen]
}

function base64UrlEncode(bytes: Uint8Array): string {
  let binary = ''
  for (const b of bytes) binary += String.fromCharCode(b)
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
}

async function createPkcePair(): Promise<{ verifier: string; challenge: string; state: string; nonce: string }> {
  const random = (len: number) => {
    const buf = new Uint8Array(len)
    crypto.getRandomValues(buf)
    return base64UrlEncode(buf)
  }
  const verifier = random(32)
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(verifier))
  const challenge = base64UrlEncode(new Uint8Array(digest))
  return { verifier, challenge, state: random(16), nonce: random(16) }
}

function buildEnvSnippet(overview: OidcApplicationsOverview, app: OidcApplication, plainSecret: string | null): string {
  const redirect = app.redirectUris[0] ?? appKindMeta[app.appKind].defaultRedirect
  const lines = [
    `JX_AUTH_ISSUER="${overview.issuer}"`,
    `JX_AUTH_DISCOVERY_URL="${overview.endpoints.discovery}"`,
    `JX_AUTH_CLIENT_ID="${app.clientId}"`,
  ]
  if (app.appKind === 'web') {
    lines.push(`JX_AUTH_CLIENT_SECRET="${plainSecret ?? '<填入创建或轮换时获取的 Client Secret>'}"`)
  }
  lines.push(`JX_AUTH_REDIRECT_URI="${redirect}"`)
  return lines.join('\n')
}

function buildFrameworkSnippet(
  framework: FrameworkId,
  overview: OidcApplicationsOverview,
  app: OidcApplication,
  plainSecret: string | null,
): { title: string; filename: string; code: string } {
  const issuer = overview.issuer
  const redirect = app.redirectUris[0] ?? appKindMeta[app.appKind].defaultRedirect
  const secretValue = plainSecret ?? 'process.env.JX_AUTH_CLIENT_SECRET!'

  switch (framework) {
    case 'nextjs':
      return {
        title: 'Next.js App Router (Auth.js / OIDC 标准接入)',
        filename: 'auth.ts',
        code: `import NextAuth from 'next-auth'

export const { handlers, signIn, signOut, auth } = NextAuth({
  providers: [
    {
      id: 'jx-identity',
      name: '${app.displayName}',
      type: 'oidc',
      issuer: process.env.JX_AUTH_ISSUER ?? '${issuer}',
      clientId: process.env.JX_AUTH_CLIENT_ID ?? '${app.clientId}',${app.appKind === 'web' ? `\n      clientSecret: ${plainSecret ? `'${plainSecret}'` : secretValue},` : '\n      client: { token_endpoint_auth_method: \'none\' },'}
      checks: ['pkce', 'state', 'nonce'],
      authorization: { params: { scope: 'openid profile email offline_access' } },
    },
  ],
})`,
      }
    case 'spa':
      return {
        title: 'React / Vue 纯前端 SPA（原生 Web Crypto S256 PKCE，零依赖）',
        filename: 'src/auth/oidc.ts',
        code: `const ISSUER = '${issuer.replace(/\/$/, '')}'
const CLIENT_ID = '${app.clientId}'
const REDIRECT_URI = '${redirect}'

const b64url = (buf: ArrayBuffer | Uint8Array) =>
  btoa(String.fromCharCode(...new Uint8Array(buf))).replace(/\\+/g, '-').replace(/\\//g, '_').replace(/=+$/, '')

export async function signInWithRedirect() {
  const verifier = b64url(crypto.getRandomValues(new Uint8Array(32)))
  const challenge = b64url(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(verifier)))
  const state = b64url(crypto.getRandomValues(new Uint8Array(16)))
  const nonce = b64url(crypto.getRandomValues(new Uint8Array(16)))
  sessionStorage.setItem('pkce_verifier', verifier)
  sessionStorage.setItem('oidc_state', state)

  const url = new URL('${overview.endpoints.authorize}')
  url.search = new URLSearchParams({
    response_type: 'code',
    client_id: CLIENT_ID,
    redirect_uri: REDIRECT_URI,
    scope: 'openid profile offline_access',
    state,
    nonce,
    code_challenge: challenge,
    code_challenge_method: 'S256',
  }).toString()
  window.location.assign(url.toString())
}

export async function handleAuthCallback() {
  const params = new URLSearchParams(window.location.search)
  const code = params.get('code')
  const verifier = sessionStorage.getItem('pkce_verifier')
  if (!code || !verifier || params.get('state') !== sessionStorage.getItem('oidc_state')) return null

  const tokenRes = await fetch('${overview.endpoints.token}', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      grant_type: 'authorization_code',
      client_id: CLIENT_ID,
      redirect_uri: REDIRECT_URI,
      code,
      code_verifier: verifier,
    }),
  })
  const tokens = await tokenRes.json()
  const userRes = await fetch('${overview.endpoints.userinfo}', {
    headers: { Authorization: \`Bearer \${tokens.access_token}\` },
  })
  return { tokens, user: await userRes.json() }
}`,
      }
    case 'nodejs':
      return {
        title: 'Node.js 服务端 (openid-client v6)',
        filename: 'server/auth.mjs',
        code: `import * as client from 'openid-client'

const config = await client.discovery(
  new URL(process.env.JX_AUTH_ISSUER ?? '${issuer}'),
  process.env.JX_AUTH_CLIENT_ID ?? '${app.clientId}',
  ${app.appKind === 'web' ? `process.env.JX_AUTH_CLIENT_SECRET` : 'undefined'},
)

export async function buildLoginUrl(session) {
  session.codeVerifier = client.randomPKCECodeVerifier()
  session.state = client.randomState()
  session.nonce = client.randomNonce()
  const codeChallenge = await client.calculatePKCECodeChallenge(session.codeVerifier)

  return client.buildAuthorizationUrl(config, {
    redirect_uri: process.env.JX_AUTH_REDIRECT_URI ?? '${redirect}',
    scope: 'openid profile email offline_access',
    code_challenge: codeChallenge,
    code_challenge_method: 'S256',
    state: session.state,
    nonce: session.nonce,
  })
}

export async function exchangeCallback(currentUrl, session) {
  return client.authorizationCodeGrant(config, currentUrl, {
    pkceCodeVerifier: session.codeVerifier,
    expectedState: session.state,
    expectedNonce: session.nonce,
  })
}`,
      }
    case 'python':
      return {
        title: 'Python FastAPI / Starlette (Authlib OIDC)',
        filename: 'app/auth.py',
        code: `import os
from authlib.integrations.starlette_client import OAuth
from fastapi import FastAPI, Request

app = FastAPI()
oauth = OAuth()
oauth.register(
    name='jx',
    client_id=os.getenv('JX_AUTH_CLIENT_ID', '${app.clientId}'),${app.appKind === 'web' ? `\n    client_secret=os.getenv('JX_AUTH_CLIENT_SECRET'),` : ''}
    server_metadata_url='${overview.endpoints.discovery}',
    client_kwargs={'scope': 'openid profile email offline_access', 'code_challenge_method': 'S256'},
)

@app.get('/login')
async def login(request: Request):
    return await oauth.jx.authorize_redirect(request, '${redirect}')

@app.get('/api/auth/callback')
async def auth_callback(request: Request):
    token = await oauth.jx.authorize_access_token(request)
    return {'user': token.get('userinfo')}
`,
      }
    case 'dotnet':
      return {
        title: 'ASP.NET Core (.NET OpenIdConnect)',
        filename: 'Program.cs',
        code: `builder.Services.AddAuthentication(options =>
{
    options.DefaultScheme = "Cookies";
    options.DefaultChallengeScheme = "JxIdentity";
})
.AddCookie("Cookies")
.AddOpenIdConnect("JxIdentity", options =>
{
    options.Authority = "${issuer}";
    options.ClientId = "${app.clientId}";${app.appKind === 'web' ? `\n    options.ClientSecret = builder.Configuration["JX_AUTH_CLIENT_SECRET"];` : ''}
    options.ResponseType = "code";
    options.UsePkce = true;
    options.GetClaimsFromUserInfoEndpoint = true;
    options.Scope.Add("openid");
    options.Scope.Add("profile");
    options.Scope.Add("offline_access");
});`,
      }
  }
}

function CopyCodeBlock({ title, code, label = '复制代码' }: { title: string; code: string; label?: string }) {
  const [copied, setCopied] = useState(false)
  async function copy() {
    try {
      await navigator.clipboard.writeText(code)
      setCopied(true)
      window.setTimeout(() => setCopied(false), 1800)
    } catch {
      // 剪贴板不可用时允许用户手动选中复制。
    }
  }
  return (
    <div className="quickstart-code-card">
      <div className="quickstart-code-head">
        <span>{title}</span>
        <Button size="sm" variant="ghost" onClick={() => void copy()} icon={copied ? <Check size={13} /> : <Copy size={13} />}>
          {copied ? '已复制' : label}
        </Button>
      </div>
      <pre className="quickstart-code-pre"><code>{code}</code></pre>
    </div>
  )
}

export function AuthApplicationsManager({
  api,
  overview,
  enterprise = null,
  loginMethods = null,
  onChange,
  onAccessError,
  onNavigateLoginMethods,
}: {
  api: IntegrationsApi
  overview: OidcApplicationsOverview
  enterprise?: EnterpriseProfile | null
  loginMethods?: LoginMethodSettings | null
  onChange(next: OidcApplicationsOverview): void
  onAccessError(e: unknown): void
  onNavigateLoginMethods?(): void
}) {
  const [creating, setCreating] = useState(() => overview.applications.length === 0)
  const [selectedId, setSelectedId] = useState<string | null>(() => overview.applications[0]?.clientId ?? null)
  const [leftHidden, setLeftHidden] = useState(false)
  const [appSearch, setAppSearch] = useState('')
  const [detailTab, setDetailTab] = useState<DetailTab>('quickstart')
  const [framework, setFramework] = useState<FrameworkId>('nextjs')
  const [revealedSecret, setRevealedSecret] = useState<{ clientId: string; secret: string } | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [deleteTarget, setDeleteTarget] = useState<OidcApplication | null>(null)

  // ---- 3 步创建向导状态 ----
  const [step, setStep] = useState<WizardStep>(1)
  const [wizAudience, setWizAudience] = useState<OidcAudienceMode>('b2b')
  const [wizKind, setWizKind] = useState<OidcAppKind>('web')
  const [wizName, setWizName] = useState('Jx')
  const [wizRedirect, setWizRedirect] = useState(appKindMeta.web.defaultRedirect)
  const [wizMethods, setWizMethods] = useState<LoginMethodId[]>(['email', 'sms', 'password', 'wechat'])
  const [wizPreviewSurface, setWizPreviewSurface] = useState<LoginSurface>('desktop')
  const [wizError, setWizError] = useState('')
  const wizNameId = useId()
  const wizRedirectId = useId()

  // ---- 在线试登 PKCE 闭环回调状态 ----
  const [sandboxResult, setSandboxResult] = useState<{
    ok: boolean
    summary: string
    payload?: Record<string, unknown>
  } | null>(null)

  const selectedApp = useMemo(
    () => overview.applications.find(a => a.clientId === selectedId) ?? overview.applications[0] ?? null,
    [overview.applications, selectedId],
  )

  // ---- 设置面板编辑草稿 ----
  const [editName, setEditName] = useState('')
  const [editAudience, setEditAudience] = useState<OidcAudienceMode>('b2b')
  const [editRedirects, setEditRedirects] = useState('')
  const [editPostLogout, setEditPostLogout] = useState('')
  const [editMethods, setEditMethods] = useState<LoginMethodId[]>([])
  const [editEnabled, setEditEnabled] = useState(true)
  const editNameId = useId()
  const editRedirectId = useId()
  const editLogoutId = useId()

  useEffect(() => {
    if (!selectedApp) return
    setEditName(selectedApp.displayName)
    setEditAudience(selectedApp.audienceMode)
    setEditRedirects(selectedApp.redirectUris.join('\n'))
    setEditPostLogout(selectedApp.postLogoutRedirectUris.join('\n'))
    setEditMethods([...selectedApp.allowedMethods])
    setEditEnabled(selectedApp.enabled)
  }, [selectedApp])

  // 检测从身份服务试登回跳的 ?code=...&state=...（适用于 SPA 闭环试登）
  useEffect(() => {
    const params = new URLSearchParams(window.location.search)
    const code = params.get('code')
    const state = params.get('state')
    if (!code || !state) return
    const raw = window.sessionStorage.getItem(SANDBOX_STORAGE_KEY)
    if (!raw) return
    window.sessionStorage.removeItem(SANDBOX_STORAGE_KEY)

    // 清理 URL 中的一次性授权码参数，保留 ?section=auth-apps
    const cleanUrl = new URL(window.location.href)
    cleanUrl.searchParams.delete('code')
    cleanUrl.searchParams.delete('state')
    cleanUrl.searchParams.delete('iss')
    window.history.replaceState(null, '', cleanUrl.pathname + cleanUrl.search)

    let saved: { clientId: string; appKind: OidcAppKind; verifier: string; state: string; redirectUri: string }
    try { saved = JSON.parse(raw) } catch { return }
    if (saved.state !== state) {
      setSandboxResult({ ok: false, summary: '试登回调 state 校验不匹配，已拦截该响应。' })
      return
    }
    setCreating(false)
    setSelectedId(saved.clientId)
    setDetailTab('quickstart')

    if (saved.appKind !== 'spa') {
      setSandboxResult({
        ok: true,
        summary: `已成功获取一次性 OIDC 授权码（code: ${code.slice(0, 12)}…），Web 机密应用接下来由你的后端携带 Client Secret 调 ${overview.endpoints.token} 换取令牌。`,
      })
      return
    }

    void (async () => {
      try {
        const tokenRes = await fetch(overview.endpoints.token, {
          method: 'POST',
          headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
          body: new URLSearchParams({
            grant_type: 'authorization_code',
            client_id: saved.clientId,
            redirect_uri: saved.redirectUri,
            code,
            code_verifier: saved.verifier,
          }),
        })
        const tokenData = await tokenRes.json()
        if (!tokenRes.ok || typeof tokenData?.access_token !== 'string') {
          setSandboxResult({ ok: false, summary: '授权码换取令牌失败，请确认应用处于启用状态。', payload: tokenData })
          return
        }
        const userRes = await fetch(overview.endpoints.userinfo, {
          headers: { Authorization: `Bearer ${tokenData.access_token}` },
        })
        const userInfo = await userRes.json()
        setSandboxResult({
          ok: true,
          summary: 'SPA 跨域 PKCE 登录与 UserInfo 校验全链路通过！',
          payload: userInfo,
        })
      } catch {
        setSandboxResult({ ok: false, summary: '浏览器跨域请求身份服务令牌接口失败，请确认身份服务在线。' })
      }
    })()
  }, [overview.endpoints.token, overview.endpoints.userinfo])

  const brandName = enterprise?.configured && enterprise.shortName.trim()
    ? enterprise.shortName.trim()
    : enterprise?.portalTitle?.trim() || '匠心工业平台'
  const logoDataUrl = enterprise?.configured ? enterprise.logoDataUrl : null
  const emailDomains = loginMethods?.email?.enterpriseOnly ? (loginMethods.email.allowedDomains ?? []) : []

  async function reload() {
    if (busy || !api.applications) return
    setBusy(true); setError(''); setNotice('')
    try { onChange(await api.applications()) } catch (e) { onAccessError(e); setError(authAppsError(e)) } finally { setBusy(false) }
  }

  function selectAppKind(next: OidcAppKind) {
    const previousDefault = appKindMeta[wizKind].defaultRedirect
    setWizKind(next)
    if (!wizRedirect.trim() || wizRedirect.trim() === previousDefault) {
      setWizRedirect(appKindMeta[next].defaultRedirect)
    }
    setWizError('')
  }

  function toggleWizardMethod(id: LoginMethodId, on: boolean) {
    setWizMethods(prev => {
      if (on) return prev.includes(id) ? prev : [...prev, id]
      return prev.length <= 1 ? prev : prev.filter(m => m !== id)
    })
  }

  function openWizard() {
    setError(''); setNotice(''); setWizError('')
    setStep(1)
    setWizAudience('b2b')
    setWizKind('web')
    setWizName(overview.applications.length === 0 ? 'Jx' : '')
    setWizRedirect(appKindMeta.web.defaultRedirect)
    setWizMethods(['email', 'sms', 'password', 'wechat'])
    setCreating(true)
  }

  function goWizardNext() {
    setWizError('')
    if (step === 1) {
      if (!wizName.trim()) { setWizError('请先输入应用名称。'); return }
      if (parseUriLines(wizRedirect).length === 0) { setWizError('请至少填写一个授权回调地址 Redirect URI。'); return }
      setStep(2)
      return
    }
    if (step === 2) {
      if (wizMethods.length === 0) { setWizError('请至少开启一种登录方式。'); return }
      setStep(3)
    }
  }

  async function submitCreate() {
    if (busy || !api.createApplication || !api.applications) return
    const redirects = parseUriLines(wizRedirect)
    if (!wizName.trim() || redirects.length === 0) {
      setWizError('请检查应用名称和回调地址是否完整。')
      return
    }
    setBusy(true); setWizError(''); setError(''); setNotice('')
    try {
      const input: CreateOidcApplicationInput = {
        name: wizName.trim(),
        appKind: wizKind,
        audienceMode: wizAudience,
        redirectUris: redirects,
        allowedMethods: wizMethods,
      }
      const created = await api.createApplication(input)
      const fresh = await api.applications()
      onChange(fresh)
      setSelectedId(created.application.clientId)
      setFramework(created.application.appKind === 'spa' ? 'spa' : 'nextjs')
      setDetailTab('quickstart')
      setCreating(false)
      if (created.clientSecret) {
        setRevealedSecret({ clientId: created.application.clientId, secret: created.clientSecret })
      }
      setNotice(`应用「${created.application.displayName}」已创建并生效，按下方快速接入指南即可将登录集成到你的应用中。`)
    } catch (e) {
      onAccessError(e)
      setWizError(authAppsError(e))
    } finally {
      setBusy(false)
    }
  }

  async function saveSettings() {
    if (busy || !selectedApp || !api.updateApplication || !api.applications) return
    setBusy(true); setError(''); setNotice('')
    try {
      await api.updateApplication(selectedApp.clientId, {
        name: editName.trim(),
        audienceMode: editAudience,
        redirectUris: parseUriLines(editRedirects),
        postLogoutRedirectUris: selectedApp.appKind === 'native' ? [] : parseUriLines(editPostLogout),
        allowedMethods: editMethods,
        enabled: editEnabled,
      })
      onChange(await api.applications())
      setNotice('应用配置已更新并即时生效。')
    } catch (e) {
      onAccessError(e)
      setError(authAppsError(e))
    } finally {
      setBusy(false)
    }
  }

  async function rotateSecret() {
    if (busy || !selectedApp || !api.rotateApplicationSecret || !api.applications) return
    setBusy(true); setError(''); setNotice('')
    try {
      const res = await api.rotateApplicationSecret(selectedApp.clientId)
      onChange(await api.applications())
      if (res.clientSecret) {
        setRevealedSecret({ clientId: selectedApp.clientId, secret: res.clientSecret })
      }
      setDetailTab('quickstart')
      setNotice('已生成新的 Client Secret，旧密钥已立即作废，请及时更新你的应用环境变量。')
    } catch (e) {
      onAccessError(e)
      setError(authAppsError(e))
    } finally {
      setBusy(false)
    }
  }

  async function confirmDelete() {
    if (busy || !deleteTarget || !api.deleteApplication || !api.applications) return
    setBusy(true); setError(''); setNotice('')
    try {
      const removedName = deleteTarget.displayName
      const removedId = deleteTarget.clientId
      await api.deleteApplication(removedId)
      const fresh = await api.applications()
      setDeleteTarget(null)
      onChange(fresh)
      if (selectedId === removedId) {
        setSelectedId(fresh.applications[0]?.clientId ?? null)
      }
      setNotice(`已移除接入应用「${removedName}」。`)
    } catch (e) {
      onAccessError(e)
      setError(authAppsError(e))
    } finally {
      setBusy(false)
    }
  }

  async function launchLiveTestSignIn(app: OidcApplication, useConsoleCallback: boolean) {
    if (busy) return
    setError(''); setSandboxResult(null)
    const consoleCallbackUrl = `${window.location.origin}/admin/?section=auth-apps`
    let targetRedirect = app.redirectUris[0] ?? appKindMeta[app.appKind].defaultRedirect

    if (useConsoleCallback && app.appKind !== 'native') {
      if (!app.redirectUris.includes(consoleCallbackUrl)) {
        if (!api.updateApplication || !api.applications) return
        setBusy(true)
        try {
          await api.updateApplication(app.clientId, {
            redirectUris: [...app.redirectUris, consoleCallbackUrl],
          })
          onChange(await api.applications())
        } catch (e) {
          onAccessError(e)
          setError(authAppsError(e))
          setBusy(false)
          return
        }
        setBusy(false)
      }
      targetRedirect = consoleCallbackUrl
    }

    const pkce = await createPkcePair()
    if (targetRedirect === consoleCallbackUrl) {
      window.sessionStorage.setItem(SANDBOX_STORAGE_KEY, JSON.stringify({
        clientId: app.clientId,
        appKind: app.appKind,
        verifier: pkce.verifier,
        state: pkce.state,
        redirectUri: targetRedirect,
      }))
    }

    const url = new URL(overview.endpoints.authorize)
    url.search = new URLSearchParams({
      response_type: 'code',
      client_id: app.clientId,
      redirect_uri: targetRedirect,
      scope: 'openid profile offline_access',
      state: pkce.state,
      nonce: pkce.nonce,
      code_challenge: pkce.challenge,
      code_challenge_method: 'S256',
      prompt: 'login',
    }).toString()

    if (targetRedirect === consoleCallbackUrl) {
      window.location.assign(url.toString())
    } else {
      window.open(url.toString(), '_blank', 'noopener,noreferrer')
    }
  }

  // ==================== 视图 A：3 步左配右看创建向导（管理端标准双栏工作台布局） ====================
  if (creating) {
    const wizardSteps: ReadonlyArray<{ num: WizardStep; title: string }> = [
      { num: 1, title: '应用形态与架构' },
      { num: 2, title: '自定义登录选项' },
      { num: 3, title: '多组织空间策略' },
    ]

    return (
      <section className="jx-content-wrapper vertical integration-page auth-apps-page">
        <h1 className="jx-visually-hidden">创建接入应用</h1>
        <div className="jx-work-toolbar jx-table-action-bar jx-plugin-action-bar">
          <div className="jx-toolbar-group">
            <strong className="jx-inline-entity-heading">创建接入应用</strong>
            <Tag tone="info">第 {step} / 3 步</Tag>
          </div>
          {overview.applications.length > 0 && (
            <div className="jx-toolbar-group">
              <Button size="sm" variant="outline" disabled={busy} onClick={() => setCreating(false)} icon={<ArrowLeft size={14} />}>
                返回应用列表
              </Button>
            </div>
          )}
        </div>

        <div className="jx-plugin-catalog-scroll jx-settings-scroll">
          <nav className="console-step-bar" aria-label="创建接入应用步骤">
            {wizardSteps.map(item => {
              const done = step > item.num
              const active = step === item.num
              return (
                <button
                  key={item.num}
                  type="button"
                  disabled={!done}
                  aria-current={active ? 'step' : undefined}
                  className={'console-step-item' + (active ? ' is-active' : '') + (done ? ' is-done' : '')}
                  onClick={() => { if (done) setStep(item.num) }}
                >
                  <span className="console-step-badge">{done ? <Check size={12} aria-hidden="true" /> : item.num}</span>
                  <span className="console-step-label">{item.title}</span>
                </button>
              )
            })}
          </nav>

          {wizError && (
            <Notice tone="danger" role="alert">
              <CircleAlert aria-hidden="true" />
              <NoticeDescription>{wizError}</NoticeDescription>
            </Notice>
          )}

          <div className="login-builder-workspace">
          <div className="login-builder-left">
            {step === 1 && (
              <>
                <section className="integration-panel">
                  <div className="section-heading">
                    <div>
                      <h2>目标用户与空间形态</h2>
                      <p>选择最契合该业务系统的用户账号与企业组织空间模式：</p>
                    </div>
                  </div>
                  <div className="settings-body">
                    <div className="wizard-choice-stack" role="radiogroup" aria-label="应用目标用户形态">
                      <button
                        type="button"
                        role="radio"
                        aria-checked={wizAudience === 'consumer'}
                        className={'wizard-choice-card' + (wizAudience === 'consumer' ? ' is-selected' : '')}
                        onClick={() => setWizAudience('consumer')}
                      >
                        <span className="surface-summary-icon"><User size={16} aria-hidden="true" /></span>
                        <div>
                          <strong>个人单账号应用</strong>
                          <small>每位用户直接登录个人独立账号，后续随时可开启企业多组织空间。</small>
                        </div>
                      </button>
                      <button
                        type="button"
                        role="radio"
                        aria-checked={wizAudience === 'b2b'}
                        className={'wizard-choice-card' + (wizAudience === 'b2b' ? ' is-selected' : '')}
                        onClick={() => setWizAudience('b2b')}
                      >
                        <span className="surface-summary-icon"><Building2 size={16} aria-hidden="true" /></span>
                        <div>
                          <strong>企业团队协作应用（多组织空间）</strong>
                          <small>团队成员在共享企业空间中协作，自动启用多组织身份选择与角色管理。</small>
                        </div>
                      </button>
                    </div>
                  </div>
                </section>

                <section className="integration-panel">
                  <div className="section-heading">
                    <div>
                      <h2>应用名称与运行架构</h2>
                      <p>应用名称将实时展示在右侧登录界面上，创建后随时可以修改。</p>
                    </div>
                  </div>
                  <div className="settings-body">
                    <Field>
                      <FieldLabel htmlFor={wizNameId}>应用名称</FieldLabel>
                      <FormInput
                        id={wizNameId}
                        value={wizName}
                        maxLength={80}
                        placeholder="例如：Jx 或 研发协同平台"
                        onChange={e => setWizName(e.target.value)}
                      />
                    </Field>

                    <div className="wizard-arch-grid" role="radiogroup" aria-label="应用技术架构">
                      {(['web', 'spa', 'native'] as const).map(k => (
                        <button
                          key={k}
                          type="button"
                          role="radio"
                          aria-checked={wizKind === k}
                          className={'wizard-arch-pill' + (wizKind === k ? ' is-selected' : '')}
                          onClick={() => selectAppKind(k)}
                        >
                          <strong>{appKindMeta[k].label}</strong>
                          <small>{appKindMeta[k].badge}</small>
                        </button>
                      ))}
                    </div>
                    <p className="muted-copy">{appKindMeta[wizKind].summary}</p>

                    <Field>
                      <FieldLabel htmlFor={wizRedirectId}>授权回调地址 (Redirect URI)</FieldLabel>
                      <FormInput
                        id={wizRedirectId}
                        value={wizRedirect}
                        placeholder={appKindMeta[wizKind].defaultRedirect}
                        onChange={e => setWizRedirect(e.target.value)}
                      />
                      <FieldDescription>登录成功后携带授权码跳转回你应用的地址，多个地址可用逗号分隔。</FieldDescription>
                    </Field>
                  </div>
                </section>

                <footer className="settings-footer" aria-label="创建向导步骤操作栏">
                  <span className="settings-footer-status">第 1 步：确认应用形态、名称与回调地址</span>
                  <Button variant="primary" onClick={goWizardNext}>下一步</Button>
                </footer>
              </>
            )}

            {step === 2 && (
              <>
                <section className="integration-panel">
                  <div className="section-heading">
                    <div>
                      <h2>自定义登录选项</h2>
                      <p>勾选该应用允许开放的登录方式，右侧可点击切换查看不同登录渠道的实际界面。</p>
                    </div>
                  </div>
                  <div className="settings-body">
                    <div className="wizard-switch-list">
                      {wizardMethodCatalog.map(({ id, title, detail, Icon }) => {
                        const checked = wizMethods.includes(id)
                        const platformState = loginMethods?.methods.find(m => m.id === id)
                        return (
                          <div key={id} className="wizard-switch-row">
                            <span className="surface-summary-icon"><Icon size={15} aria-hidden="true" /></span>
                            <div className="wizard-switch-text">
                              <strong>
                                {title}
                                {platformState && !platformState.available && (
                                  <Tag tone="warning">平台待配通道</Tag>
                                )}
                              </strong>
                              <small>{detail}</small>
                            </div>
                            <Switch
                              checked={checked}
                              disabled={checked && wizMethods.length <= 1}
                              onChange={on => toggleWizardMethod(id, on)}
                              label={`为该应用启用${title}`}
                            />
                          </div>
                        )
                      })}
                    </div>
                  </div>
                </section>

                <footer className="settings-footer" aria-label="创建向导步骤操作栏">
                  <span className="settings-footer-status">已为该应用开启 {wizMethods.length} 种登录方式</span>
                  <Button variant="outline" onClick={() => setStep(1)}>上一步</Button>
                  <Button variant="primary" onClick={goWizardNext}>下一步</Button>
                </footer>
              </>
            )}

            {step === 3 && (
              <>
                <section className="integration-panel">
                  <div className="section-heading">
                    <div>
                      <h2>{wizAudience === 'b2b' ? '多组织工作空间已启用' : '个人单账号模式已就绪'}</h2>
                      <p>
                        {wizAudience === 'b2b'
                          ? '面向企业与团队协作，登录存在多个关联组织时自动展示右侧身份选择界面。'
                          : '当前为个人独立账号直连视角；如需企业多租户协作，可在下方开启组织工作空间。'}
                      </p>
                    </div>
                    <Tag tone={wizAudience === 'b2b' ? 'info' : 'neutral'}>
                      {wizAudience === 'b2b' ? '多组织空间' : '个人单账号'}
                    </Tag>
                  </div>
                  <div className="settings-body">
                    <div className="settings-switch">
                      <Switch
                        checked={wizAudience === 'b2b'}
                        onChange={on => setWizAudience(on ? 'b2b' : 'consumer')}
                        label="启用组织与多租户工作空间"
                      />
                      <div>
                        <strong>启用组织与多租户工作空间</strong>
                        <p>内置成员目录、租户级数据隔离、管理员角色标签与跨组织身份切换。</p>
                      </div>
                    </div>
                    <ul className="wizard-b2b-checklist">
                      <li><CheckCircle2 size={15} aria-hidden="true" /> 团队成员在隔离的企业共享工作空间内协同办公</li>
                      <li><CheckCircle2 size={15} aria-hidden="true" /> 管理员统一管控成员身份、角色权限与外部身份源连接器</li>
                      <li><CheckCircle2 size={15} aria-hidden="true" /> 签发的 OIDC 令牌自动携带标准 <code>sub</code> 与 <code>tenant_id</code> 声明</li>
                    </ul>
                  </div>
                </section>

                <footer className="settings-footer" aria-label="创建向导步骤操作栏">
                  <span className="settings-footer-status">创建后将自动生成各语言标准 OIDC 接入代码片段</span>
                  <Button variant="outline" disabled={busy} onClick={() => setStep(2)}>上一步</Button>
                  <Button variant="primary" disabled={busy} onClick={() => void submitCreate()}>
                    {busy ? '正在创建应用…' : '创建应用并生成接入代码'}
                  </Button>
                </footer>
              </>
            )}
          </div>

          <aside className="login-builder-right" aria-label="接入应用登录界面实时预览">
            <section className="integration-panel portal-stage-panel">
              <div className="portal-stage-header">
                <div>
                  <h2>页面真实效果图预览</h2>
                  <p>{step === 3 ? '预览用户登录后的组织身份选择流程。' : '切换查看客户端卡片布局或网页双栏分屏布局。'}</p>
                </div>
                {step !== 3 && (
                  <SegmentedTabs
                    size="sm"
                    label="预览布局切换"
                    value={wizPreviewSurface}
                    onChange={setWizPreviewSurface}
                    items={[
                      { value: 'desktop', label: '客户端卡片', id: 'wiz-prev-desktop', panelId: 'wiz-prev-stage' },
                      { value: 'web', label: '网页分屏', id: 'wiz-prev-web', panelId: 'wiz-prev-stage' },
                    ]}
                  />
                )}
              </div>
              <div id="wiz-prev-stage" className="portal-stage-canvas">
                <AuthCardPreviewCanvas
                  mode={step === 3 ? 'organization' : 'signin'}
                  surface={wizPreviewSurface}
                  isExternalApp
                  appName={wizName || 'Jx'}
                  brandName={brandName}
                  logoDataUrl={logoDataUrl}
                  welcomeMessage={enterprise?.configured ? enterprise.welcomeMessage : null}
                  enabledMethods={wizMethods}
                  registrationEnabled={loginMethods?.registration?.enabled ?? false}
                  audienceMode={wizAudience}
                  enterpriseOnlyEmail={loginMethods?.email?.enterpriseOnly ?? false}
                  allowedEmailDomains={emailDomains}
                  caption={step === 3 ? '多组织登录身份选择界面预览' : `${wizPreviewSurface === 'web' ? '网页双栏分屏' : '客户端紧凑卡片'}登录界面实时预览`}
                />
              </div>
            </section>
          </aside>
          </div>
        </div>
      </section>
    )
  }

  // ==================== 视图 B：应用列表 + 快速接入认证代码面板 ====================
  const frameworkTabs: readonly [SegmentedTab<FrameworkId>, ...SegmentedTab<FrameworkId>[]] = [
    { value: 'nextjs', label: 'Next.js / React', id: 'fw-nextjs', panelId: 'fw-code-panel' },
    { value: 'spa', label: 'Vue / 前端 SPA', id: 'fw-spa', panelId: 'fw-code-panel' },
    { value: 'nodejs', label: 'Node.js', id: 'fw-nodejs', panelId: 'fw-code-panel' },
    { value: 'python', label: 'Python (FastAPI)', id: 'fw-python', panelId: 'fw-code-panel' },
    { value: 'dotnet', label: '.NET', id: 'fw-dotnet', panelId: 'fw-code-panel' },
  ]

  const detailTabs: readonly [SegmentedTab<DetailTab>, ...SegmentedTab<DetailTab>[]] = [
    { value: 'quickstart', label: '快速接入指南 (Add authentication)', id: 'app-tab-quick', panelId: 'app-detail-panel' },
    { value: 'settings', label: '应用配置与密钥', id: 'app-tab-settings', panelId: 'app-detail-panel' },
  ]

  const activeSecret = selectedApp && revealedSecret?.clientId === selectedApp.clientId ? revealedSecret.secret : null
  const snippet = selectedApp ? buildFrameworkSnippet(framework, overview, selectedApp, activeSecret) : null
  const keyword = appSearch.trim().toLowerCase()
  const filteredApps = overview.applications.filter(app =>
    !keyword || app.displayName.toLowerCase().includes(keyword) || app.clientId.toLowerCase().includes(keyword),
  )
  const filteredBuiltIn = overview.builtIn.filter(c =>
    !keyword || c.displayName.toLowerCase().includes(keyword) || c.clientId.toLowerCase().includes(keyword),
  )

  return (
    <section className="jx-content-wrapper vertical integration-page auth-apps-page">
      <h1 className="jx-visually-hidden">应用接入</h1>
      <div className="jx-directory-split jx-plugin-jnpf-split">
        {!leftHidden && (
          <aside className="jx-tree-pane jx-org-tree-pane jx-plugin-tree-pane" aria-label="已接入的应用列表">
            <div className="jx-tree-header jx-plugin-tree-header">
              <strong>已接入应用</strong>
              <button
                type="button"
                className="jx-tree-collapse-btn"
                aria-label="隐藏左侧分类"
                title="隐藏左侧分类"
                onClick={() => setLeftHidden(true)}
              >
                <PanelLeftClose size={15} />
              </button>
            </div>
            <div className="jx-tree-search">
              <div className="jx-search-input jx-search-input-compact">
                <FormInput
                  leadingIcon={<Search size={13} />}
                  value={appSearch}
                  onChange={e => setAppSearch(e.target.value)}
                  placeholder="搜索应用名称或 Client ID"
                  aria-label="搜索接入应用"
                />
              </div>
            </div>
            <div className="jx-tree-scroll jx-plugin-tree-list">
              <div className="auth-apps-group-title">自定义接入应用 ({filteredApps.length})</div>
              <div className="auth-apps-list">
                {filteredApps.map(app => (
                  <button
                    key={app.clientId}
                    type="button"
                    className={'auth-app-item' + (selectedApp?.clientId === app.clientId ? ' is-active' : '')}
                    onClick={() => { setSelectedId(app.clientId); setSandboxResult(null) }}
                  >
                    <div className="auth-app-item-head">
                      <strong>{app.displayName}</strong>
                      <Tag tone={app.enabled ? 'success' : 'neutral'}>{app.enabled ? '已启用' : '已停用'}</Tag>
                    </div>
                    <small>{appKindMeta[app.appKind].label} · <code>{app.clientId}</code></small>
                  </button>
                ))}
              </div>

              <div className="auth-apps-group-title">平台内置系统客户端 ({filteredBuiltIn.length})</div>
              <div className="auth-apps-builtin-list">
                {filteredBuiltIn.map(c => (
                  <div key={c.clientId} className="auth-app-builtin-item">
                    <div className="auth-app-item-head">
                      <span>{c.displayName}</span>
                      <Tag tone="info">内置</Tag>
                    </div>
                    <small><code>{c.clientId}</code> · {c.clientType === 'public' ? '公开 PKCE' : '机密 BFF'}</small>
                  </div>
                ))}
              </div>
            </div>
          </aside>
        )}

        <div className="jx-work-center">
          <div className="jx-work-toolbar jx-table-action-bar jx-plugin-action-bar">
            <div className="jx-toolbar-group">
              {leftHidden && (
                <Button
                  size="sm"
                  variant="outline"
                  icon={<PanelLeftOpen size={14} />}
                  aria-label="展开左侧分类"
                  onClick={() => setLeftHidden(false)}
                >
                  应用列表
                </Button>
              )}
              <Button size="sm" variant="primary" disabled={busy} onClick={openWizard} icon={<Plus size={14} />}>创建接入应用</Button>
              {selectedApp && (
                <SegmentedTabs size="sm" label="应用接入面板切换" items={detailTabs} value={detailTab} onChange={setDetailTab} />
              )}
            </div>
            <div className="jx-toolbar-group">
              {onNavigateLoginMethods && (
                <Button size="sm" variant="outline" disabled={busy} onClick={onNavigateLoginMethods}>
                  全局登录方式
                </Button>
              )}
              <Button size="sm" variant="outline" disabled={busy} onClick={() => void reload()} icon={<RefreshCw size={14} />}>刷新</Button>
            </div>
          </div>

          <div className="jx-plugin-catalog-scroll jx-settings-scroll">
            {error && <Notice tone="danger" role="alert"><CircleAlert aria-hidden="true" /><NoticeDescription>{error}</NoticeDescription></Notice>}
            {notice && <Notice tone="neutral" role="status"><CheckCircle2 aria-hidden="true" /><NoticeDescription>{notice}</NoticeDescription></Notice>}

            {selectedApp && (
              <div className="auth-app-detail">
                <section className="integration-panel auth-app-hero-card">
                  <div className="auth-app-hero-main">
                    <div className="heading-with-tag">
                      <h2>{selectedApp.displayName}</h2>
                      <Tag tone="info">{appKindMeta[selectedApp.appKind].label}</Tag>
                      <Tag tone={selectedApp.audienceMode === 'b2b' ? 'info' : 'neutral'}>
                        {selectedApp.audienceMode === 'b2b' ? 'B2B 多工作空间' : '个人单账号'}
                      </Tag>
                      {!selectedApp.enabled && <Tag tone="warning">已停用</Tag>}
                    </div>
                    <div className="auth-app-meta-row">
                      <span>Client ID：<code>{selectedApp.clientId}</code></span>
                      <span>Issuer：<code>{overview.issuer}</code></span>
                      {selectedApp.secretHint && <span>密钥摘要：<code>{selectedApp.secretHint}</code></span>}
                    </div>
                  </div>
                  <div className="row-actions">
                    <Button
                      variant="primary"
                      size="sm"
                      disabled={busy || !selectedApp.enabled}
                      onClick={() => void launchLiveTestSignIn(selectedApp, false)}
                      icon={<ExternalLink size={14} />}
                    >
                      打开登录页预览
                    </Button>
                    {selectedApp.appKind === 'spa' && (
                      <Button
                        variant="outline"
                        size="sm"
                        disabled={busy || !selectedApp.enabled}
                        onClick={() => void launchLiveTestSignIn(selectedApp, true)}
                        icon={<Play size={14} />}
                      >
                        页内闭环试登
                      </Button>
                    )}
                  </div>
                </section>

                {activeSecret && (
                  <Notice tone="warning" role="status">
                    <KeyRound aria-hidden="true" />
                    <NoticeDescription>
                      <strong>请立即复制并妥善保存 Client Secret（仅本次展示明文）：</strong>{' '}
                      <code className="secret-once-code">{activeSecret}</code>{' '}
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() => { void navigator.clipboard?.writeText(activeSecret) }}
                        icon={<Copy size={12} />}
                      >
                        复制密钥
                      </Button>
                    </NoticeDescription>
                  </Notice>
                )}

                {sandboxResult && (
                  <Notice tone={sandboxResult.ok ? 'success' : 'danger'} role="status">
                    {sandboxResult.ok ? <CheckCircle2 aria-hidden="true" /> : <CircleAlert aria-hidden="true" />}
                    <NoticeDescription>
                      <strong>{sandboxResult.summary}</strong>
                      {sandboxResult.payload && (
                        <pre className="sandbox-json-pre">{JSON.stringify(sandboxResult.payload, null, 2)}</pre>
                      )}
                    </NoticeDescription>
                  </Notice>
                )}

                <div id="app-detail-panel">
              {detailTab === 'quickstart' && snippet ? (
                <div className="quickstart-stack">
                  <section className="integration-panel">
                    <div className="section-heading">
                      <div>
                        <h2 className="panel-title-inline"><Terminal size={18} aria-hidden="true" />第 1 步：将认证凭据写入项目环境变量</h2>
                        <p>复制以下配置至你项目的 <code>.env.local</code> 或服务端密钥管理器中：</p>
                      </div>
                    </div>
                    <div className="quickstart-panel-body">
                      <CopyCodeBlock
                        title=".env.local"
                        code={buildEnvSnippet(overview, selectedApp, activeSecret)}
                        label="复制环境变量"
                      />
                    </div>
                  </section>

                  <section className="integration-panel">
                    <div className="section-heading">
                      <div>
                        <h2 className="panel-title-inline"><Code2 size={18} aria-hidden="true" />第 2 步：为你的应用添加统一登录代码</h2>
                        <p>基于标准 OpenID Connect + S256 PKCE 协议，无需绑定私有闭源 SDK，任何标准 OIDC 客户端均可直接接入。</p>
                      </div>
                    </div>
                    <div className="quickstart-panel-body">
                      <div className="quickstart-fw-bar">
                        <SegmentedTabs size="sm" label="选择开发框架" items={frameworkTabs} value={framework} onChange={setFramework} />
                      </div>
                      <div id="fw-code-panel">
                        <CopyCodeBlock title={`${snippet.title} · ${snippet.filename}`} code={snippet.code} />
                      </div>
                    </div>
                  </section>

                  <section className="integration-panel">
                    <div className="section-heading">
                      <div>
                        <h2 className="panel-title-inline"><Globe size={18} aria-hidden="true" />标准 OIDC 服务端点清单</h2>
                        <p>如需对接企业办公端、API 网关、移动 App 或其他第三方系统，可直接使用自动发现地址。</p>
                      </div>
                    </div>
                    <div className="quickstart-panel-body">
                      <div className="oidc-endpoints-grid">
                        <div><small>OIDC 自动发现 (Discovery)</small><code>{overview.endpoints.discovery}</code></div>
                        <div><small>公钥集 (JWKS)</small><code>{overview.endpoints.jwks}</code></div>
                        <div><small>授权端点 (Authorize)</small><code>{overview.endpoints.authorize}</code></div>
                        <div><small>令牌端点 (Token)</small><code>{overview.endpoints.token}</code></div>
                        <div><small>用户信息 (UserInfo)</small><code>{overview.endpoints.userinfo}</code></div>
                        <div><small>登出端点 (End Session)</small><code>{overview.endpoints.endSession}</code></div>
                      </div>
                    </div>
                  </section>
                </div>
              ) : (
                <div className="quickstart-stack">
                  <section className="integration-panel">
                    <div className="section-heading">
                      <div>
                        <h2>基本配置与回调白名单</h2>
                        <p>修改应用展示名称、回调地址以及该应用允许展示的登录方式。</p>
                      </div>
                      <div className="row-actions">
                        {selectedApp.appKind === 'web' && (
                          <Button size="sm" variant="outline" disabled={busy} onClick={() => void rotateSecret()} icon={<RotateCw size={14} />}>
                            轮换 Client Secret
                          </Button>
                        )}
                        <Button
                          size="sm"
                          variant="outline"
                          disabled={busy}
                          onClick={() => setDeleteTarget(selectedApp)}
                          icon={<Trash2 size={14} />}
                        >
                          删除应用
                        </Button>
                      </div>
                    </div>

                    <div className="settings-body">
                      <div className="settings-switch">
                        <Switch checked={editEnabled} disabled={busy} onChange={setEditEnabled} label="启用该接入应用" />
                        <div>
                          <strong>启用该接入应用</strong>
                          <p>关闭后立即暂停该应用的登录授权与令牌换取请求。</p>
                        </div>
                      </div>

                      <div className="integration-grid">
                        <Field>
                          <FieldLabel htmlFor={editNameId}>应用名称</FieldLabel>
                          <FormInput id={editNameId} value={editName} maxLength={80} disabled={busy} onChange={e => setEditName(e.target.value)} />
                        </Field>
                        <Field>
                          <FieldLabel>多组织工作空间模式</FieldLabel>
                          <SegmentedTabs
                            size="sm"
                            label="应用组织模式"
                            value={editAudience}
                            onChange={setEditAudience}
                            items={[
                              { value: 'b2b', label: 'B2B 多工作空间', id: 'ed-aud-b2b', panelId: 'app-detail-panel' },
                              { value: 'consumer', label: '个人单账号', id: 'ed-aud-con', panelId: 'app-detail-panel' },
                            ]}
                          />
                        </Field>
                      </div>

                      <Field>
                        <FieldLabel htmlFor={editRedirectId}>授权回调地址白名单 (Redirect URIs)</FieldLabel>
                        <Textarea
                          id={editRedirectId}
                          rows={3}
                          value={editRedirects}
                          disabled={busy}
                          onChange={e => setEditRedirects(e.target.value)}
                        />
                        <FieldDescription>每行一个完整地址。SPA 应用会自动按此列表中的源（Origin）放行跨域令牌请求。</FieldDescription>
                      </Field>

                      {selectedApp.appKind !== 'native' && (
                        <Field>
                          <FieldLabel htmlFor={editLogoutId}>退出登录后回跳地址 (Post-Logout Redirect URIs，可选)</FieldLabel>
                          <Textarea
                            id={editLogoutId}
                            rows={2}
                            value={editPostLogout}
                            disabled={busy}
                            onChange={e => setEditPostLogout(e.target.value)}
                          />
                        </Field>
                      )}

                      <Field>
                        <FieldLabel>该应用开放的登录方式</FieldLabel>
                        <div className="app-method-chips" role="group" aria-label="该应用开放的登录方式">
                          {(['email', 'sms', 'password', 'wechat', 'sso'] as LoginMethodId[]).map(id => {
                            const active = editMethods.includes(id)
                            return (
                              <Button
                                key={id}
                                type="button"
                                size="sm"
                                variant={active ? 'primary' : 'outline'}
                                disabled={busy || (active && editMethods.length <= 1)}
                                onClick={() => setEditMethods(prev => active ? prev.filter(x => x !== id) : [...prev, id])}
                              >
                                {loginMethodNames[id]}
                              </Button>
                            )
                          })}
                        </div>
                        <FieldError />
                      </Field>
                    </div>
                  </section>

                  <footer className="settings-footer" aria-label="应用配置保存栏">
                    <span className="settings-footer-status">保存后立即对新发起的授权登录生效</span>
                    <Button variant="primary" disabled={busy} onClick={() => void saveSettings()}>
                      {busy ? '正在保存…' : '保存应用配置'}
                    </Button>
                  </footer>
                </div>
              )}
            </div>
              </div>
            )}
          </div>
        </div>
      </div>

      <Modal
        open={deleteTarget !== null}
        onClose={() => setDeleteTarget(null)}
        title="确认删除接入应用"
        closeLabel="关闭"
        className="provider-dialog"
        description={deleteTarget ? `删除「${deleteTarget.displayName}」（${deleteTarget.clientId}）后，使用该 Client ID 的外部系统将立即无法发起登录。` : ''}
        footer={
          <div className="editor-footer">
            <Button variant="outline" disabled={busy} onClick={() => setDeleteTarget(null)}>取消</Button>
            <Button variant="primary" className="jx-btn-danger" disabled={busy} onClick={() => void confirmDelete()}>确认删除</Button>
          </div>
        }
      />
    </section>
  )
}

type LoadState =
  | { mode: 'loading' }
  | { mode: 'ready'; overview: OidcApplicationsOverview; enterprise: EnterpriseProfile | null; loginMethods: LoginMethodSettings | null }
  | { mode: 'forbidden' | 'failed'; error: string }

export function createAuthApplicationsRoute(api: IntegrationsApi) {
  return function AuthApplicationsRoute({ navigate, onAccessError }: JxPageProps) {
    const [state, setState] = useState<LoadState>({ mode: 'loading' })
    const [attempt, retry] = useState(0)

    useEffect(() => {
      if (!api.applications) {
        setState({ mode: 'failed', error: '当前控制台未装配应用接入接口。' })
        return
      }
      const abort = new AbortController()
      setState({ mode: 'loading' })
      void Promise.all([
        api.applications(abort.signal),
        api.enterprise ? api.enterprise(abort.signal).catch(() => null) : Promise.resolve(null),
        api.loginMethods(abort.signal).catch(() => null),
      ]).then(
        ([overview, enterprise, loginMethods]) => {
          if (!abort.signal.aborted) setState({ mode: 'ready', overview, enterprise, loginMethods })
        },
        (error) => {
          if (abort.signal.aborted) return
          if (error instanceof RequestError && error.status === 401) { onAccessError(error); return }
          const forbidden = error instanceof RequestError && error.status === 403
          setState({ mode: forbidden ? 'forbidden' : 'failed', error: authAppsError(error) })
        },
      )
      return () => abort.abort()
    }, [attempt, onAccessError])

    if (state.mode === 'ready') {
      return (
        <AuthApplicationsManager
          api={api}
          overview={state.overview}
          enterprise={state.enterprise}
          loginMethods={state.loginMethods}
          onNavigateLoginMethods={() => navigate('login-methods')}
          onChange={overview => setState(prev => ({
            mode: 'ready',
            overview,
            enterprise: prev.mode === 'ready' ? prev.enterprise : null,
            loginMethods: prev.mode === 'ready' ? prev.loginMethods : null,
          }))}
          onAccessError={(error) => {
            onAccessError(error)
            if (error instanceof RequestError && error.status === 403) {
              setState({ mode: 'forbidden', error: authAppsError(error) })
            }
          }}
        />
      )
    }

    return (
      <section className="console-status" aria-busy={state.mode === 'loading'}>
        {state.mode === 'loading' ? <Spinner /> : <Boxes aria-hidden="true" />}
        <h1>{state.mode === 'loading' ? '正在加载' : state.mode === 'forbidden' ? '需要平台管理权限' : '暂时无法加载'}</h1>
        {state.mode !== 'loading' && <p role="alert">{state.error}</p>}
        {state.mode === 'failed' && <Button variant="outline" onClick={() => retry(n => n + 1)} icon={<RefreshCw size={14} />}>重试</Button>}
      </section>
    )
  }
}

export { AppWindow, Laptop, ShieldCheck }
