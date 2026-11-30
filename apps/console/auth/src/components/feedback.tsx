import { CircleAlert } from 'lucide-react'
import { Alert, AlertDescription, Spinner } from '@jx/ui-kit/standalone'

/** 出错的提示条：错误色的底、边框和文字，加图标；出现时读屏马上念（role="alert"）。 */
export function ErrorAlert({ message, testId }: { message: string; testId?: string }) {
  return (
    <Alert variant="danger" data-testid={testId}>
      <CircleAlert aria-hidden="true" />
      <AlertDescription>{message}</AlertDescription>
    </Alert>
  )
}

/** 等待中的一行：转圈加文字，读屏礼貌地念出来。 */
export function BusyLine({ message, testId }: { message: string; testId?: string }) {
  return (
    <p role="status" data-testid={testId} className="flex items-center gap-2.5 text-sm text-muted-foreground">
      <Spinner className="size-5" />
      {message}
    </p>
  )
}
