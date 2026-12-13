import { useId, type ComponentProps } from 'react'
import { Button } from '@deepseek-ai/dsh-client-ui-primitives'
import { Field, FieldLabel, FormInput, FieldDescription, Select, SelectItem, SelectContent, SelectTrigger, SelectValue } from '@jx/ui-kit'
interface Actions { busy: boolean; close(): void }

export function TextField({ label, hint, ...props }: ComponentProps<typeof FormInput> & { label: string; hint?: string }) {
  const id = useId()
  return (
    <Field>
      <FieldLabel htmlFor={id}>{label}</FieldLabel>
      <FormInput id={id} {...props} />
      {hint && <FieldDescription>{hint}</FieldDescription>}
    </Field>
  )
}

export function Choice({ label, current, choices, change, disabled }: {
  label: string; current: string; choices: { value: string; label: string }[]; change(value: string): void; disabled?: boolean
}) {
  const id = useId()
  return (
    <Field>
      <FieldLabel htmlFor={id}>{label}</FieldLabel>
      <Select items={choices} value={current} disabled={disabled} onValueChange={v => { if (v != null) change(v) }}>
        <SelectTrigger id={id} className="jx:w-full"><SelectValue /></SelectTrigger>
        <SelectContent>{choices.map(c => <SelectItem key={c.value} value={c.value}>{c.label}</SelectItem>)}</SelectContent>
      </Select>
    </Field>
  )
}

export function Footer({ busy, close, label }: Actions & { label: string }) {
  return (
    <div className="editor-footer">
      <Button variant="outline" type="button" onClick={close} disabled={busy}>取消</Button>
      <Button variant="primary" type="submit" disabled={busy}>{busy ? '正在保存…' : label}</Button>
    </div>
  )
}

