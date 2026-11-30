export const BG_THEME = ['truegray', 'coolgray', 'bluegray'] as const

export type FontSetting = keyof typeof FONT_FACES

export const FONT_FACES = {
  default: { face: 'unset', label: 'Default', style: 'normal' },
  lato: { face: 'Lato, sans-serif', label: 'Lato (Roko)', style: 'normal' },
  jersey: { face: '"Jersey 10", sans-serif', label: 'Jersey', style: 'normal' },
  shadows: {
    face: '"Annie Use Your Telescope", cursive',
    label: 'Shadows Into Light',
    style: 'normal',
  },
} satisfies Record<string, { face: string; label: string; style?: string }>

export const UI_FONT = Object.keys(FONT_FACES) as FontSetting[]

export const AVATAR_SIZES = [
  'hide',
  'xs',
  'sm',
  'md',
  'lg',
  'xl',
  '2xl',
  '3xl',
  'max3xl',
  'custom',
] as const
export const AVATAR_CORNERS = ['sm', 'md', 'lg', 'circle', 'none'] as const

export const CHAT_WIDTHS = ['full', 'narrow', 'xl', '2xl', '3xl', 'fill'] as const

export const UI_MODE = ['light', 'dark'] as const
export const UI_THEME = [
  'blue',
  'sky',
  'teal',
  'orange',
  'rose',
  'pink',
  'lime',
  'cyan',
  'fuchsia',
  'purple',
  'premium',
  'truegray',
  'coolgray',
  'bluegray',
] as const

export type ThemeColor = (typeof UI_THEME)[number]
export type ThemeBGColor = (typeof BG_THEME)[number]
export type ThemeMode = (typeof UI_MODE)[number]
export type AvatarSize = (typeof AVATAR_SIZES)[number]
export type AvatarCornerRadius = (typeof AVATAR_CORNERS)[number]
export type ChatWidth = (typeof CHAT_WIDTHS)[number]

export type CustomUI = {
  bgCustom?: string
  msgBackground: string
  botBackground: string
  chatTextColor: string
  chatEmphasisColor: string
  chatQuoteColor: string
  chatQuoteEmphasisColor: string
  chatQuoteEmphasisWeight: string
  chatEmphasisEmphasisColor: string
  chatEmphasisEmphasisWeight: string
  chatCodeColor: string
  chatCodeBackground: string
}

export type MessageOption =
  | 'edit'
  | 'regen'
  | 'trash'
  | 'fork'
  | 'prompt'
  | 'attach'
  | 'visible'
  | 'gen-image'
  | 'gen-json'
  | 'camera'

export type UISettings = {
  theme: string
  themeBg?: string

  mode: ThemeMode
  contentAlign?: 'left' | 'center'

  bgCustomGradient: string

  chatAvatarMode?: boolean
  avatarSize: AvatarSize
  avatarCorners: AvatarCornerRadius
  customAvatarWidth?: number
  customAvatarHeight?: number
  font: FontSetting
  imageWrap: boolean
  textSpeed?: number

  /** 0 -> 1. 0 = transparent. 1 = opaque */
  msgOpacity: number
  mobileSendOnEnter: boolean
  msgOptsInline: { [key in MessageOption]: { outer: boolean; pos: number; hide?: boolean } }
  hideEmojiPicker: boolean

  viewMode?: 'split' | 'standard' | 'background' | 'background-contain' | 'background-cover'
  viewHeight?: number

  chatWidth?: ChatWidth
  chatAlternating?: number
  trimSentences?: boolean
  logPromptsToBrowserConsole: boolean
  contextWindowLine: boolean
  expandReasoning?: boolean
  displayReasoning?: 'all' | 'pre' | 'post'

  embeddingModel?: string
  captionModel?: string

  dark: CustomUI
  light: CustomUI

  fontSize?: number
}

const customUiGuard = {
  msgBackground: 'string',
  botBackground: 'string',
  chatTextColor: 'string',
  chatEmphasisColor: 'string',
  chatQuoteColor: 'string',
  chatQuoteEmphasisColor: 'string',
  chatQuoteEmphasisWeight: 'string',
  chatEmphasisEmphasisColor: 'string',
  chatEmphasisEmphasisWeight: 'string',
  chatCodeColor: 'string',
  chatCodeBackground: 'string',
} as const

export const uiGuard = {
  theme: 'string',
  themeBg: 'string?',
  mode: UI_MODE,

  bgCustomGradient: 'string',

  chatAvatarMode: 'boolean?',
  avatarSize: AVATAR_SIZES,
  avatarCorners: AVATAR_CORNERS,
  imageWrap: 'boolean',
  msgOpacity: 'number',
  mobileSendOnEnter: 'boolean',

  chatWidth: CHAT_WIDTHS,
  logPromptsToBrowserConsole: 'boolean',

  light: customUiGuard,
  dark: customUiGuard,
} as const

export const defaultUIsettings: UISettings = {
  theme: 'sky',
  themeBg: 'truegray',

  contentAlign: 'center',
  bgCustomGradient: '',

  mode: 'dark',
  avatarSize: 'md',
  avatarCorners: 'circle',
  font: 'default',
  msgOpacity: 0.8,
  mobileSendOnEnter: false,

  chatWidth: 'full',
  chatAvatarMode: true,
  logPromptsToBrowserConsole: false,
  contextWindowLine: false,
  imageWrap: false,

  light: {
    msgBackground: '--bg-800',
    botBackground: '--bg-800',
    chatTextColor: '--text-800',
    chatEmphasisColor: '--text-600',
    chatQuoteColor: '--green-700',
    chatQuoteEmphasisColor: '--green-800',
    chatQuoteEmphasisWeight: 'unset',
    chatEmphasisEmphasisColor: '--text-500',
    chatEmphasisEmphasisWeight: 'unset',
    chatCodeColor: '--text-900',
    chatCodeBackground: '--bg-600',
  },

  dark: {
    msgBackground: '--bg-800',
    botBackground: '--bg-800',
    chatTextColor: '--text-800',
    chatEmphasisColor: '--text-600',
    chatQuoteColor: '--green-400',
    chatQuoteEmphasisColor: '--green-500',
    chatQuoteEmphasisWeight: 'unset',
    chatEmphasisEmphasisColor: '--text-500',
    chatEmphasisEmphasisWeight: 'unset',
    chatCodeColor: '--text-900',
    chatCodeBackground: '--bg-600',
  },

  msgOptsInline: {
    edit: { outer: true, pos: 0 },
    prompt: { outer: false, pos: 3 },
    fork: { outer: false, pos: 2 },
    regen: { outer: true, pos: 1 },
    attach: { outer: false, pos: 6 },
    trash: { outer: false, pos: 4 },
    visible: { outer: false, pos: 3.9 },
    'gen-image': { outer: false, pos: 3.8 },
    'gen-json': { outer: false, pos: 3.81 },
    camera: { outer: false, pos: 6.1 },
  },
  hideEmojiPicker: false,
}
