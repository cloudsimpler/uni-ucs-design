<template>
	<div class="permission-panel">
		<div class="permission-toolbar">
			<el-input v-model="keyword" placeholder="权限名称或标识" aria-label="搜索权限" clearable class="keyword" />
			<el-button v-if="auth.create && isPage" type="primary" :disabled="loading || saving" @click="edit()">
				新增权限
			</el-button>
			<el-button
				v-if="
					auth.isAdmin &&
					builtinMenus.includes(props.menuId) &&
					isPage
				"
				:disabled="loading || saving"
				@click="initialize"
			>
				初始化菜单权限
			</el-button>
			<RecycleTools :allowed="!!auth.delete" kind="permission" label="操作权限" :parent="props.menuId" @restored="load()">
				<el-button :icon="Refresh" :loading="loading" :disabled="saving" aria-label="刷新权限" @click="load" />
			</RecycleTools>
		</div>
		<el-alert v-if="error" :title="error" type="error" :closable="false" show-icon />
		<el-table
			v-loading="loading"
			:data="filtered"
			row-key="_id"
			:max-height="540"
		>
			<template #empty>
				<el-empty :image-size="100" :description="error ? '加载失败，请刷新重试' : '暂无权限，请新增或初始化菜单权限'" />
			</template>
			<el-table-column prop="permission_name" label="权限名称" min-width="150" align="center" />
			<el-table-column prop="permission_id" label="权限标识" min-width="260" align="center" show-overflow-tooltip />
			<el-table-column label="所属菜单" min-width="140" align="center">
				<template #default="{ row }">{{ menuName(row.menu_id) }}</template>
			</el-table-column>
			<el-table-column label="排序" width="70" align="center">
				<template #default="{ row }">{{ row.sort || 0 }}</template>
			</el-table-column>
			<el-table-column prop="comment" label="描述" min-width="160" align="center" show-overflow-tooltip />
			<el-table-column label="操作" width="150" align="center" fixed="right">
				<template #default="{ row }">
					<div class="actions">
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
						<span v-if="!auth.update && !auth.delete">只读</span>
					</div>
				</template>
			</el-table-column>
		</el-table>
	</div>
	<el-dialog
		v-model="visible"
		:title="form._id ? '编辑权限' : '新增权限'"
		width="580px"
		align-center
		append-to-body
		destroy-on-close
		class="permission-editor admin-form-dialog"
		modal-class="permission-editor-overlay"
		:close-on-click-modal="false"
		:show-close="!saving"
		:close-on-press-escape="!saving"
	>

		<el-form
			ref="formRef"
			:model="form"
			:rules="rules"
			label-width="100px"
			label-position="right"
			:disabled="saving"
			@submit.prevent="save"
		>
			<el-form-item label="权限名称" prop="permission_name">
				<el-input v-model="form.permission_name" maxlength="80" placeholder="例如：编辑用户" />
			</el-form-item>
			<el-form-item label="权限标识" prop="permission_id">
				<div class="field">
					<el-input
						v-model="form.permission_id"
						:disabled="!!form._id"
						maxlength="100"
						placeholder="例如：UPDATE_UNI_ID_USERS"
					/>
					<text class="hint">需与按钮、接口校验使用的权限标识一致，创建后不可修改。</text>
				</div>
			</el-form-item>
			<el-form-item label="排序">
				<el-input-number v-model="form.sort" :min="0" :max="999999" :precision="0" controls-position="right" />
			</el-form-item>
			<el-form-item label="描述">
				<el-input v-model="form.comment" type="textarea" :rows="3" maxlength="500" show-word-limit />
			</el-form-item>
		</el-form>
		<template #footer>
			<el-button :disabled="saving" @click="visible = false">取消</el-button>
			<el-button type="primary" :loading="saving" @click="save">保存</el-button>
		</template>
	</el-dialog>
</template>
<script setup>
import { showOperationError } from '../../../common/operation-error.js';
import RecycleTools from '../../../components/ucs-admin-recycle-bin/RecycleTools.vue';
import { importTenantAdmin } from '../../../common/tenant-session.js';
import '../../../common/styles/dialog.css';
import { ElAlert, ElButton, ElDialog, ElEmpty, ElForm, ElFormItem, ElInput, ElInputNumber, ElTable, ElTableColumn, vLoading } from 'element-plus';
import 'element-plus/es/components/alert/style/css.mjs';
import 'element-plus/es/components/button/style/css.mjs';
import 'element-plus/es/components/dialog/style/css.mjs';
import 'element-plus/es/components/empty/style/css.mjs';
import 'element-plus/es/components/form/style/css.mjs';
import 'element-plus/es/components/form-item/style/css.mjs';
import 'element-plus/es/components/input/style/css.mjs';
import 'element-plus/es/components/input-number/style/css.mjs';
import 'element-plus/es/components/table/style/css.mjs';
import 'element-plus/es/components/table-column/style/css.mjs';
import 'element-plus/es/components/loading/style/css.mjs';
import 'element-plus/es/components/message/style/css.mjs';
import 'element-plus/es/components/message-box/style/css.mjs';

import { computed, nextTick, onBeforeUnmount, onMounted, reactive, ref, watch } from 'vue';
import { ElMessage, ElMessageBox } from 'element-plus';
import { Refresh } from '@element-plus/icons-vue';
import store from '../../../common/store.js';
import { MENU_TYPE } from '../../../common/menu.js';
const props = defineProps({ menuId: { type: String, required: true } });
const emit = defineEmits(['change']);
const api = importTenantAdmin();
const rows = ref([]),
	menus = ref([]),
	auth = ref({}),
	loading = ref(false),
	saving = ref(false),
	error = ref(''),
	keyword = ref(''),
	visible = ref(false),
	formRef = ref();
const empty = () => ({ _id: '', permission_id: '', permission_name: '', menu_id: '', sort: 0, comment: '' });
const form = reactive(empty());
const isPage = computed(() => menus.value.some(menu => menu.menu_id === props.menuId && menu.menu_type === MENU_TYPE.PAGE));
const builtinMenus = ['system_customers', 'system_users', 'system_roles', 'platform_menus', 'platform_tenants', 'system_apps'];
const menuName = (id) => menus.value.find((menu) => menu.menu_id === id)?.name || '所属页面不可用';
const filtered = computed(() =>
	rows.value
		.filter(
			(row) =>
				row.menu_id === props.menuId &&
				(!keyword.value.trim() ||
					[row.permission_name, row.permission_id].some((value) =>
						(value || '').toLowerCase().includes(keyword.value.trim().toLowerCase())
					))
		)
		.sort((a, b) => (a.sort || 0) - (b.sort || 0) || a.permission_id.localeCompare(b.permission_id))
);
const rules = {
	permission_name: [{ required: true, whitespace: true, message: '请输入权限名称', trigger: 'blur' }],
	permission_id: [
		{ required: true, pattern: /^[A-Za-z0-9][A-Za-z0-9_:-]*$/, message: '请输入有效的权限标识', trigger: 'blur' }
	]
};
const message = (e) => e?.errMsg || e?.message || '操作失败，请重试';
const call = async (name, params) => {
	const result = await api[name](params);
	if (result.errCode) throw result;
	return result;
};
let version = 0;
async function load() {
	const id = ++version;
	loading.value = true;
	error.value = '';
	try {
		const result = await call('listPermissions', { menu_id: props.menuId });
		if (id !== version) return;
		rows.value = result.data;
		menus.value = result.menus;
		auth.value = result.auth;
	} catch (e) {
		if (id === version) {
			error.value = message(e);
			rows.value = [];
			auth.value = {};
		}
	} finally {
		if (id === version) loading.value = false;
	}
}
async function changed() {
	store.menuVersion++;
	emit('change');
	await load();
}
async function edit(row) {
	if (!row && !isPage.value) return;
	Object.assign(
		form,
		empty(),
		row
			? { ...row, menu_id: row.menu_id || '', sort: row.sort ?? 0, comment: row.comment || '' }
			: { menu_id: props.menuId }
	);
	visible.value = true;
	await nextTick();
	formRef.value?.clearValidate();
}
async function save() {
	if (saving.value || !(await formRef.value.validate().catch(() => false))) return;
	saving.value = true;
	try {
		await call('savePermission', { ...form });
		visible.value = false;
		ElMessage.success('权限已保存');
		await changed();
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
		await ElMessageBox.confirm(
			`确定删除权限“${row.permission_name}”吗？仍被角色引用的权限无法删除。`,
			'删除权限',
			{ type: 'warning', confirmButtonText: '删除', cancelButtonText: '取消' }
		);
		await call('deletePermission', { _id: row._id });
		ElMessage.success('权限已删除');
		await changed();
	} catch (e) {
		if (e !== 'cancel' && e !== 'close') showOperationError(message(e));
	} finally {
		saving.value = false;
	}
}
async function initialize() {
	if (saving.value) return;
	saving.value = true;
	try {
		await ElMessageBox.confirm(
			'补齐此系统菜单的常用操作权限，将未归属的同名权限挂到此菜单。已有角色授权保持不变。',
			'初始化菜单权限',
			{ confirmButtonText: '初始化', cancelButtonText: '取消', type: 'info' }
		);
		const result = await call('initializeMenuPermissions', { menu_id: props.menuId });
		ElMessage.success(`初始化完成，新增 ${result.created} 项权限`);
		await changed();
	} catch (e) {
		if (e !== 'cancel' && e !== 'close') showOperationError(message(e));
	} finally {
		saving.value = false;
	}
}
watch(
	() => props.menuId,
	() => {
		keyword.value = '';
		load();
	}
);
onMounted(load);
onBeforeUnmount(() => {
	version++;
});
</script>
<style scoped>
.permission-panel :deep(table) {
	user-select: text;
}
.permission-toolbar {
	display: flex;
	align-items: center;
	flex-wrap: wrap;
	gap: 8px;
	margin-bottom: 16px;
}
.permission-toolbar .keyword {
	width: 220px;
}
.permission-toolbar :deep(.el-button + .el-button),
.actions :deep(.el-button + .el-button) {
	margin-left: 0;
}
.actions {
	display: flex;
	justify-content: center;
	gap: 6px;
}
.hint {
	color: var(--el-text-color-secondary);
	font-size: 12px;
	line-height: 1.7;
}
.field {
	display: flex;
	flex-direction: column;
	gap: 6px;
	width: 100%;
}
:global(.permission-editor-overlay .el-overlay-dialog) {
	overflow: hidden;
}
:global(.permission-editor) {
	display: flex;
	flex-direction: column;
	max-width: calc(100vw - 32px);
	max-height: calc(100dvh - 48px);
	margin: 0;
}
:global(.permission-editor .el-dialog__body) {
	min-height: 0;
	overflow-y: auto;
	overscroll-behavior: contain;
}
</style>
