import { useState } from 'react'
import { Field, FieldDescription, FieldError, FieldLabel, PasswordInput } from '@jx/ui-kit'
import { VaultReferencePicker, type PickerProps } from '@jx/vault/admin'

export function WechatAppSecret({ error, hasSecret, useReference, ...props }: PickerProps & { error?: string; hasSecret: boolean; useReference: boolean }) {
  const [visible, setVisible] = useState(false)
  return <Field data-invalid={error ? true : undefined}>
    <FieldLabel htmlFor={props.id}>小程序 AppSecret</FieldLabel>
    {useReference ? <>
      <VaultReferencePicker {...props} category="login-credential" placeholder={hasSecret ? '保留当前密钥' : '选择小程序密钥'} />
      <FieldDescription>在保险库的登录信息中维护密钥，此处只保存引用。</FieldDescription>
    </> : <>
      <PasswordInput id={props.id} value={props.value} disabled={props.disabled} autoComplete="new-password"
        visible={visible} onVisibleChange={setVisible} showLabel="显示小程序密钥" capsLockLabel="大写锁定已打开"
        placeholder={hasSecret ? '已加密保存密钥，留空保持不变' : '填写微信小程序 AppSecret'}
        onChange={event => props.onChange(event.target.value)} />
      <FieldDescription>密钥经服务端加密存储，保存后不会回显明文。</FieldDescription>
    </>}
    <FieldError>{error}</FieldError>
  </Field>
}
