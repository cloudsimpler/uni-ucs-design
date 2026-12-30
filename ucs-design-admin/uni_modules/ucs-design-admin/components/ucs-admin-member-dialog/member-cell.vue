<template>
	<template v-if="field === 'name'">
		<div class="admin-cell-person">
			<el-avatar :size="34" :src="row.avatarPreview">{{ (row.nickname || row.username || '用')[0] }}</el-avatar>
			<div class="identity">
				<div class="admin-cell-primary" :title="row.nickname || row.username">{{ row.nickname || row.username || '' }}</div>
				<div class="admin-cell-secondary" v-if="row.nickname && row.username" :title="row.username">{{ row.username }}</div>
			</div>
		</div>
	</template>
	<template v-else-if="field === 'department'">
		<div class="identity">
			<div class="admin-cell-primary" :title="row.department_name" :class="{ muted: !row.department_name }">{{ row.department_name || '未分配' }}</div>
			<div class="admin-cell-secondary" v-if="row.department_code" :title="row.department_code">{{ row.department_code }}</div>
		</div>
	</template>
	<template v-else-if="field === 'gender'">
		{{ row.gender === 1 ? '男' : row.gender === 2 ? '女' : '保密' }}
	</template>
	<template v-else-if="field === 'mobile'">
		{{ row.mobile }}
	</template>
	<template v-else-if="field === 'roles'">
		<AdminRoleTags :names="row.role_names" />
	</template>
	<template v-else-if="field === 'status'">
		<el-tag :type="row.status === 1 ? 'danger' : 'success'">{{ row.status === 1 ? '禁用' : '正常' }}</el-tag>
	</template>
</template>
<script setup>
import { ElAvatar, ElTag } from 'element-plus';
import AdminRoleTags from '../ucs-admin-role-tags/ucs-admin-role-tags.vue';
defineProps({ field: String, row: { type: Object, required: true } });
</script>
<style scoped>
.identity { min-width: 0; font-size: var(--el-font-size-base); font-weight: 400; }
.identity > * { overflow: hidden; white-space: nowrap; text-overflow: ellipsis; }
.muted { color: var(--el-text-color-secondary); }
</style>
