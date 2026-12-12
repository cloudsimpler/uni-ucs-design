<template>
	<ucs-admin-picker-input label="所属部门" :items="selected" :disabled="disabled" @open="open" @remove="emit('update:modelValue', '')" />
	<el-dialog v-model="visible" title="选择所属部门" width="760px" align-center append-to-body
		class="admin-form-dialog department-picker-dialog" :close-on-click-modal="false">
		<div class="department-search">
			<el-input v-model="keyword" :prefix-icon="Search" placeholder="部门名称或编码" clearable
				@keydown.enter.prevent.stop="search" @clear="reset" />
			<el-button type="primary" @click="search">查询</el-button>
			<el-button @click="reset">重置</el-button>
		</div>
		<el-table :key="query" :data="tree.roots" row-key="_id" default-expand-all :height="340"
			class="department-table" empty-text="暂无符合条件的部门" :row-class-name="rowClass" @row-click="select">
			<el-table-column label="部门名称" min-width="240" show-overflow-tooltip>
				<template #default="{ row }">
					<el-radio :model-value="draft" :value="row._id" :disabled="row.disabled" @change="select(row)">
						{{ row.name }}
					</el-radio>
				</template>
			</el-table-column>
			<el-table-column prop="code" label="部门编码" min-width="140" show-overflow-tooltip />
			<el-table-column label="状态" width="100" align="center">
				<template #default="{ row }">
					<el-tag size="small" :type="row.disabled ? 'info' : 'success'">{{ row.disabled ? '停用' : '启用' }}</el-tag>
				</template>
			</el-table-column>
		</el-table>
		<template #footer>
			<div class="department-footer">
				<span>共 {{ tree.total }} 个部门</span>
				<el-button @click="visible = false">取消</el-button>
				<el-button type="primary" :disabled="disabled || !draft || byId.get(draft)?.disabled !== false"
					@click="confirm">确认选择</el-button>
			</div>
		</template>
	</el-dialog>
</template>

<script setup>
import { computed, ref } from 'vue';
import { ElButton, ElDialog, ElInput, ElRadio, ElTable, ElTableColumn, ElTag } from 'element-plus';
import { Search } from '@element-plus/icons-vue';

const props = defineProps({ modelValue: String, departments: { type: Array, required: true }, disabled: Boolean });
const emit = defineEmits(['update:modelValue']);
const visible = ref(false);
const draft = ref('');
const keyword = ref('');
const query = ref('');
const byId = computed(() => new Map(props.departments.map(row => [row._id, row])));
const selected = computed(() => {
	if (!props.modelValue) return [];
	const row = byId.value.get(props.modelValue);
	return [{ id: props.modelValue, name: row?.name || '原部门（请核实）', title: row?.label }];
});

const tree = computed(() => {
	const included = new Set();
	for (const row of props.departments) {
		if (query.value && ![row.name, row.code].some(text => text?.toLowerCase().includes(query.value))) continue;
		// 搜索结果保留上级路径，同名部门也能区分。
		let current = row;
		while (current && !included.has(current._id)) {
			included.add(current._id);
			current = byId.value.get(current.parent_id);
		}
	}
	const nodes = new Map(props.departments.filter(row => included.has(row._id))
		.map(row => [row._id, { ...row, children: [] }]));
	const roots = [];
	for (const node of nodes.values()) {
		const parent = nodes.get(node.parent_id);
		const seen = new Set([node._id]);
		let current = parent;
		while (current && !seen.has(current._id)) {
			seen.add(current._id);
			current = nodes.get(current.parent_id);
		}
		if (parent && !current) parent.children.push(node);
		else roots.push(node);
	}
	return { roots, total: nodes.size };
});

function search() { query.value = keyword.value.trim().toLowerCase(); }
function reset() { keyword.value = query.value = ''; }
function open() {
	reset();
	draft.value = props.modelValue || '';
	visible.value = true;
}
function rowClass({ row }) {
	return row.disabled ? 'is-locked' : row._id === draft.value ? 'is-picked' : '';
}
function select(row) {
	if (!row.disabled) draft.value = row._id;
}
function confirm() {
	emit('update:modelValue', draft.value);
	visible.value = false;
}
</script>

<style scoped>
:global(.el-dialog.admin-form-dialog.department-picker-dialog > .el-dialog__body) { padding: 0; }
.department-search, .department-footer { display: flex; align-items: center; gap: 8px; }
.department-search { padding: 12px var(--admin-dialog-inset); }
.department-search .el-input { max-width: 260px; min-width: 0; }
.department-search .el-button + .el-button, .department-footer .el-button + .el-button { margin-left: 0; }
.department-table { --el-table-header-bg-color: var(--el-fill-color-light); }
.department-table :deep(.el-table__row) { cursor: pointer; }
.department-table :deep(.is-locked) { cursor: not-allowed; color: var(--el-text-color-placeholder); }
.department-table :deep(.is-picked) { --el-table-tr-bg-color: var(--el-color-primary-light-9); }
.department-footer { width: 100%; }
.department-footer > span { margin-right: auto; color: var(--el-text-color-regular); }
</style>
