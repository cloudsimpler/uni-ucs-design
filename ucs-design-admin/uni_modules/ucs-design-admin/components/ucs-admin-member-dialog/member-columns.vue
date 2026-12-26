<template>
			<el-table-column label="姓名" min-width="170">
				<template #default="{ row }">
					<div class="member">
						<el-avatar :size="34" :src="row.avatarPreview">{{ (row.nickname || row.username || '用')[0] }}</el-avatar>
						<div class="identity">
							<div :title="row.nickname || row.username">{{ row.nickname || row.username || '' }}</div>
							<small v-if="row.nickname && row.username" :title="row.username">{{ row.username }}</small>
						</div>
					</div>
				</template>
			</el-table-column>
			<el-table-column label="所属部门" min-width="170">
				<template #default="{ row }">
					<div class="identity">
						<div :title="row.department_name" :class="{ muted: !row.department_name }">{{ row.department_name || '未分配' }}</div>
						<small v-if="row.department_code" :title="row.department_code">{{ row.department_code }}</small>
					</div>
				</template>
			</el-table-column>
			<el-table-column label="性别" width="70" align="center">
				<template #default="{ row }">{{ row.gender === 1 ? '男' : row.gender === 2 ? '女' : '保密' }}</template>
			</el-table-column>
			<el-table-column label="手机号" width="140" align="center">
				<template #default="{ row }">{{ row.mobile }}</template>
			</el-table-column>
			<el-table-column label="角色" min-width="160" align="center">
				<template #default="{ row }">
					<RoleTags :names="row.role_names" />
				</template>
			</el-table-column>
			<el-table-column label="状态" width="90" align="center">
				<template #default="{ row }">
					<el-tag :type="row.status === 1 ? 'danger' : 'success'">{{ row.status === 1 ? '禁用' : '正常' }}</el-tag>
				</template>
			</el-table-column>
</template>
<script setup>
import { ElAvatar, ElTableColumn, ElTag } from 'element-plus';
import RoleTags from '../ucs-admin-role-tags/ucs-admin-role-tags.vue';
import 'element-plus/es/components/avatar/style/css.mjs';
import 'element-plus/es/components/tag/style/css.mjs';
</script>
<style scoped>
.member { display: flex; align-items: center; gap: 10px; }
.member .el-avatar { flex-shrink: 0; background: var(--el-color-primary-light-9); color: var(--el-color-primary); }
.identity { min-width: 0; }
.identity > * { display: block; overflow: hidden; white-space: nowrap; text-overflow: ellipsis; }
.identity small { font-size: 12px; color: var(--el-text-color-secondary); }

.identity { font-size: var(--el-font-size-base); font-weight: 400; }
.muted { color: var(--el-text-color-secondary); }
</style>
