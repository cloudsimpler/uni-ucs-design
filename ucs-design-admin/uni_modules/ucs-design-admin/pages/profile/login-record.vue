<template>
	<div class="profile-panel">
		<div class="profile-scroll"><ucs-admin-login-log-table fill :logs="logs" :loading="loadingLogs" :error="logsError" /></div>
		<footer class="profile-footer">
			<el-pagination v-bind="paginationProps" />
		</footer>
	</div>
</template>
<script setup>
import { ElPagination } from 'element-plus';
import { ref, onMounted } from 'vue';
import { PAGE_SIZE, usePaginationProps, PAGINATION_LAYOUT } from '../../common/pagination.js';
const logs = ref([]),
	page = ref(1),
	total = ref(0),
	logsError = ref(''),
	loadingLogs = ref(false);
onMounted(() => loadLogs(1));
async function loadLogs(current) {
	if (loadingLogs.value) return;
	loadingLogs.value = true;
	logsError.value = '';
	try {
		const result = await call('listPersonalLogs', { current, size: PAGE_SIZE });
		logs.value = result.logs;
		page.value = result.pagination.current;
		total.value = result.pagination.count;
	} catch (e) {
		logs.value = [];
		total.value = 0;
		logsError.value = tableLoadError(e);
	} finally {
		loadingLogs.value = false;
	}
}
import { call } from './profile-api.js';
import { tableLoadError } from '../../common/session-errors.js';

const paginationProps = usePaginationProps(() => ({
	current: page.value, count: total.value, loading: loadingLogs.value,
	layout: PAGINATION_LAYOUT.SIMPLE
}), ({ current }) => loadLogs(current));
</script>
<style scoped src="./panel.css"></style>
