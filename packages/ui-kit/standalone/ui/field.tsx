import * as React from "react"
import { cn } from "cn"
import { Label } from "./label.tsx"
import { Separator } from "./separator.tsx"

/*
 * 表单字段的排版件。shadcn 4.23.0（base-nova）生成，留了登录页用得到的几样，按设计规范第一版手调：
 *   - 标签在上、输入框在下，标签和输入框之间 6px，字段之间 20px（FieldGroup）；
 *   - Field 去掉了 role="group"：单个输入框不需要分组，分组请用 fieldset；
 *   - 说明文字 14/22 次要色；错误文字 14/22 错误色、role="alert"，由调用方用 aria-describedby 接到输入框上；
 *   - 去掉了 FieldSet、FieldLegend、FieldContent、FieldTitle 和横排、自适应两种排法，用到时再从 shadcn 补；
 *   - React 18：forwardRef。
 */

const FieldGroup = React.forwardRef(function FieldGroup(
  { className, ...props }: React.ComponentProps<"div">,
  ref: React.ForwardedRef<HTMLDivElement>
) {
  return <div ref={ref} data-slot="field-group" className={cn("flex w-full flex-col gap-5", className)} {...props} />
})

const Field = React.forwardRef(function Field(
  { className, ...props }: React.ComponentProps<"div">,
  ref: React.ForwardedRef<HTMLDivElement>
) {
  return <div ref={ref} data-slot="field" className={cn("flex w-full flex-col gap-1.5", className)} {...props} />
})

const FieldLabel = React.forwardRef(function FieldLabel(
  { className, ...props }: React.ComponentProps<typeof Label>,
  ref: React.ForwardedRef<HTMLLabelElement>
) {
  return <Label ref={ref} data-slot="field-label" className={cn("w-fit", className)} {...props} />
})

const FieldDescription = React.forwardRef(function FieldDescription(
  { className, ...props }: React.ComponentProps<"p">,
  ref: React.ForwardedRef<HTMLParagraphElement>
) {
  return <p ref={ref} data-slot="field-description" className={cn("text-sm text-muted-foreground", className)} {...props} />
})

const FieldError = React.forwardRef(function FieldError(
  { className, children, ...props }: React.ComponentProps<"p">,
  ref: React.ForwardedRef<HTMLParagraphElement>
) {
  if (!children) return null
  return (
    <p ref={ref} role="alert" data-slot="field-error" className={cn("text-sm text-danger", className)} {...props}>
      {children}
    </p>
  )
})

/** 中间带一行字的分隔线，例如「其他登录方式」。 */
const FieldSeparator = React.forwardRef(function FieldSeparator(
  { children, className, ...props }: React.ComponentProps<"div">,
  ref: React.ForwardedRef<HTMLDivElement>
) {
  return (
    <div ref={ref} data-slot="field-separator" className={cn("flex items-center gap-3 text-sm text-muted-foreground", className)} {...props}>
      <Separator className="flex-1" />
      {children && <span className="shrink-0">{children}</span>}
      <Separator className="flex-1" />
    </div>
  )
})

export { Field, FieldDescription, FieldError, FieldGroup, FieldLabel, FieldSeparator }
