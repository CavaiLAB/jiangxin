// shadcn base-nova 生成后适配独立页面的主题、紧凑间距和 React 18 ref。
import * as React from "react"
import { cn } from "cn"

export const Textarea = React.forwardRef(function Textarea(
  { className, ...props }: React.ComponentProps<"textarea">, ref: React.ForwardedRef<HTMLTextAreaElement>
) {
  return (
    <textarea ref={ref} data-slot="textarea" className={cn("min-h-20 w-full resize-y rounded-md border border-input bg-surface px-3 py-2 text-base text-foreground placeholder:text-subtle-foreground focus-visible:outline-2 focus-visible:-outline-offset-1 focus-visible:outline-ring disabled:opacity-60 aria-invalid:border-danger", className)} {...props} />
  )
})
