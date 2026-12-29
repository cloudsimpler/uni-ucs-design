<template>
	<AdminDialog v-model="visible" :title="'产品包 · ' + tenant.name" width="760px" align-center append-to-body
		class="admin-form-dialog admin-table-dialog" body-class="admin-table-dialog-body" :close-on-click-modal="false" :show-close="!busy" :close-on-press-escape="!busy"
		@closed="emit('closed')">
		<div v-if="editable" class="admin-table-toolbar">
			<div class="admin-table-toolbar-actions">
				<el-button type="primary" :icon="Plus" :disabled="loading || busy || !!error" @click="openPicker">添加产品包</el-button>
			</div>
		</div>
		<el-table v-loading="loading || busy" :data="assigned" row-key="package_code" height="100%">
			<template #empty>
				<ucs-admin-table-empty :loading="loading || busy" :error="error" description="暂未分配产品包" />
			</template>
			<el-table-column type="index" label="序号" width="70" align="center" />
			<el-table-column prop="package_code" label="产品包编码" min-width="180" show-overflow-tooltip />
			<el-table-column prop="name" label="产品包名称" min-width="180" show-overflow-tooltip />
			<el-table-column prop="remark" label="备注" min-width="160" show-overflow-tooltip />
			<el-table-column v-if="editable" label="操作" width="90" align="center">
				<template #default="{ row }">
					<el-button type="danger" size="small" plain :disabled="busy" @click="removePackage(row)">移除</el-button>
				</template>
			</el-table-column>
		</el-table>
	</AdminDialog>
	<ucs-admin-picker-dialog v-if="editable" v-model="assigning" title="添加产品包"
		placeholder="产品包编码或名称" :loading="packagesLoading" :saving="busy" :confirm-disabled="!packagesReady || !packageDraft.size"
		:page="packagePage.current" :page-size="packagePage.size" :total="packagePage.count"
		@search="searchPackages" @update:page="loadPackages" @update:page-size="resizePackages" @confirm="savePackages">
		<el-table :data="packages" row-key="package_code" height="100%"
			:row-class-name="({ row }) => isChecked(row) ? 'is-picked' : ''" @row-click="togglePackage">
			<template #empty><ucs-admin-table-empty :loading="packagesLoading" :image-size="70" :error="packageError" description="暂无符合条件的产品包" /></template>
			<el-table-column label="选择" width="70" align="center">
				<template #default="{ row }">
					<span @click.stop>
						<el-checkbox :disabled="assignedCodes.has(row.package_code) || busy" :model-value="isChecked(row)" :aria-label="row.name" @change="togglePackage(row)" />
					</span>
				</template>
			</el-table-column>
			<el-table-column prop="package_code" label="产品包编码" min-width="180" show-overflow-tooltip />
			<el-table-column prop="name" label="产品包名称" min-width="180" show-overflow-tooltip />
			<el-table-column prop="remark" label="备注" min-width="200" show-overflow-tooltip />
		</el-table>
	</ucs-admin-picker-dialog>
</template>

<script setup>
import AdminDialog from "../../../components/ucs-admin-dialog/ucs-admin-dialog.vue";
import { importTenantAdmin, describeRequestError, tableLoadError } from '../../../common/session-errors.js';
import { showOperationError } from '../../../common/operation-error.js';
import { computed, onMounted, reactive, ref } from 'vue';
import { ElButton, ElCheckbox, ElMessage, ElMessageBox, ElTable, ElTableColumn } from 'element-plus';
import { vLoading } from '@/uni_modules/ucs-design-admin/common/directives/loading.js';
import { Plus } from '@element-plus/icons-vue';
import { PAGE_SIZE } from '../../../common/pagination.js';

const props = defineProps({ editable: Boolean, tenant: { type: Object, required: true } });
const emit = defineEmits(['closed', 'changed']);
const api = importTenantAdmin();
const visible = ref(true), busy = ref(false), loading = ref(false), error = ref('');
const assigned = ref([]), packages = ref([]);
const assignedCodes = computed(() => new Set(assigned.value.map(row => row.package_code)));
const isChecked = row => assignedCodes.value.has(row.package_code) || packageDraft.value.has(row.package_code);
const message = e => describeRequestError(e, '操作失败，请重试').message;
const resultOf = result => { if (result.errCode) throw result; return result; };
const packagesLoading = ref(false), packagesReady = ref(false);
const packagePage = reactive({ current: 1, size: PAGE_SIZE, count: 0 });
const packageDraft = ref(new Set());
const packageError = ref('');
const assigning = ref(false);
let packageKeyword = '';
let packageRequest = 0;

async function refresh() {
	loading.value = true;
	error.value = '';
	assigned.value = [];
	try {
		assigned.value = resultOf(await api.listTenantPackages({ _id: props.tenant._id })).data;
	} catch (e) {
		error.value = tableLoadError(e);
	} finally {
		loading.value = false;
	}
}
onMounted(refresh);

function openPicker() {
	packageDraft.value.clear();
	packageKeyword = '';
	packagePage.current = 1;
	packagePage.count = 0;
	assigning.value = true;
	loadPackages();
}

async function loadPackages(current = 1) {
	if (!assigning.value || busy.value) return;
	const id = ++packageRequest;
	packagesLoading.value = true;
	packagesReady.value = false;
	packageError.value = '';
	packages.value = [];
	try {
		const result = resultOf(await api.getProductPackageOptions({
			_id: props.tenant._id, keyword: packageKeyword, current, size: packagePage.size
		}));
		if (id !== packageRequest || !assigning.value) return;
		packages.value = result.data;
		Object.assign(packagePage, result.pagination);
		packagesReady.value = true;
	} catch (e) {
		if (id === packageRequest) packageError.value = tableLoadError(e);
	} finally {
		if (id === packageRequest) packagesLoading.value = false;
	}
}

function searchPackages(value) {
	packageKeyword = value.trim();
	return loadPackages();
}

function resizePackages(size) {
	packagePage.size = size;
	return loadPackages();
}

function togglePackage(row) {
	if (busy.value || packagesLoading.value || assignedCodes.value.has(row.package_code)) return;
	if (!packageDraft.value.delete(row.package_code)) packageDraft.value.add(row.package_code);
}

async function commit(request, success) {
	if (busy.value || loading.value) return;
	busy.value = true;
	try {
		const result = resultOf(await request());
		assigning.value = false;
		ElMessage.success(success);
		emit('changed', result.product_package_codes);
		await refresh();
	} catch (e) {
		showOperationError(message(e));
	} finally {
		busy.value = false;
	}
}

function savePackages() {
	if (!packagesReady.value || !assigning.value || !packageDraft.value.size) return;
	return commit(() => api.addTenantPackages({
		_id: props.tenant._id, product_package_codes: [...packageDraft.value]
	}), '产品包已添加');
}

async function removePackage(row) {
	try {
		await ElMessageBox.confirm('确定移除产品包「' + row.name + '」吗？移除后，该租户将失去仅由此产品包提供的权限。', '移除产品包', {
			type: 'warning', confirmButtonText: '移除', cancelButtonText: '取消'
		});
	} catch { return; }
	return commit(() => api.removeTenantPackage({
		_id: props.tenant._id, product_package_code: row.package_code
	}), '产品包已移除');
}
</script>
