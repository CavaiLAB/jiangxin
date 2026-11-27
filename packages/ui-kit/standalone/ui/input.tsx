import * as React from "react"
import { Input as InputPrimitive } from "@base-ui/react/input"
import { cn } from "cn"

/*
 * 单行输入框。shadcn 4.23.0（base-nova）生成，按设计规范第一版手调：
 *   - 缺省高 40px，登录页这类场景由调用方给 h-11（44px）；字号 16px（手机上小于 16px 聚焦时会被放大）；
 *   - 1px 的边框用 border-strong，和底色的对比度不低于 3:1（WCAG 1.4.11）；
 *   - 聚焦时 2px 外框压在边框上（离开 -1px），出错时边框和外框都换成错误色。平时的 outline-none 把外框样式设成了 none，
 *     聚焦时要用 outline-solid 换回实线，只给宽度画不出来；
 *   - 去掉半透明光晕、深色下的半透明底、文件选择的样式；
 *   - React 18：forwardRef。
 */

const Input = React.forwardRef(function Input(
  { className, type, ...props }: React.ComponentProps<"input">,
  ref: React.ForwardedRef<HTMLInputElement>
) {
  return (
    <InputPrimitive
      ref={ref}
      type={type}
      data-slot="input"
      className={cn(
        "h-10 w-full min-w-0 rounded-md border border-input bg-surface px-3 text-base text-foreground transition-colors duration-150 ease-standard outline-none placeholder:text-subtle-foreground",
        "focus-visible:outline-solid focus-visible:outline-2 focus-visible:-outline-offset-1 focus-visible:outline-ring",
        "aria-invalid:border-danger aria-invalid:focus-visible:outline-danger",
        "disabled:cursor-not-allowed disabled:bg-muted disabled:opacity-60",
        className
      )}
      {...props}
    />
  )
})

export { Input }
