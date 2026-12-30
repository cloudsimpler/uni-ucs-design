import { computed, shallowRef } from 'vue';

let pending;
async function fetchPolicy() {
	const api = uniCloud.importObject('uni-id-co', { customUI: true });
	const result = await api.getPasswordPolicy();
	if (result.errCode || !result.hint || !result.pattern) throw new Error('密码规则不可用');
	return { ...result, pattern: new RegExp(result.pattern) };
}

export function usePasswordPolicy() {
	const policy = shallowRef(null);
	const passwordHint = computed(() => policy.value?.hint ?? '正在加载密码规则…');
	async function loadPolicy() {
		policy.value = null;
		try {
			pending ??= fetchPolicy().finally(() => { pending = null; });
			policy.value = await pending;
		} catch {
			policy.value = { hint: '密码规则加载失败，请重新打开弹窗' };
		}
	}
	const passwordError = value => policy.value?.pattern?.test(value) ? '' : passwordHint.value;
	const passwordRules = [
		{ required: true, message: '请输入密码' },
		{ validator: (_, value, done) => {
			const error = passwordError(value);
			done(error ? new Error(error) : undefined);
		}, trigger: 'blur' }
	];
	return { loadPolicy, passwordError, passwordRules, passwordHint, policy };
}
