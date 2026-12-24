<template>
	<el-table v-loading="loading" :data="error ? [] : logs" :height="fill ? '100%' : undefined" :max-height="fill ? undefined : 380">
		<template #empty>
			<el-empty :image-size="fill ? 100 : 80" :description="error || '暂无登录日志'" />
		</template>
		<el-table-column label="时间" min-width="170">
			<template #default="{ row }">{{ formatDate(row.create_date) }}</template>
		</el-table-column>
		<el-table-column label="操作" min-width="110">
			<template #default="{ row }">{{ logTypes[row.type] || row.type || '—' }}</template>
		</el-table-column>
		<el-table-column prop="ip" label="IP" min-width="140" />
		<el-table-column label="结果" width="90">
			<template #default="{ row }">
				<el-tag :type="row.state === 1 ? 'success' : 'danger'" size="small">
					{{ row.state === 1 ? '成功' : '失败' }}
				</el-tag>
			</template>
		</el-table-column>
		<el-table-column prop="app_name" label="应用名称" min-width="150" show-overflow-tooltip>
			<template #default="{ row }">{{ row.app_name || '—' }}</template>
		</el-table-column>
	</el-table>
</template>
<script setup>
import { ElEmpty, ElTable, ElTableColumn, ElTag, vLoading } from 'element-plus';
import 'element-plus/es/components/empty/style/css.mjs';
import 'element-plus/es/components/table/style/css.mjs';
import 'element-plus/es/components/tag/style/css.mjs';
import 'element-plus/es/components/loading/style/css.mjs';
import dayjs from 'dayjs';
defineProps({ logs: Array, loading: Boolean, fill: Boolean, error: String });
const formatDate = (value) => (value && dayjs(value).isValid() ? dayjs(value).format('YYYY-MM-DD HH:mm:ss') : '—');
const logTypes = {
	login: '登录',
	logout: '退出登录',
	register: '注册',
	'reset-pwd': '重置密码',
	'bind-mobile': '绑定手机',
	'bind-weixin': '绑定微信',
	'unbind-weixin': '解绑微信',
	'unbind-qq': '解绑 QQ',
	'bind-qq': '绑定 QQ',
	'bind-apple': '绑定 Apple',
	'bind-alipay': '绑定支付宝'
};
</script>
