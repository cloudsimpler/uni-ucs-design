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
				<el-form-item label="手机号">
					<span v-if="profile.is_root">{{ profile.mobile || '未绑定' }}</span>
					<el-input v-else v-model.trim="form.mobile" placeholder="请输入手机号" maxlength="11" @input="code = ''" />
				</el-form-item>
				<el-form-item v-if="mobileChanged" label="验证码">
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
				<el-form-item label="所属部门">{{ profile.departments.join('、') || '未分配' }}</el-form-item>
				<el-form-item label="角色">
					<div class="roles">
						<el-tag v-for="(role, index) in profile.roles" :key="index" size="small">{{ role }}</el-tag>
						<span v-if="!profile.roles.length">未分配</span>
					</div>
				</el-form-item>
			</div>
		</el-scrollbar>
		<footer class="profile-footer">
			<el-button type="primary" :loading="saving" native-type="submit">保存</el-button>
		</footer>
	</el-form>
	<ucs-admin-captcha ref="captcha" :scene="scene" @change="onCaptcha" />
</template>
<script setup>
import { ElScrollbar } from 'element-plus';
import 'element-plus/es/components/scrollbar/style/css.mjs';
import { computed, nextTick, onBeforeUnmount, reactive, ref, watch } from 'vue';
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
const form = reactive({ nickname: '', gender: 0, mobile: '', avatar: '' });
const user = props.profile;
for (const key of Object.keys(form)) form[key] = user[key] || (key === 'gender' ? 0 : '');
const captcha = ref(),
	scene = ref('send-sms-code'),
	code = ref(''),
	cooldown = ref(0);
const mobileChanged = computed(
	() => profile.value && !profile.value.is_root && form.mobile !== (profile.value.mobile || '')
);
let timer;
onBeforeUnmount(() => clearInterval(timer));
function showError(message) {
	if (message) ElMessage.error(message);
}
async function openCaptcha(value) {
	scene.value = value;
	await nextTick();
	captcha.value?.open();
}
function requestCode() {
	if (!/^1\d{10}$/.test(form.mobile)) return ElMessage.warning('请输入有效的手机号');
	openCaptcha('send-sms-code');
}
async function onCaptcha({ code: answer }) {
	if (busy.value) return;
	if (scene.value === 'bind-mobile-by-sms') return save(answer);
	saving.value = true;
	try {
		const response = await call('sendPersonalMobileCode', { mobile: form.mobile, captcha: answer });
		captcha.value?.close();
		ElMessage.success(response.testMode ? response.errMsg : '验证码已发送');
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
	if (busy.value || !profile.value) return;
	const patch = {};
	for (const key of ['nickname', 'gender', 'avatar']) {
		const value = key === 'nickname' ? form.nickname.trim() : form[key];
		if (value !== (profile.value[key] || (key === 'gender' ? 0 : ''))) patch[key] = value;
	}
	if (patch.nickname === '') return ElMessage.warning('请输入姓名');
	if (mobileChanged.value) {
		if (!/^1\d{10}$/.test(form.mobile)) return ElMessage.warning('请输入有效的手机号');
		if (!/^\d{6}$/.test(code.value)) return ElMessage.warning('请输入六位短信验证码');
		Object.assign(patch, { mobile: form.mobile, code: code.value });
		if (typeof answer === 'string') patch.captcha = answer;
	}
	if (!Object.keys(patch).length) return ElMessage.info('资料没有变化');
	saving.value = true;
	try {
		await call('savePersonalProfile', patch);
		store.userInfoVersion++;
		ElMessage.success('个人资料已保存');
		emit('saved');
	} catch (e) {
		if (e.errCode === 'uni-id-captcha-required') return openCaptcha('bind-mobile-by-sms');
		showError(describeRequestError(e, '保存失败').message);
	} finally {
		if (typeof answer === 'string') captcha.value?.close();
		saving.value = false;
	}
}
import { call } from './profile-api.js';
import { describeRequestError } from '../../common/session-errors.js';
</script>
<style scoped src="./panel.css"></style>
<style scoped>
.sms,
.roles {
	display: flex;
	gap: var(--admin-control-gap);
	align-items: center;
	width: 100%;
}
.roles {
	flex-wrap: wrap;
}
</style>
