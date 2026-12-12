import { CircleAlert } from 'lucide-react'
import { Notice, NoticeDescription, Spinner } from '@jx/ui-kit'

export function ErrorAlert({ message, testId }: { message: string; testId?: string }) {
  return (
    <Notice tone="danger" role="alert" data-testid={testId}>
      <CircleAlert aria-hidden="true" />
      <NoticeDescription>{message}</NoticeDescription>
    </Notice>
  )
}

export function BusyLine({ message, testId }: { message: string; testId?: string }) {
  return (
    <p role="status" data-testid={testId} className="jx-busy-line">
      <Spinner className="jx-busy-spinner" />
      {message}
    </p>
  )
}
