<template>
	<div class="admin-color-field">
		<el-color-picker
			:model-value="modelValue || fallback"
			:aria-label="label"
			color-format="hex"
			:predefine="themePresetColors"
			@update:model-value="emit('update:modelValue', normalizeTenantThemeColor($event))"
		/>
		<span>{{ modelValue || emptyLabel }}</span>
	</div>
</template>

<script setup>
import { ElColorPicker } from 'element-plus';
import 'element-plus/es/components/color-picker/style/css.mjs';
import { normalizeTenantThemeColor, themePresetColors } from '../../common/tenant-theme.js';

defineProps({
	modelValue: String,
	label: { type: String, required: true },
	fallback: { type: String, default: '' },
	emptyLabel: { type: String, default: '未设置颜色' }
});
const emit = defineEmits(['update:modelValue']);
</script>

<style scoped>
.admin-color-field {
	display: flex;
	align-items: center;
	gap: 12px;
	min-height: 40px;
	font-size: 13px;
	color: var(--el-text-color-secondary);
}
</style>
