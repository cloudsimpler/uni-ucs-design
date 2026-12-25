<template>
	<ucs-admin-layout
		title="系统字典"
		mode="table"
		:loading="loading"
		:pagination="pagination"
		@change="changePage"
	>
		<template #header-left>
			<el-form class="dict-search" inline @submit.prevent="search">
				<el-form-item>
					<el-input
						v-model="keyword"
						:prefix-icon="Search"
						placeholder="字典名称或编码"
						aria-label="字典名称或编码" maxlength="100"
						clearable
						@clear="search"
					/>
				</el-form-item>
				<el-form-item>
					<el-button type="primary" native-type="submit" :disabled="loading">查询</el-button>
				</el-form-item>
			</el-form>
		</template>
		<template #header-right>
			<el-button v-if="auth.create" type="primary" @click="editType()">新增字典</el-button>
			<RecycleTools :allowed="!!auth.delete" kind="dictionary" label="字典" @restored="loadTypes()">
				<el-button :icon="Refresh" :disabled="loading" aria-label="刷新字典" @click="loadTypes" />
			</RecycleTools>
		</template>
		<div class="dict-content">
			<el-table v-loading="loading" :data="types" row-key="_id" height="100%" class="dict-table">
				<template #empty>
					<ucs-admin-table-empty :loading="loading" :error="error" description="暂无符合条件的字典" />
				</template>
				<el-table-column
					type="index"
					label="序号"
					width="75"
					align="center"
					:index="(i) => (pagination.current - 1) * pagination.size + i + 1"
				/>
				<el-table-column prop="name" label="字典名称" min-width="150" />
				<el-table-column prop="dict_code" label="字典编码" min-width="170" />
				<el-table-column prop="description" label="说明" min-width="180" show-overflow-tooltip />
				<el-table-column prop="sort" label="排序" width="80" align="center" />
				<el-table-column label="状态" width="100" align="center">
					<template #default="{ row }">
						<el-tag :type="row.enabled ? 'success' : 'info'">{{ row.enabled ? '启用' : '停用' }}</el-tag>
					</template>
				</el-table-column>
				<el-table-column label="操作" width="240" fixed="right" align="center">
					<template #default="{ row }">
						<el-button v-if="auth.update" size="small" plain type="primary" @click="editType(row)">编辑</el-button>
						<el-button size="small" plain type="success" @click="openItems(row)">字典项</el-button>
						<el-button
							v-if="auth.delete"
							size="small"
							plain
							type="danger"
							:loading="deletingTypeId === row._id"
							:disabled="!!deletingTypeId && deletingTypeId !== row._id"
							@click="deleteType(row)"
						>
							删除
						</el-button>
					</template>
				</el-table-column>
			</el-table>
		</div>
	</ucs-admin-layout>
	<el-dialog
		v-model="itemsVisible"
		:title="'字典项 · ' + (active?.name || '')"
		width="1000px"
		align-center
		append-to-body
		class="admin-form-dialog admin-table-dialog" body-class="admin-table-dialog-body"
		:close-on-click-modal="false"
	>
		<div class="admin-table-toolbar">
			<span>字典编码</span>
			<el-tag type="info">{{ active?.dict_code }}</el-tag>
			<div class="admin-table-toolbar-actions">
				<el-button v-if="auth.create" type="primary" :disabled="!active?.enabled || itemsLoading" @click="editItem()">
					新增字典项
				</el-button>
				<RecycleTools :allowed="!!auth.delete" kind="item" label="字典项" :parent="active?._id" @restored="loadItems()">
					<el-button :icon="Refresh" :disabled="itemsLoading" aria-label="刷新字典项" @click="loadItems" />
				</RecycleTools>
			</div>
		</div>
		<el-alert v-if="!active?.enabled" title="该字典已停用，业务页面不再提供新增选择。" type="info" :closable="false" />
		<el-table class="dict-table" v-loading="itemsLoading" :data="items" row-key="_id" height="100%">
			<template #empty>
				<ucs-admin-table-empty :loading="itemsLoading" :error="itemsError" description="暂无字典项" />
			</template>
			<el-table-column
				type="index"
				label="序号"
				width="65"
				align="center"
				:index="(i) => (itemPage - 1) * itemSize + i + 1"
			/>
			<el-table-column prop="label" label="名称" min-width="160" show-overflow-tooltip>
				<template #default="{ row }">
					<div class="dict-item-name" :title="row.remark || row.label">
						<img v-if="row.iconUrl" :src="row.iconUrl" alt="" @error="row.iconUrl = ''" />
						<span>{{ row.label }}</span>
					</div>
				</template>
			</el-table-column>
			<el-table-column prop="value" label="存储值" min-width="150" show-overflow-tooltip />
			<el-table-column label="颜色" width="130">
				<template #default="{ row }">
					<span v-if="row.color" class="dict-color">
						<i class="color-dot" :style="{ backgroundColor: row.color }" />
						{{ row.color }}
					</span>
					<span v-else>—</span>
				</template>
			</el-table-column>
			<el-table-column prop="sort" label="排序" width="80" align="center" />
			<el-table-column label="状态" width="90" align="center">
				<template #default="{ row }">
					<el-tag :type="row.enabled ? 'success' : 'info'" size="small">{{ row.enabled ? '启用' : '停用' }}</el-tag>
				</template>
			</el-table-column>
			<el-table-column v-if="auth.update || auth.delete" label="操作" width="160" align="center" fixed="right">
				<template #default="{ row }">
					<el-button
						v-if="auth.update"
						size="small"
						plain
						type="primary"
						:disabled="!!deletingId"
						@click="editItem(row)"
					>
						编辑
					</el-button>
					<el-button
						v-if="auth.delete"
						size="small"
						plain
						type="danger"
						:loading="deletingId === row._id"
						:disabled="!!deletingId && deletingId !== row._id"
						@click="deleteItem(row)"
					>
						删除
					</el-button>
				</template>
			</el-table-column>
		</el-table>
		<template #footer>
			<span class="admin-table-dialog-note">停用不影响历史显示，修改存储值或删除字典项不会更新已有业务数据。</span>
			<el-pagination
				background
				:current-page="itemPage"
				:page-size="itemSize"
				:page-sizes="PAGE_SIZES"
				:total="itemTotal"
				:pager-count="PAGER_COUNT"
				layout="total, sizes, prev, pager, next"
				:disabled="itemsLoading"
				@update:current-page="changeItemPage"
				@update:page-size="changeItemSize"
			/>
		</template>
	</el-dialog>
	<el-dialog
		v-model="editorVisible"
		:title="(form._id ? '编辑' : '新增') + (editingItem ? '字典项' : '字典')"
		width="560px"
		align-center
		class="dict-dialog dict-editor-dialog admin-form-dialog"
		:close-on-click-modal="false"
		:show-close="!saving && !imageUploading"
		:close-on-press-escape="!saving && !imageUploading"
	>
		<el-form
			class="dict-editor-form"
			label-position="right"
			label-width="110px"
			:disabled="saving || imageUploading"
			@submit.prevent="save"
		>
			<el-form-item :label="editingItem ? '名称' : '字典名称'" required>
				<el-input v-model="form.name" maxlength="50" :placeholder="editingItem ? '请输入字典项名称' : '请输入名称'" />
			</el-form-item>
			<el-form-item :label="editingItem ? '存储值' : '字典编码'" required>
				<el-input
					:model-value="form.inputValue"
					@input="form.inputValue = editingItem ? $event : uppercaseCode($event)"
					:disabled="!!form._id && !editingItem"
					:maxlength="editingItem ? 100 : 32"
					:placeholder="editingItem ? '请输入存储值' : codePlaceholder"
				/>
			</el-form-item>
			<el-form-item v-if="!editingItem" label="说明">
				<el-input v-model="form.description" type="textarea" maxlength="300" :rows="2" placeholder="请输入字典用途" />
			</el-form-item>
			<el-form-item v-if="editingItem" label="图标">
				<ucs-admin-image-upload v-if="editorVisible" v-model="form.icon" :initial-preview="form.iconUrl"
					label="图标" directory="dict-icons" :width="104" :disabled="saving"
					@uploading-change="imageUploading = $event" @error="$event && showOperationError($event)" />
			</el-form-item>
			<el-form-item v-if="editingItem" label="标签颜色">
				<ucs-admin-color-picker v-model="form.color" label="选择标签颜色" />
			</el-form-item>
			<el-form-item label="排序">
				<el-input-number
					v-model="form.sort"
					class="dict-sort-input"
					controls-position="right"
					:min="0"
					:max="999999"
					:precision="0"
				/>
			</el-form-item>
			<el-form-item label="启用">
				<div class="dict-switch-field">
					<el-switch v-model="form.enabled" />
					<span>{{ form.enabled ? '已启用' : '已停用' }}</span>
				</div>
			</el-form-item>
			<el-form-item v-if="editingItem" label="备注">
				<el-input v-model="form.remark" type="textarea" maxlength="200" show-word-limit :rows="2" placeholder="请输入备注" />
			</el-form-item>
		</el-form>
		<template #footer>
			<el-button :disabled="saving || imageUploading" @click="editorVisible = false">取消</el-button>
			<el-button type="primary" :loading="saving" :disabled="imageUploading" @click="save">保存</el-button>
		</template>
	</el-dialog>
</template>
<script setup>
import { resolveFileUrls } from '../../../common/storage.js';
import { codePlaceholder, codePattern, codeHint, uppercaseCode } from '../../../common/business-code.js';
import { showOperationError } from '../../../common/operation-error.js';
import RecycleTools from '../../../components/ucs-admin-recycle-bin/RecycleTools.vue';
import { useListPagination, PAGE_SIZE, PAGE_SIZES, PAGER_COUNT } from '../../../common/pagination.js';
import '../../../common/styles/dialog.css';
import { ref, reactive, onMounted, onBeforeUnmount } from 'vue';
import {
	ElAlert,
	ElButton,
	ElDialog,
	ElForm,
	ElFormItem,
	ElInput,
	ElInputNumber,
	ElMessage,
	ElMessageBox,
	ElPagination,
	ElSwitch,
	ElTable,
	ElTableColumn,
	ElTag,
	vLoading
} from 'element-plus';
import { Search, Refresh } from '@element-plus/icons-vue';
import { importTenantAdmin, describeRequestError, tableLoadError } from '../../../common/session-errors.js';
import 'element-plus/es/components/alert/style/css.mjs';
import 'element-plus/es/components/button/style/css.mjs';
import 'element-plus/es/components/dialog/style/css.mjs';
import 'element-plus/es/components/form/style/css.mjs';
import 'element-plus/es/components/form-item/style/css.mjs';
import 'element-plus/es/components/input/style/css.mjs';
import 'element-plus/es/components/input-number/style/css.mjs';
import 'element-plus/es/components/message/style/css.mjs';
import 'element-plus/es/components/message-box/style/css.mjs';
import 'element-plus/es/components/pagination/style/css.mjs';
import 'element-plus/es/components/switch/style/css.mjs';
import 'element-plus/es/components/table/style/css.mjs';
import 'element-plus/es/components/tag/style/css.mjs';
import 'element-plus/es/components/loading/style/css.mjs';

const api = importTenantAdmin();
const types = ref([]),
	loading = ref(true),
	error = ref('');
const { keyword, pagination, changePage, search, listParams, syncPage } = useListPagination(loadTypes);
const imageUploading = ref(false);
const auth = reactive({ create: false, update: false, delete: false });
const active = ref(null),
	itemsVisible = ref(false),
	items = ref([]),
	itemsLoading = ref(false),
	itemsError = ref(''),
	itemPage = ref(1),
	itemSize = ref(PAGE_SIZE),
	itemTotal = ref(0);
const editorVisible = ref(false),
	editingItem = ref(false),
	saving = ref(false),
	form = reactive({});
const deletingId = ref(''),
	deletingTypeId = ref('');
let listRequest = 0,
	itemRequest = 0;
const message = (e) => describeRequestError(e, '操作失败，请重试').message;
async function call(name, params) {
	return api[name](params);
}
async function loadTypes() {
	const request = ++listRequest;
	loading.value = true;
	error.value = '';
	try {
		const result = await call('listDictionaryTypes', listParams());
		if (request !== listRequest) return;
		types.value = result.data;
		Object.assign(auth, result.auth);
		syncPage(result);
	} catch (e) {
		if (request === listRequest) {
			error.value = tableLoadError(e);
			types.value = [];
			pagination.count = 0;
		}
	} finally {
		if (request === listRequest) loading.value = false;
	}
}
function openItems(row) {
	active.value = row;
	itemsVisible.value = true;
	itemPage.value = 1;
	items.value = [];
	itemTotal.value = 0;
	loadItems();
}
async function loadItems() {
	if (!active.value) return;
	const request = ++itemRequest;
	itemsLoading.value = true;
	itemsError.value = '';
	try {
		const result = await call('listDictionaryItems', {
			dict_id: active.value._id,
			current: itemPage.value,
			size: itemSize.value
		});
		if (request !== itemRequest) return;
		items.value = result.data;
		const rows = items.value;
		resolveFileUrls(rows.map(row => row.icon), uniCloud).then(urls => {
			if (request === itemRequest) rows.forEach(row => { row.iconUrl = urls.get(row.icon); });
		});
		itemTotal.value = result.total;
		itemPage.value = result.current;
	} catch (e) {
		if (request === itemRequest) {
			itemsError.value = tableLoadError(e);
			items.value = [];
			itemTotal.value = 0;
		}
	} finally {
		if (request === itemRequest) itemsLoading.value = false;
	}
}
function changeItemPage(value) {
	if (value === itemPage.value) return;
	itemPage.value = value;
	loadItems();
}
function changeItemSize(value) {
	itemSize.value = value;
	itemPage.value = 1;
	loadItems();
}
function editType(row) {
	editingItem.value = false;
	Object.assign(form, {
		_id: row?._id || '',
		name: row?.name || '',
		inputValue: row?.dict_code || '',
		description: row?.description || '',
		enabled: row?.enabled ?? true,
		sort: row?.sort || 0,
		color: ''
	});
	editorVisible.value = true;
}
function editItem(row) {
	editingItem.value = true;
	Object.assign(form, {
		_id: row?._id || '',
		name: row?.label || '',
		icon: row?.icon || '',
		iconUrl: row?.iconUrl || '',
		remark: row?.remark || '',
		inputValue: row?.value || '',
		description: '',
		enabled: row?.enabled ?? true,
		sort: row?.sort || 0,
		color: row?.color || ''
	});
	editorVisible.value = true;
}
async function deleteType(row) {
	if (deletingTypeId.value) return;
	deletingTypeId.value = row._id;
	try {
		await ElMessageBox.confirm(`确定删除字典“${row.name}”？删除后可从回收站恢复，包含字典项时需先清空。`, '删除字典', {
			type: 'warning',
			confirmButtonText: '删除',
			cancelButtonText: '取消'
		});
		await call('deleteDictionaryType', { _id: row._id });
		ElMessage.success('删除成功');
		await loadTypes();
	} catch (e) {
		if (e !== 'cancel' && e !== 'close') showOperationError(message(e));
	} finally {
		deletingTypeId.value = '';
	}
}
async function deleteItem(row) {
	if (deletingId.value) return;
	deletingId.value = row._id;
	try {
		await ElMessageBox.confirm(`确定删除字典项“${row.label}”？已有业务数据中的存储值会保留。`, '删除字典项', {
			type: 'warning',
			confirmButtonText: '删除',
			cancelButtonText: '取消'
		});
		await call('deleteDictionaryItem', { _id: row._id });
		ElMessage.success('删除成功');
		await loadItems();
	} catch (e) {
		if (e !== 'cancel' && e !== 'close') showOperationError(message(e));
	} finally {
		deletingId.value = '';
	}
}
async function save() {
	if (saving.value || imageUploading.value) return;
	if (!form.name.trim() || !form.inputValue.trim()) return ElMessage.warning('请填写名称和编码/存储值');
	if (!editingItem.value && !codePattern.test(form.inputValue)) return ElMessage.warning(codeHint);
	saving.value = true;
	try {
		await call(
			editingItem.value ? 'saveDictionaryItem' : 'saveDictionaryType',
			editingItem.value
				? { _id: form._id, dict_id: active.value._id, label: form.name, icon: form.icon, remark: form.remark, value: form.inputValue, color: form.color, enabled: form.enabled, sort: form.sort }
				: { _id: form._id, name: form.name, dict_code: form.inputValue, description: form.description, enabled: form.enabled, sort: form.sort }
		);
		ElMessage.success('保存成功');
		editorVisible.value = false;
		await (editingItem.value ? loadItems() : loadTypes());
	} catch (e) {
		showOperationError(message(e));
	} finally {
		saving.value = false;
	}
}
onMounted(loadTypes);
onBeforeUnmount(() => {
	listRequest++;
	itemRequest++;
});
</script>
<style scoped>
.dict-search :deep(.el-input) {
	width: var(--admin-search-width);
	max-width: 100%;
}
.dict-content {
	height: 100%;
	min-height: 0;
	display: flex;
	flex-direction: column;
}
.dict-content > .el-alert {
	flex-shrink: 0;
}
.dict-table {
	flex: 1;
	min-height: 0;
	width: 100%;
}
.dict-table :deep(.el-button + .el-button) {
	margin-left: var(--admin-action-gap);
}
@media (max-width: 600px) {
	.dict-search :deep(.el-input) {
		width: 200px;
	}
}

.dict-item-name {
	display: flex;
	align-items: center;
	gap: 8px;
}
.dict-item-name img {
	flex: none;
	width: 24px;
	height: 24px;
	object-fit: contain;
}
.dict-item-name span {
	overflow: hidden;
	text-overflow: ellipsis;
	white-space: nowrap;
}
.dict-color {
	display: inline-flex;
	align-items: center;
	font-size: 12px;
	font-family: ui-monospace, Consolas, monospace;
}

.color-dot {
	display: inline-block;
	width: 10px;
	height: 10px;
	border-radius: 50%;
	margin-right: 8px;
}
.dict-editor-form :deep(.el-form-item) {
	align-items: center;
}
.dict-editor-form :deep(.el-form-item__label) {
	height: auto;
	line-height: 22px;
	align-items: center;
}
.dict-sort-input {
	width: 120px;
}
.dict-editor-form :deep(.dict-sort-input .el-input__wrapper) {
	height: 32px;
	min-height: 32px;
}
.dict-editor-form :deep(.dict-sort-input .el-input__inner) {
	height: 30px;
	line-height: 30px;
}
.dict-switch-field {
	display: flex;
	align-items: center;
	gap: 12px;
	min-height: 40px;
	font-size: 13px;
	color: var(--el-text-color-secondary);
}
</style>
