import type { NativeApplication } from '@jx/platform/contracts'
import manifest from '../application.json'
import { otaMarketPlugin, createOtaMarketApi } from './index'

export default {
  manifest,
  clientKey: 'otaMarket',
  service: 'jx.otaMarketApi',
  createClient: createOtaMarketApi,
  plugin: otaMarketPlugin,
} satisfies NativeApplication
