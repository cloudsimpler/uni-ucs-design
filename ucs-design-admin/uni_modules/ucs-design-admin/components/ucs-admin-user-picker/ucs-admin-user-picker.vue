<template>
	<ucs-admin-picker-dialog
		v-model="dialogVisible"
		:title="title"
		width="1040px"
		placeholder="昵称、账号、手机号"
		:page="page"
		:page-size="pageSize"
		:total="total"
		:loading="loading"
		:confirm-disabled="!selected.length || selected.some(isDisabled) || !!error"
		@update:page="changePage"
		@update:page-size="changePageSize"
		@search="search"
		@confirm="confirm"
	>
		<el-alert v-if="error" class="user-picker-error" :title="error" type="error" :closable="false" />
		<el-table
			:data="users"
			v-loading="loading"
			row-key="_id"
			:height="PICKER_TABLE_HEIGHT"
			:row-class-name="rowClass"
			@row-click="selectUser"
		>
			<template #empty>
				<el-empty :image-size="70" :description="error ? '加载失败，请重试' : '暂无符合条件的系统用户'" />
			</template>
			<el-table-column label="选择" width="70" align="center">
				<template #default="{ row }">
					<span @click.stop>
						<el-checkbox
							v-if="multiple"
							:model-value="isSelected(row)"
							:disabled="isDisabled(row) || loading"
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
			<el-table-column label="账号" min-width="140" show-overflow-tooltip>
				<template #default="{ row }">{{ row.username || '—' }}</template>
			</el-table-column>
			<el-table-column label="昵称" min-width="120" show-overflow-tooltip>
				<template #default="{ row }">{{ row.nickname || '—' }}</template>
			</el-table-column>
			<el-table-column label="性别" width="75" align="center">
				<template #default="{ row }">{{ row.gender === 1 ? '男' : row.gender === 2 ? '女' : '—' }}</template>
			</el-table-column>
			<el-table-column label="部门" min-width="140" show-overflow-tooltip>
				<template #default="{ row }">{{ row.department_names?.join('、') || '—' }}</template>
			</el-table-column>
			<el-table-column label="角色" min-width="170">
				<template #default="{ row }">
					<div v-if="row.role_names?.length" class="user-picker-roles">
						<el-tag v-for="(name, index) in row.role_names" :key="index" size="small">{{ name }}</el-tag>
					</div>
					<span v-else>未分配</span>
				</template>
			</el-table-column>
			<el-table-column label="手机号" min-width="140">
				<template #default="{ row }">{{ row.mobile || '—' }}</template>
			</el-table-column>
		</el-table>
	</ucs-admin-picker-dialog>
</template>
<script setup>
import { PAGE_SIZE } from '../../common/pagination.js';
import { PICKER_TABLE_HEIGHT } from '../../common/picker.js';
import { ref, computed, watch, onBeforeUnmount } from 'vue';
import {
	ElAlert,
	ElCheckbox,
	ElEmpty,
	ElMessage,
	ElRadio,
	ElTable,
	ElTableColumn,
	ElTag,
	vLoading
} from 'element-plus';
import 'element-plus/es/components/alert/style/css.mjs';
import 'element-plus/es/components/checkbox/style/css.mjs';
import 'element-plus/es/components/empty/style/css.mjs';
import 'element-plus/es/components/message/style/css.mjs';
import 'element-plus/es/components/radio/style/css.mjs';
import 'element-plus/es/components/table/style/css.mjs';
import 'element-plus/es/components/tag/style/css.mjs';
import 'element-plus/es/components/loading/style/css.mjs';
const props = defineProps({
	modelValue: { type: [String, Array], default: '' },
	visible: { type: Boolean, default: false },
	title: { type: String, default: '选择系统用户' },
	multiple: { type: Boolean, default: false },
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
	if (loading.value || isDisabled(row)) return;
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
		!selected.value.length ||
		selected.value.some(isDisabled) ||
		loading.value ||
		error.value ||
		(props.multiple && props.limit > 0 && selected.value.length > props.limit)
	)
		return;
	const chosen = selected.value.map((user) => ({ ...user }));
	emit('update:modelValue', props.multiple ? chosen.map((user) => user._id) : chosen[0]._id);
	emit('confirm', props.multiple ? chosen : chosen[0]);
	dialogVisible.value = false;
}
function search(value) {
	appliedKeyword.value = value;
	page.value = 1;
	loadUsers();
}
function changePage(value) {
	if (value === page.value) return;
	page.value = value;
	loadUsers();
}
function changePageSize(value) {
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
		if (id !== requestId) return;
		if (result.errCode) throw result;
		users.value = result.data;
		total.value = result.total;
		page.value = result.current;
		selected.value = selected.value.map((user) => ({ ...(result.data.find((row) => row._id === user._id) || user) }));
	} catch (e) {
		if (id === requestId) {
			error.value = e?.errMsg || e?.message || '加载失败，请重试';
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

<style scoped>
.user-picker-roles {
	display: flex;
	flex-wrap: wrap;
	gap: 6px;
}
.user-picker-error {
	width: auto;
	margin: 0 var(--admin-dialog-inset) 12px;
}
</style>
