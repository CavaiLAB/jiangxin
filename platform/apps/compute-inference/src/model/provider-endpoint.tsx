import { useId } from 'react'
import { ExternalLink } from 'lucide-react'
import { Button } from '@deepseek-ai/dsh-client-ui-primitives'
import { Field, FieldDescription, FieldLabel, FormInput } from '@jx/ui-kit'
import type { Preset } from './providers.tsx'

/** 去掉末尾的斜杠：从末尾往前数有几个斜杠，再截掉。 */
export function trimTrailingSlashes(value: string): string {
  let end = value.length
  while (end > 0 && value[end - 1] === '/') end--
  return value.slice(0, end)
}

export function ProviderEndpoint({ preset, value, change }: { preset: Preset; value: string; change(url: string): void }) {
  const id = useId(), help = id + '-help'
  const isDefault = !!preset.url && trimTrailingSlashes(value) === preset.url
  return <Field className="provider-endpoint">
    <div className="endpoint-heading"><FieldLabel htmlFor={id}>Base URL（API 基础地址）</FieldLabel>
      {preset.url && <Button type="button" size="sm" variant="ghost" disabled={isDefault} onClick={() => change(preset.url)}>使用供应商默认地址</Button>}
    </div>
    <FormInput id={id} name="url" type="url" required value={value} dir="ltr" autoComplete="off" spellCheck={false}
      aria-describedby={help} onChange={e => change(e.target.value)}
      placeholder={preset.group === '自托管' ? '输入部署环境的模型 API 地址' : 'https://…'} />
    <FieldDescription id={help}>
      <span className="endpoint-details"><span>协议：OpenAI Chat Completions</span>
        <span>{isDefault ? '供应商默认地址' : preset.url ? '自定义地址' : '部署地址'}</span>
        {preset.documentation && <a href={preset.documentation} target="_blank" rel="noreferrer">官方接入文档<ExternalLink size={12} /></a>}
      </span>
      <span>{preset.endpointNote ?? '填写 API 地址前缀，保留所需版本路径，无需添加 /chat/completions。'}</span>
    </FieldDescription>
  </Field>
}
