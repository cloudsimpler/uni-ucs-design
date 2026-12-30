<template>
	<AdminPickerDialog
		v-model="dialogVisible"
		:title="title"
		width="1000px"
		placeholder="账号、姓名或手机号"
		:page="page"
		:page-size="pageSize"
		:total="total"
		:loading="loading"
 :saving="saving"
		:confirm-disabled="!selected.length || selected.some(isDisabled) || !!error"
		@update:page="changePage"
		@update:page-size="changePageSize"
		@search="search"
		@confirm="confirm"
	>
		<el-table
			:data="users"
			row-key="_id"
			height="100%"
			:row-class-name="rowClass"
			@row-click="selectUser"
		>
			<template #empty>
				<ucs-admin-table-empty :loading="loading" :image-size="70" :error="error" description="暂无符合条件的系统用户" />
			</template>
			<el-table-column label="选择" width="70" align="center">
				<template #default="{ row }">
					<span @click.stop>
						<el-checkbox
							v-if="multiple"
							:model-value="isSelected(row)"
							:disabled="isDisabled(row) || loading || saving"
							:aria-label="'选择' + getUserLabel(row)"
							@change="selectUser(row)"
						/>
						<el-radio
							v-else
							:model-value="selected[0]?._id || ''"
							:value="row._id"
							:disabled="isDisabled(row) || loading"
							:aria-label="'选择' + getUserLabel(row)"
							@change="selectUser(row)"
						>
							<span />
						</el-radio>
					</span>
				</template>
			</el-table-column>
			<el-table-column v-for="column in memberColumns" :key="column.key" v-bind="column">
				<template #default="{ row }"><MemberCell :field="column.key" :row="row" /></template>
			</el-table-column>
		</el-table>
	</AdminPickerDialog>
</template>
<script setup>
import AdminPickerDialog from '../ucs-admin-picker-dialog/ucs-admin-picker-dialog.vue';
import MemberCell from '../ucs-admin-member-dialog/member-cell.vue';
import { memberColumns } from '../ucs-admin-member-dialog/member-columns.js';
import { resolveUserAvatars } from '../../common/avatar.js';
import { tableLoadError } from '../../common/session-errors.js';
import { PAGE_SIZE } from '../../common/pagination.js';
import { ref, computed, watch, onBeforeUnmount } from 'vue';
import {
	ElCheckbox,
	ElMessage,
	ElRadio,
	ElTable,
	ElTableColumn
} from 'element-plus';
const props = defineProps({
	modelValue: { type: [String, Array], default: '' },
	visible: { type: Boolean, default: false },
	title: { type: String, default: '选择系统用户' },
	multiple: { type: Boolean, default: false },
 saving: Boolean,
 closeOnConfirm: { type: Boolean, default: true },
	limit: { type: Number, default: 0 },
	disabledIds: { type: Array, default: () => [] },
	selectedUsers: { type: Array, default: () => [] },
	fetchUsers: { type: Function, required: true }
});
const emit = defineEmits(['update:modelValue', 'update:visible', 'confirm']);
const dialogVisible = computed({ get: () => props.visible, set: (value) => emit('update:visible', value) });
const users = ref([]),
	loading = ref(false),
	error = ref(''),
	appliedKeyword = ref(''),
	page = ref(1),
	pageSize = ref(PAGE_SIZE),
	total = ref(0),
	selected = ref([]);
let requestId = 0;
const getUserLabel = (user) => user.nickname || user.username || user._id;
const isDisabled = (row) => props.disabledIds.includes(row._id);
const isSelected = (row) => selected.value.some((user) => user._id === row._id);
const rowClass = ({ row }) => (isDisabled(row) ? 'is-locked' : isSelected(row) ? 'is-picked' : '');
function selectUser(row) {
	if (loading.value || props.saving || isDisabled(row)) return;
	if (!props.multiple) {
		selected.value = [{ ...row }];
		return;
	}
	if (isSelected(row)) {
		selected.value = selected.value.filter((user) => user._id !== row._id);
		return;
	}
	if (props.limit > 0 && selected.value.length >= props.limit) {
		ElMessage.warning(`最多选择 ${props.limit} 人`);
		return;
	}
	selected.value = [...selected.value, { ...row }];
}
function confirm() {
	if (
		props.saving || !selected.value.length ||
		selected.value.some(isDisabled) ||
		loading.value ||
		error.value ||
		(props.multiple && props.limit > 0 && selected.value.length > props.limit)
	)
		return;
	const chosen = selected.value.map((user) => ({ ...user }));
	emit('update:modelValue', props.multiple ? chosen.map((user) => user._id) : chosen[0]._id);
	emit('confirm', props.multiple ? chosen : chosen[0]);
	if (props.closeOnConfirm) dialogVisible.value = false;
}
function search(value) {
 if (loading.value || props.saving) return;
	appliedKeyword.value = value;
	page.value = 1;
	loadUsers();
}
function changePage(value) {
	if (loading.value || props.saving || value === page.value) return;
	page.value = value;
	loadUsers();
}
function changePageSize(value) {
 if (loading.value || props.saving) return;
	pageSize.value = value;
	page.value = 1;
	loadUsers();
}
async function loadUsers() {
	const id = ++requestId;
	loading.value = true;
	error.value = '';
	try {
		const result = await props.fetchUsers({ keyword: appliedKeyword.value, current: page.value, size: pageSize.value });
		if (result.errCode) throw result;
 const resolved = await resolveUserAvatars(result.data, uniCloud).catch(() => result.data);
 if (id !== requestId) return;
 users.value = resolved;
		total.value = result.total;
		page.value = result.current;
		selected.value = selected.value.map((user) => ({ ...(result.data.find((row) => row._id === user._id) || user) }));
	} catch (e) {
		if (id === requestId) {
			error.value = tableLoadError(e);
			users.value = [];
			total.value = 0;
		}
	} finally {
		if (id === requestId) loading.value = false;
	}
}
watch(
	() => props.visible,
	(visible) => {
		requestId++;
		if (!visible) {
			loading.value = false;
			return;
		}
		appliedKeyword.value = '';
		page.value = 1;
		pageSize.value = PAGE_SIZE;
		users.value = [];
		total.value = 0;
		error.value = '';
		const ids = [...new Set((Array.isArray(props.modelValue) ? props.modelValue : [props.modelValue]).filter(Boolean))];
		selected.value = (props.multiple ? ids : ids.slice(0, 1)).map((id) => ({
			...(props.selectedUsers.find((user) => user._id === id) || { _id: id })
		}));
		loadUsers();
	},
	{ immediate: true }
);
onBeforeUnmount(() => {
	requestId++;
});
</script>
