<template>
	<el-empty v-if="!loading" :image-size="imageSize" :description="error || description" />
</template>

<script setup>
import { ElEmpty } from 'element-plus';
import 'element-plus/es/components/empty/style/css.mjs';

defineProps({
	loading: Boolean,
	error: String,
	description: { type: String, default: '暂无数据' },
	imageSize: { type: Number, default: 100 }
});
</script>
