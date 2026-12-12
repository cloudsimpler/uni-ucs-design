<template>
	<ucs-admin-picker-input label="角色" :items="selectedRoles" :disabled="disabled" @open="open" @remove="removeRole" />
	<ucs-admin-picker-dialog
		v-model="visible"
		title="选择角色"
		placeholder="角色名称或角色标识"
		v-model:page="page"
		:page-size="size"
		:total="filtered.length"
		:confirm-disabled="disabled"
		@update:page-size="changePageSize"
		@search="search"
		@confirm="confirm"
	>
		<el-table
			:data="rows"
			row-key="role_id"
			:height="PICKER_TABLE_HEIGHT"
			:row-class-name="({ row }) => (locked(row) ? 'is-locked' : draft.has(row.role_id) ? 'is-picked' : '')"
			@row-click="toggle"
		>
			<template #empty><el-empty :image-size="70" description="暂无符合条件的角色" /></template>
			<el-table-column label="选择" width="70" align="center">
				<template #default="{ row }">
					<span @click.stop>
						<el-checkbox
							:model-value="draft.has(row.role_id)"
							:disabled="locked(row)"
							:aria-label="row.role_name"
							@change="toggle(row)"
						/>
					</span>
				</template>
			</el-table-column>
			<el-table-column prop="role_name" label="角色名称" min-width="160" show-overflow-tooltip />
			<el-table-column prop="role_id" label="角色标识" min-width="160" show-overflow-tooltip />
		</el-table>
	</ucs-admin-picker-dialog>
</template>

<script setup>
import { PAGE_SIZE } from '../../common/pagination.js';
import { PICKER_TABLE_HEIGHT } from '../../common/picker.js';
import { computed, ref } from 'vue';
import { ElCheckbox, ElTable, ElTableColumn, ElEmpty } from 'element-plus';
import 'element-plus/es/components/empty/style/css.mjs';
import 'element-plus/es/components/table/style/css.mjs';
import 'element-plus/es/components/checkbox/style/css.mjs';

const props = defineProps({
	modelValue: { type: Array, default: () => [] },
	roles: { type: Array, default: () => [] },
	root: Boolean,
	disabled: Boolean
});
const emit = defineEmits(['update:modelValue']);
const visible = ref(false);
const keyword = ref('');
const page = ref(1);
const size = ref(PAGE_SIZE);
const draft = ref(new Set());
const byId = computed(() => new Map(props.roles.map((role) => [role.role_id, role])));
const selectedRoles = computed(() =>
	props.modelValue.map((id) => {
		const role = byId.value.get(id);
		return { id, name: role?.role_name || id, locked: locked(role) };
	})
);
const filtered = computed(() => {
	const query = keyword.value.trim().toLowerCase();
	return props.roles.filter((role) =>
		[role.role_name, role.role_id].some((value) => value?.toLowerCase().includes(query))
	);
});
const rows = computed(() => filtered.value.slice((page.value - 1) * size.value, page.value * size.value));
const locked = (role) => !role || role.assignable === false || (props.root && role.role_id === 'admin');
function removeRole(id) {
	if (props.disabled || locked(byId.value.get(id))) return;
	emit(
		'update:modelValue',
		props.modelValue.filter((value) => value !== id)
	);
}

function search(value) {
	keyword.value = value;
	page.value = 1;
}
function changePageSize(value) {
	size.value = value;
	page.value = 1;
}
function open() {
	if (props.disabled) return;
	draft.value = new Set(props.modelValue);
	keyword.value = '';
	page.value = 1;
	visible.value = true;
}

function toggle(role) {
	if (locked(role)) return;
	const id = role.role_id;
	if (draft.value.has(id)) draft.value.delete(id);
	else draft.value.add(id);
}

function confirm() {
	emit('update:modelValue', [...draft.value]);
	visible.value = false;
}
</script>
