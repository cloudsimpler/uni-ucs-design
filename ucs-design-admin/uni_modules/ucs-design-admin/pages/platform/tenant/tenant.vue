<template>
	<ucs-admin-layout title="租户管理" mode="table" :pagination="pagination" @change="changePage">
		<template #header>
			<el-form class="platform-search" inline @submit.prevent="search">
				<el-form-item>
					<el-input v-model="tenantNo" :prefix-icon="Search" aria-label="租户号" placeholder="请输入租户号" inputmode="numeric" maxlength="5" clearable @clear="search" />
				</el-form-item>
				<el-form-item>
					<el-button type="primary" native-type="submit" :loading="loading">查询</el-button>
					<el-button @click="reset">重置</el-button>
				</el-form-item>
			</el-form>
		</template>
		<template #button>
			<el-button v-if="auth.create" type="primary" :disabled="busy" @click="openCreate">开通租户</el-button>
			<el-button :icon="Refresh" :loading="loading" :disabled="busy" aria-label="刷新租户" @click="load" />
		</template>
		<div v-loading="loading" class="platform-table">
			<el-alert v-if="error" :title="error" type="error" :closable="false" />
			<el-table :data="rows" row-key="_id" height="100%">
				<template #empty><el-empty :image-size="100" :description="error ? '租户加载失败，请刷新重试' : '暂无符合条件的租户'" /></template>
				<el-table-column prop="tenant_no" label="租户号" width="96" align="center" />
				<el-table-column prop="name" label="企业名称" min-width="155" show-overflow-tooltip />
				<el-table-column label="联系人" min-width="150">
					<template #default="{ row }">
						<div v-if="row.contact_name" class="contact-line" :title="row.contact_name">{{ row.contact_name }}</div>
						<div v-if="row.contact_phone" class="contact-line contact-phone" :title="row.contact_phone">{{ row.contact_phone }}</div>
					</template>
				</el-table-column>
				<el-table-column label="系统 Logo" width="100" align="center">
					<template #default="{ row }">
						<img class="tenant-logo" :src="logoUrls.get(row.system_logo || platformBrand.system_logo) || defaultLogo"
							alt="" @error="resetLogo" />
					</template>
				</el-table-column>
				<el-table-column label="系统名称" min-width="180" show-overflow-tooltip>
					<template #default="{ row }">{{ row.system_name || platformBrand.system_name || manifest.name }}</template>
				</el-table-column>
				<el-table-column label="主题色" width="84" align="center">
					<template #default="{ row }">
						<span class="theme-selection">
							<span class="theme-swatch" :style="{ backgroundColor: rowColor(row) }" />
						</span>
					</template>
				</el-table-column>
				<el-table-column label="产品包" min-width="172">
					<template #default="{ row }">
						<el-tooltip v-if="row.type !== 'platform' && row.product_package_names?.length" :content="row.product_package_names.join('、')" placement="top">
							<div class="package-tags">
								<el-tag v-for="(name, i) in row.product_package_names.slice(0, 2)" :key="i" size="small">
									<span class="package-name">{{ name }}</span>
								</el-tag>
								<el-tag v-if="row.product_package_names.length > 2" size="small" type="info">+{{ row.product_package_names.length - 2 }}</el-tag>
							</div>
						</el-tooltip>
						<span v-else-if="row.type !== 'platform'" class="package-empty">未分配</span>
					</template>
				</el-table-column>
				<el-table-column label="到期日期" min-width="140" align="center">
					<template #default="{ row }">{{ expiryDate(row) || '长期有效' }}</template>
				</el-table-column>
				<el-table-column label="状态" min-width="100" align="center">
					<template #default="{ row }">
						<el-tag v-if="!row.enabled" type="info">停用</el-tag>
						<el-tag v-else-if="isExpired(row)" type="warning">已到期</el-tag>
						<el-tag v-else type="success">启用</el-tag>
					</template>
				</el-table-column>
				<el-table-column label="操作" fixed="right" :width="auth.update ? 238 : 160" align="center">
					<template #default="{ row }">
						<template v-if="row.type === 'platform'">
							<el-tag class="platform-tag" size="small" type="info">系统平台</el-tag>
							<el-button v-if="auth.update" size="small" plain :disabled="busy" @click="openEdit(row)">编辑</el-button>
						</template>
						<el-tag v-else-if="row._id === currentTenantId" size="small" type="info">当前租户</el-tag>
						<template v-else-if="canManage(row)">
							<el-button v-if="auth.update" size="small" plain :disabled="busy" @click="openEdit(row)">编辑</el-button>
							<el-button v-if="auth.update" size="small" plain type="primary" :disabled="busy" @click="openAssign(row)">分配产品包</el-button>
						</template>
						<el-dropdown trigger="click" :disabled="busy" class="tenant-more">
							<el-button size="small" :disabled="busy">更多<el-icon><ArrowDown /></el-icon></el-button>
							<template #dropdown>
								<el-dropdown-menu>
									<el-dropdown-item v-if="canManage(row) && auth.enter"
										:disabled="busy || !row.enabled || isExpired(row) || !packageIds(row).length"
										@click="enter(row)">进入代管</el-dropdown-item>
									<el-dropdown-item :disabled="!row.tenant_no" @click="copyLoginUrl(row)">复制登录地址</el-dropdown-item>
									<el-dropdown-item v-if="canManage(row) && auth.update" divided :disabled="busy"
										:style="{ color: row.enabled ? 'var(--el-color-danger)' : 'var(--el-color-success)' }"
										@click="toggle(row)">{{ row.enabled ? '停用' : '启用' }}</el-dropdown-item>
								</el-dropdown-menu>
							</template>
						</el-dropdown>
					</template>
				</el-table-column>
			</el-table>
		</div>
	</ucs-admin-layout>
	<el-dialog v-model="editor" class="admin-form-dialog platform-editor" :title="editingPlatform ? '编辑系统平台' : editorTitles[editorMode]" width="620px" align-center append-to-body
		:close-on-click-modal="false" :show-close="!busy && !imageUploading" :close-on-press-escape="!busy && !imageUploading">
		<el-form id="platform-tenant-form" label-position="right" label-width="140px" :disabled="busy || imageUploading" @submit.prevent="save">
			<h3 v-if="!editingPlatform" class="tenant-section">基本信息</h3>
			<template v-if="editorMode === 'create'">
				<el-form-item label="租户号" required><el-input v-model.trim="form.tenant_no" maxlength="5" inputmode="numeric" placeholder="请输入五位数字租户号" /></el-form-item>
				<el-form-item label="企业名称" required><el-input v-model.trim="form.name" maxlength="80" placeholder="请输入企业名称" /></el-form-item>
			</template>
			<template v-else>
				<el-form-item label="租户号">{{ selected?.tenant_no }}</el-form-item>
				<el-form-item label="租户名称" required><el-input v-model.trim="form.name" maxlength="80" placeholder="请输入租户名称" /></el-form-item>
			</template>
			<template v-if="!editingPlatform">
				<el-form-item label="联系人">
					<el-input v-model.trim="form.contact_name" maxlength="40" placeholder="请输入联系人" />
				</el-form-item>
				<el-form-item label="联系电话">
					<el-input v-model.trim="form.contact_phone" maxlength="32" inputmode="tel" placeholder="请输入手机号或固定电话" />
				</el-form-item>
				<el-form-item label="到期日期">
					<el-date-picker v-model="form.expires_on" type="date" format="YYYY-MM-DD" value-format="YYYY-MM-DD" placeholder="长期有效" clearable />
					<div class="expiry-hint">留空表示长期有效，所选日期当天仍可使用（北京时间）。</div>
				</el-form-item>
				<h3 class="tenant-section">品牌设置</h3>
			</template>
			<el-form-item label="系统名称">
				<el-input v-model.trim="form.system_name" maxlength="50" show-word-limit :placeholder="editingPlatform ? '留空使用内置系统名称' : '留空使用平台默认名称'" />
			</el-form-item>
			<el-form-item label="系统 Logo">
				<ucs-admin-image-upload v-if="editor" v-model="form.system_logo" label="Logo" directory="tenant-logos" :disabled="busy || imageUploading"
					@uploading-change="imageUploading = $event" @error="editorError = $event" />
			</el-form-item>
			<el-form-item label="主题色">
				<el-popover v-if="editor" placement="bottom-start" trigger="click" width="max-content"
					:popper-style="{ padding: 0 }" :disabled="busy || imageUploading">
					<template #reference>
					<el-button aria-label="选择租户主题色">
							<span class="theme-selection">
								<span class="theme-swatch" :style="{ backgroundColor: themePickerColor }" aria-hidden="true" />
								<span>{{ themeLabel }}</span>
							</span>
						</el-button>
					</template>
					<el-color-picker-panel v-model="themePickerColor" color-format="hex" :predefine="predefinedThemeColors"
						:border="false" :disabled="busy || imageUploading">
						<template #footer>
							<el-button link :disabled="!form.theme_color || busy || imageUploading" @click="form.theme_color = ''">
								{{ editingPlatform ? '恢复内置默认' : '恢复平台默认' }}
							</el-button>
						</template>
					</el-color-picker-panel>
				</el-popover>
			</el-form-item>
			<template v-if="!editingPlatform">
				<h3 class="tenant-section">企业资质</h3>
				<el-form-item label="统一社会信用代码">
					<el-input v-model.trim="form.credit_code" maxlength="18" placeholder="请输入 18 位统一社会信用代码" />
				</el-form-item>
				<el-form-item label="营业执照">
					<ucs-admin-image-upload v-if="editor" v-model="form.business_license" label="营业执照" directory="tenant-licenses"
						:width="210" aspect-ratio="3 / 2" :max-size-mb="5"
						:disabled="busy || imageUploading" @uploading-change="imageUploading = $event" @error="editorError = $event" />
				</el-form-item>
			</template>
			<el-alert v-if="editorError" :title="editorError" type="error" :closable="false" />
		</el-form>
		<template #footer>
			<el-button :disabled="busy || imageUploading" @click="editor = false">取消</el-button>
			<el-button type="primary" native-type="submit" form="platform-tenant-form" :loading="busy" :disabled="imageUploading">{{ editorMode === 'create' ? '开通' : '保存' }}</el-button>
		</template>
	</el-dialog>
	<ucs-admin-picker-dialog v-model="assigning" :title="'分配产品包 · ' + (selected?.name || '')"
		placeholder="产品包名称或完整 ID" :loading="packagesLoading" :saving="busy" :confirm-disabled="!packagesReady"
		:page="packagePage.current" :page-size="packagePage.size" :total="packagePage.count"
		@search="searchPackages" @update:page="loadPackages" @update:page-size="resizePackages" @confirm="savePackages">
		<el-table v-loading="packagesLoading || busy" :data="packages" row-key="_id" :height="PICKER_TABLE_HEIGHT"
			:row-class-name="({ row }) => packageDraft.has(row._id) ? 'is-picked' : ''" @row-click="togglePackage">
			<template #empty><el-empty :image-size="70" :description="packageError || '暂无符合条件的产品包'" /></template>
			<el-table-column label="选择" width="70" align="center">
				<template #default="{ row }">
					<span @click.stop>
						<el-checkbox :model-value="packageDraft.has(row._id)" :aria-label="row.name" @change="togglePackage(row)" />
					</span>
				</template>
			</el-table-column>
			<el-table-column prop="name" label="产品包名称" min-width="180" show-overflow-tooltip />
			<el-table-column prop="remark" label="备注" min-width="200" show-overflow-tooltip />
		</el-table>
	</ucs-admin-picker-dialog>
</template>

<script setup>
import { PICKER_TABLE_HEIGHT } from '../../../common/picker.js';
import 'element-plus/es/components/checkbox/style/css.mjs';
import { PAGE_SIZE } from '../../../common/pagination.js';
import { computed, onMounted, onUnmounted, reactive, ref } from 'vue';
import { ElAlert, ElButton, ElColorPickerPanel, ElDatePicker, ElDialog, ElDropdown, ElDropdownItem, ElDropdownMenu, ElIcon, ElEmpty, ElForm, ElFormItem, ElInput, ElMessage, ElMessageBox, ElCheckbox, ElPopover, ElTable, ElTableColumn, ElTag, ElTooltip, vLoading } from 'element-plus';
import 'element-plus/es/components/color-picker-panel/style/css.mjs';
import 'element-plus/es/components/date-picker/style/css.mjs';
import 'element-plus/es/components/popover/style/css.mjs';
import 'element-plus/es/components/tooltip/style/css.mjs';
import manifest from '@/manifest.json';
import { defaultLogo } from '../../../common/tenant-brand.js';
import { resolveFileUrls } from '../../../common/storage.js';
import 'element-plus/es/components/dropdown/style/css.mjs';
import 'element-plus/es/components/dropdown-menu/style/css.mjs';
import 'element-plus/es/components/dropdown-item/style/css.mjs';
import { ArrowDown, Refresh, Search } from '@element-plus/icons-vue';
import UcsAdminImageUpload from '../../../components/ucs-admin-image-upload/ucs-admin-image-upload.vue';
import '../platform-management.css';
import { defaultMenuRoute } from '../../../common/navigation.js';
import { exitDelegation, importTenantAdmin, setDelegation } from '../../../common/tenant-session.js';
import { defaultTenantThemeColor, normalizeTenantThemeColor, tenantThemeOptions } from '../../../common/tenant-theme.js';
import store from '../../../common/store.js';
import { tenantLoginUrl } from '../../../common/pwa.js';

async function copyLoginUrl(row) {
	const url = tenantLoginUrl(row.tenant_no);
	try {
		await navigator.clipboard.writeText(url);
		ElMessage.success('登录地址已复制');
	} catch {
		await ElMessageBox.prompt('浏览器无法自动复制，请手动复制登录地址', '复制登录地址', {
			inputValue: url, showCancelButton: false, confirmButtonText: '关闭'
		}).catch(() => {});
	}
}

const api = importTenantAdmin();
const rows = ref([]), packages = ref([]), auth = ref({});
const packagesLoading = ref(false), packagesReady = ref(false);
const packagePage = reactive({ current: 1, size: PAGE_SIZE, count: 0 });
const packageDraft = ref(new Set());
const packageError = ref('');
const assigning = ref(false);
let packageKeyword = '';
let packageRequest = 0;
const listedTenantId = ref('');
const currentTenantId = computed(() => store.delegation?.tenant._id || listedTenantId.value);
const tenantNo = ref('');
const pagination = reactive({ current: 1, size: PAGE_SIZE, count: 0 });
let appliedTenantNo = '';
let requestId = 0;
const loading = ref(false), busy = ref(false), editor = ref(false), selected = ref(null);
const error = ref(''), editorError = ref('');
const editorMode = ref('create');
const editingPlatform = computed(() => editorMode.value === 'edit' && selected.value?.type === 'platform');
const editorTitles = { create: '开通企业租户', edit: '编辑租户' };
const enterpriseInfo = (row = {}) => ({
	contact_name: row.contact_name || '', contact_phone: row.contact_phone || '',
	business_license: row.business_license || '', credit_code: row.credit_code || ''
});
const form = reactive({ ...enterpriseInfo(), tenant_no: '', name: '', expires_on: '', system_name: '', system_logo: '', theme_color: '' });
const platformBrand = ref({});
const platformThemeColor = computed(() => normalizeTenantThemeColor(platformBrand.value.theme_color));
const rowColor = row => normalizeTenantThemeColor(row.theme_color) || platformThemeColor.value || defaultTenantThemeColor;
const canManage = row => row.type === 'enterprise' && row._id !== currentTenantId.value;
const logoUrls = ref(new Map());
function resetLogo({ target }) {
	if (target.getAttribute('src') !== defaultLogo) target.src = defaultLogo;
}
function refreshLogos() {
	const files = rows.value.map(row => row.system_logo || platformBrand.value.system_logo);
	const list = rows.value;
	resolveFileUrls(files, uniCloud).then(urls => {
		if (list === rows.value) logoUrls.value = urls;
	});
}
const predefinedThemeColors = tenantThemeOptions.map(option => option.value);
const themePickerColor = computed({
	get: () => form.theme_color || (!editingPlatform.value && platformThemeColor.value) || defaultTenantThemeColor,
	set: value => { form.theme_color = normalizeTenantThemeColor(value); }
});
const themeLabel = computed(() =>
	tenantThemeOptions.find(option => option.value === form.theme_color)?.label || form.theme_color ||
	(editingPlatform.value ? '内置默认' : '平台默认')
);
const imageUploading = ref(false);
const now = ref(Date.now());
let clock;
const hasExpiry = row => row.type === 'enterprise' && Number.isFinite(row.expires_at);
const isExpired = row => hasExpiry(row) && row.expires_at <= now.value;
const expiryDate = row => hasExpiry(row) ? new Date(row.expires_at + 8 * 3600000 - 1).toISOString().slice(0, 10) : '';
const packageIds = row => Array.isArray(row.product_package_ids) ? row.product_package_ids : [];
const message = e => e?.errMsg || e?.message || '操作失败，请重试';
const resultOf = result => { if (result.errCode) throw result; return result; };

async function load({ current = pagination.current, size = pagination.size } = {}) {
	const id = ++requestId;
	loading.value = true;
	error.value = '';
	try {
		const result = resultOf(await api.listTenants({ tenant_no: appliedTenantNo, current, size }));
		if (id !== requestId) return;
		rows.value = result.data;
		platformBrand.value = result.platform_brand || {};
		refreshLogos();
		listedTenantId.value = result.currentTenantId;
		Object.assign(pagination, result.pagination);
		auth.value = result.auth;
	} catch (e) {
		if (id === requestId) error.value = message(e);
	} finally {
		if (id === requestId) loading.value = false;
	}
}

function search() {
	appliedTenantNo = tenantNo.value.trim();
	return load({ current: 1 });
}

function reset() {
	tenantNo.value = '';
	return search();
}

function changePage({ current, size }) {
	return load({ current, size });
}

function openCreate() {
	editorMode.value = 'create';
	selected.value = null;
	Object.assign(form, { ...enterpriseInfo(), tenant_no: '', name: '', expires_on: '', system_name: '', system_logo: '', theme_color: '' });
	editorError.value = '';
	editor.value = true;
}

function openEdit(row) {
	editorMode.value = 'edit';
	selected.value = row;
	Object.assign(form, {
		...enterpriseInfo(row), name: row.name, expires_on: expiryDate(row), system_name: row.system_name || '', system_logo: row.system_logo || '',
		theme_color: normalizeTenantThemeColor(row.theme_color)
	});
	editorError.value = '';
	editor.value = true;
}

function openAssign(row) {
	selected.value = row;
	packageDraft.value = new Set(packageIds(row));
	packageKeyword = '';
	Object.assign(packagePage, { current: 1, count: 0 });
	assigning.value = true;
	void loadPackages();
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
			_id: selected.value._id, keyword: packageKeyword, current, size: packagePage.size
		}));
		if (id !== packageRequest || !assigning.value) return;
		packages.value = result.data;
		Object.assign(packagePage, result.pagination);
		packagesReady.value = true;
	} catch (e) {
		if (id === packageRequest) packageError.value = message(e);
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
	if (busy.value || packagesLoading.value) return;
	if (!packageDraft.value.delete(row._id)) packageDraft.value.add(row._id);
}

async function savePackages() {
	if (busy.value || !packagesReady.value || !assigning.value) return;
	busy.value = true;
	try {
		resultOf(await api.assignTenantPackage({ _id: selected.value._id, product_package_ids: [...packageDraft.value] }));
		assigning.value = false;
		ElMessage.success('产品包分配已保存');
		await load();
	} catch (e) {
		ElMessage.error(message(e));
	} finally {
		busy.value = false;
	}
}

async function save() {
	if (busy.value || imageUploading.value) return;
	busy.value = true;
	editorError.value = '';
	try {
		const expires_on = form.expires_on || null;
		const { system_name, system_logo, theme_color } = form;
		if (editorMode.value === 'edit') {
			const _id = selected.value._id;
			const isPlatform = editingPlatform.value;
			const result = resultOf(await api.updateTenant({ _id, name: form.name, ...(!isPlatform ? { ...enterpriseInfo(form), expires_on } : {}), system_name, system_logo, theme_color }));
			rows.value = rows.value.map(row => row._id === _id ? {
				...row, ...(!isPlatform ? enterpriseInfo(result) : {}), name: result.name, ...(!isPlatform ? { expires_at: result.expires_at } : {}), system_name: result.system_name,
				system_logo: result.system_logo, theme_color: result.theme_color
			} : row);
			now.value = Date.now();
			editor.value = false;
			if (isPlatform) {
				platformBrand.value = result;
				store.tenantBrandVersion++;
			}
			refreshLogos();
			ElMessage.success(isPlatform ? '系统平台已更新' : '租户已更新');
			return;
		}
		resultOf(await api.createTenant({ ...enterpriseInfo(form), tenant_no: form.tenant_no, name: form.name, expires_on, system_name, system_logo, theme_color }));
		editor.value = false;
		await load();
	} catch (e) { editorError.value = message(e); }
	finally { busy.value = false; }
}

async function toggle(row) {
	if (busy.value) return;
	busy.value = true;
	try {
		if (row.enabled) await ElMessageBox.confirm('停用后，企业人员和代管人员将无法取得新的令牌。已签发令牌有效至原到期时间。', '停用租户', { type: 'warning' });
		resultOf(await api.setTenantStatus({ _id: row._id, enabled: !row.enabled }));
		await load();
	} catch (e) {
		if (e !== 'cancel' && e !== 'close') ElMessage.error(message(e));
	} finally { busy.value = false; }
}

async function enter(row) {
	if (busy.value) return;
	busy.value = true;
	try {
		const delegation = resultOf(await api.enterTenantManagement({ _id: row._id }));
		setDelegation(delegation);
		try {
			const url = await defaultMenuRoute();
			if (!url) throw new Error('该租户的产品包没有可访问的页面');
			uni.redirectTo({ url });
		} catch (e) {
			await exitDelegation();
			throw e;
		}
	} catch (e) { ElMessage.error(message(e)); }
	finally { busy.value = false; }
}

onMounted(() => {
	void load();
	clock = setInterval(() => { now.value = Date.now(); }, 30000);
});
onUnmounted(() => clearInterval(clock));
</script>

<style scoped>
.contact-line { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.contact-phone { color: var(--el-text-color-secondary); font-size: 12px; }
.tenant-section { display: flex; align-items: center; gap: 12px; margin: 0 0 18px; font-size: 14px; color: var(--el-text-color-primary); }
.tenant-section::after { content: ''; flex: 1; border-top: 1px solid var(--el-border-color-lighter); }
.package-empty { color: var(--el-text-color-secondary); }
.package-tags { display: flex; align-items: center; gap: 4px; }
.package-tags .el-tag { min-width: 0; }
.package-tags .el-tag--info { flex-shrink: 0; }
.package-tags :deep(.el-tag__content) { min-width: 0; }
.package-name { display: block; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.tenant-logo { display: block; width: 28px; height: 28px; object-fit: contain; margin: auto; }
.platform-tag + .el-button, .el-button + .tenant-more, .el-tag + .tenant-more { margin-left: var(--admin-action-gap); }
.tenant-more, .theme-selection { vertical-align: middle; }
.theme-selection {
	display: inline-flex;
	align-items: center;
	gap: 8px;
}
.theme-swatch {
	width: 16px;
	height: 16px;
	border: 1px solid var(--el-border-color);
	border-radius: 4px;
}
.expiry-hint {
	width: 100%;
	margin-top: 8px;
	color: var(--el-text-color-secondary);
	font-size: 12px;
	line-height: 1.5;
}
</style>
