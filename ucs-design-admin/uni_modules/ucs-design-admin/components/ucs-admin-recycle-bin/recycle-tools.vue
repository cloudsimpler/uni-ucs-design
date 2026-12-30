<template>
	<el-button-group>
		<el-button v-if="allowed" :icon="Delete" :title="label + '回收站'" :aria-label="label + '回收站'" @click="opened = true" />
		<slot />
	</el-button-group>
	<AdminRecycleBin v-if="opened" :key="parent" :kind="kind" :object-name="objectName" :parent="parent" :title="label"
		@restored="emit('restored')" @closed="opened = false" />
</template>
<script setup>
import { ref } from 'vue';
import { ElButton, ElButtonGroup } from 'element-plus';
import { Delete } from '@element-plus/icons-vue';
import AdminRecycleBin from './ucs-admin-recycle-bin.vue';
defineProps({ allowed: Boolean, objectName: String, label: String, kind: String, parent: String });
const emit = defineEmits(['restored']);
const opened = ref(false);
</script>
