<template>
	<el-result v-if="logsError" icon="warning" :title="logsError">
		<template #extra><el-button @click="loadLogs(page)">重新加载</el-button></template>
	</el-result>
	<div v-else class="profile-panel">
		<div class="profile-scroll"><ucs-admin-login-log-table fill :logs="logs" :loading="loadingLogs" /></div>
		<footer class="profile-footer">
			<el-pagination
				background
				:current-page="page"
				:page-size="PAGE_SIZE"
				:total="total"
				:pager-count="PAGER_COUNT"
				layout="total, prev, pager, next"
				:disabled="loadingLogs"
				@current-change="loadLogs"
			/>
		</footer>
	</div>
</template>
<script setup>
import { ref, onMounted } from 'vue';
import { ElButton, ElPagination, ElResult } from 'element-plus';
import 'element-plus/es/components/button/style/css.mjs';
import 'element-plus/es/components/pagination/style/css.mjs';
import 'element-plus/es/components/result/style/css.mjs';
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
		logsError.value = describeRequestError(e).message;
	} finally {
		loadingLogs.value = false;
	}
}
import { call } from './profile-api.js';
import { describeRequestError } from '../../common/session-errors.js';
</script>
<style scoped src="./panel.css"></style>
<style scoped>
.el-pagination {
	margin-left: auto;
}
.el-result {
	overflow: auto;
}
</style>
