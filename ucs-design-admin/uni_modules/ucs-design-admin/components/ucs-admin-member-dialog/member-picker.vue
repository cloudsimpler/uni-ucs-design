<template>
 <PickerDialog v-model="visible" title="添加人员" width="1000px" placeholder="账号、姓名或手机号"
  :loading="loading" :saving="saving" :confirm-disabled="!selected.size"
  :page="pagination.current" :page-size="pagination.size" :total="pagination.count"
  @search="value => { keyword = value; search(); }"
  @update:page="current => changePage({ current, size: pagination.size })"
  @update:page-size="size => changePage({ current: 1, size })" @confirm="submit"
  @update:model-value="value => { if (!value) emit('closed'); }">
  <el-table :data="rows" row-key="_id" height="100%">
   <template #empty><ucs-admin-table-empty :loading="loading" :error="error" description="暂无可添加的人员" /></template>
   <el-table-column label="选择" width="65" align="center"><template #default="{ row }">
    <el-checkbox :model-value="selected.has(row._id)" :aria-label="'选择' + (row.nickname || row.username)" @change="value => toggle(row, value)" />
   </template></el-table-column>
   <MemberColumns />
  </el-table>
 </PickerDialog>
</template>
<script setup>
import { ref, onBeforeUnmount } from 'vue';
import { ElCheckbox, ElTable, ElTableColumn, ElMessage, ElMessageBox } from 'element-plus';
import MemberColumns from './member-columns.vue';
import { resolveUserAvatars } from '../../common/avatar.js';
import PickerDialog from '../ucs-admin-picker-dialog/ucs-admin-picker-dialog.vue';
import { useListPagination } from '../../common/pagination.js';
import { importTenantAdmin, tableLoadError, describeRequestError } from '../../common/session-errors.js';
import { showOperationError } from '../../common/operation-error.js';
const props = defineProps({ type: String, record: Object });
const emit = defineEmits(['closed', 'changed']);
const api = importTenantAdmin(), visible = ref(true), loading = ref(false), saving = ref(false), rows = ref([]), error = ref(''), selected = ref(new Map());
const department = props.type === 'department';
const target = () => department ? { department_id: props.record._id } : { role_id: props.record.role_id };
const { keyword, pagination, search, changePage, listParams, syncPage } = useListPagination(load);
let request = 0;
function toggle(row, checked) {
 if (checked && selected.value.size >= 100) { ElMessage.warning('每次最多添加 100 人'); return; }
 if (checked) selected.value.set(row._id, row); else selected.value.delete(row._id);
}
async function load() {
 const id = ++request; loading.value = true; error.value = '';
 try {
  const result = await api[department ? 'searchDepartmentMemberCandidates' : 'searchRoleMemberCandidates']({ ...target(), ...listParams() });
  const users = await resolveUserAvatars(result.data, uniCloud).catch(() => result.data);
  if (id !== request) return;
  rows.value = users; syncPage(result);
 } catch(e) { if (id === request) { rows.value = []; error.value = tableLoadError(e); } }
 finally { if (id === request) loading.value = false; }
}
async function submit() {
 if (saving.value || loading.value || !selected.value.size) return;
 saving.value = true;
 try {
  if (department) {
   const transfers = [...selected.value.values()].filter(row => row.department_id);
   if (transfers.length) await ElMessageBox.confirm('所选人员中有 ' + transfers.length + ' 人已有所属部门，确认转入「' + props.record.name + '」吗？', '确认转入部门', { type: 'warning', confirmButtonText: '确认转入', cancelButtonText: '取消' });
  }
  await api[department ? 'addDepartmentMembers' : 'addRoleMembers']({ ...target(), members: [...selected.value.values()].map(row => ({ uid: row._id, department_id: row.department_id })) });
  ElMessage.success('添加成功'); emit('changed'); emit('closed');
 } catch(e) { if (e !== 'cancel' && e !== 'close') showOperationError(describeRequestError(e, '添加失败，请重试').message); }
 finally { saving.value = false; }
}
onBeforeUnmount(() => { request++; });
load();
</script>
