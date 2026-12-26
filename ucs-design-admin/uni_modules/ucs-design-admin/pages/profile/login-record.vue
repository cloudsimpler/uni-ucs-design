<template>
	<div class="profile-panel">
		<div class="profile-scroll"><ucs-admin-login-log-table fill :logs="logs" :loading="loadingLogs" :error="logsError" /></div>
		<footer class="profile-footer">
			<el-scrollbar height="40px" class="profile-pagination"><el-pagination
				background
				:current-page="page"
				:page-size="PAGE_SIZE"
				:total="total"
				:pager-count="PAGER_COUNT"
				layout="total, prev, pager, next"
				:disabled="loadingLogs"
				@current-change="loadLogs"
			/></el-scrollbar>
		</footer>
	</div>
</template>
<script setup>
import { ref, onMounted } from 'vue';
import { ElPagination, ElScrollbar } from 'element-plus';
import 'element-plus/es/components/pagination/style/css.mjs';
import 'element-plus/es/components/scrollbar/style/css.mjs';
import { PAGE_SIZE, PAGER_COUNT } from '../../common/pagination.js';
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
</script>
<style scoped src="./panel.css"></style>
<style scoped>
.el-pagination {
	margin-left: auto;
}
</style>
