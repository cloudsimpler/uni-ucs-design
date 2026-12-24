<!-- 账号登录 -->
<template>
	<div class="account-login" v-loading.fullscreen.lock="fullscreenLoading" element-loading-text="正在登录，请稍候…">
		<div class="form-heading">
			<h2>登录</h2>
			<p v-if="!blockedMessage">选择登录方式，进入管理工作台</p>
		</div>
		<el-alert v-if="blockedMessage" :title="blockedMessage" :description="`租户号 ${loginTenant.tenant_no}`" type="warning" show-icon :closable="false" />
		<template v-else-if="!checkingTenant">
		<el-tabs v-model="loginMode" class="login-tabs" stretch>
            <el-tab-pane label="账号密码" name="password" :disabled="loginBusy" />
            <el-tab-pane label="手机验证码" name="mobile" :disabled="loginBusy" />
        </el-tabs>
        <el-form v-show="loginMode === 'password'" :model="entryForm" label-position="top" hide-required-asterisk @submit.prevent="handleSubmit" ref="formRef">
			<el-form-item prop="username" label="账号" :rules="[{required:true,message:'请输入账号',trigger:'blur'}]">
				<el-input v-model="entryForm.username" :prefix-icon="User" size="large" placeholder="请输入账号"
					name="username" autocomplete="username" :disabled="isSubmitting" />
			</el-form-item>
			<el-form-item prop="password" label="密码"
				:rules="[{required:true,message:'请输入密码',trigger:'blur'},{min:6,message:'密码至少为 6 位字符',trigger:'blur'}]">
				<el-input type="password" show-password v-model="entryForm.password" :prefix-icon="Lock" size="large" placeholder="请输入密码"
					name="password" autocomplete="current-password" :disabled="isSubmitting" />
			</el-form-item>
			<el-form-item v-if="!loginTenant" prop="tenant_no" label="租户号" :rules="[{ required: true, pattern: /^\d{5}$/, message: '请输入租户号' }]">
				<el-input v-model.trim="entryForm.tenant_no" :prefix-icon="OfficeBuilding" name="tenant_no" size="large" placeholder="请输入租户号" maxlength="5" inputmode="numeric" :disabled="isSubmitting" />
			</el-form-item>
			<div class="form-options">
				<el-checkbox v-model="rememberAccount" :disabled="isSubmitting" @change="onRememberChange">记住账号</el-checkbox>
				<el-button link type="primary" :disabled="isSubmitting" @click="contactRef.open('reset')">忘记密码？</el-button>
			</div>
			<el-button class="login-submit" type="primary" size="large" native-type="submit" :loading="isSubmitting">
				<span>{{ isSubmitting ? '正在登录…' : '登录' }}</span>
			</el-button>
		</el-form>
		<div v-show="loginMode === 'mobile'">
            <account-contact inline v-model:tenant-no="entryForm.tenant_no" :tenant-locked="Boolean(loginTenant)" :active="loginMode === 'mobile'"
                @login="finishLogin" @busy-change="contactBusy = $event" @loading-change="contactLoading.mobile = $event" />
        </div>
		<div class="account-support">
			<template v-if="isAdmin && (!loginTenant || loginTenant.tenant_no === '00000')"><span>首次使用系统？</span><el-button link type="primary" @click="registeredAdmin">注册管理员</el-button></template>
			<span v-else>还没有账号？请联系系统管理员开通</span>
		</div>
		</template>
	</div>
	<!-- 验证码 -->
	<ucs-admin-captcha v-if="!blockedMessage" scene="login-by-pwd" ref="captchaRef" @change="onCaptchaChange" />
	<!-- 注册管理员 -->
	<RegisteredAdmin v-if="!blockedMessage" ref="registeredRef" @change="onRegisteredAdminChange" />
	<account-contact v-if="!blockedMessage" ref="contactRef" :tenant-no="entryForm.tenant_no" :tenant-locked="Boolean(loginTenant)" @login="finishLogin" @loading-change="contactLoading.dialog = $event" />
</template>

<script setup>
import { describeRequestError } from '../../common/session-errors.js';
import { ElAlert, ElButton, ElCheckbox, ElForm, ElFormItem, ElInput, ElTabs, ElTabPane, ElMessage, vLoading } from 'element-plus';
import 'element-plus/es/components/alert/style/css.mjs';
import 'element-plus/es/components/button/style/css.mjs';
import 'element-plus/es/components/checkbox/style/css.mjs';
import 'element-plus/es/components/form/style/css.mjs';
import 'element-plus/es/components/form-item/style/css.mjs';
import 'element-plus/es/components/tabs/style/css.mjs';
import 'element-plus/es/components/tab-pane/style/css.mjs';
import 'element-plus/es/components/input/style/css.mjs';
import 'element-plus/es/components/loading/style/css.mjs';
import 'element-plus/es/components/message/style/css.mjs';

	import { User, Lock, OfficeBuilding } from '@element-plus/icons-vue';
	const uniIdCo = uniCloud.importObject("uni-id-co", {
		customUI: true
	});
	import { loginEntryRoute } from '../../common/navigation.js';
	import pagesJson from "/pages.json";
	import RegisteredAdmin from "./registered-admin.vue"
	import AccountContact from './account-contact.vue';
	import store from "../../common/store.js";
	import { setDelegation } from "../../common/tenant-session.js";
	import { isTenantNo, rememberLoginTenant } from '../../common/login-tenant.js';
	import { holdLoginTenantTheme } from '../../common/tenant-theme.js';

	import {
		ref, reactive, computed, watch
	} from 'vue';

	const props = defineProps({ routeOptions: { type: Object, required: true } });
	const emit = defineEmits(['tenant-resolved']);
	const loginTenant = ref(null);
	const checkingTenant = ref(true);
	let loginBrand = null;
	const blockedMessages = {
		disabled: '该租户已停用，请联系平台管理员',
		expired: '该租户使用有效期已到期，请联系平台管理员',
		unavailable: '该租户暂不可登录，请联系平台管理员'
	};
	const blockedMessage = computed(() => blockedMessages[loginTenant.value?.login_status] || '');
	const loginMode = ref('password');
    const contactBusy = ref(false);
    const contactLoading = reactive({ mobile: false, dialog: false });
    const navigating = ref(false);
    const fullscreenLoading = computed(() => isSubmitting.value || navigating.value || Object.values(contactLoading).some(Boolean));
    const loginBusy = computed(() => isSubmitting.value || contactBusy.value);
    const formRef = ref(null);
	const contactRef = ref(null);
	const finishLogin = async (result) => {
		rememberLoginTenant(result.tenant_no);
		if (loginBrand?.tenant_no === result.tenant_no) holdLoginTenantTheme(loginBrand?.theme_color);
        setDelegation(null);
        navigating.value = true;
		store.isLogin = true;
		const url = uniIdRedirectUrl.value || await loginEntryRoute();
		if (!url || !store.isLogin) { navigating.value = false; return; }
		uni.redirectTo({
            url,
            success: () => { ElMessage.success('登录成功'); },
            fail: () => {
                store.isLogin = false;
                ElMessage.warning('登录成功，但页面跳转失败，请重试');
            },
            complete: () => { navigating.value = false; }
        });
	};
	const savedAccount = uni.getStorageSync('ucs-admin-login-account') || '';
	const rememberAccount = ref(Boolean(savedAccount));
	const isSubmitting = ref(false);
	const onRememberChange = (checked) => {
		if (!checked) uni.removeStorageSync('ucs-admin-login-account');
	};
	// 表单数据
	const entryForm = ref({
		username: savedAccount,
		tenant_no: '',
		password: "",
		captcha: ""
	});
	// 验证码
	const captchaRef = ref(null);
	// 是否显示了验证码
	const isNeedCaptcha = ref(false);
    watch(loginMode, () => { captchaRef.value?.close(); entryForm.value.captcha = ''; formRef.value?.clearValidate(); });
	// 获取验证码值
	const onCaptchaChange = (e) => {
		entryForm.value.captcha = e.code;
		getLogin(entryForm.value);
	};
	// 是否显示管理员注册入口
	const isAdmin = ref(false);
	const registeredRef = ref(null);
	const onRegisteredAdminChange = (e) => {
		isAdmin.value = e.isAdmin;
	};
	const uniIdRedirectUrl = ref(null);
	async function initialize(e) {
		let redirect = e.uniIdRedirectUrl;
		// uni-app x Web 会额外编码回跳地址。已解码的地址保留原有查询参数。
		try {
			while (/^%(?:25)*2f/i.test(redirect)) redirect = decodeURIComponent(redirect);
		} catch {
			redirect = null;
		}
		if (typeof redirect === 'string' && pagesJson.pages.some(({ path }) =>
			`/${path}` === redirect.split(/[?#]/, 1)[0]
		)) uniIdRedirectUrl.value = redirect;
		const tenantNo = isTenantNo(e.tenant_no) ? e.tenant_no : undefined;
		if (tenantNo) {
			entryForm.value.tenant_no = tenantNo;
			try {
				const tenant = await uniIdCo.getLoginTenant({ tenant_no: tenantNo });
				if (tenant.errCode === 0 && tenant.tenant_no === tenantNo) {
					loginTenant.value = tenant;
				}
			} catch {
				// Unresolved tenant links use the common login form.
			}
		}
		loginBrand = loginTenant.value;
		if (!loginBrand) {
			try {
				const platform = await uniIdCo.getLoginTenant();
				if (platform.errCode === 0 && platform.tenant_no === '00000') loginBrand = platform;
			} catch {
				// Built-in branding remains available if the platform lookup fails.
			}
		}
		checkingTenant.value = false;
		emit('tenant-resolved', loginBrand);
		if (blockedMessage.value || (loginTenant.value && loginTenant.value.tenant_no !== '00000')) return;
		// 查询是否已经有管理员注册了，如果有，则隐藏注册管理员的入口
		try {
			const result = await uniCloud.importObject('uni-id-co', { customUI: true }).getAdminRegistrationStatus();
			isAdmin.value = result.errCode === 0 && result.canRegisterAdmin === true;
		} catch (err) {
			isAdmin.value = false;
		}
	}
	initialize(props.routeOptions);

	/**
	 * 注册管理员
	 */
	const registeredAdmin = () => {
		registeredRef.value.open();
	}
	/**
	 * 账号密码登录
	 */
	const handleSubmit = async () => {
		if (isSubmitting.value || blockedMessage.value) return;
		const valid = await formRef.value.validate().catch(() => false);
		if (valid) {
			const values = { ...entryForm.value };
			getLogin(values);
		};
	};

	const getLogin = (form) => {
		if (isSubmitting.value || blockedMessage.value) return;
		isSubmitting.value = true;
		uniIdCo.adminLogin({
			username: form.username,
			tenant_no: form.tenant_no,
			password: form.password,
			captcha: form.captcha
		}).then(res => {
			if (res.errCode) throw res;
			if (res.selectionTicket) { captchaRef.value.close(); contactRef.value.open('login', res); return; }
			if (rememberAccount.value) {
				uni.setStorageSync('ucs-admin-login-account', form.username);
			} else {
				uni.removeStorageSync('ucs-admin-login-account');
			}
			// 如果使用了验证码，登录成功后关闭弹窗
			if (isNeedCaptcha.value) {
				captchaRef.value.close();
			};
			finishLogin(res);
		}).catch(err => {
			if (err.errCode !== 'uni-id-captcha-required') ElMessage.error(describeRequestError(err, '登录失败，请重试').message);
			if (err.errCode == 'uni-id-captcha-required') {
                ElMessage.info('请完成图形验证码验证');
				isNeedCaptcha.value = true;
				captchaRef.value.open();
			} else if (err.errCode == 'uni-captcha-verify-fail') {
				// 验证码错误
				captchaRef.value.refresh();
			} else if (err.errCode == 'uni-id-password-error') {
				// 密码错误
				captchaRef.value.close();
			} else if (err.errCode == 'uni-id-password-error-exceed-limit') {
				// 密码错误次数过多，稍后重试
				captchaRef.value.close();
			} else {
				// 其它情况
				captchaRef.value.close();
			}
		}).finally(e => {
			isSubmitting.value = false;
			// 清空验证码
			entryForm.value.captcha = "";
		});
	}
</script>

<style lang="scss" scoped>
.account-login { color: var(--el-text-color-primary); }
.form-heading { margin-bottom: 40px; }
.form-heading h2 { font-size: 34px; line-height: 1.4; font-weight: 650; margin: 0 0 8px; }
.form-heading p { font-size: 15px; color: var(--el-text-color-secondary); line-height: 1.7; margin: 0; }
.login-tabs { margin-bottom: 32px; }
.login-tabs :deep(.el-tabs__header) { margin-bottom: 0; }
.login-tabs :deep(.el-tabs__content) { display: none; }
.login-tabs :deep(.el-tabs__item) { height: 48px; font-size: 16px; padding: 0 10px; }
.login-tabs :deep(.el-tabs__nav-wrap::after) { height: 1px; background: var(--el-border-color-light); }
.account-login :deep(.el-form-item) { margin-bottom: 28px; }
.account-login :deep(.el-form-item__label) { font-size: 15px; line-height: 22px; margin-bottom: 10px; color: var(--el-text-color-primary); }
.account-login :deep(.el-input__wrapper) { min-height: 48px; box-sizing: border-box; border-radius: 5px; padding: 0 15px; background: var(--el-fill-color-blank); }
.account-login :deep(.el-input__inner) { font-size: 15px; height: 46px; }
.account-login :deep(.el-input__prefix) { color: var(--el-text-color-placeholder); margin-right: 4px; }
.account-login :deep(.el-form-item__error) { padding-top: 5px; font-size: 12px; }
.form-options { display: flex; justify-content: space-between; align-items: center; gap: 12px; min-height: 32px; margin: -6px 0 24px; }
.form-options :deep(.el-checkbox__label), .form-options :deep(.el-button) { font-size: 13px; }
.login-submit { width: 100%; height: 48px; border-radius: 5px; font-size: 16px; }
.login-submit:focus-visible { outline: 3px solid var(--el-color-primary-light-5); outline-offset: 3px; }
.account-support { margin-top: 44px; display: flex; justify-content: center; align-items: center; gap: 6px; color: var(--el-text-color-secondary); font-size: 13px; line-height: 1.7; }
.account-support :deep(.el-button) { font-size: 13px; }
@media (max-height: 800px) {
 .form-heading { margin-bottom: 24px; }
 .login-tabs { margin-bottom: 20px; }
 .account-login :deep(.el-form-item) { margin-bottom: 22px; }
 .form-options { margin-bottom: 16px; }
 .account-support { margin-top: 24px; }
}
@media (max-width: 800px) {
 .form-heading { margin-bottom: 28px; }
 .form-heading h2 { font-size: 28px; }
}
@media (max-width: 400px) {
 .login-tabs :deep(.el-tabs__item) { font-size: 14px; padding: 0 5px; }
 .form-heading p { font-size: 14px; }
}
</style>
