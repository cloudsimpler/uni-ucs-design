<template>
  <view class="ucs-page-tabbar">
    <view class="ucs-page-tabbar__content" :flatten="false">
      <view v-for="panel in panels" :key="panel.item.value" :flatten="false" class="ucs-page-tabbar__panel"
        :style="{ visibility: panel.item.value === current ? 'visible' : 'hidden', pointerEvents: panel.item.value === current ? 'auto' : 'none' }">
        <slot name="panel" :item="panel.item" :index="panel.index" :active="panel.item.value === current">
          <slot :name="panel.item.value" :item="panel.item" :index="panel.index" :active="panel.item.value === current" />
        </slot>
      </view>
    </view>
    <view v-if="items.length" class="ucs-page-tabbar__footer" :style="footerStyle">
      <view class="ucs-page-tabbar__bar" :style="{ minHeight: height + 'px' }">
        <view v-for="(item, index) in items" :key="item.value" class="ucs-page-tabbar__item" @tap="select(item)">
          <slot name="item" :item="item" :index="index" :active="item.value === current" :color="colorOf(item)">
            <view class="ucs-page-tabbar__symbol" :flatten="false">
              <ucs-icon v-if="iconOf(item)" :name="iconOf(item)" :size="iconSize" :base-font-size="iconSize" :color="colorOf(item)" />
              <view v-if="item.label" :style="{ marginTop: iconOf(item) ? '4px' : '0px' }">
                <ucs-text :text="item.label" :size="fontSize" :line-height="fontSize * 1.25" :color="colorOf(item)" :wrap="false" />
              </view>
              <view v-if="hasBadge(item)" class="ucs-page-tabbar__badge" :style="{ backgroundColor: danger }">
                <ucs-text :text="item.badge" :size="10" :line-height="14" color="#FFFFFF" />
              </view>
              <view v-else-if="item.dot" class="ucs-page-tabbar__dot" :style="{ backgroundColor: danger }" />
            </view>
          </slot>
        </view>
      </view>
      <ucs-safe-area v-if="props.safeAreaInsetBottom" />
    </view>
    <slot name="overlay" />
  </view>
</template>

<script setup>
  import { computed, reactive, shallowRef, watch, watchEffect, onBeforeUnmount } from 'vue'
  import { getThemeColor } from '../../core/config.js'

  /**
   * ucs-page-tabbar 底部导航页面。首次访问挂载，移除选项才释放面板。
   * @property {string} [modelValue=''] 当前选项，空值回退至首个可用项。
   * @property {Array<object>} [list=[]] value 唯一，支持 label、icon、activeIcon、badge、dot、disabled、data。
   * @property {string|string[]} [activeColor='primary-6'] 选中颜色。
   * @property {string|string[]} [inactiveColor] 未选中颜色。
   * @property {string|string[]} [backgroundColor] 导航与安全区域背景。
   * @property {number} [iconSize=24] 图标基础尺寸。
   * @property {number} [fontSize=12] 文字基础字号。
   * @property {number} [barHeight=50] 导航最小高度，不含安全区。
   * @property {boolean} [border=true] 顶部分隔线。
   * @property {boolean} [safeAreaInsetBottom=true] 底部安全区。
   * @property {function} [beforeChange] 用户切换前调用，支持 Promise，返回 false 或抛错阻止切换。
   * @slot panel 统一主体作用域插槽，提供 item、index、active，优先于动态具名插槽。
   * @slot [value] 主体，提供 item、index、active。隐藏后业务自行暂停任务。
   * @slot item 导航项，提供 item、index、active、color。
   * @slot overlay 独立于选项的全局浮层。
   * @event {string} update:modelValue 请求同步选中值。
   * @event {object} change 用户通过拦截后触发，提供 value、previousValue、index、item。
   * @event {object} reselect 重选当前项，提供 value、index、item。
   */
  const props = defineProps({
    modelValue: { type: String, default: '' },
    list: { type: Array, default: () => [] },
    activeColor: { type: [String, Array], default: 'primary-6' },
    inactiveColor: { type: [String, Array], default: () => ['gray-7', 'gray-8'] },
    backgroundColor: { type: [String, Array], default: () => ['#FFFFFF', '#141414'] },
    iconSize: { type: Number, default: 24 },
    fontSize: { type: Number, default: 12 },
    barHeight: { type: Number, default: 50 },
    border: { type: Boolean, default: true },
    safeAreaInsetBottom: { type: Boolean, default: true },
    beforeChange: { type: Function, default: null }
  })
  const emit = defineEmits(['update:modelValue', 'change', 'reselect'])
  const items = computed(() => {
    const seen = new Set(['item', 'overlay', 'panel', '_', '_ctx', '__vInternal', '__proto__', 'constructor', 'prototype'])
    return props.list.filter(item => {
      const key = item?.value
      if (typeof key !== 'string' || !key.trim() || seen.has(key) || key.startsWith('$')) return false
      seen.add(key)
      return true
    })
  })
  const current = computed(() => {
    let first = ''
    for (const item of items.value) {
      if (item.disabled) continue
      if (item.value === props.modelValue) return item.value
      if (!first) first = item.value
    }
    return first
  })

  // 访问记录只在首次进入或选项移除时变化。反复切换复用同一个面板数组。
  const visited = reactive(new Set())
  const panels = computed(() => {
    const result = []
    items.value.forEach((item, index) => {
      if (visited.has(item.value)) result.push({ item, index })
    })
    return result
  })
  const pending = shallowRef(null)
  // 批量排序结束后再清理，避免中间状态导致面板被卸载。
  watch(items, list => {
    const keys = new Set(list.map(item => item.value))
    for (const key of visited) {
      if (!keys.has(key)) visited.delete(key)
    }
  })
  watch([current, () => props.modelValue], ([value, model]) => {
    pending.value = null
    if (value && !visited.has(value)) visited.add(value)
    if (model !== value) emit('update:modelValue', value)
  }, { immediate: true })

  // 角标、文案或其他选项变化不撤销切换，按唯一值确认目标仍可用。
  watchEffect(() => {
    const request = pending.value
    if (!request) return
    const target = items.value.find(item => item.value === request.value)
    if (!target || target.disabled || props.beforeChange !== request.guard) pending.value = null
  })
  onBeforeUnmount(() => { pending.value = null })

  async function select(item) {
    if (pending.value || item.disabled) return
    const index = items.value.indexOf(item)
    if (index < 0) return
    const value = item.value
    if (value === current.value) {
      emit('reselect', { value, index, item })
      return
    }
    const change = { value, previousValue: current.value, index, item }
    if (props.beforeChange) {
      const request = { guard: props.beforeChange, value }
      pending.value = request
      try {
        const result = props.beforeChange(change)
        const allowed = typeof result?.then === 'function' ? await result : result
        if (pending.value !== request || allowed === false) return
      } catch (error) {
        if (pending.value === request) console.error('[ucs-page-tabbar] beforeChange', error)
        return
      } finally {
        if (pending.value === request) pending.value = null
      }
    }
    if (current.value !== change.previousValue) return
    const target = items.value.findIndex(entry => entry.value === value && !entry.disabled)
    if (target < 0) return
    emit('update:modelValue', value)
    emit('change', { ...change, index: target, item: items.value[target] })
  }
  const positive = (n, fallback) => Number.isFinite(n) && n > 0 ? n : fallback
  const iconSize = computed(() => positive(props.iconSize, 24))
  const fontSize = computed(() => positive(props.fontSize, 12))
  const height = computed(() => positive(props.barHeight, 50))
  const danger = computed(() => getThemeColor('danger-6'))
  const footerStyle = computed(() => ({
    backgroundColor: getThemeColor(props.backgroundColor),
    borderTopWidth: props.border ? '0.5px' : '0px',
    borderTopColor: getThemeColor(['gray-3', 'gray-4'])
  }))
  function colorOf(item) {
    return getThemeColor(item.disabled ? ['gray-5', 'gray-6'] : item.value === current.value ? props.activeColor : props.inactiveColor)
  }
  function iconOf(item) { return item.value === current.value && item.activeIcon ? item.activeIcon : item.icon }
  function hasBadge(item) { return Number.isFinite(item.badge) || (typeof item.badge === 'string' && !!item.badge.trim()) }
</script>

<style>
  .ucs-page-tabbar, .ucs-page-tabbar__panel { position: absolute; top: 0; right: 0; bottom: 0; left: 0; display: flex; flex-direction: column; overflow: hidden; }
  .ucs-page-tabbar__content { display: flex; position: relative; flex-direction: column; flex: 1; min-height: 0; overflow: hidden; }
  .ucs-page-tabbar__footer { display: flex; flex-direction: column; flex-shrink: 0; border-top-style: solid; }
  .ucs-page-tabbar__bar { display: flex; flex-direction: row; }
  .ucs-page-tabbar__item { display: flex; flex: 1; min-width: 0; flex-direction: column; align-items: center; justify-content: center; padding: 4px 0; }
  .ucs-page-tabbar__symbol { display: flex; position: relative; flex-direction: column; align-items: center; min-width: 0; flex-shrink: 1; overflow: visible; }
  .ucs-page-tabbar__badge { position: absolute; top: 0; left: 75%; min-width: 14px; box-sizing: border-box; padding: 0 4px; border-radius: 20px; display: flex; align-items: center; justify-content: center; }
  .ucs-page-tabbar__dot { position: absolute; top: 0; right: -5px; width: 7px; height: 7px; border-radius: 4px; }
</style>
