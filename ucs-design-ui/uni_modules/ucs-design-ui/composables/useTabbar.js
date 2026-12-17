import { reactive, ref } from 'vue'
import { isTabValue } from '../internal/tabbar.js'

/**
 * 按 value 操作底部导航。浅复制初始配置，后续直接编辑返回的响应式 list。
 * @param {{current?: string, list?: ReadonlyArray<import('../index.js').UcsPageTabbarItem>}} options
 */
export function useTabbar({ current = '', list = [] } = {}) {
  const tabs = reactive(list.map(item => ({ ...item })))
  const selected = ref(current || tabs.find(item => isTabValue(item.value))?.value || '')

  function find(value) {
    return isTabValue(value) && tabs.find(item => item?.value === value)
  }

  /** 设置数字或文字角标，数字 0 隐藏角标。 */
  function setBadge(value, badge) {
    const item = find(value)
    if (!item || !(typeof badge === 'string' || Number.isFinite(badge))) return false
    item.badge = badge
    return true
  }

  /** 清空角标，不改变红点状态。 */
  function clearBadge(value) {
    return setBadge(value, '')
  }

  /** 设置红点，角标存在时优先显示角标。 */
  function setDot(value, visible = true) {
    const item = find(value)
    if (!item || typeof visible !== 'boolean') return false
    item.dot = visible
    return true
  }

  return { current: selected, list: tabs, setBadge, clearBadge, setDot }
}
