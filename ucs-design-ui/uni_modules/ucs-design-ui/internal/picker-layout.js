import { computed } from 'vue'
import { getFontSize, getThemeColor } from '../core/config.js'

/** 五行选择器的内容与原生指示器共用行高。 */
export function usePickerLayout() {
  const rowHeight = computed(() => Math.max(48, getFontSize(16) * 1.5 + 16))
  const pickerStyle = computed(() => ({ height: `${rowHeight.value * 5}px` }))
  const indicatorStyle = computed(() => `height:${rowHeight.value}px;border-top-width:0.5px;border-bottom-width:0.5px;border-color:${getThemeColor(['gray-3', 'gray-4'])};`)
  return { rowHeight, pickerStyle, indicatorStyle }
}
