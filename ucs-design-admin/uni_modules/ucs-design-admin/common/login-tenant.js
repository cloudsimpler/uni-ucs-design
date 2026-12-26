export const loginPath = '/uni_modules/ucs-design-admin/loginPages/login/login';
const storageKey = 'ucs-admin-login-tenant-no';

export const isTenantNo = value => typeof value === 'string' && /^\d{5}$/.test(value);

export function tenantLoginUrl(no) {
	if (!isTenantNo(no)) throw new Error('租户号无效');
	const url = new URL(location.href);
	url.hash = '';
	url.search = '';
	url.searchParams.set('tenant_no', no);
	return url.href;
}

// 在路由启动前将短链接转换为登录页参数，避免根地址参数跟随后续页面。
export function normalizeTenantEntry() {
	if (typeof window === 'undefined') return;
	const url = new URL(window.location.href);
	if (!url.searchParams.has('tenant_no')) return;
	const [path, query] = url.hash.slice(1).split('?');
	if (path && path !== '/' && path !== loginPath) return;
	const params = new URLSearchParams(query);
	const numbers = url.searchParams.getAll('tenant_no');
	if (!params.has('tenant_no') && numbers.length === 1 && isTenantNo(numbers[0])) {
		params.set('tenant_no', numbers[0]);
	}
	url.searchParams.delete('tenant_no');
	if (params.has('tenant_no')) url.hash = loginPath + '?' + params.toString();
	window.history.replaceState(window.history.state, '', url.href);
}

export function rememberLoginTenant(tenantNo) {
	if (isTenantNo(tenantNo)) uni.setStorageSync(storageKey, tenantNo);
	else uni.removeStorageSync(storageKey);
}

export function getLoginTenantNo() {
	const tenantNo = uni.getStorageSync(storageKey);
	return isTenantNo(tenantNo) ? tenantNo : '';
}

export function getLoginRedirectUrl(route = '') {
	const tenantNo = getLoginTenantNo();
	const query = [];
	if (tenantNo) query.push(`tenant_no=${tenantNo}`);
	if (route) query.push('uniIdRedirectUrl=' + encodeURIComponent('/' + route.replace(/^\//, '')));
	return query.length ? `${loginPath}?${query.join('&')}` : loginPath;
}
