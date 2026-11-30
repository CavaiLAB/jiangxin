export {
  createSameOriginApi,
  createStandaloneHost,
  type StandaloneHost,
  type StandaloneHostOptions,
} from './host.ts'
export { StandaloneLocaleService, type LocaleDict, type TranslateFn } from './locale.ts'
export {
  StandaloneSlotsService,
  type Disposer,
  type RegisteredSlotEntry,
  type StandaloneSlotDescriptor,
} from './slots.ts'
export { applyThemeScheme, mountIconSprite, type ThemeScheme } from './theme.ts'
