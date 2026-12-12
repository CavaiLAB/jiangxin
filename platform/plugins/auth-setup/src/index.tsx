import type { Context } from '@deepseek-ai/cordis'
import type { AuthSetupSurfaceProps } from '@jx/platform/contracts'
import { FirstRunWizard } from './FirstRunWizard.tsx'

export { FirstRunWizard } from './FirstRunWizard.tsx'

export const authSetupPlugin = {
  name: 'jx.auth-setup',
  kunPluginId: 'kun.identity.setup',
  inject: ['jx.auth.setup', 'jx.auth.setupProfiles'] as const,
  apply(ctx: Context) {
    const setup = ctx['jx.auth.setup']
    const profiles = ctx['jx.auth.setupProfiles']
    function BoundSetupView(props: AuthSetupSurfaceProps) {
      return <FirstRunWizard {...props} profilesService={profiles} />
    }
    ctx.effect(() => setup.register({
      id: 'default',
      kunPluginId: 'kun.identity.setup',
      View: BoundSetupView,
    }), 'jx.auth-setup: surface')
  },
}
