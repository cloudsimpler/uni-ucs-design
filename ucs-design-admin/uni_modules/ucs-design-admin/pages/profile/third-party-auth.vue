<template>
	<ul class="auth-list">
		<li v-for="row in platforms" :key="row.provider" class="auth-item">
			<span class="platform">
				<img class="brand-icon" :class="{ muted: row.status !== 'available' }" :src="icons[row.provider]" alt="" />
				{{ names[row.provider] }}账号
			</span>
			<div class="binding">
				<span class="description" :class="{ unbound: !row.bound }">{{ describePlatform(row) }}</span>
				<el-button v-if="row.status !== 'available'" disabled>暂未开放</el-button>
				<el-button
					v-else
					plain
					type="primary"
					:disabled="busy"
					:aria-label="(row.bound ? '解除绑定' : '立即绑定') + names[row.provider]"
					@click="select(row)"
				>
					{{ row.bound ? '解除绑定' : '立即绑定' }}
				</el-button>
			</div>
		</li>
	</ul>
</template>
<script setup>
import { showOperationError } from '../../common/operation-error.js';
import { ref, onMounted } from 'vue';
import wechatIcon from '../../static/auth-icons/wechat.svg';
import qqIcon from '../../static/auth-icons/qq.svg';
import { ElButton, ElMessage, ElMessageBox } from 'element-plus';
import 'element-plus/es/components/button/style/css.mjs';
import 'element-plus/es/components/message/style/css.mjs';
import 'element-plus/es/components/message-box/style/css.mjs';
import { call } from './profile-api.js';
import { describeRequestError } from '../../common/session-errors.js';
import { PROFILE_ROUTE } from '../../common/store.js';
const icons = { weixin: wechatIcon, qq: qqIcon };
const names = { weixin: '微信', qq: 'QQ' };
const props = defineProps({ platforms: { type: Array, required: true } });
const emit = defineEmits(['busy', 'update:platforms']);
const busy = ref(false);
const key = 'ucs-weixin-binding';
function describePlatform({ provider, status, bound }) {
	const prefix = bound ? '已绑定，' : '';
	if (status === 'unsupported') return prefix + '当前客户端暂不支持此平台授权。';
	if (status === 'unconfigured') return prefix + '当前应用尚未开启此平台授权。';
	return bound ? '已绑定，解除后将移除各端的绑定关系。' : '未绑定，授权后可将此账号与' + names[provider] + '关联。';
}
function authorize(appid) {
	const state = Array.from(crypto.getRandomValues(new Uint8Array(24)), (n) => n.toString(16).padStart(2, '0')).join('');
	const inside = /MicroMessenger/i.test(navigator.userAgent);
	const base = new URL(import.meta.env.BASE_URL, location.href);
	const callback = new URL('uni_modules/ucs-design-admin/static/binding.html', base);
	const params = new URLSearchParams({
		appid,
		redirect_uri: callback.href,
		response_type: 'code',
		scope: inside ? 'snsapi_userinfo' : 'snsapi_login',
		state
	});
	const target = new URL(location.href);
	target.hash = PROFILE_ROUTE + '?binding=weixin';
	sessionStorage.setItem(
		key,
		JSON.stringify({
			state,
			appid,
			uid: uniCloud.getCurrentUserInfo().uid,
			expires: Date.now() + 600000,
			url: target.href
		})
	);
	location.assign(
		'https://open.weixin.qq.com/connect/' +
			(inside ? 'oauth2/authorize' : 'qrconnect') +
			'?' +
			params +
			'#wechat_redirect'
	);
}
async function apply(params) {
	busy.value = true;
	emit('busy', true);
	try {
		await call('changePersonalBinding', params);
		ElMessage.success(params.action === 'unbind' ? '已解除绑定' : '绑定成功');
		emit('update:platforms', props.platforms.map(row =>
			row.provider === params.provider ? { ...row, bound: params.action === 'bind' } : row
		));
	} catch (e) {
		showOperationError(describeRequestError(e, '授权操作失败').message);
	} finally {
		busy.value = false;
		emit('busy', false);
	}
}
async function select({ provider, appid, bound }) {
	if (busy.value) return;
	if (bound) {
		try {
			await ElMessageBox.confirm(
				'解除后，此账号在各端的' + names[provider] + '绑定都将移除。确定继续吗？',
				'解除绑定',
				{ type: 'warning', confirmButtonText: '解除绑定', cancelButtonText: '取消' }
			);
		} catch {
			return;
		}
		return apply({ provider, action: 'unbind' });
	}
	// #ifdef H5
	if (provider === 'weixin') {
		try {
			authorize(appid);
		} catch {
			showOperationError('无法发起微信授权，请检查浏览器存储权限');
		}
		return;
	}
	// #endif
	try {
		const { code, authResult } = await uni.login({ provider });
		await apply({
			provider,
			action: 'bind',
			code,
			accessToken: authResult?.access_token,
			accessTokenExpired: authResult?.expires_in ? Date.now() + authResult.expires_in * 1000 : undefined
		});
	} catch {
		ElMessage.warning('未完成授权');
	}
}
onMounted(async () => {
	// #ifdef H5
	if (!location.hash.includes('?binding=weixin')) return;
	const result = JSON.parse(sessionStorage.getItem(key + '-result') || 'null');
	sessionStorage.removeItem(key + '-result');
	history.replaceState(history.state, '', location.pathname + location.search + '#' + PROFILE_ROUTE);
	if (
		!result ||
		result.uid !== uniCloud.getCurrentUserInfo().uid ||
		result.expires <= Date.now() ||
		!props.platforms.some(
			(row) => row.provider === 'weixin' && row.status === 'available' && row.appid === result.appid && !row.bound
		)
	)
		return ElMessage.warning('授权已失效，请重新操作');
	if (!result.code) return ElMessage.info('已取消微信授权');
	await apply({ provider: 'weixin', action: 'bind', code: result.code });
	// #endif
});
</script>
<style scoped>
.brand-icon {
	width: 18px;
	height: 18px;
	flex-shrink: 0;
}
.brand-icon.muted {
	opacity: 0.65;
}
</style>
<style scoped src="./security-list.css"></style>
