<template>
	<ucs-admin-layout title="应用管理" mode="table" :loading="loading" :pagination="pagination" @change="changePage">
		<template #header-left>
			<el-form inline class="app-search" @submit.prevent="search">
				<el-form-item>
					<el-input v-model="keyword" :prefix-icon="Search" aria-label="应用名称或 AppID" clearable placeholder="应用名称或 AppID" maxlength="100" @clear="search" />
				</el-form-item>
				<el-form-item>
					<el-button type="primary" native-type="submit" :disabled="loading">查询</el-button>
				</el-form-item>
			</el-form>
		</template>
		<template #header-right>
			<el-button v-if="auth.create" type="primary" :disabled="loading || busy" @click="edit()">
				新增应用
			</el-button>
			<RecycleTools :allowed="!!auth.delete" kind="app" label="应用" @restored="load()">
				<el-button :icon="Refresh" :disabled="loading || busy" aria-label="刷新应用" @click="load" />
			</RecycleTools>
		</template>
		<el-table
			v-loading="loading"
			:data="rows"
			row-key="_id"
			height="100%"
		>
			<template #empty>
				<ucs-admin-table-empty :loading="loading" :error="error" description="暂无符合条件的应用" />
			</template>
			<el-table-column label="图标" width="90" align="center">
				<template #default="{ row }">
					<el-avatar shape="square" :size="36" :src="previews[row.icon_url]">
						<el-icon><Grid /></el-icon>
					</el-avatar>
				</template>
			</el-table-column>
			<el-table-column prop="name" label="应用名称" min-width="190" align="center" />
			<el-table-column prop="appid" label="AppID" min-width="210" align="center" show-overflow-tooltip />
			<el-table-column label="应用类型" width="130" align="center">
				<template #default="{ row }">{{ row.app_type === 1 ? 'uni-app x' : 'uni-app' }}</template>
			</el-table-column>
			<el-table-column label="描述" min-width="230" align="center" show-overflow-tooltip>
				<template #default="{ row }">{{ row.description }}</template>
			</el-table-column>
			<el-table-column label="操作" width="270" align="center" fixed="right">
				<template #default="{ row }">
					<div class="app-actions">
						<el-button
							v-if="auth.update"
							type="primary"
							plain
							size="small"
							:disabled="loading || busy"
							@click="edit(row)"
						>
							编辑
						</el-button>
						<el-button
							type="success"
							plain
							size="small"
							:disabled="loading || busy"
							@click="versionApp = row"
						>
							版本管理
						</el-button>
						<el-button
							v-if="auth.delete"
							type="danger"
							plain
							size="small"
							:disabled="loading || busy || row.appid === currentAppId"
							@click="remove(row)"
						>
							删除
						</el-button>
					</div>
				</template>
			</el-table-column>
		</el-table>
	</ucs-admin-layout>
	<VersionPanel v-if="versionApp" :app="versionApp" @close="versionApp = null" />
	<AdminDialog
		v-model="visible"
		:title="form._id ? '编辑应用' : '新增应用'"
		width="600px"
		align-center
		append-to-body
		destroy-on-close
		class="app-editor admin-form-dialog"
		modal-class="app-editor-overlay"
		:close-on-click-modal="false"
		:close-on-press-escape="!saving && !uploading"
		:show-close="!saving && !uploading"
	>

		<el-form
			ref="formRef"
			:model="form"
			:rules="rules"
			label-position="right"
			label-width="100px"
			:disabled="saving || uploading"
			@submit.prevent="save"
		>
			<el-form-item label="应用图标">
				<ucs-admin-image-upload
					v-if="visible" v-model="form.icon_url" label="图标" directory="app-icons"
					:width="96" :max-size-mb="null" :removable="false" :disabled="busy"
					:initial-preview="previews[form.icon_url]" hint="支持 JPG、PNG、WebP，保存应用后生效。"
					@uploading-change="uploading = $event" @error="uploadError = $event"
				/>
				<span v-if="uploadError" class="upload-error">{{ uploadError }}</span>
			</el-form-item>
			<el-form-item label="应用名称" prop="name">
				<el-input v-model.trim="form.name" maxlength="80" placeholder="请输入应用名称" />
			</el-form-item>
			<el-form-item label="AppID" prop="appid">
				<div class="field">
					<el-input
						v-model.trim="form.appid"
						:disabled="!!form._id"
						maxlength="100"
						placeholder="填写项目实际使用的 AppID"
					/>
					<text class="hint">与项目 manifest.json 中的 AppID 一致，创建后不可修改。</text>
				</div>
			</el-form-item>
			<el-form-item label="应用类型" prop="app_type">
				<el-radio-group v-model="form.app_type" :disabled="!!form._id">
					<el-radio :value="0">uni-app</el-radio>
					<el-radio :value="1">uni-app x</el-radio>
				</el-radio-group>
			</el-form-item>
			<el-form-item label="应用描述" prop="description">
				<el-input
					v-model="form.description"
					type="textarea"
					:rows="3"
					maxlength="500"
					show-word-limit
					placeholder="可填写应用用途"
				/>
			</el-form-item>
		</el-form>
		<template #footer>
			<el-button :disabled="saving || uploading" @click="visible = false">取消</el-button>
			<el-button type="primary" :loading="saving" :disabled="uploading" @click="save">保存</el-button>
		</template>
	</AdminDialog>
</template>

<script setup>
import { resolveFileUrls } from '../../../common/storage.js';
import UcsAdminImageUpload from '../../../components/ucs-admin-image-upload/ucs-admin-image-upload.vue';
import AdminDialog from "../../../components/ucs-admin-dialog/ucs-admin-dialog.vue";
import { importTenantAdmin, describeRequestError, tableLoadError } from '../../../common/session-errors.js';
import { showOperationError } from '../../../common/operation-error.js';
import RecycleTools from '../../../components/ucs-admin-recycle-bin/RecycleTools.vue';
import { useListPagination } from '../../../common/pagination.js';
import '../../../common/styles/dialog.css';
import { ElAvatar, ElButton, ElForm, ElFormItem, ElIcon, ElInput, ElRadio, ElRadioGroup, ElTable, ElTableColumn } from 'element-plus';
import { vLoading } from '@/uni_modules/ucs-design-admin/common/directives/loading.js';

import VersionPanel from './version-panel.vue';
import { computed, nextTick, onBeforeUnmount, onMounted, reactive, ref } from 'vue';
import { ElMessage, ElMessageBox } from 'element-plus';
import { Grid, Refresh, Search } from '@element-plus/icons-vue';
const api = importTenantAdmin();
const versionApp = ref(null);
const rows = ref([]),
	loading = ref(false),
	error = ref(''),
	currentAppId = ref('');
const auth = reactive({ read: false, create: false, update: false, delete: false });
const { keyword, pagination, search, changePage, listParams, syncPage } = useListPagination(load);
const visible = ref(false),
	saving = ref(false),
	deleting = ref(false),
	formRef = ref();
const uploading = ref(false),
	uploadError = ref(''),
	previews = ref({});
const emptyForm = () => ({ _id: '', appid: '', name: '', app_type: 0, icon_url: '', description: '' });
const form = reactive(emptyForm());
const busy = computed(() => saving.value || deleting.value || uploading.value);
const rules = {
	name: [{ required: true, whitespace: true, message: '请输入应用名称', trigger: 'blur' }],
	appid: [
		{ required: true, message: '请输入 AppID', trigger: 'blur' },
		{ pattern: /^[A-Za-z0-9_][A-Za-z0-9_.-]*$/, message: '仅支持字母、数字、下划线、点和短横线', trigger: 'blur' }
	],
	app_type: [{ required: true, type: 'enum', enum: [0, 1], message: '请选择应用类型', trigger: 'change' }]
};
const message = (error) => describeRequestError(error, '操作失败，请稍后重试').message;
const call = async (method, params) => {
	const result = await api[method](params);
	if (result.errCode) throw result;
	return result;
};
let requestId = 0,
	editorSession = 0;
async function load() {
	const id = ++requestId;
	loading.value = true;
	error.value = '';
	try {
		const result = await call('listApps', listParams());
		if (id !== requestId) return;
		syncPage(result);
		rows.value = result.data || [];
		Object.assign(auth, result.auth);
		currentAppId.value = result.currentAppId;
		const urls = await resolveFileUrls(rows.value.map((row) => row.icon_url), uniCloud);
		if (id === requestId) previews.value = Object.fromEntries(urls);
	} catch (e) {
		if (id === requestId) {
			error.value = tableLoadError(e);
			rows.value = [];
			pagination.count = 0;
			Object.assign(auth, { read: false, create: false, update: false, delete: false });
		}
	} finally {
		if (id === requestId) loading.value = false;
	}
}
async function edit(row) {
	const session = ++editorSession;
	const defaults = emptyForm();
	Object.assign(form, defaults);
	if (row) for (const key of Object.keys(defaults)) if (row[key] != null) form[key] = row[key];
	uploadError.value = '';
	visible.value = true;
	await nextTick();
	if (session === editorSession) formRef.value?.clearValidate();
}
async function save() {
	if (busy.value || !(await formRef.value.validate().catch(() => false))) return;
	saving.value = true;
	try {
		await call('saveApp', { ...form });
		visible.value = false;
		ElMessage.success(form._id ? '应用已更新' : '应用已创建');
		await load();
	} catch (e) {
		showOperationError(message(e));
	} finally {
		saving.value = false;
	}
}
async function remove(row) {
	if (busy.value) return;
	deleting.value = true;
	try {
		await ElMessageBox.confirm(`确定删除应用“${row.name}”吗？`, '删除应用', {
			type: 'warning',
			confirmButtonText: '删除',
			cancelButtonText: '取消'
		});
		await call('deleteApp', { _id: row._id });
		ElMessage.success('应用已删除');
		await load();
	} catch (e) {
		if (e !== 'cancel' && e !== 'close') showOperationError(message(e));
	} finally {
		deleting.value = false;
	}
}
onMounted(load);
onBeforeUnmount(() => {
	requestId++;
	editorSession++;
});
</script>

<style scoped>
.app-search :deep(.el-input) {
	width: var(--admin-search-width);
}
.app-actions {
	display: flex;
	align-items: center;
	justify-content: center;
	flex-wrap: wrap;
	gap: var(--admin-action-gap);
}
.app-actions :deep(.el-button + .el-button) {
	margin-left: 0;
}
.field {
	display: flex;
	flex-direction: column;
	align-items: flex-start;
	gap: 8px;
	width: 100%;
	min-width: 0;
}
.hint {
	font-size: 12px;
	color: var(--el-text-color-secondary);
	line-height: 1.6;
}
.upload-error {
	font-size: 12px;
	color: var(--el-color-danger);
}
:global(.app-editor-overlay .el-overlay-dialog) {
	overflow: hidden;
}
</style>
