import type { ThemeColorValue } from './index.js'

type Size = string | number
type Tone = 'default' | 'primary' | 'success' | 'warning' | 'danger'
type Side = 'left' | 'right'
type Action = 'confirm' | 'cancel'
type Cancel = 'cancel' | 'mask'
type Background = { backgroundColor?: ThemeColorValue }
type SymbolProps = { size?: number; scaleWithFont?: boolean; color?: ThemeColorValue }
type Mask = { closeOnClickMask?: boolean }
type PickerBase = Mask & { title?: string; confirmText?: string }
type Rule = object | readonly object[]
type TapEvents = { tap: object; click: object; longpress: object }
type PickerEvents<V, C> = {
  open: void
  close: Action | 'mask' | 'close'
  cancel: Cancel
  'update:modelValue': V
  confirm: C
  error: Error
}
type Toggle = { open(): boolean; close(): boolean }
type Loading = string | { text?: string }
type Toast = string | { text: string; type?: 'text' | 'success' | 'error'; duration?: number }
type Feedback<T> = { show(options: T): boolean; hide(): void }
type CloseSlot = { close(): boolean }
type Empty = Record<never, never>
type Contract<P, E = Empty, S = Empty, I = Empty> = {
  props: P
  events: E
  slots: S
  instance: I
}

export interface UcsActionItem {
  text: string
  description?: string
  type?: Tone
  disabled?: boolean
}
export interface UcsPickerOption { label: string; value: string | number }
export interface UcsCascaderOption extends UcsPickerOption { children?: readonly UcsCascaderOption[] }
export interface UcsValidationResult {
  valid: boolean
  cancelled: boolean
  errors: Array<{ field?: string; message?: unknown }>
}
type Field = { validate(): Promise<UcsValidationResult>; clearValidate(): void }
type Form = Field & {
  validateField(names: string | string[]): Promise<UcsValidationResult>
  resetFields(): void
  submit(handler?: (model: object) => unknown): Promise<UcsValidationResult>
}
type Page = {
  startPullDownRefresh(): boolean
  stopPullDownRefresh(): void
  showLoading(delay?: number): void
  hideLoading(): void
  showToast(options: Toast): boolean
  hideToast(): void
  showMaskLoading(options?: Loading): boolean
  hideMaskLoading(): void
}

/** 事件映射为单次派发的参数，void 表示无参数。插槽映射为作用域参数。 */
export interface UcsPageTabbarItem {
  value: string
  label?: string
  icon?: string
  activeIcon?: string
  badge?: string | number
  dot?: boolean
  data?: unknown
}
export interface UcsPageTabbarSelection { value: string; index: number; item: UcsPageTabbarItem }
export interface UcsPageTabbarChange extends UcsPageTabbarSelection { previousValue: string }
export interface UcsPageTabbarPanel { item: UcsPageTabbarItem; index: number; active: boolean }
type TabbarSlots = {
  panel: UcsPageTabbarPanel
  item: UcsPageTabbarPanel & { color: string }
  overlay: Empty
}
export interface UcsComponents {
  'ucs-badge': Contract<Background & {
    value?: string | number; dot?: boolean; max?: number; showZero?: boolean
    color?: ThemeColorValue; fontSize?: number; dotSize?: number; offsetX?: number; offsetY?: number
  }, Empty, { default: Empty }>
  'ucs-page-tabbar': Contract<Background & {
    modelValue?: string; list?: readonly UcsPageTabbarItem[]
    activeColor?: ThemeColorValue; inactiveColor?: ThemeColorValue
    iconSize?: number; fontSize?: number; barHeight?: number; border?: boolean; safeAreaInsetBottom?: boolean
    beforeChange?: (change: UcsPageTabbarChange) => boolean | void | Promise<boolean | void>
  }, { 'update:modelValue': string; change: UcsPageTabbarChange; reselect: UcsPageTabbarSelection },
    TabbarSlots & Record<string, UcsPageTabbarPanel>>
  'ucs-action-sheet': Contract<Mask & {
    title?: string; actions?: readonly UcsActionItem[]; showCancel?: boolean; cancelText?: string
  }, {
    open: void; close: 'select' | Cancel | 'close'; cancel: Cancel; select: { item: UcsActionItem; index: number }
  }, Empty, Toggle>
  'ucs-button': Contract<{
    text?: Size; type?: Tone; size?: 'default' | 'mini'; block?: boolean
    disabled?: boolean; loading?: boolean; color?: ThemeColorValue
  }, TapEvents, { default: { loading: boolean; disabled: boolean }; loading: Empty }>
  'ucs-cascader': Contract<PickerBase & {
    modelValue?: readonly Size[]; options?: readonly UcsCascaderOption[]
  }, PickerEvents<Size[], {
    value: Size[]; options: Readonly<UcsCascaderOption>[]; indexes: number[]
  }>, Empty, Toggle>
  'ucs-collapse': Contract<{ defaultOpen?: boolean; duration?: number },
    { change: boolean; afterChange: boolean }, { default: { expanded: boolean; animating: boolean } },
    Toggle & { toggle(): boolean }>
  'ucs-datetime-picker': Contract<PickerBase & {
    modelValue?: string; mode?: 'date' | 'time' | 'datetime'; min?: string; max?: string
  }, PickerEvents<string, string>, Empty, Toggle>
  'ucs-dialog': Contract<PickerBase & {
    message?: string; cancelText?: string; confirmType?: Tone; showCancel?: boolean; vertical?: boolean
    beforeClose?: ((action: Action) => boolean | void | Promise<boolean | void>) | null
  }, {
    open: void; close: Action | 'close'; confirm: void; cancel: void; error: { action: Action; error: unknown }
  }, { default: { pending: boolean } }, Toggle>
  'ucs-empty': Contract<{
    type?: 'data' | 'content' | 'notice' | 'permission' | 'review' | 'network' | 'offline' | 'link' | 'image' | 'maintenance' | 'upload' | 'download'
    description?: string; descriptionColor?: ThemeColorValue; imageWidth?: number
  }, Empty, { image: Empty; default: Empty }>
  'ucs-form': Contract<{ model: object; rules?: Record<string, Rule> },
    { submit: object; invalid: UcsValidationResult },
    { default: Pick<Form, 'validate' | 'submit' | 'resetFields'> & { submitting: boolean } }, Form>
  'ucs-form-field': Contract<{ name: string; rules?: Rule }, Empty, {
    default: Field & { error: string; validating: boolean; touched: boolean; onBlur: Field['validate']; onChange: Field['validate'] }
  }, Field>
  'ucs-icon': Contract<SymbolProps & { name?: string; baseFontSize?: number }, TapEvents>
  'ucs-image': Contract<{
    src?: string; errorSrc?: string; mode?: string; width?: Size; height?: Size; radius?: Size
    placeholderColor?: ThemeColorValue; showMenuByLongpress?: boolean
  }, TapEvents & { load: object; error: object }>
  'ucs-load-more': Contract<{
    status?: 'ready' | 'loading' | 'error' | 'finished' | 'hidden'; showText?: boolean; color?: ThemeColorValue
  }>
  'ucs-loading': Contract<Empty, Empty, Empty, { show(options?: Loading): boolean; hide(): void }>
  'ucs-page': Contract<Background & {
    scrollEnabled?: boolean; upperThreshold?: number; lowerThreshold?: number; scrollTop?: number
    scrollIntoView?: string; scrollWithAnimation?: boolean; enableBackToTop?: boolean
    refresherEnabled?: boolean; refresherThreshold?: number
  }, {
    scroll: object; scrolltoupper: object; scrolltolower: object; refresherpulling: object
    refresherrefresh: object | null; refresherrestore: object; refresherabort: object
  }, Record<'header' | 'default' | 'scroll-footer' | 'overlay' | 'footer', Empty>, Page>
  'ucs-picker': Contract<PickerBase & {
    modelValue?: Size | null; options?: readonly UcsPickerOption[]
  }, PickerEvents<Size, {
    value: Size; option: Readonly<UcsPickerOption>; index: number
  }>, Empty, Toggle>
  'ucs-popup': Contract<Mask & Background & {
    placement?: Side | 'top' | 'bottom' | 'center'; safeAreaInsetBottom?: boolean; radius?: number
  }, { open: void; close: void; clickMask: object }, { default: Empty }, Toggle>
  'ucs-progress': Contract<{
    percent?: number; type?: 'line' | 'circle'; size?: number; strokeWidth?: number
    color?: ThemeColorValue; trackColor?: ThemeColorValue
  }, Empty, { default: { percent: number } }>
  'ucs-safe-area': Contract<Background>
  'ucs-skeleton': Contract<{
    shape?: 'rect' | 'circle'; width?: Size; height?: Size; radius?: Size; color?: ThemeColorValue; animated?: boolean
  }>
  'ucs-spinner': Contract<SymbolProps & { animated?: boolean }>
  'ucs-status-bar': Contract<Background>
  'ucs-swipe-action': Contract<{
    leftWidth?: number; rightWidth?: number; threshold?: number; duration?: number; disabled?: boolean
  }, { change: Side | null; contentClick: object }, {
    left: CloseSlot; right: CloseSlot; default: CloseSlot & { side: Side | null }
  }, CloseSlot & { open(side?: Side): boolean }>
  'ucs-text': Contract<{
    text?: Size; size?: number; color?: ThemeColorValue; align?: string; decoration?: string
    letterSpacing?: number; lineHeight?: number; maxLines?: number; weight?: Size; wrap?: boolean
    width?: Size; fontFamily?: string; fontStyle?: string; selectable?: boolean
  }, TapEvents, { default: Empty }>
  'ucs-toast': Contract<Empty, Empty, Empty, Feedback<Toast>>
}

export type UcsComponentName = keyof UcsComponents
export type UcsProps<N extends UcsComponentName> = UcsComponents[N]['props']
export type UcsEvents<N extends UcsComponentName> = UcsComponents[N]['events']
export type UcsSlots<N extends UcsComponentName> = UcsComponents[N]['slots']
export type UcsInstance<N extends UcsComponentName> = UcsComponents[N]['instance']
