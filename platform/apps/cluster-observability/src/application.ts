import type { NativeApplication } from '@jx/platform/contracts'
import manifest from '../application.json'
import { clusterObservabilityPlugin, createClusterObservabilityApi } from './index'

export default {
  manifest,
  clientKey: 'clusterObservability',
  service: 'jx.clusterObservabilityApi',
  createClient: createClusterObservabilityApi,
  plugin: clusterObservabilityPlugin,
} satisfies NativeApplication
