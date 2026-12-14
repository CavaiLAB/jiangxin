import type { NativeApplication } from '@jx/platform/contracts'
import manifest from '../application.json'
import { createIntelligenceCenterApi, intelligenceCenterPlugin } from './index'

export default {
  manifest,
  clientKey: 'intelligenceCenter',
  service: 'jx.intelligenceCenterApi',
  createClient: createIntelligenceCenterApi,
  plugin: intelligenceCenterPlugin,
} satisfies NativeApplication
