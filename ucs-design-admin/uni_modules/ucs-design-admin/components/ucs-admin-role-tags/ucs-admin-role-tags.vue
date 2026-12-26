<template>
	<div class="role-tags">
		<el-tag v-for="(name, index) in names" :key="index" size="small" :title="name">{{ name }}</el-tag>
		<span v-if="!names.length" class="empty">未分配</span>
	</div>
</template>

<script setup>
import { ElTag } from 'element-plus';
import 'element-plus/es/components/tag/style/css.mjs';

defineProps({ names: { type: Array, default: () => [] } });
</script>

<style scoped>
.role-tags {
	display: flex;
	flex-wrap: wrap;
	justify-content: center;
	gap: 4px;
}
.role-tags .el-tag { max-width: 100%; }
.role-tags :deep(.el-tag__content) { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.empty { color: var(--el-text-color-secondary); font-size: 12px; }
</style>
