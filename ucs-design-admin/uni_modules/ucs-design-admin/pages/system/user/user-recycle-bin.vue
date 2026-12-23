<template>
	<el-dialog v-model="visible" :title="label + '回收站'" width="1000px" align-center append-to-body
		class="admin-form-dialog admin-table-dialog" body-class="admin-table-dialog-body" :close-on-click-modal="false"
		:show-close="!saving" :close-on-press-escape="!saving" @closed="emit('closed')">
		<el-table v-loading="loading || saving" :data="rows" row-key="_id" height="100%">
			<template #empty><el-empty :image-size="80" :description="error || '回收站暂无数据'" /></template>
			<el-table-column label="序号" type="index" width="64" align="center" :index="i => (page.current - 1) * page.size + i + 1" />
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
			<el-table-column label="删除人" prop="delete_name" min-width="110" show-overflow-tooltip />
			<el-table-column label="删除时间" width="170">
				<template #default="{ row }">{{ formatDate(row.delete_date) }}</template>
			</el-table-column>
			<el-table-column v-if="canRestore" label="操作" width="88" fixed="right" align="center">
				<template #default="{ row }">
					<el-button type="primary" plain size="small" :disabled="saving" @click="restore(row)">恢复</el-button>
				</template>
			</el-table-column>
		</el-table>
		<template #footer>
			<el-pagination background :current-page="page.current" :page-size="page.size" :total="page.count"
				:pager-count="PAGER_COUNT" :page-sizes="PAGE_SIZES" layout="total, sizes, prev, pager, next" :disabled="saving || loading"
				@update:current-page="load" @update:page-size="size => load(1, size)" />
		</template>
	</el-dialog>
</template>

<script setup>
import { computed, onMounted, reactive, ref } from 'vue';
import { ElButton, ElDialog, ElEmpty, ElMessage, ElMessageBox, ElPagination, ElTable, ElTableColumn, vLoading } from 'element-plus';
import dayjs from 'dayjs';
import { PAGE_SIZE, PAGE_SIZES, PAGER_COUNT } from '../../../common/pagination.js';
import '../../../common/styles/dialog.css';

const props = defineProps({ customer: Boolean, request: { type: Function, required: true }, departments: Array });
const emit = defineEmits(['closed', 'restored']);
const label = computed(() => props.customer ? '社区用户' : '系统用户');
const departmentNames = computed(() => new Map(props.departments.map(item => [item._id, item.label])));
const visible = ref(true), loading = ref(false), saving = ref(false), canRestore = ref(false);
const error = ref(''), rows = ref([]);
const page = reactive({ current: 1, size: PAGE_SIZE, count: 0 });
const displayName = row => row.nickname || row.username || row.mobile || row._id;
const formatDate = value => value ? dayjs(value).format('YYYY-MM-DD HH:mm:ss') : '';
const message = e => e?.errMsg || e?.message || '操作失败，请重试';
let sequence = 0;

async function load(current = page.current, size = page.size) {
	const id = ++sequence;
	loading.value = true;
	error.value = '';
	try {
		const result = await props.request('listDeletedUsers', { current, size });
		if (id !== sequence) return;
		rows.value = result.data;
		canRestore.value = result.auth.restore;
		Object.assign(page, result.pagination);
	} catch (e) {
		if (id !== sequence) return;
		rows.value = [];
		page.count = 0;
		error.value = message(e);
	} finally {
		if (id === sequence) loading.value = false;
	}
}
async function restore(row) {
	try {
		await ElMessageBox.confirm('确定恢复' + label.value + '“' + displayName(row) + '”吗？恢复后保留删除前的账号状态。', '恢复' + label.value,
			{ confirmButtonText: '恢复', cancelButtonText: '取消' });
	} catch { return; }
	saving.value = true;
	try {
		await props.request('restoreUser', { uid: row._id });
		ElMessage.success('已恢复' + label.value);
		emit('restored');
		await load();
	} catch (e) {
		ElMessage.error(message(e));
	} finally {
		saving.value = false;
	}
}
onMounted(load);
</script>

<style scoped>
:deep(.el-pagination__sizes) { width: 128px; flex-shrink: 0; }
.secondary { color: var(--el-text-color-secondary); font-size: 12px; }
</style>
