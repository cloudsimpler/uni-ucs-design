<template>
	<AdminDialog v-model="visible" :title="isDepartment ? '部门成员 · ' + record.name : '角色成员 · ' + record.role_name" width="1000px" align-center append-to-body
		class="admin-form-dialog admin-table-dialog" :show-close="!saving" :close-on-press-escape="!saving" body-class="admin-table-dialog-body"
		:close-on-click-modal="false" @closed="emit('closed')">
		<div class="admin-table-toolbar">
			<el-input v-model="keyword" style="width: 260px" placeholder="账号、姓名或手机号" :prefix-icon="Search"
				clearable maxlength="100" :disabled="loading || saving" @clear="search" @keyup.enter="search" />
			<el-button type="primary" :disabled="loading || saving" @click="search">查询</el-button>
			<div v-if="auth.create" class="admin-table-toolbar-actions">
				<el-button type="primary" :disabled="loading || saving" @click="openPicker">添加人员</el-button>
			</div>
		</div>
		<el-table v-loading="loading" :data="rows" row-key="_id" height="100%">
			<template #empty>
				<ucs-admin-table-empty :loading="loading" :error="error" description="暂无符合条件的成员" />
			</template>
			<el-table-column type="index" label="序号" width="60" align="center"
				:index="index => (pagination.current - 1) * pagination.size + index + 1" />
			<el-table-column v-for="column in memberColumns" :key="column.key" v-bind="column">
				<template #default="{ row }"><MemberCell :field="column.key" :row="row" /></template>
			</el-table-column>
			<el-table-column v-if="auth.delete" label="操作" width="90" align="center" fixed="right">
				<template #default="{ row }">
					<el-button type="danger" plain size="small" :disabled="loading || saving" @click="remove(row)">移除</el-button>
				</template>
			</el-table-column>
		</el-table>
		<template #footer>
<div class="member-footer-left"><el-checkbox v-if="isDepartment && hasChildren" v-model="includeChildren" :disabled="loading || saving" @change="search">包含下级部门</el-checkbox></div>
			<el-pagination background :current-page="pagination.current" :page-size="pagination.size"
				:page-sizes="PAGE_SIZES" :pager-count="PAGER_COUNT" :total="pagination.count"
				layout="total, sizes, prev, pager, next" :disabled="loading"
				@update:current-page="current => changePage({ current, size: pagination.size })"
				@update:page-size="size => changePage({ current: 1, size })" />
		</template>
	</AdminDialog>
<UserPicker v-if="pickerOpen" :visible="pickerOpen" title="添加人员" multiple
 :fetch-users="fetchCandidates" :saving="saving" :close-on-confirm="false"
 @update:visible="pickerOpen = $event" @confirm="addMembers" />
</template>

<script setup>
import AdminDialog from "../ucs-admin-dialog/ucs-admin-dialog.vue";
import UserPicker from '../ucs-admin-user-picker/ucs-admin-user-picker.vue';
import { ElMessage, ElMessageBox } from 'element-plus';
import { showOperationError } from '../../common/operation-error.js';
import { describeRequestError } from '../../common/session-errors.js';
import MemberCell from './member-cell.vue';
import { memberColumns } from './member-columns.js';
import { ref, onBeforeUnmount } from 'vue';
import { ElButton, ElCheckbox, ElInput, ElPagination, ElTable, ElTableColumn } from 'element-plus';
import { vLoading } from '@/uni_modules/ucs-design-admin/common/directives/loading.js';
import { Search } from '@element-plus/icons-vue';
import { useListPagination, PAGE_SIZES, PAGER_COUNT } from '../../common/pagination.js';
import { importTenantAdmin, tableLoadError } from '../../common/session-errors.js';
import { resolveUserAvatars } from '../../common/avatar.js';

const props = defineProps({
	type: { type: String, required: true, validator: value => ['department', 'role'].includes(value) },
	record: { type: Object, required: true },
	hasChildren: Boolean,
 auth: { type: Object, default: () => ({}) }
});
const isDepartment = props.type === 'department';
const emit = defineEmits(['closed', 'changed']);
const api = importTenantAdmin();
const visible = ref(true);
const saving = ref(false);
const pickerOpen = ref(false);
const targetParams = () => isDepartment ? { department_id: props.record._id } : { role_id: props.record.role_id };
function openPicker() { pickerOpen.value = true; }
async function fetchCandidates({ keyword, current, size }) {
 const result = await api[isDepartment ? 'searchDepartmentMemberCandidates' : 'searchRoleMemberCandidates']({
  ...targetParams(), keyword, page: current, pageSize: size
 });
 return { ...result, current: result.page };
}
async function addMembers(users) {
 if (saving.value) return;
 saving.value = true;
 try {
  const transfers = isDepartment ? users.filter(row => row.department_id) : [];
  if (transfers.length) await ElMessageBox.confirm('所选人员中有 ' + transfers.length + ' 人已有所属部门，确认转入「' + props.record.name + '」吗？', '确认转入部门', { type: 'warning', confirmButtonText: '确认转入', cancelButtonText: '取消' });
  await api[isDepartment ? 'addDepartmentMembers' : 'addRoleMembers']({
   ...targetParams(), members: users.map(row => ({ uid: row._id, department_id: row.department_id }))
  });
  ElMessage.success('添加成功');
  pickerOpen.value = false;
  await changed();
 } catch(e) {
  if (e !== 'cancel' && e !== 'close') showOperationError(describeRequestError(e, '添加失败，请重试').message);
 } finally { saving.value = false; }
}
async function changed() { emit('changed'); await load(); }
async function remove(row) {
 if (saving.value || loading.value) return;
 saving.value = true;
 try {
  const target = isDepartment ? row.department_name : props.record.role_name;
  await ElMessageBox.confirm('确定将人员「' + (row.nickname || row.username) + '」从「' + target + '」移除吗？' + (isDepartment ? '移除后将不再归属任何部门。' : '移除后将失去此角色授予的权限。'), '移除人员', { type: 'warning', confirmButtonText: '确认移除', cancelButtonText: '取消' });
  const method = isDepartment ? 'removeDepartmentMember' : 'removeRoleMember';
  await api[method]({ ...targetParams(), uid: row._id, expected_department_id: row.department_id });
  ElMessage.success('已移除');
  await changed();
 } catch (e) { if (e !== 'cancel' && e !== 'close') showOperationError(describeRequestError(e, '移除失败，请重试').message); }
 finally { saving.value = false; }
}
const includeChildren = ref(props.hasChildren);
const rows = ref([]);
const loading = ref(false);
const error = ref('');
const { keyword, pagination, search, changePage, listParams, syncPage } = useListPagination(load);
let request = 0;
async function load() {
	const id = ++request;
	loading.value = true;
	error.value = '';
	try {
		const params = listParams();
		const result = isDepartment
			? await api.listDepartmentMembers({ ...params, department_id: props.record._id, include_children: includeChildren.value })
			: await api.listRoleMembers({ ...params, role_id: props.record.role_id });
		const users = await resolveUserAvatars(result.data, uniCloud).catch(() => result.data);
		if (id !== request) return;
		rows.value = users;
		syncPage(result);
	} catch (e) {
		if (id !== request) return;
		rows.value = [];
		pagination.count = 0;
		error.value = tableLoadError(e);
	} finally {
		if (id === request) loading.value = false;
	}
}
onBeforeUnmount(() => { request++; });
load();
</script>

<style scoped>
.member-footer-left { flex: 1; text-align: left; }
</style>
