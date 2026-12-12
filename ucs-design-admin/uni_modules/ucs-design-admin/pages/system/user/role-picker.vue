<template>
	<ucs-admin-picker-input label="角色" :items="selectedRoles" :disabled="disabled" @open="open" @remove="removeRole" />
	<el-dialog v-model="visible" title="选择角色" width="760px" align-center append-to-body
		class="admin-form-dialog role-picker-dialog" :close-on-click-modal="false">
		<div class="role-search">
			<el-input v-model="keyword" :prefix-icon="Search" placeholder="角色名称或角色标识" clearable
				@input="page = 1" @keydown.enter.prevent.stop />
		</div>
		<el-table :data="rows" row-key="role_id" :height="340" class="role-table" empty-text="暂无符合条件的角色"
			:row-class-name="({ row }) => draft.has(row.role_id) ? 'is-picked' : ''" @row-click="toggle">
			<el-table-column label="选择" width="70" align="center">
				<template #default="{ row }">
					<span @click.stop>
						<el-checkbox :model-value="draft.has(row.role_id)" :disabled="locked(row)"
							:aria-label="row.role_name" @change="toggle(row)" />
					</span>
				</template>
			</el-table-column>
			<el-table-column prop="role_name" label="角色名称" min-width="160" show-overflow-tooltip />
			<el-table-column prop="role_id" label="角色标识" min-width="160" show-overflow-tooltip />
		</el-table>
		<template #footer>
			<div class="role-footer">
				<el-pagination v-model:current-page="page" v-model:page-size="size" background
					:total="filtered.length" :page-sizes="[20, 40, 60, 80, 100]" :pager-count="5"
					layout="total, sizes, prev, pager, next" @size-change="page = 1" />
				<div class="role-footer-actions">
					<el-button @click="visible = false">取消</el-button>
					<el-button type="primary" :disabled="disabled" @click="confirm">确认选择</el-button>
				</div>
			</div>
		</template>
	</el-dialog>
</template>

<script setup>
import { computed, ref } from 'vue';
import { ElButton, ElCheckbox, ElDialog, ElInput, ElPagination, ElTable, ElTableColumn } from 'element-plus';
import { Search } from '@element-plus/icons-vue';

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
const size = ref(20);
const draft = ref(new Set());
const byId = computed(() => new Map(props.roles.map(role => [role.role_id, role])));
const selectedRoles = computed(() => props.modelValue.map(id => {
	const role = byId.value.get(id);
	return { id, name: role?.role_name || id, locked: locked(role) };
}));
const filtered = computed(() => {
	const query = keyword.value.trim().toLowerCase();
	return props.roles.filter(role => [role.role_name, role.role_id].some(value => value?.toLowerCase().includes(query)));
});
const rows = computed(() => filtered.value.slice((page.value - 1) * size.value, page.value * size.value));
const locked = role => !role || role.assignable === false || (props.root && role.role_id === 'admin');
function removeRole(id) {
	if (props.disabled || locked(byId.value.get(id))) return;
	emit('update:modelValue', props.modelValue.filter(value => value !== id));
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

<style scoped>
:global(.el-dialog.admin-form-dialog.role-picker-dialog > .el-dialog__body) { padding: 0; }
.role-search { padding: 12px var(--admin-dialog-inset); }
.role-search .el-input { max-width: 260px; }
.role-table { --el-table-header-bg-color: var(--el-fill-color-light); }
.role-table :deep(.el-table__row) { cursor: pointer; }
.role-table :deep(.is-picked) { --el-table-tr-bg-color: var(--el-color-primary-light-9); }
.role-footer { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 12px; width: 100%; }
.role-footer .el-pagination { max-width: 100%; overflow-x: auto; }
.role-footer :deep(.el-pagination__sizes .el-select) { width: 128px; }
.role-footer-actions { display: flex; align-items: center; gap: 8px; margin-inline-start: auto; }
</style>
