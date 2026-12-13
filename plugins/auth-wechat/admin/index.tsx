import { Field, FieldDescription, FieldError, FieldLabel } from '@jx/ui-kit'
import { VaultReferencePicker, type PickerProps } from '@jx/vault/admin'

export function WechatAppSecret({ error, hasSecret, ...props }: PickerProps & { error?: string; hasSecret: boolean }) {
  return <Field data-invalid={error ? true : undefined}>
    <FieldLabel htmlFor={props.id}>小程序 AppSecret</FieldLabel>
    <VaultReferencePicker {...props} category="login-credential" placeholder={hasSecret ? '保留当前密钥' : '选择小程序密钥'} />
    <FieldDescription>在凭据保险箱的登录信息中维护密钥，此处只保存引用。</FieldDescription>
    <FieldError>{error}</FieldError>
  </Field>
}
