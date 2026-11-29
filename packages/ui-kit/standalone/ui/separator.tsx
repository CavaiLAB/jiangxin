import * as React from "react"
import { Separator as SeparatorPrimitive } from "@base-ui/react/separator"
import { cn } from "cn"

/*
 * 分隔线。shadcn 4.23.0（base-nova）生成；去掉 "use client"，方向的类名改成认 data-orientation，React 18：forwardRef。
 */

const Separator = React.forwardRef(function Separator(
  { className, orientation = "horizontal", ...props }: SeparatorPrimitive.Props,
  ref: React.ForwardedRef<HTMLDivElement>
) {
  return (
    <SeparatorPrimitive
      ref={ref}
      data-slot="separator"
      orientation={orientation}
      className={cn(
        "shrink-0 bg-border data-[orientation=horizontal]:h-px data-[orientation=horizontal]:w-full data-[orientation=vertical]:w-px data-[orientation=vertical]:self-stretch",
        className
      )}
      {...props}
    />
  )
})

export { Separator }
