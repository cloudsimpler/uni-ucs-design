<template>
	<ucs-admin-picker-input
		label="所属部门"
		:items="selected"
		:disabled="disabled"
		@open="open"
		@remove="emit('update:modelValue', '')"
	/>
	<ucs-admin-picker-dialog
		v-model="visible"
		title="选择所属部门"
		placeholder="部门名称或编码"
		:confirm-disabled="disabled || !draft || byId.get(draft)?.disabled !== false"
		@search="search"
		@confirm="confirm"
	>
		<el-table
			:key="query"
			:data="tree"
			row-key="_id"
			default-expand-all
			:height="PICKER_TABLE_HEIGHT"
			:row-class-name="rowClass"
			@row-click="select"
		>
			<template #empty><el-empty :image-size="70" description="暂无符合条件的部门" /></template>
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
	</ucs-admin-picker-dialog>
</template>

<script setup>
import { PICKER_TABLE_HEIGHT } from '../../common/picker.js';
import { computed, ref } from 'vue';
import { ElRadio, ElTable, ElTableColumn, ElTag, ElEmpty } from 'element-plus';
import 'element-plus/es/components/empty/style/css.mjs';
import 'element-plus/es/components/table/style/css.mjs';
import 'element-plus/es/components/radio/style/css.mjs';
import 'element-plus/es/components/tag/style/css.mjs';

const props = defineProps({ modelValue: String, departments: { type: Array, required: true }, disabled: Boolean });
const emit = defineEmits(['update:modelValue']);
const visible = ref(false);
const draft = ref('');
const query = ref('');
const byId = computed(() => new Map(props.departments.map((row) => [row._id, row])));
const selected = computed(() => {
	if (!props.modelValue) return [];
	const row = byId.value.get(props.modelValue);
	return [{ id: props.modelValue, name: row?.name || '原部门（请核实）', title: row?.label }];
});

const tree = computed(() => {
	const included = new Set();
	for (const row of props.departments) {
		if (query.value && ![row.name, row.code].some((text) => text?.toLowerCase().includes(query.value))) continue;
		// 搜索结果保留上级路径，同名部门也能区分。
		let current = row;
		while (current && !included.has(current._id)) {
			included.add(current._id);
			current = byId.value.get(current.parent_id);
		}
	}
	const nodes = new Map(
		props.departments.filter((row) => included.has(row._id)).map((row) => [row._id, { ...row, children: [] }])
	);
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
	return roots;
});

function search(value) {
	query.value = value.toLowerCase();
}
function open() {
	query.value = '';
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
