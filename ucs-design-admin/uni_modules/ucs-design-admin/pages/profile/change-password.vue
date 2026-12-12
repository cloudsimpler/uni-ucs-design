<template>
	<el-form class="profile-panel" size="large" label-width="86px" :disabled="saving" @submit.prevent="changePassword">
		<el-scrollbar class="profile-scroll" view-class="password-view">
			<div class="profile-fields password-form">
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
						maxlength="64"
						placeholder="请输入新密码"
					/>
				</el-form-item>
				<el-form-item label="确认密码" required :error="errors.confirm">
					<el-input
						type="password"
						v-model="password.confirm"
						@blur="touched.confirm = true"
						show-password
						:validate-event="false"
						autocomplete="new-password"
						maxlength="64"
						placeholder="请再次输入新密码"
					/>
				</el-form-item>
				<el-form-item class="password-actions">
					<el-text type="info" size="small">修改成功后，请使用新密码重新登录</el-text>
					<el-button type="primary" native-type="submit" :loading="saving">确认修改</el-button>
				</el-form-item>
			</div>
		</el-scrollbar>
	</el-form>
</template>
<script setup>
import 'element-plus/es/components/scrollbar/style/css.mjs';
import { computed, reactive, ref, watch } from 'vue';
import { ElButton, ElForm, ElFormItem, ElInput, ElMessage, ElScrollbar, ElText } from 'element-plus';
import 'element-plus/es/components/button/style/css.mjs';
import 'element-plus/es/components/form/style/css.mjs';
import 'element-plus/es/components/form-item/style/css.mjs';
import 'element-plus/es/components/input/style/css.mjs';
import 'element-plus/es/components/message/style/css.mjs';
import 'element-plus/es/components/text/style/css.mjs';
import store from '../../common/store.js';
import { getLoginRedirectUrl, rememberLoginTenant } from '../../common/login-tenant.js';
import { call } from './profile-api.js';
import { describeRequestError } from '../../common/session-errors.js';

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
		next: !touched.next ? '' : !next ? '请输入新密码' : old === next ? '新密码不能与当前密码相同' : '',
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
		uni.removeStorageSync('uni_id_token');
		uni.removeStorageSync('uni_id_token_expired');
		store.isLogin = false;
		ElMessage.success('密码已修改，请重新登录');
		uni.reLaunch({ url: getLoginRedirectUrl() });
	} catch (e) {
		ElMessage.error(describeRequestError(e, '修改密码失败').message);
	} finally {
		saving.value = false;
	}
}
</script>
<style scoped src="./panel.css"></style>
<style scoped>
.profile-scroll :deep(.password-view) {
	display: grid;
	min-height: 100%;
	grid-template-rows: 2fr auto 3fr;
	grid-template-columns: minmax(0, 1fr);
}
.password-form {
	grid-row: 2;
}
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
