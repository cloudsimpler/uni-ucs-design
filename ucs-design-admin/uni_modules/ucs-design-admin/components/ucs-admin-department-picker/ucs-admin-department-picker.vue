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
		:searchable="false"
		:confirm-disabled="!canConfirm"
		@confirm="confirm"
	>
		<el-table
			class="admin-tree-table"
			:indent="20"
			:data="tree.roots"
			row-key="_id"
			default-expand-all
			height="100%"
			:row-class-name="rowClass"
			@row-click="select"
		>
			<template #empty><ucs-admin-table-empty :image-size="70" description="暂无可选部门" /></template>
			<el-table-column label="部门名称" min-width="240" show-overflow-tooltip>
				<template #default="{ row }">
					<el-radio :model-value="draft" :value="row._id" @change="select(row)">
						{{ row.name }}
					</el-radio>
				</template>
			</el-table-column>
			<el-table-column prop="department_code" label="部门编码" width="200" show-overflow-tooltip />
		</el-table>
	</ucs-admin-picker-dialog>
</template>

<script setup>
import { computed, ref } from 'vue';
import { ElRadio, ElTable, ElTableColumn } from 'element-plus';
import 'element-plus/es/components/table/style/css.mjs';
import '../../common/styles/tree-table.css';
import 'element-plus/es/components/radio/style/css.mjs';

const props = defineProps({ modelValue: String, departments: { type: Array, required: true }, disabled: Boolean });
const emit = defineEmits(['update:modelValue']);
const visible = ref(false);
const draft = ref('');
const selected = computed(() => {
	if (!props.modelValue) return [];
	const row = props.departments.find(item => item._id === props.modelValue);
	const name = row ? row.name + (row.disabled ? '（停用）' : '') : '原部门（请核实）';
	return [{ id: props.modelValue, name, title: row?.label }];
});

const tree = computed(() => {
	const nodes = new Map();
	for (const row of props.departments) {
		if (!row.disabled) nodes.set(row._id, { ...row, children: [] });
	}
	const roots = [];
	for (const node of nodes.values()) {
		if (node.parent_id) nodes.get(node.parent_id)?.children.push(node);
		else roots.push(node);
	}
	return { nodes, roots };
});
const canConfirm = computed(() => !props.disabled && tree.value.nodes.has(draft.value));

function open() {
	draft.value = tree.value.nodes.has(props.modelValue) ? props.modelValue : '';
	visible.value = true;
}
function rowClass({ row }) {
	return row._id === draft.value ? 'is-picked' : '';
}
function select(row) {
	draft.value = row._id;
}
function confirm() {
	if (!canConfirm.value) return;
	emit('update:modelValue', draft.value);
	visible.value = false;
}
</script>
