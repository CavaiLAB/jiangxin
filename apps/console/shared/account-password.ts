export const accountPasswordPath = '/login/account/security'

export type AccountHint = { subject: string; clientId: string; membershipId: string | null }
const validId = /^[a-zA-Z0-9._:-]{1,200}$/

// 片段只传公开标识，不传凭据。本人身份必须由身份服务在提交新密码前重新核验。
export function accountHint(hash: string): AccountHint | null {
  const params = new URLSearchParams(hash.slice(1))
  const subject = params.get('subject') ?? ''
  const clientId = params.get('client_id') ?? ''
  const membershipId = params.get('membership_id')
  if (!validId.test(subject) || !validId.test(clientId) || (membershipId !== null && !validId.test(membershipId))) return null
  if (params.size !== (membershipId ? 3 : 2)) return null
  return { subject, clientId, membershipId }
}
