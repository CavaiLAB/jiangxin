import type {} from '@deepseek-ai/cordis'
import type { JxApiService } from './api.ts'
import type {
  JxAuthChannelsService,
  JxAuthLoginService,
  JxAuthSetupProfilesService,
  JxAuthSetupService,
} from './auth.ts'
import type { JxPagesService } from './pages.ts'
import type { JxSessionService } from './session.ts'

export { isRequestAborted, JxRequestError, RequestError, type JxApiService, type JxRequestOptions } from './api.ts'
export {
  defaultWebLoginMethod,
  parsePostgresConnectionString,
  parseRedisConnectionString,
  type AuthApplicationBranding,
  type AuthAuthorizeEntry,
  type AuthCardLoginProps,
  type AuthChannelApi,
  type AuthChannelCompact,
  type AuthChannelDescriptor,
  type AuthChannelErrorInfo,
  type AuthChannelPlacement,
  type AuthChannelViewProps,
  type AuthCodeChallenge,
  type AuthCompactProps,
  type AuthConnector,
  type AuthConsoleLoginProps,
  type AuthEmailPolicy,
  type AuthEnterprise,
  type AuthEnterpriseBranding,
  type AuthLoginDirectory,
  type AuthLoginHostApi,
  type AuthLoginMethods,
  type AuthLoginSurfaceDescriptor,
  type AuthMethodId,
  type AuthPluginBundleDescriptor,
  type AuthSetupAccessState,
  type AuthSetupApi,
  type AuthSetupProfileDescriptor,
  type AuthSetupProfileViewProps,
  type AuthSetupStatus,
  type AuthSetupSurfaceDescriptor,
  type AuthSetupSurfaceProps,
  type AuthSignInOutcome,
  type AuthSsoSettings,
  type AuthTermsLinks,
  type AuthTranslate,
  type AuthWechatChallenge,
  type AuthWechatStatus,
  type AuthWorkspaceChoice,
  type BootstrapSetupConfig,
  type CreateFirstOperatorPayload,
  type JxAuthChannelsService,
  type JxAuthLoginService,
  type JxAuthSetupProfilesService,
  type JxAuthSetupService,
  type SetupClusterConfig,
  type SetupConnectionProbeInput,
  type SetupConnectionProbeResult,
  type SetupConnectionProbeTarget,
  type SetupDirectoriesInput,
  type SetupDirectoriesResult,
  type SetupDirectoryEntry,
  type SetupDirectoryPreset,
  type SetupObjectStorageConfig,
  type SetupPostgresConfig,
  type SetupRedisConfig,
  type SetupSiteConfig,
} from './auth.ts'
export { type JxPageDescriptor, type JxPageProps, type JxPagesService } from './pages.ts'
export { createApplicationCatalog, type NativeApplication } from './applications.ts'
export { type JxSession, type JxSessionService } from './session.ts'

declare module '@deepseek-ai/cordis' {
  interface Context {
    'jx.api': JxApiService
    'jx.session': JxSessionService
    'jx.pages': JxPagesService
    'jx.auth.channels': JxAuthChannelsService
    'jx.auth.login': JxAuthLoginService
    'jx.auth.setup': JxAuthSetupService
    'jx.auth.setupProfiles': JxAuthSetupProfilesService
  }
}
