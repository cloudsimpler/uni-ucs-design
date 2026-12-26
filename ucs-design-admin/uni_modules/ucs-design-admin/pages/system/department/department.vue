<template>
	<ucs-admin-layout title="部门管理" mode="card" :padding="false" :scrollable="false">
		<template #header-left>
			<el-form inline class="department-search" @submit.prevent="search">
				<el-form-item>
					<el-input v-model="keyword" :prefix-icon="Search" placeholder="部门名称或编码" clearable @clear="search" />
				</el-form-item>
				<el-form-item>
					<el-button type="primary" native-type="submit" :disabled="loading">查询</el-button>
				</el-form-item>
			</el-form>
		</template>
		<template #header-right>
			<el-button v-if="auth.create" type="primary" @click="edit()">新增部门</el-button>
			<RecycleTools :allowed="!!auth.delete" kind="department" label="部门" @restored="load()">
				<el-button :icon="Refresh" :disabled="loading" aria-label="刷新部门" @click="load" />
			</RecycleTools>
		</template>
		<div class="department-content">
			<el-table
				class="department-table admin-tree-table"
				:indent="20"
				v-loading="loading"
				:data="filteredTree"
				row-key="_id"
				height="100%"
				default-expand-all
			>
				<template #empty>
					<ucs-admin-table-empty :loading="loading" :error="error" description="暂无符合条件的部门" />
				</template>
				<el-table-column prop="name" label="部门名称" min-width="220" />
				<el-table-column prop="department_code" label="部门编码" min-width="150">
					<template #default="{ row }">{{ row.department_code }}</template>
				</el-table-column>
				<el-table-column label="负责人" min-width="130">
					<template #default="{ row }">
						<span v-if="row.manager_name">{{ row.manager_name }}</span>
						<span v-else style="color: var(--el-text-color-secondary)">未配置</span>
					</template>
				</el-table-column>
				<el-table-column label="人数" width="110" align="center">
					<template #default="{ row }">
						<el-tooltip v-if="row.member_count" :disabled="!parentIds.has(row._id)"
							:content="'直属 ' + row.direct_member_count + ' 人，下级 ' + (row.member_count - row.direct_member_count) + ' 人'">
							<el-button link type="primary" :aria-label="'查看' + row.name + '成员'" @click="selectedDepartment = row">
								{{ row.member_count }}人
							</el-button>
						</el-tooltip>
						<el-button v-else link style="color: var(--el-text-color-secondary)"
							:aria-label="'查看' + row.name + '成员'" @click="selectedDepartment = row">0人</el-button>
					</template>
				</el-table-column>
				<el-table-column prop="sort" label="排序" width="80" align="center" />
				<el-table-column label="状态" width="130" align="center">
					<template #default="{ row }">
						<el-tag :type="row.effective_enabled ? 'success' : 'info'">
							{{ row.effective_enabled ? '启用' : row.enabled ? '上级已停用' : '停用' }}
						</el-tag>
					</template>
				</el-table-column>
				<el-table-column label="操作" width="250" align="center" fixed="right">
					<template #default="{ row }">
						<el-button
							v-if="auth.create"
							size="small"
							plain
							type="success"
							:disabled="!row.effective_enabled || !!deleting"
							@click="edit(null, row._id)"
						>
							新增下级
						</el-button>
						<el-button v-if="auth.update" size="small" plain type="primary" :disabled="!!deleting" @click="edit(row)">
							编辑
						</el-button>
						<el-button
							v-if="auth.delete"
							size="small"
							plain
							type="danger"
							:loading="deleting === row._id"
							:disabled="!!deleting && deleting !== row._id"
							@click="remove(row)"
						>
							删除
						</el-button>
					</template>
				</el-table-column>
			</el-table>
		</div>
		<template #footer-right>
			<span v-if="!loading && !error">
				{{ appliedKeyword ? '匹配 ' + matchedCount + ' 个部门' : '共 ' + rows.length + ' 个部门，' + memberTotal + ' 名成员' }}
			</span>
		</template>
	</ucs-admin-layout>
	<MemberDialog v-if="selectedDepartment" type="department" :record="selectedDepartment" :auth="auth" @changed="load"
		:has-children="parentIds.has(selectedDepartment._id)" @closed="selectedDepartment = null" />
	<AdminDialog
		v-model="visible"
		:title="form._id ? '编辑部门' : '新增部门'"
		width="600px"
		align-center
		class="admin-form-dialog"
		:close-on-click-modal="false"
		:close-on-press-escape="!saving"
		:show-close="!saving"
	>
		<el-form
			label-position="right"
			label-width="110px"
			:disabled="saving"
			class="department-form"
			@submit.prevent="save"
		>
			<el-form-item label="上级部门">
				<el-select
					v-model="form.parent_id"
					class="department-parent-select"
					:empty-values="[null, undefined]"
					filterable
				>
					<el-option label="顶级部门" value="" />
					<el-option
						v-for="item in parentOptions"
						:key="item._id"
						:label="item.name"
						:value="item._id"
						:disabled="item.disabled"
					>
						<span :style="{ paddingLeft: `${item.depth * 12}px` }">{{ item.name }}</span>
					</el-option>
				</el-select>
			</el-form-item>
			<el-form-item label="部门名称" required>
				<el-input v-model="form.name" maxlength="50" placeholder="请输入部门名称" />
			</el-form-item>
			<el-form-item label="部门编码" required>
				<el-input :model-value="form.department_code" :disabled="!!form._id" maxlength="32" :placeholder="codePlaceholder" @input="form.department_code = uppercaseCode($event)" />
			</el-form-item>
			<el-form-item label="负责人">
				<ucs-admin-picker-input
					label="负责人"
					:items="form.manager_uid ? [{ id: form.manager_uid, name: managerName }] : []"
					:disabled="saving"
					@open="openManagerPicker"
					@remove="clearManager"
				/>
			</el-form-item>
			<el-form-item label="排序">
				<el-input-number
					v-model="form.sort"
					controls-position="right"
					:min="0"
					:max="999999"
					:precision="0"
					class="department-sort"
				/>
			</el-form-item>
			<el-form-item label="启用"><el-switch v-model="form.enabled" /></el-form-item>
			<el-form-item label="说明">
				<el-input
					v-model="form.description"
					type="textarea"
					:rows="3"
					maxlength="300"
					show-word-limit
					placeholder="请输入部门说明"
				/>
			</el-form-item>
		</el-form>
		<template #footer>
			<el-button :disabled="saving" @click="visible = false">取消</el-button>
			<el-button type="primary" :loading="saving" @click="save">保存</el-button>
		</template>
	</AdminDialog>
	<ucs-admin-user-picker
		v-model="form.manager_uid"
		v-model:visible="managerVisible"
		title="选择部门负责人"
		:selected-users="selectedManagerUsers"
		:fetch-users="fetchManagers"
		@confirm="onManagerConfirm"
	/>
</template>
<script setup>
import AdminDialog from "../../../components/ucs-admin-dialog/ucs-admin-dialog.vue";
import MemberDialog from '../../../components/ucs-admin-member-dialog/ucs-admin-member-dialog.vue';
import { ElTooltip } from 'element-plus';
import 'element-plus/es/components/tooltip/style/css.mjs';
import { codePlaceholder, codePattern, codeHint, uppercaseCode } from '../../../common/business-code.js';
import { showOperationError } from '../../../common/operation-error.js';
import RecycleTools from '../../../components/ucs-admin-recycle-bin/RecycleTools.vue';
import '../../../common/styles/dialog.css';
import { ref, reactive, computed, onMounted, onBeforeUnmount } from 'vue';
import {
	ElButton,
	ElForm,
	ElFormItem,
	ElInput,
	ElInputNumber,
	ElMessage,
	ElMessageBox,
	ElOption,
	ElSelect,
	ElSwitch,
	ElTable,
	ElTableColumn,
	ElTag,
	vLoading
} from 'element-plus';
import { Search, Refresh } from '@element-plus/icons-vue';
import { importTenantAdmin, describeRequestError, tableLoadError } from '../../../common/session-errors.js';
import 'element-plus/es/components/button/style/css.mjs';
import 'element-plus/es/components/form/style/css.mjs';
import 'element-plus/es/components/form-item/style/css.mjs';
import 'element-plus/es/components/input/style/css.mjs';
import 'element-plus/es/components/input-number/style/css.mjs';
import 'element-plus/es/components/message/style/css.mjs';
import 'element-plus/es/components/message-box/style/css.mjs';
import 'element-plus/es/components/option/style/css.mjs';
import 'element-plus/es/components/select/style/css.mjs';
import 'element-plus/es/components/switch/style/css.mjs';
import 'element-plus/es/components/table/style/css.mjs';
import '../../../common/styles/tree-table.css';
import 'element-plus/es/components/tag/style/css.mjs';
import 'element-plus/es/components/loading/style/css.mjs';
const api = importTenantAdmin();
const rows = ref([]),
	loading = ref(true),
	error = ref(''),
	keyword = ref(''),
	appliedKeyword = ref('');
const auth = reactive({ create: false, update: false, delete: false }),
	visible = ref(false),
	saving = ref(false),
	deleting = ref(''),
	form = reactive({});
const managerName = ref(''),
	managerVisible = ref(false);
let request = 0;
const message = (e) => describeRequestError(e, '操作失败，请重试').message;
async function call(name, params) {
	return api[name](params);
}
function tree(data) {
	const nodes = new Map(data.map((row) => [row._id, { ...row, children: [] }])),
		roots = [];
	for (const node of nodes.values()) {
		let parent = nodes.get(node.parent_id),
			current = parent;
		const seen = new Set([node._id]);
		while (current && !seen.has(current._id)) {
			seen.add(current._id);
			current = nodes.get(current.parent_id);
		}
		if (current) parent = null;
		if (parent) parent.children.push(node);
		else roots.push(node);
	}
	const sort = (nodes) =>
		nodes
			.sort((a, b) => (a.sort || 0) - (b.sort || 0) || a.name.localeCompare(b.name))
			.map((node) => ({ ...node, children: sort(node.children) }));
	return sort(roots);
}
const selectedDepartment = ref(null);
const parentIds = computed(() => new Set(rows.value.map(row => row.parent_id)));
const memberTotal = computed(() => rows.value.reduce((sum, row) => sum + row.direct_member_count, 0));
const matches = row => !appliedKeyword.value ||
	[row.name, row.department_code || ''].some(text => text.toLowerCase().includes(appliedKeyword.value));
const matchedCount = computed(() => rows.value.filter(matches).length);
const filteredTree = computed(() => {
	const filter = (nodes) =>
		nodes.flatMap((node) => {
			const children = filter(node.children);
			return matches(node) || children.length ? [{ ...node, children }] : [];
		});
	return filter(tree(rows.value));
});
const parentOptions = computed(() => {
	const blocked = new Set(form._id ? [form._id] : []);
	let changed = true;
	while (changed) {
		changed = false;
		for (const row of rows.value)
			if (blocked.has(row.parent_id) && !blocked.has(row._id)) {
				blocked.add(row._id);
				changed = true;
			}
	}
	const options = [];
	const visit = (nodes, depth) => {
		for (const node of nodes) {
			options.push({
				_id: node._id,
				name: node.name,
				depth,
				disabled: blocked.has(node._id) || !node.effective_enabled
			});
			visit(node.children, depth + 1);
		}
	};
	visit(tree(rows.value), 0);
	return options;
});
async function load() {
	const id = ++request;
	loading.value = true;
	error.value = '';
	try {
		const result = await call('listDepartments');
		if (id !== request) return;
		rows.value = result.data;
		Object.assign(auth, result.auth);
	} catch (e) {
		if (id === request) {
			rows.value = [];
			error.value = tableLoadError(e);
		}
	} finally {
		if (id === request) loading.value = false;
	}
}
function search() {
	appliedKeyword.value = keyword.value.trim().toLowerCase();
	load();
}
function edit(row, parent = '') {
	Object.assign(form, {
		_id: row?._id || '',
		name: row?.name || '',
		department_code: row?.department_code || '',
		parent_id: row?.parent_id || parent,
		manager_uid: row?.manager_uid || '',
		sort: row?.sort || 0,
		enabled: row?.enabled !== false,
		description: row?.description || ''
	});
	managerName.value = row?.manager_name || (row?.manager_uid ? '原负责人（请核实）' : '');
	visible.value = true;
}
const selectedManagerUsers = computed(() =>
	form.manager_uid ? [{ _id: form.manager_uid, nickname: managerName.value }] : []
);
const fetchManagers = (params) => call('searchDepartmentManagers', params);
function openManagerPicker() {
	if (!saving.value) managerVisible.value = true;
}
function clearManager() {
	form.manager_uid = '';
	managerName.value = '';
}
function onManagerConfirm(user) {
	managerName.value = user.nickname || user.username || user._id;
}
async function save() {
	if (saving.value) return;
	if (!form.name.trim()) return ElMessage.warning('请输入部门名称');
	if (!codePattern.test(form.department_code)) return ElMessage.warning(codeHint);
	saving.value = true;
	try {
		await call('saveDepartment', { ...form, parent_id: form.parent_id || '', manager_uid: form.manager_uid || '' });
		ElMessage.success('保存成功');
		visible.value = false;
		await load();
	} catch (e) {
		showOperationError(message(e));
	} finally {
		saving.value = false;
	}
}
async function remove(row) {
	if (deleting.value) return;
	deleting.value = row._id;
	try {
		await ElMessageBox.confirm(`确定删除部门“${row.name}”？有下级部门或关联用户时需先迁移。`, '删除部门', {
			type: 'warning',
			confirmButtonText: '删除',
			cancelButtonText: '取消'
		});
		await call('deleteDepartment', { _id: row._id });
		ElMessage.success('删除成功');
		await load();
	} catch (e) {
		if (e !== 'cancel' && e !== 'close') showOperationError(message(e));
	} finally {
		deleting.value = '';
	}
}
onMounted(load);
onBeforeUnmount(() => {
	request++;
});
</script>
<style scoped>
.department-table {
	width: 100%;
}

.department-search :deep(.el-input) {
	width: var(--admin-search-width);
}
.department-content {
	flex: 1;
	min-width: 0;
	min-height: 0;
	display: flex;
	flex-direction: column;
	overflow: hidden;
}
.department-content :deep(.el-table) {
	flex: 1;
	min-height: 0;
}
.department-content :deep(.el-button + .el-button) {
	margin-left: var(--admin-action-gap);
}
.department-form :deep(.el-form-item) {
	align-items: center;
}
.department-form :deep(.el-form-item__label) {
	height: auto;
	line-height: 22px;
	align-items: center;
}
.department-parent-select {
	width: 100%;
}
.department-sort {
	width: 120px;
}
</style>
