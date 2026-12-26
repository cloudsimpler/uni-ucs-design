<template>
	<ucs-admin-layout title="角色管理" mode="table" :loading="loading" :pagination="pagination" @change="changePage">
		<template #header-left>
			<el-form class="role-search" @submit.prevent="search">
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
		class="role-editor admin-form-dialog"
		modal-class="role-editor-overlay"
		:close-on-click-modal="false"
		:show-close="!saving"
		:close-on-press-escape="!saving"
	>

		<el-form
			ref="formRef"
			:model="form"
			:rules="rules"
			:disabled="saving || readOnly"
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
			<el-form-item v-else label-width="0">
				<div class="permission-field">
					<text class="hint">
						勾选页面或操作会自动勾选查询。取消查询或页面会清除该页面全部操作，代管权限需单独勾选。
					</text>
					<text v-if="!treeLoading && !treeError && unavailableGrantCount" class="hint">
						有 {{ unavailableGrantCount }} 项授权未显示在当前列表。{{ !readOnly && (auth.isAdmin || auth.packageAdministrator) ? '保存时会自动移除。' : '' }}
					</text>
					<el-tree
						v-loading="treeLoading"
						:aria-busy="treeLoading"
						:key="treeVersion"
						ref="treeRef"
						:data="permissionTree"
						node-key="key"
						:props="{ label: 'label', children: 'children', disabled: nodeDisabled }"
						show-checkbox
						check-strictly
						:expand-on-click-node="false"
						class="authorization-tree"
						@check="onAuthorizationCheck"
					>
						<template #empty>
							<el-button v-if="!treeLoading && treeError" link type="primary" @click="loadAuthorization">菜单权限加载失败，点击重试</el-button>
							<span v-else-if="!treeLoading">暂无菜单，请先在菜单管理中添加</span>
						</template>
						<template #default="{ data }">
							<span class="tree-node">
								<span>{{ data.label }}</span>
								<small v-if="data.permission_id">{{ data.permission_id }}</small>
							</span>
						</template>
					</el-tree>
				</div>
			</el-form-item>
		</el-form>
		<template #footer>
			<el-button :disabled="saving" @click="visible = false">{{ readOnly ? '关闭' : '取消' }}</el-button>
			<el-button v-if="!readOnly" type="primary" :loading="saving" :disabled="treeLoading || !!treeError" @click="save">保存</el-button>
		</template>
	</AdminDialog>
</template>
<script setup>
import AdminDialog from "../../../components/ucs-admin-dialog/ucs-admin-dialog.vue";
import MemberDialog from '../../../components/ucs-admin-member-dialog/ucs-admin-member-dialog.vue';
import { importTenantAdmin, describeRequestError, tableLoadError } from '../../../common/session-errors.js';
import { showOperationError } from '../../../common/operation-error.js';
import RecycleTools from '../../../components/ucs-admin-recycle-bin/RecycleTools.vue';
import { clearLocalSession } from '../../../common/tenant-session.js';
import { getLoginRedirectUrl } from '../../../common/login-tenant.js';
import '../../../common/styles/dialog.css';
import { ElButton, ElForm, ElFormItem, ElInput, ElTable, ElTableColumn, ElTag, ElTree, vLoading } from 'element-plus';
import 'element-plus/es/components/button/style/css.mjs';
import 'element-plus/es/components/form/style/css.mjs';
import 'element-plus/es/components/form-item/style/css.mjs';
import 'element-plus/es/components/input/style/css.mjs';
import 'element-plus/es/components/table/style/css.mjs';
import 'element-plus/es/components/table-column/style/css.mjs';
import 'element-plus/es/components/tag/style/css.mjs';
import 'element-plus/es/components/tree/style/css.mjs';
import 'element-plus/es/components/loading/style/css.mjs';
import 'element-plus/es/components/message/style/css.mjs';
import 'element-plus/es/components/message-box/style/css.mjs';

import { useListPagination } from '../../../common/pagination.js';
import { computed, nextTick, onBeforeUnmount, onMounted, reactive, ref, watch } from 'vue';
import { ElMessage, ElMessageBox } from 'element-plus';
import { Refresh, Search } from '@element-plus/icons-vue';
import { menuTree } from '../../../common/menu.js';
import store from '../../../common/store.js';
function canGrantPage(menu, auth) {
	return auth.isAdmin || (auth.menu_ids?.includes(menu.menu_id) &&
		(!menu.readPermission || auth.permission?.includes(menu.readPermission)));
}
function authorizationTree(menus, permissions, auth = { isAdmin: true, permission: [] }) {
	const grouped = new Map();
	const pages = new Map(menus.map(menu => [menu.menu_id, menu]));
	for (const permission of [...permissions].sort(
		(a, b) => (a.sort || 0) - (b.sort || 0) || a.permission_id.localeCompare(b.permission_id)
	)) {
		const id = pages.has(permission.menu_id) ? permission.menu_id : '';
		if (!grouped.has(id)) grouped.set(id, []);
		grouped.get(id).push({
			key: 'permission:' + permission.permission_id,
			label: permission.permission_name,
			permission_id: permission.permission_id,
			isLeaf: true,
			ownerMenu: id,
			disabled: !auth.isAdmin && (!auth.permission?.includes(permission.permission_id) || (id && !canGrantPage(pages.get(id), auth)))
		});
	}
	const visit = (nodes) =>
		nodes
			.map((menu) => ({
				key: 'menu:' + menu.menu_id,
				menu_id: menu.menu_id,
				isPage: menu.menu_type === 1,
				label: menu.name,
				disabled: menu.menu_type === 1 && !canGrantPage(menu, auth),
				children: [...visit(menu.children), ...(grouped.get(menu.menu_id) || [])]
			}));
	const result = visit(menuTree(menus));
	if (grouped.has(''))
		result.push({ key: 'group:invalid', label: '归属异常权限（需修正所属页面）', children: grouped.get('') });
	return result;
}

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
	formRef = ref(),
	treeRef = ref();
const { keyword, appliedKeyword, pagination, search, changePage, listParams, syncPage } = useListPagination(load);
const empty = () => ({ _id: '', role_id: '', role_name: '', comment: '', menu_ids: [], permission: [] });
const form = reactive(empty());
const availableAuthorization = computed(() => {
	const pageIds = new Set(menus.value.filter(menu => menu.menu_type === 1).map(menu => menu.menu_id));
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
const treeVersion = ref(0), treeLoading = ref(false), treeError = ref('');
let treeEpoch = 0;
const permissionTree = computed(() => authorizationTree(menus.value, permissions.value, auth.value));
const nodeDisabled = (node) => saving.value || treeLoading.value || readOnly.value || node.disabled;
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
        treeVersion.value++;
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
function mergeAuthorization(result) {
	menus.value = result.menus;
	permissions.value = result.permissions;
	const menuIds = new Set(form.menu_ids), permissionIds = new Set(form.permission);
	const owners = new Set(permissions.value.filter(p => permissionIds.has(p.permission_id)).map(p => p.menu_id));
	for (const menu of menus.value) {
		if (menu.menu_type !== 1 || !canGrantPage(menu, auth.value)) continue;
		if (!menuIds.has(menu.menu_id) && !owners.has(menu.menu_id)) continue;
		menuIds.add(menu.menu_id);
		if (menu.readPermission) permissionIds.add(menu.readPermission);
	}
	form.menu_ids = [...menuIds];
	form.permission = [...permissionIds];
}
function findAuthorizationNode(key, nodes = permissionTree.value) {
	for (const node of nodes) {
		if (node.key === key) return node;
		const child = findAuthorizationNode(key, node.children || []);
		if (child) return child;
	}
}
async function loadAuthorization() {
	const epoch = ++treeEpoch;
	treeLoading.value = true;
	treeError.value = '';
	try {
		const result = await call('getRoleAuthorization');
		if (epoch !== treeEpoch || !visible.value) return;
		auth.value = result.auth;
		readOnly.value = !auth.value.update;
		mergeAuthorization(result);
		treeVersion.value++;
		await nextTick();
		if (epoch === treeEpoch) refreshTreeChecks();
	} catch (e) {
		if (epoch === treeEpoch) treeError.value = message(e);
	} finally {
		if (epoch === treeEpoch) treeLoading.value = false;
	}
}
function onAuthorizationCheck(node, state) {
	if (saving.value || treeLoading.value || readOnly.value) { refreshTreeChecks(); return; }
	syncPermissions(findAuthorizationNode(node.key) || node, state);
}
function refreshTreeChecks() {
	if (!treeRef.value) return;
	treeRef.value.setCheckedKeys([...form.menu_ids.map(id => 'menu:' + id), ...form.permission.map(id => 'permission:' + id)]);
	const visit = node => {
		if (node.disabled) return { total: 0, selected: 0 };
		if (node.permission_id) return { total: 1, selected: Number(form.permission.includes(node.permission_id)) };
		const children = (node.children || []).map(visit);
		const total = node.isPage ? 1 : children.reduce((sum, child) => sum + child.total, 0);
		const selected = node.isPage ? Number(form.menu_ids.includes(node.menu_id)) : children.reduce((sum, child) => sum + child.selected, 0);
		const treeNode = treeRef.value.getNode(node.key);
		if (treeNode) {
			treeNode.checked = total > 0 && selected === total;
			treeNode.indeterminate = selected > 0 && !treeNode.checked;
		}
		return { total, selected };
	};
	permissionTree.value.forEach(visit);
}
function syncPermissions(node, state) {
	const selected = state.checkedKeys.includes(node.key);
	const menuIds = new Set(form.menu_ids), permissionIds = new Set(form.permission);
	const selectPage = (id, checked) => {
		const menu = menus.value.find(item => item.menu_id === id);
		if (!menu || !canGrantPage(menu, auth.value)) return;
		if (checked) {
			menuIds.add(id);
			if (menu.readPermission) permissionIds.add(menu.readPermission);
		}
		else {
			menuIds.delete(id);
			permissions.value.filter(item => item.menu_id === id).forEach(item => permissionIds.delete(item.permission_id));
		}
	};
	const toggle = data => {
		if (data.disabled) return;
		if (data.isPage) selectPage(data.menu_id, selected);
		else if (data.permission_id) {
			if (selected) {
				permissionIds.add(data.permission_id);
				if (data.ownerMenu) selectPage(data.ownerMenu, true);
			} else {
				permissionIds.delete(data.permission_id);
				if (menus.value.some(menu => menu.menu_id === data.ownerMenu && menu.readPermission === data.permission_id))
					selectPage(data.ownerMenu, false);
			}
		} else (data.children || []).filter(child => !child.permission_id).forEach(toggle);
	};
	toggle(node);
	form.menu_ids = [...menuIds];
	form.permission = [...permissionIds];
	refreshTreeChecks();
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
.role-search { display: flex; align-items: center; flex-wrap: wrap; gap: 8px; max-width: 100%; }
.role-search :deep(.el-input) { width: var(--admin-search-width); max-width: 100%; }
.role-search :deep(.el-button + .el-button) { margin-left: 0; }

.role-actions {
	display: flex;
	justify-content: center;
	gap: var(--admin-action-gap);
}
.role-actions :deep(.el-button + .el-button) {
	margin-left: 0;
}
.muted,
.hint {
	color: var(--el-text-color-secondary);
	font-size: 12px;
}
.hint {
	line-height: 1.7;
}
.permission-field {
	width: 100%;
	display: flex;
	flex-direction: column;
	gap: 10px;
}
.authorization-tree {
	min-height: 120px;
	border: 1px solid var(--el-border-color-light);
	border-radius: 4px;
	padding: 10px;

	overflow: visible;
}
.tree-node {
	display: flex;
	align-items: center;
	gap: 12px;
}
.tree-node small {
	color: var(--el-text-color-secondary);
}
.authorization-tree :deep(.el-tree-node__content) {
	min-height: 32px;
}
:global(.role-editor .authorization-tree .el-tree-node__content > .el-checkbox) {
	margin-right: 8px;
	flex-shrink: 0;
}
:global(.role-editor-overlay .el-overlay-dialog) {
	overflow: hidden;
}
:global(.role-editor) {
	max-width: calc(100vw - 32px);
	max-height: calc(100dvh - 48px);
	display: flex;
	flex-direction: column;
	margin: 0;
}
:global(.role-editor .el-dialog__body) {
	overflow: hidden;
	min-height: 0;
	overscroll-behavior: contain;
}
</style>
