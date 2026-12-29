<template>
	<AdminDialog v-model="visible" :title="label + '回收站'" width="1000px" align-center append-to-body
		class="admin-form-dialog admin-table-dialog" body-class="admin-table-dialog-body" :close-on-click-modal="false"
		:show-close="!saving" :close-on-press-escape="!saving" @closed="emit('closed')">
		<el-table v-loading="loading || saving" :data="rows" row-key="_id" height="100%">
			<template #empty>
				<ucs-admin-table-empty :loading="loading || saving" :image-size="80" :error="error" description="回收站暂无数据" />
			</template>
			<el-table-column label="序号" type="index" width="64" align="center" :index="i => (page.current - 1) * page.size + i + 1" />
			<el-table-column v-if="kind" :label="label" min-width="200" show-overflow-tooltip>
				<template #default="{ row }">
					<div>{{ row.name || row.code }}</div>
					<div v-if="row.name && row.code" class="secondary">{{ kind === 'asset' ? assetTypes[row.code] || '文件' : row.code }}</div>
				</template>
			</el-table-column>
			<template v-else>
				<el-table-column :label="label" min-width="160" show-overflow-tooltip>
					<template #default="{ row }">
						<div>{{ displayName(row) }}</div>
						<div v-if="row.nickname && row.username" class="secondary">{{ row.username }}</div>
					</template>
				</el-table-column>
				<el-table-column label="手机号" prop="mobile" width="130" />
				<el-table-column v-if="customer" label="注册时间" width="170">
					<template #default="{ row }">{{ formatDate(row.register_date) }}</template>
				</el-table-column>
				<el-table-column v-else label="所属部门" min-width="120" show-overflow-tooltip>
					<template #default="{ row }">{{ departmentNames.get(row.department_id) }}</template>
				</el-table-column>
			</template>
			<el-table-column v-if="kind === 'asset'" label="所属分组" width="180">
				<template #default="{ row }">
					<div v-if="row.group_name">
						<div class="asset-group">
							<span :title="row.group_name">{{ row.group_name }}</span>
							<el-tag v-if="row.group_state === 'deleted'" type="info" size="small">已删除</el-tag>
						</div>
						<div v-if="row.group_code" class="secondary group-code" :title="row.group_code">{{ row.group_code }}</div>
					</div>
					<span v-else class="secondary">{{ row.group_state === 'missing' ? '分组不存在' : '未分组' }}</span>
				</template>
			</el-table-column>
			<el-table-column label="删除人" prop="delete_name" min-width="110" show-overflow-tooltip />
			<el-table-column label="删除时间" width="170">
				<template #default="{ row }">{{ formatDate(row.delete_date) }}</template>
			</el-table-column>
			<el-table-column v-if="canRestore" label="操作" width="88" fixed="right" align="center">
				<template #default="{ row }">
					<el-tooltip v-if="kind === 'asset' && ['deleted', 'missing'].includes(row.group_state)"
						:content="row.group_state === 'deleted' ? '请先恢复所属分组' : '所属分组不存在，请联系管理员'" placement="top">
						<span tabindex="0"><el-button type="primary" plain size="small" disabled>恢复</el-button></span>
					</el-tooltip>
					<el-button v-else type="primary" plain size="small" :disabled="saving" @click="restore(row)">恢复</el-button>
				</template>
			</el-table-column>
		</el-table>
		<template #footer>
			<el-pagination background :current-page="page.current" :page-size="page.size" :total="page.count"
				:pager-count="PAGER_COUNT" :page-sizes="PAGE_SIZES" layout="total, sizes, prev, pager, next" :disabled="saving || loading"
				@update:current-page="load" @update:page-size="size => load(1, size)" />
		</template>
	</AdminDialog>
</template>

<script setup>
import AdminDialog from "../ucs-admin-dialog/ucs-admin-dialog.vue";
import { importTenantAdmin, describeRequestError, tableLoadError } from '../../common/session-errors.js';
import { showOperationError } from '../../common/operation-error.js';
import { computed, onMounted, reactive, ref } from 'vue';
import { ElButton, ElMessage, ElMessageBox, ElPagination, ElTable, ElTableColumn, ElTag, ElTooltip } from 'element-plus';
import { vLoading } from '@/uni_modules/ucs-design-admin/common/directives/loading.js';
import dayjs from 'dayjs';
import { PAGE_SIZE, PAGE_SIZES, PAGER_COUNT } from '../../common/pagination.js';
import '../../common/styles/dialog.css';

const assetTypes = { image: '图片', video: '视频', audio: '音频', document: '文档', file: '文件' };
const props = defineProps({ objectName: String, kind: String, title: String, parent: String, customer: Boolean, request: Function, departments: Array });
const emit = defineEmits(['closed', 'restored']);
const label = computed(() => props.title || (props.customer ? '社区用户' : '系统用户'));
const api = props.kind ? importTenantAdmin(props.objectName) : null;
async function request(method, params) {
	if (!api) return props.request(method, params);
	const result = await api[method]({ ...params, kind: props.kind, parent: props.parent });
	if (result.errCode) throw result;
	return result;
}
const departmentNames = computed(() => new Map(props.departments.map(item => [item._id, item.label])));
const visible = ref(true), loading = ref(false), saving = ref(false), canRestore = ref(false);
const error = ref(''), rows = ref([]);
const page = reactive({ current: 1, size: PAGE_SIZE, count: 0 });
const displayName = row => props.kind ? row.name || row.code : row.nickname || row.username || row.mobile || row._id;
const formatDate = value => value != null && value !== '' && dayjs(value).isValid() ? dayjs(value).format('YYYY-MM-DD HH:mm:ss') : '';
const message = e => describeRequestError(e, '操作失败，请重试').message;
let sequence = 0;

async function load(current = page.current, size = page.size) {
	const id = ++sequence;
	loading.value = true;
	error.value = '';
	try {
		const result = await request(props.kind ? 'listDeletedRecords' : 'listDeletedUsers', { current, size });
		if (id !== sequence) return;
		rows.value = result.data;
		canRestore.value = result.auth.restore;
		Object.assign(page, result.pagination);
	} catch (e) {
		if (id !== sequence) return;
		rows.value = [];
		page.count = 0;
		error.value = tableLoadError(e);
	} finally {
		if (id === sequence) loading.value = false;
	}
}
async function restore(row) {
	try {
		await ElMessageBox.confirm('确定恢复' + label.value + '“' + displayName(row) + '”吗？' + (props.kind ? '' : '恢复后保留删除前的账号状态。'), '恢复' + label.value,
			{ confirmButtonText: '恢复', cancelButtonText: '取消' });
	} catch { return; }
	saving.value = true;
	try {
		if (props.kind) await request('restoreRecord', { _id: row._id });
		else await request('restoreUser', { uid: row._id });
		ElMessage.success('已恢复' + label.value);
		emit('restored');
		await load();
	} catch (e) {
		showOperationError(message(e));
	} finally {
		saving.value = false;
	}
}
onMounted(load);
</script>

<style scoped>
:deep(.el-pagination__sizes) { width: 128px; flex-shrink: 0; }
.asset-group { display: flex; align-items: center; gap: 6px; }
.group-code, .asset-group > span:first-child { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.asset-group .el-tag { flex-shrink: 0; }
.secondary { color: var(--el-text-color-secondary); font-size: 12px; }
</style>
