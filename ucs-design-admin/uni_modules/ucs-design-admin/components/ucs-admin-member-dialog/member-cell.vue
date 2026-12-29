<template>
	<template v-if="field === 'name'">
		<div class="member">
			<el-avatar :size="34" :src="row.avatarPreview">{{ (row.nickname || row.username || '用')[0] }}</el-avatar>
			<div class="identity">
				<div :title="row.nickname || row.username">{{ row.nickname || row.username || '' }}</div>
				<small v-if="row.nickname && row.username" :title="row.username">{{ row.username }}</small>
			</div>
		</div>
	</template>
	<template v-else-if="field === 'department'">
		<div class="identity">
			<div :title="row.department_name" :class="{ muted: !row.department_name }">{{ row.department_name || '未分配' }}</div>
			<small v-if="row.department_code" :title="row.department_code">{{ row.department_code }}</small>
		</div>
	</template>
	<template v-else-if="field === 'gender'">
		{{ row.gender === 1 ? '男' : row.gender === 2 ? '女' : '保密' }}
	</template>
	<template v-else-if="field === 'mobile'">
		{{ row.mobile }}
	</template>
	<template v-else-if="field === 'roles'">
		<RoleTags :names="row.role_names" />
	</template>
	<template v-else-if="field === 'status'">
		<el-tag :type="row.status === 1 ? 'danger' : 'success'">{{ row.status === 1 ? '禁用' : '正常' }}</el-tag>
	</template>
</template>
<script setup>
import { ElAvatar, ElTag } from 'element-plus';
import RoleTags from '../ucs-admin-role-tags/ucs-admin-role-tags.vue';
defineProps({ field: String, row: { type: Object, required: true } });
</script>
<style scoped>
.member { display: flex; align-items: center; gap: 10px; }
.member .el-avatar { flex-shrink: 0; background: var(--el-color-primary-light-9); color: var(--el-color-primary); }
.identity { min-width: 0; font-size: var(--el-font-size-base); font-weight: 400; }
.identity > * { display: block; overflow: hidden; white-space: nowrap; text-overflow: ellipsis; }
.identity small { font-size: 12px; color: var(--el-text-color-secondary); }
.muted { color: var(--el-text-color-secondary); }
</style>
