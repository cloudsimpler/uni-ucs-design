<template>
	<AdminDialog
		:model-value="modelValue"
		:title="title"
		:width="width"
		align-center
		append-to-body
		class="admin-form-dialog admin-table-dialog admin-picker-dialog"
		body-class="admin-table-dialog-body"
		:close-on-click-modal="false"
		:show-close="!saving"
		:close-on-press-escape="!saving"
		@update:model-value="emit('update:modelValue', $event)"
	>
		<div v-if="searchable" class="admin-table-toolbar picker-search" :inert="saving">
			<el-input
				v-model="keyword"
				:disabled="loading || saving"
				:prefix-icon="Search"
				:placeholder="placeholder"
				:aria-label="placeholder"
				maxlength="80"
				clearable
				@clear="reset"
				@keydown.enter.prevent.stop="search"
			/>
			<el-button type="primary" :disabled="loading || saving" @click="search">查询</el-button>
		</div>
		<div v-loading="loading" class="picker-table" :aria-busy="loading" :inert="loading || saving">
			<slot />
		</div>
		<template #footer>
			<div v-if="$slots.summary" class="picker-summary">
				<slot name="summary" />
			</div>
			<el-pagination v-else-if="pageSize" class="picker-summary" v-bind="paginationProps" />
			<div class="picker-actions">
				<el-button :disabled="saving" @click="emit('update:modelValue', false)">取消</el-button>
				<el-button type="primary" :loading="saving" :disabled="loading || confirmDisabled" @click="emit('confirm')">确认选择</el-button>
			</div>
		</template>
	</AdminDialog>
</template>

<script setup>
import AdminDialog from "../ucs-admin-dialog/ucs-admin-dialog.vue";
import { ref, watch } from 'vue';
import { usePaginationProps, PAGINATION_LAYOUT } from '../../common/pagination.js';
import { ElButton, ElPagination, ElInput } from 'element-plus';
import { vLoading } from '@/uni_modules/ucs-design-admin/common/directives/loading.js';
import { Search } from '@element-plus/icons-vue';
import '../../common/styles/dialog.css';

const props = defineProps({
	modelValue: Boolean,
	title: String,
	width: { type: String, default: '760px' },
	searchable: { type: Boolean, default: true },
	placeholder: String,
	loading: Boolean,
	saving: Boolean,
	confirmDisabled: Boolean,
	page: Number,
	pageSize: Number,
	total: Number
});
const emit = defineEmits(['update:modelValue', 'update:page', 'update:pageSize', 'search', 'confirm']);
const keyword = ref('');
watch(
	() => props.modelValue,
	(open) => {
		if (open) keyword.value = '';
	}
);
function onPaginationChange({ current, size }) {
	if (size !== props.pageSize) emit('update:pageSize', size);
	else emit('update:page', current);
}
function search() {
	if (props.loading || props.saving) return;
	emit('search', keyword.value.trim());
}
function reset() {
	keyword.value = '';
	search();
}

const paginationProps = usePaginationProps(() => ({
	current: props.page, size: props.pageSize, count: props.total, loading: props.loading || props.saving,
	layout: PAGINATION_LAYOUT.DEFAULT
}), onPaginationChange);
</script>

<style>
.admin-picker-dialog .picker-search .el-input {
	max-width: 260px;
	min-width: 0;
}
.admin-picker-dialog .picker-actions {
	display: flex;
	gap: var(--admin-control-gap);
}
.admin-picker-dialog .picker-search .el-button + .el-button {
	margin-left: 0;
}
.admin-picker-dialog .picker-table {
	flex: 1;
	min-height: 120px;
	position: relative;
}
.admin-picker-dialog .picker-table > .el-table > .el-table__inner-wrapper::before {
	display: none;
}
.admin-picker-dialog .el-table__row {
	cursor: pointer;
}
.admin-picker-dialog .is-picked {
	--el-table-tr-bg-color: var(--el-color-primary-light-9);
	--el-table-row-hover-bg-color: var(--el-color-primary-light-9);
}
.admin-picker-dialog .is-locked {
	cursor: not-allowed;
	color: var(--el-text-color-placeholder);
}
.admin-picker-dialog .picker-summary {
	margin-right: auto;
}
@media (max-width: 480px) {
	.admin-picker-dialog .picker-search .el-input {
		max-width: 100%;
	}
	.admin-picker-dialog .picker-summary {
		width: 100%;
		text-align: left;
	}
}
</style>
