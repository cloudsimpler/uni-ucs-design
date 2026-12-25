<template>
	<ucs-admin-picker-input label="角色" :items="selectedRoles" :disabled="disabled" @open="open" @remove="removeRole" />
	<ucs-admin-picker-dialog
		v-model="visible"
		title="选择角色"
		placeholder="角色名称或角色标识"
		:page="page"
		:loading="loading"
		@update:page="load"
		:page-size="size"
		:total="total"
		:confirm-disabled="disabled || !!error"
		@update:page-size="changePageSize"
		@search="search"
		@confirm="confirm"
	>
		<el-table
			:data="rows"
			row-key="role_id"
			height="100%"
			:row-class-name="({ row }) => (locked(row) ? 'is-locked' : draft.has(row.role_id) ? 'is-picked' : '')"
			@row-click="toggle"
		>
			<template #empty><ucs-admin-table-empty :loading="loading" :image-size="70" :error="error" description="暂无符合条件的角色" /></template>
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
import { useRoleOptions } from '../../common/use-role-options.js';
import { computed, ref, watch } from 'vue';
import { ElCheckbox, ElTable, ElTableColumn } from 'element-plus';
import 'element-plus/es/components/table/style/css.mjs';
import 'element-plus/es/components/checkbox/style/css.mjs';

const props = defineProps({
	modelValue: { type: Array, default: () => [] },
	request: { type: Function, required: true },
	roles: { type: Array, default: () => [] },
	root: Boolean,
	disabled: Boolean
});
const emit = defineEmits(['update:modelValue']);
const visible = ref(false);
const { rows, loading, error, page, size, total, load, search, reset } = useRoleOptions(props.request);
const draft = ref(new Set());
const byId = ref(new Map());
watch(() => props.roles, roles => {
	byId.value = new Map(roles.map(role => [role.role_id, role]));
}, { immediate: true });
watch(visible, open => { if (!open) reset(); });
const selectedRoles = computed(() =>
	props.modelValue.map((id) => {
		const role = byId.value.get(id);
		return { id, name: role?.role_name || id, locked: locked(role) };
	})
);
const locked = (role) => !role || role.assignable === false || (props.root && role.role_id === 'admin');
function removeRole(id) {
	if (props.disabled || locked(byId.value.get(id))) return;
	emit(
		'update:modelValue',
		props.modelValue.filter((value) => value !== id)
	);
}

function changePageSize(value) {
	size.value = value;
	load(1);
}
function open() {
	if (props.disabled) return;
	draft.value = new Set(props.modelValue);
	search();
	visible.value = true;
}

function toggle(role) {
	if (locked(role)) return;
	const id = role.role_id;
	if (draft.value.has(id)) draft.value.delete(id);
	else {
		byId.value.set(id, role);
		draft.value.add(id);
	}
}

function confirm() {
	emit('update:modelValue', [...draft.value]);
	visible.value = false;
}
</script>
