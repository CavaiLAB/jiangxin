import * as React from "react"
import { cn } from "cn"

/*
 * 标签。shadcn 4.23.0（base-nova）生成，按设计规范第一版手调：14/22、字重 500；React 18：forwardRef。
 */

const Label = React.forwardRef(function Label(
  { className, ...props }: React.ComponentProps<"label">,
  ref: React.ForwardedRef<HTMLLabelElement>
) {
  return (
    <label
      ref={ref}
      data-slot="label"
      className={cn(
        "flex items-center gap-2 text-sm font-medium text-foreground select-none peer-disabled:cursor-not-allowed peer-disabled:opacity-50",
        className
      )}
      {...props}
    />
  )
})

export { Label }
