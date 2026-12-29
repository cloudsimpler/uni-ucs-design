<template>
	<div v-loading="loading" class="admin-permission-tree" :aria-busy="loading">
		<div v-if="!loading && error" class="tree-message">
			<el-button link type="primary" @click="emit('retry')">菜单权限加载失败，点击重试</el-button>
		</div>
		<el-tree v-else-if="!loading" :data="nodes" node-key="key" aria-label="菜单权限"
			:expand-on-click-node="false" :empty-text="emptyText">
			<template #default="{ data }">
				<el-checkbox
					:model-value="states.get(data.key)?.checked"
					:indeterminate="states.get(data.key)?.partial"
					:disabled="disabled || data.disabled"
					@click.stop
					@change="emit('toggle', data, $event)"
				>
					<span>{{ data.label }}</span>
					<el-tag v-if="data.builtin" class="builtin-tag" size="small" type="info">内置功能</el-tag>
					<small v-if="data.permissionId" class="permission-code">{{ data.permissionId }}</small>
				</el-checkbox>
			</template>
		</el-tree>
	</div>
</template>

<script setup>
import { ElButton, ElCheckbox, ElTag, ElTree } from 'element-plus';
import { vLoading } from '../../common/directives/loading.js';

defineProps({
	nodes: { type: Array, required: true },
	states: { type: Map, required: true },
	loading: Boolean,
	error: Boolean,
	disabled: Boolean,
	emptyText: { type: String, default: '暂无可分配页面' }
});
const emit = defineEmits(['toggle', 'retry']);
</script>

<style scoped>
.admin-permission-tree[aria-busy="true"], .tree-message {
	min-height: 120px;
}
.tree-message {
	display: grid;
	place-items: center;
}
.admin-permission-tree :deep(.el-tree) {
	--el-tree-node-content-height: 36px;
}
.builtin-tag {
	margin-left: 8px;
	vertical-align: middle;
}
.permission-code {
	margin-left: 12px;
	font-size: 12px;
	color: var(--el-text-color-secondary);
}
</style>
