import { CircleAlert } from 'lucide-react'
import { Notice, NoticeDescription, Spinner } from '@jx/ui-kit'

/** 出错的提示条：错误色的底、边框和文字，加图标；出现时读屏马上念（role="alert"）。 */
export function ErrorAlert({ message, testId }: { message: string; testId?: string }) {
  return (
    <Notice tone="danger" role="alert" data-testid={testId}>
      <CircleAlert aria-hidden="true" />
      <NoticeDescription>{message}</NoticeDescription>
    </Notice>
  )
}

/** 等待中的一行：转圈加文字，读屏礼貌地念出来。 */
export function BusyLine({ message, testId }: { message: string; testId?: string }) {
  return (
    <p role="status" data-testid={testId} className="jx-busy-line">
      <Spinner className="jx-busy-spinner" />
      {message}
    </p>
  )
}
