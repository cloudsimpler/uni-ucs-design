<template>
	<el-result class="admin-exception" :class="{ 'is-error': icon === 'error' }" role="status" :icon="icon" :title="title" :sub-title="description">
		<template v-if="retry || $slots.default" #extra>
			<div class="exception-actions">
				<el-button v-if="retry" type="primary" :loading="loading" :disabled="disabled" @click="$emit('retry')">重新加载</el-button>
				<slot />
			</div>
		</template>
	</el-result>
</template>

<script setup>
import { ElButton, ElResult } from 'element-plus';
import 'element-plus/es/components/button/style/css.mjs';
import 'element-plus/es/components/result/style/css.mjs';

defineProps({
	title: { type: String, required: true },
	description: String,
	icon: { type: String, default: 'warning' },
	retry: Boolean,
	loading: Boolean,
	disabled: Boolean
});
defineEmits(['retry']);
</script>

<style scoped>
.admin-exception.el-result {
	--el-result-icon-font-size: 56px;
	--el-result-title-font-size: 20px;
	width: 100%;
	min-height: 100%;
	overflow-wrap: anywhere;
}
.admin-exception :deep(.el-result__icon svg) { color: var(--el-color-warning); }
.admin-exception.is-error :deep(.el-result__icon svg) { color: var(--el-color-danger); }
.admin-exception :deep(.el-result__subtitle p) {
	font-size: 14px;
	color: var(--el-text-color-secondary);
}
.exception-actions {
	display: flex;
	justify-content: center;
	flex-wrap: wrap;
	gap: 12px;
}
.exception-actions :deep(.el-button + .el-button) { margin-left: 0; }
</style>
