import store from './store.js';

export const tenantListRoute = '/uni_modules/ucs-design-admin/pages/platform/tenant/tenant';
export const systemUserRoute = '/uni_modules/ucs-design-admin/pages/system/user/user';
const storageKey = 'ucs-admin-delegation';
let expirationTimer;
const activeToken = (session) => session?.userDelegationToken || session?.delegationToken;

const expiresAt = session => Math.min(session.tokenExpired, session.parent?.tokenExpired ?? Infinity);
let checkLogin;

export function setDelegationLoginGuard(guard) {
	checkLogin = guard;
}

function restoreScope(session, code) {
	if (!session || activeToken(store.delegation) !== activeToken(session)) return;
	// 登录与代管可能同时到期，必须在改变路由之前处理登录失效。
	if (checkLogin?.()) return true;
	const parent = session.parent;
	const leaveTenant = code === 'TENANT_SESSION_INVALID' || !session.userDelegationToken ||
		Boolean(parent && parent.tokenExpired <= Date.now());
	setDelegation(leaveTenant ? null : parent || null);
	uni.redirectTo({ url: leaveTenant ? tenantListRoute : systemUserRoute });
}

function watchExpiration(session) {
	clearTimeout(expirationTimer);
	if (activeToken(session)) {
		expirationTimer = setTimeout(() => {
			if (activeToken(store.delegation) !== activeToken(session)) return;
			if (expiresAt(session) > Date.now()) watchExpiration(session);
			else restoreScope(session);
		}, Math.max(0, expiresAt(session) - Date.now()));
	}
}

try {
	const saved = JSON.parse(sessionStorage.getItem(storageKey) || 'null');
	if (saved?.uid && saved.uid === uniCloud.getCurrentUserInfo().uid && activeToken(saved.delegation)) {
		store.delegation = saved.delegation;
		watchExpiration(saved.delegation);
	}
} catch {
	// Session storage can be unavailable in this runtime.
}

function delegationError(session, error) {
	if (['USER_DELEGATION_INVALID', 'TENANT_SESSION_INVALID'].includes(error?.errCode) &&
		restoreScope(session, error.errCode)) return { errCode: 'uni-id-token-expired' };
	return error;
}

export function createTenantAdmin(objectName, runRequest) {
	const api = uniCloud.importObject(objectName, { customUI: true });
	return new Proxy(api, {
		get(target, key) {
			return (params = {}) => runRequest(async () => {
				const delegation = store.delegation;
				if (delegation && expiresAt(delegation) <= Date.now()) {
					const errCode = delegation.userDelegationToken && (!delegation.parent || delegation.parent.tokenExpired > Date.now())
						? 'USER_DELEGATION_INVALID' : 'TENANT_SESSION_INVALID';
					throw delegationError(delegation, { errCode, errMsg: '代管已到期，请重新进入' });
				}
				const userToken = delegation?.userDelegationToken;
				const credential = userToken ? {
					userDelegationToken: userToken,
					tenantDelegationToken: delegation.parent?.delegationToken
				} : delegation?.delegationToken;
				let result;
				try {
					result = await (credential ? target[key](params, credential) : target[key](params));
				} catch (error) {
					throw delegationError(delegation, error);
				}
				if (result.errCode) return delegationError(delegation, result);
				if (activeToken(store.delegation) === activeToken(delegation)) {
					if (userToken && (result.newUserDelegation || result.newDelegation)) {
						const current = store.delegation;
						const parentRenewal = result.newDelegation;
						const parent = parentRenewal && parentRenewal.tokenExpired >= (current.parent?.tokenExpired ?? 0)
							? { ...current.parent, ...parentRenewal }
							: current.parent;
						setDelegation({ ...current, ...result.newUserDelegation, parent });
					} else if (!userToken && result.newDelegation) {
						setDelegation({ ...delegation, ...result.newDelegation });
					}
				}
				return result;
			});
		}
	});
}

export function setDelegation(delegation) {
	store.delegation = delegation;
	store.menuVersion++;
	watchExpiration(delegation);
	try {
		if (activeToken(delegation)) sessionStorage.setItem(storageKey, JSON.stringify({ uid: uniCloud.getCurrentUserInfo().uid, delegation }));
		else sessionStorage.removeItem(storageKey);
	} catch {
		// The current page can still use the in-memory credential.
	}
}

// 登录页会根据本地凭据判断是否复用会话，退出时必须先清理再跳转。
export function clearLocalSession(reason = '') {
	if (!reason && store.sessionEndReason && !uni.getStorageSync('uni_id_token')) return;
	uni.removeStorageSync('uni_id_token');
	uni.removeStorageSync('uni_id_token_expired');
	store.sessionEndReason = reason;
	store.isLogin = false;
	store.breadcrumbMenu = [];
	store.userInfoVersion++;
	setDelegation(null);
}

export async function exitDelegation() {
	const delegation = store.delegation;
	if (!delegation) return;
	const api = uniCloud.importObject('uni-id-co', { customUI: true });
	if (delegation.userDelegationToken) {
		try {
			const result = await api.exitUserManagement({ userDelegationToken: delegation.userDelegationToken });
			if (result.errCode) throw result;
		} finally {
			const current = store.delegation;
			restoreScope(delegation.userDelegationId && current?.userDelegationId === delegation.userDelegationId
				? current : delegation);
		}
		return;
	}
	setDelegation(null);
	try {
		const result = await api.exitTenantManagement({ delegationToken: delegation.delegationToken });
		if (result.errCode) throw result;
	} finally {
		uni.redirectTo({ url: tenantListRoute });
	}
}
