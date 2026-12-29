<template>
	<ucs-admin-layout title="角色管理" mode="table" :loading="loading" :pagination="pagination" @change="changePage">
		<template #header-left>
			<el-form inline @submit.prevent="search">
				<el-input
					v-model="keyword"
					:prefix-icon="Search"
					placeholder="角色名称或角色标识"
					aria-label="角色名称或角色标识"
					maxlength="100"
					clearable
					@clear="search"
				/>
				<el-button type="primary" native-type="submit" :disabled="loading">查询</el-button>
			</el-form>
		</template>
		<template #header-right>
			<el-button v-if="auth.create" type="primary" :disabled="saving || loading" @click="edit()">
				新增角色
			</el-button>
			<RecycleTools :allowed="!!auth.delete" kind="role" label="角色" @restored="load()">
				<el-button :icon="Refresh" :disabled="loading || saving" aria-label="刷新角色" @click="load" />
			</RecycleTools>
		</template>
		<el-table
			height="100%"
			v-loading="loading"
			:data="rows"
			row-key="role_id"
		>
			<template #empty>
				<ucs-admin-table-empty :loading="loading" :error="error" :description="(appliedKeyword ? '暂无符合条件的角色' : '暂无角色')" />
			</template>
			<el-table-column type="index" :index="(pagination.current - 1) * pagination.size + 1" label="序号" width="64" align="center" />
			<el-table-column prop="role_name" label="角色名称" min-width="150" show-overflow-tooltip align="center" />
			<el-table-column prop="role_id" label="角色标识" min-width="150" align="center" show-overflow-tooltip />
			<el-table-column label="人数" width="100" align="center">
				<template #default="{ row }">
					<el-button v-if="row.member_count" link type="primary" :aria-label="'查看' + row.role_name + '成员'" @click="selectedRole = row">
						{{ row.member_count }}人
					</el-button>
					<el-button v-else link style="color: var(--el-text-color-secondary)"
						:aria-label="'查看' + row.role_name + '成员'" @click="selectedRole = row">0人</el-button>
				</template>
			</el-table-column>
			<el-table-column label="授权权限" min-width="140" align="center">
				<template #default="{ row }">
					<el-tag :type="row.role_id === 'admin' ? 'warning' : 'primary'">
						{{ row.role_id === 'admin' ? (auth.isPlatform ? '全部权限' : '产品包全部权限') : (row.permission?.length || 0) + ' 项权限' }}
					</el-tag>
				</template>
			</el-table-column>
			<el-table-column prop="comment" label="描述" min-width="180" align="center" show-overflow-tooltip />
			<el-table-column label="操作" width="250" align="center" fixed="right">
				<template #default="{ row }">
					<div class="role-actions">
						<span v-if="row.role_id === 'admin'" class="muted">系统内置</span>
						<template v-else>
							<el-button
								v-if="auth.update"
								type="primary"
								plain
								size="small"
								:disabled="saving || loading"
								@click="edit(row)"
							>
								编辑
							</el-button>
							<el-button type="warning" plain size="small" :disabled="saving || loading" @click="editPermissions(row)">
								菜单权限
							</el-button>
							<el-button
								v-if="auth.delete"
								type="danger"
								plain
								size="small"
								:disabled="saving || loading"
								@click="remove(row)"
							>
								删除
							</el-button>
							<el-button v-if="!auth.update" plain size="small" :disabled="saving || loading" @click="edit(row, true)">
								查看
							</el-button>
						</template>
					</div>
				</template>
			</el-table-column>
		</el-table>
	</ucs-admin-layout>
	<MemberDialog v-if="selectedRole" type="role" :record="selectedRole" :auth="auth" @changed="load" @closed="selectedRole = null" />
	<AdminDialog
		v-model="visible"
		:title="
			permissionMode ? `菜单权限 · ${form.role_name}` : readOnly ? '查看角色' : form._id ? '编辑角色' : '新增角色'
		"
		:width="permissionMode ? '760px' : '580px'"
		align-center
		append-to-body
		destroy-on-close
		class="admin-form-dialog"
		:close-on-click-modal="false"
		:show-close="!saving"
		:close-on-press-escape="!saving"
	>

		<el-form
			ref="formRef"
			:model="form"
			:rules="rules"
			:disabled="saving || (readOnly && !permissionMode)"
			label-width="100px"
			label-position="right"
			@submit.prevent="save"
		>
			<template v-if="!permissionMode">
				<el-form-item label="角色名称" prop="role_name">
					<el-input v-model="form.role_name" placeholder="请输入角色名称" maxlength="80" />
				</el-form-item>
				<el-form-item label="角色标识" prop="role_id">
					<el-input v-model="form.role_id" maxlength="100" :disabled="!!form._id" placeholder="请输入角色标识，创建后不可修改" />
				</el-form-item>
				<el-form-item label="描述">
					<el-input v-model="form.comment" placeholder="请输入角色描述" type="textarea" :rows="2" maxlength="500" show-word-limit />
				</el-form-item>
			</template>
			<template v-else>
				<div v-if="!treeLoading && !treeError && unavailableGrantCount" class="unavailable-grants">
					有 {{ unavailableGrantCount }} 项授权未显示，暂时不可编辑的有效授权将保留。
				</div>
				<PermissionTree :nodes="permissionTree" :states="states" :loading="treeLoading"
					:error="!!treeError" :disabled="saving || readOnly" empty-text="暂无菜单，请先在菜单管理中添加"
					@toggle="toggleNode" @retry="loadAuthorization" />
			</template>
		</el-form>
		<template #footer>
			<el-button :disabled="saving" @click="visible = false">{{ readOnly ? '关闭' : '取消' }}</el-button>
			<el-button v-if="!readOnly" type="primary" :loading="saving" :disabled="treeLoading || !!treeError" @click="save">保存</el-button>
		</template>
	</AdminDialog>
</template>
<script setup>
import PermissionTree from '../../../components/ucs-admin-permission-tree/ucs-admin-permission-tree.vue';
import AdminDialog from "../../../components/ucs-admin-dialog/ucs-admin-dialog.vue";
import MemberDialog from '../../../components/ucs-admin-member-dialog/ucs-admin-member-dialog.vue';
import { importTenantAdmin, describeRequestError, tableLoadError } from '../../../common/session-errors.js';
import { showOperationError } from '../../../common/operation-error.js';
import RecycleTools from '../../../components/ucs-admin-recycle-bin/RecycleTools.vue';
import { clearLocalSession } from '../../../common/tenant-session.js';
import { getLoginRedirectUrl } from '../../../common/login-tenant.js';
import '../../../common/styles/dialog.css';
import { ElButton, ElForm, ElFormItem, ElInput, ElTable, ElTableColumn, ElTag } from 'element-plus';
import { vLoading } from '@/uni_modules/ucs-design-admin/common/directives/loading.js';

import { useListPagination } from '../../../common/pagination.js';
import { computed, nextTick, onBeforeUnmount, onMounted, reactive, ref, watch } from 'vue';
import { ElMessage, ElMessageBox } from 'element-plus';
import { Refresh, Search } from '@element-plus/icons-vue';
import { isAssignablePage, useAuthorizationTree } from '../../../common/authorization-tree.js';
import store from '../../../common/store.js';
const api = importTenantAdmin();
const rows = ref([]),
	menus = ref([]),
	permissions = ref([]),
	auth = ref({}),
	loading = ref(false),
	saving = ref(false),
	error = ref(''),
	visible = ref(false),
	readOnly = ref(false),
	permissionMode = ref(false),
	formRef = ref();
const { keyword, appliedKeyword, pagination, search, changePage, listParams, syncPage } = useListPagination(load);
const empty = () => ({ _id: '', role_id: '', role_name: '', comment: '', menu_ids: [], permission: [] });
const form = reactive(empty());
const availableAuthorization = computed(() => {
	const pageIds = new Set(menus.value.filter(isAssignablePage).map(menu => menu.menu_id));
	const permissionIds = new Set(permissions.value.map(item => item.permission_id));
	return {
		menu_ids: form.menu_ids.filter(id => pageIds.has(id)),
		permission: form.permission.filter(id => permissionIds.has(id))
	};
});
const unavailableGrantCount = computed(() =>
	form.menu_ids.length - availableAuthorization.value.menu_ids.length +
	form.permission.length - availableAuthorization.value.permission.length
);
const treeLoading = ref(false), treeError = ref('');
let treeEpoch = 0;
const { permissionTree, states, toggleNode, restoreDependencies } = useAuthorizationTree(menus, form, permissions, auth);
const rules = {
	role_name: [{ required: true, whitespace: true, message: '请输入角色名称', trigger: 'blur' }],
	role_id: [
		{ required: true, pattern: /^[A-Za-z0-9][A-Za-z0-9_:-]*$/, message: '请输入有效的角色标识', trigger: 'blur' },
		{ pattern: /^(?!admin$)/, message: 'admin 为系统管理员保留标识', trigger: 'blur' }
	]
};
const message = (e) => describeRequestError(e, '操作失败，请重试').message;
const call = async (name, params) => {
	const result = await api[name](params);
	if (result.errCode) throw result;
	return result;
};
const selectedRole = ref(null);
let version = 0;
async function load() {
	const id = ++version;
	loading.value = true;
	error.value = '';
	try {
		const result = await call('listRoles', listParams());
		if (id !== version) return;
		syncPage(result);
		rows.value = result.data;
		auth.value = result.auth;
	} catch (e) {
		if (id === version) {
			error.value = tableLoadError(e);
			rows.value = [];
			pagination.count = 0;
			auth.value = {};
		}
	} finally {
		if (id === version) loading.value = false;
	}
}
async function edit(row, viewOnly = false, permissionsOnly = false) {
	permissionMode.value = permissionsOnly;
	treeLoading.value = permissionsOnly;
	treeEpoch++;
	if (permissionsOnly) {
		menus.value = [];
		permissions.value = [];
		treeError.value = '';
	}
	readOnly.value = viewOnly;
	Object.assign(form, empty(), row ? { ...row, menu_ids: [...(row.menu_ids || [])], permission: [...(row.permission || [])] } : {});
	visible.value = true;
	if (permissionsOnly) loadAuthorization();
	await nextTick();
	formRef.value?.clearValidate();
}
function editPermissions(row) {
	return edit(row, !auth.value.update, true);
}
watch(visible, value => { if (!value) treeEpoch++; });
async function loadAuthorization() {
	const epoch = ++treeEpoch;
	treeLoading.value = true;
	treeError.value = '';
	try {
		const result = await call('getRoleAuthorization');
		if (epoch !== treeEpoch || !visible.value) return;
		auth.value = result.auth;
		readOnly.value = !auth.value.update;
		menus.value = result.menus;
		permissions.value = result.permissions;
		restoreDependencies();
	} catch (e) {
		if (epoch === treeEpoch) treeError.value = message(e);
	} finally {
		if (epoch === treeEpoch) treeLoading.value = false;
	}
}
async function save() {
	if (saving.value || readOnly.value || treeLoading.value || treeError.value || !(await formRef.value.validate().catch(() => false))) return;
	saving.value = true;
	try {
		const payload = permissionMode.value
			? { _id: form._id, ...availableAuthorization.value }
			: { _id: form._id, role_id: form.role_id, role_name: form.role_name, comment: form.comment || '' };
		const result = await call('saveRole', payload);
		visible.value = false;
		if (result.requireLogin) {
			clearLocalSession();
			ElMessage.success('角色权限已更新，请重新登录');
			uni.reLaunch({ url: getLoginRedirectUrl() });
			return;
		}
		store.menuVersion++;
		ElMessage.success(result.sessionsInvalidated ? '角色已保存，受影响用户需重新登录' : '角色已保存');
		await load();
	} catch (e) {
		showOperationError(message(e));
	} finally {
		saving.value = false;
	}
}
async function remove(row) {
	if (saving.value) return;
	saving.value = true;
	try {
		await ElMessageBox.confirm(`确定删除角色“${row.role_name}”吗？已分配给用户的角色无法删除。`, '删除角色', {
			type: 'warning',
			confirmButtonText: '删除',
			cancelButtonText: '取消'
		});
		await call('deleteRole', { _id: row._id });
		ElMessage.success('角色已删除');
		await load();
	} catch (e) {
		if (e !== 'cancel' && e !== 'close') showOperationError(message(e));
	} finally {
		saving.value = false;
	}
}
onMounted(load);
onBeforeUnmount(() => {
	version++;
	treeEpoch++;
});
</script>
<style scoped>

.role-actions {
	display: flex;
	justify-content: center;
	gap: var(--admin-action-gap);
}
.role-actions :deep(.el-button + .el-button) {
	margin-left: 0;
}
.muted,
.unavailable-grants {
	color: var(--el-text-color-secondary);
	font-size: 12px;
}
.unavailable-grants {
	margin-bottom: 8px;
}
</style>
