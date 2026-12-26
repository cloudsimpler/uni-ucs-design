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
		<div v-if="searchable" class="picker-search" :inert="saving">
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
			<el-scrollbar v-if="pageSize || $slots.summary" class="picker-summary" height="40px">
				<el-pagination
					v-if="pageSize"
					background
					:current-page="page"
					:page-size="pageSize"
					:page-sizes="PAGE_SIZES"
					:pager-count="PAGER_COUNT"
					:total="total"
					:disabled="loading || saving"
					layout="total, sizes, prev, pager, next"
					@update:current-page="emit('update:page', $event)"
					@update:page-size="emit('update:pageSize', $event)"
				/>
				<slot v-else name="summary" />
			</el-scrollbar>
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
import { ElButton, ElInput, ElPagination, ElScrollbar, vLoading } from 'element-plus';
import { Search } from '@element-plus/icons-vue';
import { PAGE_SIZES, PAGER_COUNT } from '../../common/pagination.js';
import '../../common/styles/dialog.css';
import 'element-plus/es/components/button/style/css.mjs';
import 'element-plus/es/components/input/style/css.mjs';
import 'element-plus/es/components/loading/style/css.mjs';
import 'element-plus/es/components/pagination/style/css.mjs';
import 'element-plus/es/components/scrollbar/style/css.mjs';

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
function search() {
	if (props.loading || props.saving) return;
	emit('search', keyword.value.trim());
}
function reset() {
	keyword.value = '';
	search();
}
</script>

<style>
.admin-picker-dialog .picker-search {
	display: flex;
	align-items: center;
	gap: var(--admin-control-gap);
	padding: 12px var(--admin-dialog-inset);
}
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
.admin-picker-dialog .el-dialog__footer {
	align-items: center;
}
.admin-picker-dialog .picker-summary {
	margin-right: auto;
	max-width: 100%;
	overflow: hidden;
}
.admin-picker-dialog .el-pagination__sizes {
	flex-shrink: 0;
}
@media (max-width: 480px) {
	.admin-picker-dialog .picker-search {
		flex-wrap: wrap;
	}
	.admin-picker-dialog .picker-search .el-input {
		max-width: 100%;
	}
	.admin-picker-dialog .picker-summary {
		width: 100%;
		text-align: left;
	}
}
</style>
