<template>
	<ucs-admin-layout title="租户产品" mode="table" :loading="loading" :pagination="pagination" @change="changePage">
		<template #header-left>
			<el-form class="platform-search" inline @submit.prevent="search">
				<el-form-item>
					<el-input v-model="keyword" :prefix-icon="Search" aria-label="产品包编码或名称" placeholder="请输入产品包编码或名称" maxlength="80" clearable @clear="search" />
				</el-form-item>
				<el-form-item>
					<el-button type="primary" native-type="submit" :disabled="loading">查询</el-button>
				</el-form-item>
			</el-form>
		</template>
		<template #header-right>
			<el-button v-if="auth.create" type="primary" @click="open()">新增产品包</el-button>
			<RecycleTools :allowed="!!auth.delete" kind="product" label="产品包" @restored="load()">
				<el-button :icon="Refresh" :disabled="loading" aria-label="刷新产品包" @click="load" />
			</RecycleTools>
		</template>
		<div v-loading="loading" class="platform-table">
			<el-table :data="rows" row-key="_id" height="100%">
				<template #empty><ucs-admin-table-empty :loading="loading" :error="error" description="暂无符合条件的产品包" /></template>
				<el-table-column type="index" label="序号" width="64" align="center"
					:index="(index) => (pagination.current - 1) * pagination.size + index + 1" />
				<el-table-column prop="package_code" label="产品包编码" width="190" align="center" show-overflow-tooltip />
				<el-table-column prop="name" label="产品包名称" min-width="180" align="center" show-overflow-tooltip />
				<el-table-column prop="remark" label="备注" min-width="260" align="center" show-overflow-tooltip>
					<template #default="{ row }">{{ row.remark }}</template>
				</el-table-column>
				<el-table-column label="操作" width="224" align="center" fixed="right">
					<template #default="{ row }">
						<el-button size="small" plain type="warning" @click="open(row, true)">菜单权限</el-button>
						<el-button v-if="auth.update" size="small" plain type="primary" @click="open(row)">编辑</el-button>
						<el-button v-if="auth.delete" size="small" plain type="danger" :loading="deletingId === row._id"
							:disabled="!!deletingId && deletingId !== row._id" @click="removePackage(row)">删除</el-button>
					</template>
				</el-table-column>
			</el-table>
		</div>
	</ucs-admin-layout>
	<AdminDialog v-model="editor" class="admin-form-dialog platform-editor" :title="editingPermissions ? '菜单权限 · ' + draft.name : draft._id ? '编辑产品包' : '新增产品包'" :width="editingPermissions ? '640px' : '560px'" align-center append-to-body
		:close-on-click-modal="false" :show-close="!saving" :close-on-press-escape="!saving">
		<el-form id="platform-package-form" label-position="top" :disabled="saving" @submit.prevent="save">
			<template v-if="!editingPermissions">
				<el-form-item label="产品包名称" required><el-input v-model.trim="draft.name" maxlength="80" placeholder="请输入产品包名称" /></el-form-item>
				<el-form-item label="产品包编码" required>
					<el-input :model-value="draft.package_code" :disabled="!!draft._id" maxlength="32"
						:placeholder="codePlaceholder" @input="draft.package_code = uppercaseCode($event)" />
				</el-form-item>
				<el-form-item label="备注">
					<el-input v-model="draft.remark" type="textarea" :rows="2" maxlength="500" placeholder="请输入备注" />
				</el-form-item>
			</template>
			<div v-else v-loading="loadingAuthorization">
				<el-alert title="勾选页面即包含该页面当前和以后新增的全部操作权限。员工的具体权限由角色分配。" type="info" :closable="false" />
				<el-tree
					:key="treeVersion"
					:data="permissionTree"
					:props="{ label: 'name' }"
					node-key="key"
					class="package-menu-tree"
					aria-label="可分配页面"
					:empty-text="loadingAuthorization ? '' : '暂无可分配页面'"
					:expand-on-click-node="false"
				>
					<template v-if="!loadingAuthorization && !authorizationLoaded" #empty>
						<el-button link type="primary" @click="loadAuthorization">菜单权限加载失败，点击重试</el-button>
					</template>
					<template #default="{ data }">
						<el-checkbox
							:model-value="isChecked(data)"
							:indeterminate="data.menu_type === MENU_TYPE.DIRECTORY && !isChecked(data) && data.keys.some(key => checkedKeys.has(key))"
							:disabled="saving || !auth.update"
							@click.stop
							@change="toggleNode(data, $event)"
						>{{ data.name }}</el-checkbox>
					</template>
				</el-tree>
			</div>

		</el-form>
		<template #footer>
			<el-button :disabled="saving" @click="editor = false">{{ editingPermissions && !auth.update ? '关闭' : '取消' }}</el-button>
			<el-button v-if="!editingPermissions || auth.update" type="primary" native-type="submit" form="platform-package-form" :loading="saving" :disabled="editingPermissions && !authorizationLoaded">保存</el-button>
		</template>
	</AdminDialog>
</template>

<script setup>
import AdminDialog from "../../../components/ucs-admin-dialog/ucs-admin-dialog.vue";
import { importTenantAdmin, describeRequestError } from '../../../common/session-errors.js';
import { codePlaceholder, codePattern, codeHint, uppercaseCode } from '../../../common/business-code.js';
import { showOperationError } from '../../../common/operation-error.js';
import RecycleTools from '../../../components/ucs-admin-recycle-bin/RecycleTools.vue';
import { computed, onMounted, reactive, ref } from 'vue';
import { ElAlert, ElButton, ElCheckbox, ElForm, ElFormItem, ElInput, ElMessage, ElMessageBox, ElTable, ElTableColumn, ElTree } from 'element-plus';
import { vLoading } from '@/uni_modules/ucs-design-admin/common/directives/loading.js';
import { Refresh, Search } from '@element-plus/icons-vue';
import { menuTree, MENU_TYPE } from '../../../common/menu.js';
import '../platform-management.css';
import { usePlatformList } from '../use-platform-list.js';

const api = importTenantAdmin();
const { rows, auth, keyword, pagination, loading, error, load, search, changePage } = usePlatformList(params => api.listProductPackages(params));
const menus = ref([]);
const saving = ref(false), editor = ref(false);
const deletingId = ref('');
const loadingAuthorization = ref(false), authorizationLoaded = ref(false);
let authorizationRequest = 0;
let selectedMenus = new Set();
const editingPermissions = ref(false);
const draft = reactive({ _id: '', package_code: '', name: '', remark: '' });
const treeVersion = ref(0);
const checkedKeys = ref(new Set());
const menuKey = id => 'menu:' + id;
const permissionTree = computed(() => {
	const visit = nodes => nodes.map(node => {
		const key = menuKey(node.menu_id);
		const isPage = node.menu_type === MENU_TYPE.PAGE;
		const children = isPage ? [] : visit(node.children);
		return { ...node, key, children, keys: isPage ? [key] : children.flatMap(child => child.keys) };
	});
	return visit(menuTree(menus.value));
});
const isChecked = node => node.menu_type === MENU_TYPE.DIRECTORY
	? node.keys.length > 0 && node.keys.every(key => checkedKeys.value.has(key))
	: checkedKeys.value.has(node.key);

function toggleNode(node, checked) {
	const next = new Set(checkedKeys.value);
	for (const key of node.keys) {
		if (checked) next.add(key);
		else next.delete(key);
	}
	checkedKeys.value = next;
}
const message = e => describeRequestError(e, '操作失败，请重试').message;

function open(row, permissionsOnly = false) {
	authorizationRequest++;
	editingPermissions.value = permissionsOnly;
	Object.assign(draft, {
		package_code: row?.package_code || '',
		_id: row?._id || '', name: row?.name || '', remark: row?.remark || ''
	});
	editor.value = true;
	if (!permissionsOnly) return;
	selectedMenus = new Set(row.menu_ids || []);
	return loadAuthorization();
}

async function loadAuthorization() {
	const id = ++authorizationRequest;
	authorizationLoaded.value = false;
	loadingAuthorization.value = true;
	menus.value = [];
	checkedKeys.value = new Set();
	try {
		const result = await api.getProductPackageAuthorization();
		if (id !== authorizationRequest) return;
		if (result.errCode) throw result;
		menus.value = result.menus;
		checkedKeys.value = new Set(menus.value
			.filter(menu => menu.menu_type === MENU_TYPE.PAGE && selectedMenus.has(menu.menu_id))
			.map(menu => menuKey(menu.menu_id)));
		treeVersion.value++;
		authorizationLoaded.value = true;
	} catch (e) {
		if (id === authorizationRequest) {
			menus.value = [];
			console.warn('产品包菜单权限加载失败', e);
		}
	} finally {
		if (id === authorizationRequest) loadingAuthorization.value = false;
	}
}

async function save() {
	if (saving.value || (editingPermissions.value && (!auth.value.update || !authorizationLoaded.value))) return;
	saving.value = true;
	try {
		const { _id, name, remark } = draft;
		let fields = { _id, name, remark };
		if (!editingPermissions.value && !draft._id) {
			if (!codePattern.test(draft.package_code)) throw new Error(codeHint);
			fields.package_code = draft.package_code;
		}
		if (editingPermissions.value) {
			const menu_ids = menus.value.filter(node => node.menu_type === MENU_TYPE.PAGE && checkedKeys.value.has(menuKey(node.menu_id)))
				.map(node => node.menu_id);
			fields = { _id, menu_ids };
		}
		const result = await api.saveProductPackage(fields);
		if (result.errCode) throw result;
		editor.value = false;
		await load();
	} catch (e) { showOperationError(message(e)); }
	finally { saving.value = false; }
}

async function removePackage(row) {
	if (!auth.value.delete || deletingId.value) return;
	deletingId.value = row._id;
	try {
		await ElMessageBox.confirm(`确定删除产品包“${row.name}”？删除后可从回收站恢复，已分配给租户的产品包须先解除分配。`,
			'删除产品包', { type: 'warning', confirmButtonText: '删除', cancelButtonText: '取消' });
		const result = await api.deleteProductPackage({ _id: row._id });
		if (result.errCode) throw result;
		ElMessage.success('产品包已删除');
		await load();
	} catch (e) {
		if (e !== 'cancel' && e !== 'close') showOperationError(message(e));
	} finally {
		deletingId.value = '';
	}
}

onMounted(load);
</script>
