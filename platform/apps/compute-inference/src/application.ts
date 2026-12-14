import type { NativeApplication } from '@jx/platform/contracts'
import manifest from '../application.json'
import { computeInferencePlugin, createComputeInferenceApi } from './index'

export default {
  manifest,
  clientKey: 'computeInference',
  service: 'jx.computeInferenceApi',
  createClient: createComputeInferenceApi,
  plugin: computeInferencePlugin,
} satisfies NativeApplication
