<template>
  <view v-if="$slots.default || visible" class="ucs-badge" :flatten="false">
    <slot />
    <view v-if="visible" :class="label ? 'ucs-badge__label' : 'ucs-badge__dot'"
      :flatten="false" :style="[markerStyle, $slots.default ? anchorStyle : {}]">
      <ucs-text v-if="label" :text="label" :size="size" :color="props.color" :wrap="false" />
    </view>
  </view>
</template>

<script setup>
  import { computed } from 'vue'
  import { getLineHeight, getThemeColor } from '../../core/config.js'

  /**
   * ucs-badge 数字、文字角标及红点。有效内容优先于红点。
   * @property {string|number} [value=''] 数字或文字，字符串去除首尾空白。
   * @property {boolean} [dot=false] 没有有效内容时显示红点。
   * @property {number} [max=0] 正数限制数字显示上限，0 不限制，字符串原样显示。
   * @property {boolean} [showZero=false] 显示数字 0，字符串 '0' 始终显示。
   * @property {string|string[]} [color='#FFFFFF'] 文字颜色。
   * @property {string|string[]} [backgroundColor='danger-6'] 角标和红点背景。
   * @property {number} [fontSize=10] 基础字号，跟随全局字号偏移。
   * @property {number} [dotSize=7] 红点直径，固定 px。
   * @property {number} [offsetX=0] 包裹模式水平偏移，正数向右。
   * @property {number} [offsetY=0] 包裹模式垂直偏移，正数向下。
   * @slot default 被标记内容。省略时角标独立参与布局。
   */
  const props = defineProps({
    value: { type: [String, Number], default: '' },
    dot: { type: Boolean, default: false },
    max: { type: Number, default: 0 },
    showZero: { type: Boolean, default: false },
    color: { type: [String, Array], default: '#FFFFFF' },
    backgroundColor: { type: [String, Array], default: 'danger-6' },
    fontSize: { type: Number, default: 10 },
    dotSize: { type: Number, default: 7 },
    offsetX: { type: Number, default: 0 },
    offsetY: { type: Number, default: 0 }
  })
  const positive = (n, fallback) => Number.isFinite(n) && n > 0 ? n : fallback
  const size = computed(() => positive(props.fontSize, 10))
  const label = computed(() => {
    const { value, max, showZero } = props
    if (typeof value === 'string') return value.trim()
    if (!Number.isFinite(value) || (value === 0 && !showZero)) return ''
    return value > positive(max, Infinity) ? String(max) + '+' : String(value)
  })
  const visible = computed(() => !!label.value || props.dot)
  const diameter = computed(() => label.value
    ? Math.max(16, Math.ceil(getLineHeight(size.value)))
    : positive(props.dotSize, 7))
  const markerStyle = computed(() => ({
    backgroundColor: getThemeColor(props.backgroundColor),
    height: diameter.value + 'px',
    minWidth: diameter.value + 'px',
    borderRadius: diameter.value / 2 + 'px'
  }))
  const anchorStyle = computed(() => ({
    position: 'absolute',
    top: ((Number.isFinite(props.offsetY) ? props.offsetY : 0) - diameter.value / 2) + 'px',
    right: (Number.isFinite(props.offsetX) ? -props.offsetX : 0) + 'px',
    transform: 'translateX(50%)'
  }))
</script>

<style>
  .ucs-badge { display: flex; position: relative; flex-direction: column; overflow: visible; }
  .ucs-badge__label, .ucs-badge__dot { display: flex; align-self: center; align-items: center; justify-content: center; flex-shrink: 0; box-sizing: border-box; pointer-events: none; }
  .ucs-badge__label { padding: 0 4px; }
</style>
