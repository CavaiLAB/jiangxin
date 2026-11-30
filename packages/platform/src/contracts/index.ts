import type {} from '@deepseek-ai/cordis'
import type { JxApiService } from './api.ts'
import type { JxAuthChannelsService } from './auth.ts'
import type { JxPagesService } from './pages.ts'
import type { JxSessionService } from './session.ts'

export { JxRequestError, RequestError, type JxApiService, type JxRequestOptions } from './api.ts'
export {
  type AuthChannelApi,
  type AuthChannelDescriptor,
  type AuthChannelErrorInfo,
  type AuthChannelPlacement,
  type AuthChannelViewProps,
  type AuthCodeChallenge,
  type AuthConnector,
  type AuthLoginMethods,
  type AuthSignInOutcome,
  type AuthTranslate,
  type AuthWechatChallenge,
  type AuthWechatStatus,
  type AuthWorkspaceChoice,
  type JxAuthChannelsService,
} from './auth.ts'
export { type JxPageDescriptor, type JxPageProps, type JxPagesService } from './pages.ts'
export { type JxSession, type JxSessionService } from './session.ts'

declare module '@deepseek-ai/cordis' {
  interface Context {
    'jx.api': JxApiService
    'jx.session': JxSessionService
    'jx.pages': JxPagesService
    'jx.auth.channels': JxAuthChannelsService
  }
}
