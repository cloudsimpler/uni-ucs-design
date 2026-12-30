<template>
	<el-form size="large" label-width="86px" :disabled="saving" @submit.prevent="changePassword">
		<div class="password-form">
			<el-form-item label="当前密码" required :error="errors.old">
				<el-input
					type="password"
					v-model="password.old"
					@blur="touched.old = true"
					show-password
					:validate-event="false"
					autocomplete="current-password"
					placeholder="请输入当前密码"
				/>
			</el-form-item>
			<el-form-item label="新密码" required :error="errors.next">
				<el-input
					type="password"
					v-model="password.next"
					@blur="touched.next = true"
					show-password
					:validate-event="false"
					autocomplete="new-password"
					placeholder="请输入新密码"
				/>
				<span v-if="!errors.next" class="admin-field-help admin-field-help--password">{{ passwordHint }}</span>
			</el-form-item>
			<el-form-item label="确认密码" required :error="errors.confirm">
				<el-input
					type="password"
					v-model="password.confirm"
					@blur="touched.confirm = true"
					show-password
					:validate-event="false"
					autocomplete="new-password"
					placeholder="请再次输入新密码"
				/>
			</el-form-item>
			<el-form-item class="password-actions">
				<el-text type="info" size="small">修改成功后，请使用新密码重新登录</el-text>
				<el-button type="primary" native-type="submit" :loading="saving">确认修改</el-button>
			</el-form-item>
		</div>
	</el-form>
</template>
<script setup>
import { usePasswordPolicy } from '../../common/password-policy.js';
const { loadPolicy, passwordHint, passwordError } = usePasswordPolicy();
import { showOperationError } from '../../common/operation-error.js';
import { computed, reactive, ref, watch } from 'vue';
import { ElButton, ElForm, ElFormItem, ElInput, ElMessage, ElText } from 'element-plus';
import { clearLocalSession } from '../../common/tenant-session.js';
import { getLoginRedirectUrl, rememberLoginTenant } from '../../common/login-tenant.js';
import { call } from './profile-api.js';
import { describeRequestError } from '../../common/session-errors.js';

loadPolicy();
const props = defineProps({ tenantNo: String });
const emit = defineEmits(['busy']);
const saving = ref(false);
watch(saving, (value) => emit('busy', value));
const password = reactive({ old: '', next: '', confirm: '' });
const touched = reactive({ old: false, next: false, confirm: false });
const errors = computed(() => {
	const { old, next, confirm } = password;
	return {
		old: touched.old && !old ? '请输入当前密码' : '',
		next: !touched.next ? '' : !next ? '请输入新密码' : old === next ? '新密码不能与当前密码相同' : passwordError(next),
		confirm: !touched.confirm ? '' : !confirm ? '请再次输入新密码' : next !== confirm ? '两次输入的新密码不一致' : ''
	};
});
async function changePassword() {
	if (saving.value) return;
	Object.assign(touched, { old: true, next: true, confirm: true });
	if (Object.values(errors.value).some(Boolean)) return;
	const { old, next } = password;
	saving.value = true;
	try {
		await call('updatePwd', { oldPassword: old, newPassword: next });
		rememberLoginTenant(props.tenantNo);
		clearLocalSession();
		ElMessage.success('密码已修改，请重新登录');
		uni.reLaunch({ url: getLoginRedirectUrl() });
	} catch (e) {
		showOperationError(describeRequestError(e, '修改密码失败').message);
	} finally {
		saving.value = false;
	}
}
</script>
<style scoped>
.password-form .el-form-item:not(:last-child) {
	margin-bottom: 24px;
}
.password-form .password-actions {
	margin-bottom: 0;
}
.password-actions .el-button {
	width: 100%;
	margin-top: 8px;
}
@media (max-width: 480px) {
	.password-form :deep(.el-form-item__error) {
		position: static;
	}
}
</style>
