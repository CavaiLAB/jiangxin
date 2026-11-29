import * as React from "react"
import { LoaderCircle } from "lucide-react"
import { cn } from "cn"

/*
 * 加载中的转圈图标。shadcn 4.23.0（base-nova）生成，改过两处：
 *   - 读屏的名字不写死在组件里：给了 label 才是 role="status" 加 aria-label，没给就只是装饰（aria-hidden），
 *     由旁边的文字说明在做什么；
 *   - React 18：forwardRef。
 * 减少动效时 theme.css 让它停下来。
 */

interface SpinnerProps extends React.ComponentProps<"svg"> {
  /** 读屏念的说明。旁边已经有可见的文字时不要给。 */
  label?: string
}

const Spinner = React.forwardRef(function Spinner(
  { className, label, ...props }: SpinnerProps,
  ref: React.ForwardedRef<SVGSVGElement>
) {
  return (
    <LoaderCircle
      ref={ref}
      data-slot="spinner"
      {...(label ? { role: "status", "aria-label": label } : { "aria-hidden": true })}
      className={cn("size-4 animate-spin", className)}
      {...props}
    />
  )
})

export { Spinner, type SpinnerProps }
