<template>
	<el-form class="profile-panel" label-width="86px" :disabled="busy" @submit.prevent="save()">
		<el-scrollbar class="profile-scroll">
			<div class="profile-fields">
				<el-form-item label="头像">
					<ucs-admin-image-upload
						v-model="form.avatar"
						label="头像"
						directory="user-avatar"
						fit="cover"
						:initial-preview="profile.avatarPreview"
						:disabled="saving"
						@uploading-change="uploading = $event"
						@error="showError"
					/>
				</el-form-item>
				<el-form-item label="账号">{{ profile.username || '未设置账号' }}</el-form-item>
				<el-form-item label="所属租户">{{ profile.tenant.name }} · {{ profile.tenant.tenant_no }}</el-form-item>
				<el-form-item label="姓名">
					<el-input v-model="form.nickname" maxlength="100" placeholder="请输入姓名" />
				</el-form-item>
				<el-form-item label="性别">
					<el-radio-group v-model="form.gender">
						<el-radio :value="1">男</el-radio>
						<el-radio :value="2">女</el-radio>
					</el-radio-group>
				</el-form-item>
				<el-form-item label="所属部门">
					<span v-if="profile.departmentName">{{ profile.departmentName }}</span>
					<span v-else class="unassigned">未分配</span>
				</el-form-item>
				<el-form-item label="角色">
					<div class="roles">
						<el-tag v-for="(role, index) in profile.roles" :key="index" size="small">{{ role }}</el-tag>
						<span v-if="!profile.roles.length" class="unassigned">未分配</span>
					</div>
				</el-form-item>
			</div>
		</el-scrollbar>
		<footer class="profile-footer">
			<el-button type="primary" :loading="saving" native-type="submit">保存</el-button>
		</footer>
	</el-form>
</template>
<script setup>
import { showOperationError } from '../../common/operation-error.js';
import { ElScrollbar } from 'element-plus';
import 'element-plus/es/components/scrollbar/style/css.mjs';
import { computed, reactive, ref, watch } from 'vue';
import { ElButton, ElForm, ElFormItem, ElInput, ElMessage, ElRadio, ElRadioGroup, ElTag } from 'element-plus';
import 'element-plus/es/components/button/style/css.mjs';
import 'element-plus/es/components/form/style/css.mjs';
import 'element-plus/es/components/form-item/style/css.mjs';
import 'element-plus/es/components/input/style/css.mjs';
import 'element-plus/es/components/message/style/css.mjs';
import 'element-plus/es/components/radio/style/css.mjs';
import 'element-plus/es/components/radio-group/style/css.mjs';
import 'element-plus/es/components/tag/style/css.mjs';
import store from '../../common/store.js';
const props = defineProps({ profile: { type: Object, required: true } });
const emit = defineEmits(['saved', 'busy']);
const profile = computed(() => props.profile);
const saving = ref(false),
	uploading = ref(false);
const busy = computed(() => saving.value || uploading.value);
watch(busy, (value) => emit('busy', value));
const form = reactive({ nickname: '', gender: 0, avatar: '' });
const user = props.profile;
for (const key of Object.keys(form)) form[key] = user[key] || (key === 'gender' ? 0 : '');
function showError(message) {
	if (message) showOperationError(message);
}
async function save() {
	if (busy.value || !profile.value) return;
	const patch = {};
	for (const key of ['nickname', 'gender', 'avatar']) {
		const value = key === 'nickname' ? form.nickname.trim() : form[key];
		if (value !== (profile.value[key] || (key === 'gender' ? 0 : ''))) patch[key] = value;
	}
	if (patch.nickname === '') return ElMessage.warning('请输入姓名');

	if (!Object.keys(patch).length) return ElMessage.info('资料没有变化');
	saving.value = true;
	try {
		await call('savePersonalProfile', patch);
		store.userInfoVersion++;
		ElMessage.success('个人资料已保存');
		emit('saved');
	} catch (e) {
		showError(describeRequestError(e, '保存失败').message);
	} finally {
		saving.value = false;
	}
}
import { call } from './profile-api.js';
import { describeRequestError } from '../../common/session-errors.js';
</script>
<style scoped src="./panel.css"></style>
<style scoped>
.unassigned {
	color: var(--el-text-color-secondary);
}
.roles {
	display: flex;
	gap: var(--admin-control-gap);
	align-items: center;
	width: 100%;
	flex-wrap: wrap;
}
</style>
