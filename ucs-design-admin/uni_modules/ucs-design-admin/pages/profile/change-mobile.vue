<template>
	<el-form size="large" label-width="96px" :disabled="saving" @submit.prevent="save()">
		<el-form-item v-if="mobile" label="当前密码" required>
			<el-input
				v-model="form.password"
				type="password"
				show-password
				autocomplete="current-password"
				placeholder="请输入当前登录密码"
			/>
		</el-form-item>
		<el-form-item :label="mobile ? '新手机号' : '手机号'" required>
			<el-input
				v-model.trim="form.mobile"
				inputmode="tel"
				maxlength="11"
				:placeholder="mobile ? '请输入新手机号' : '请输入手机号'"
				@input="code = ''"
			/>
		</el-form-item>
		<el-form-item required label="验证码">
			<div class="sms">
				<el-input
					v-model.trim="code"
					inputmode="numeric"
					maxlength="6"
					autocomplete="one-time-code"
					placeholder="短信验证码"
				/>
				<el-button :disabled="cooldown > 0" @click="requestCode">
					{{ cooldown ? cooldown + ' 秒后重发' : '获取验证码' }}
				</el-button>
			</div>
		</el-form-item>

		<el-form-item>
			<el-button class="submit" type="primary" :loading="saving" native-type="submit">
				{{ mobile ? '确认更换' : '确认绑定' }}
			</el-button>
		</el-form-item>
	</el-form>
	<ucs-admin-captcha ref="captcha" :scene="scene" @change="onCaptcha" />
</template>
<script setup>
import { showOperationError } from '../../common/operation-error.js';
import { nextTick, onBeforeUnmount, ref, reactive, watch } from 'vue';
import { ElButton, ElForm, ElFormItem, ElInput, ElMessage } from 'element-plus';
import 'element-plus/es/components/button/style/css.mjs';
import 'element-plus/es/components/form/style/css.mjs';
import 'element-plus/es/components/form-item/style/css.mjs';
import 'element-plus/es/components/input/style/css.mjs';
import 'element-plus/es/components/message/style/css.mjs';
import { call } from './profile-api.js';
import { describeRequestError } from '../../common/session-errors.js';
const props = defineProps({ mobile: String });
const emit = defineEmits(['busy', 'saved']);
const saving = ref(false);
watch(saving, (value) => emit('busy', value));
const form = reactive({ mobile: '', password: '' });
function validInput() {
	if (props.mobile && !form.password) return void ElMessage.warning('请输入当前登录密码');
	if (!/^1\d{10}$/.test(form.mobile) || props.mobile === form.mobile)
		return void ElMessage.warning('请输入有效且未重复的手机号');
	return true;
}
const captcha = ref(),
	scene = ref('send-sms-code'),
	code = ref(''),
	cooldown = ref(0);
let timer;
onBeforeUnmount(() => clearInterval(timer));
function showError(message) {
	if (message) showOperationError(message);
}
async function openCaptcha(value) {
	scene.value = value;
	await nextTick();
	captcha.value?.open();
}
function requestCode() {
	if (!validInput()) return;
	openCaptcha('send-sms-code');
}
async function onCaptcha({ code: answer }) {
	if (saving.value) return;
	if (scene.value === 'bind-mobile-by-sms') return save(answer);
	saving.value = true;
	try {
		const response = await call('sendPersonalMobileCode', {
			mobile: form.mobile,
			password: form.password,
			captcha: answer
		});
		captcha.value?.close();
		ElMessage.success(response.testMode ? response.errMsg : '验证码已发送');
		clearInterval(timer);
		cooldown.value = 60;
		timer = setInterval(() => {
			if (--cooldown.value <= 0) clearInterval(timer);
		}, 1000);
	} catch (e) {
		captcha.value?.close();
		showError(describeRequestError(e, '验证码发送失败').message);
	} finally {
		saving.value = false;
	}
}

async function save(answer) {
	if (saving.value || !validInput()) return;
	if (!/^\d{6}$/.test(code.value)) return ElMessage.warning('请输入六位短信验证码');
	saving.value = true;
	try {
		await call('changePersonalMobile', { ...form, code: code.value, captcha: answer });
		captcha.value?.close();
		ElMessage.success(props.mobile ? '手机号已更换' : '手机号已绑定');
		emit('saved', form.mobile);
	} catch (e) {
		if (e.errCode === 'uni-id-captcha-required') return openCaptcha('bind-mobile-by-sms');
		captcha.value?.close();
		showError(describeRequestError(e, '手机号更新失败').message);
	} finally {
		saving.value = false;
	}
}
</script>
<style scoped>
.submit {
	width: 100%;
}
.sms {
	display: flex;
	gap: var(--admin-control-gap);
	width: 100%;
}
</style>
