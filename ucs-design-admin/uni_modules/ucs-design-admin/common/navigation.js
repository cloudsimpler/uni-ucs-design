import pagesJson from '@/pages.json';
import store from './store.js';
import { withSessionHandling } from './session-errors.js';
import { importTenantAdmin } from './tenant-session.js';

let cachedKey = '', cachedRequest;
// Share a single request between the sidebar and page layouts; never persist authorization locally.
export function loadNavigation(force = false) {
	const uid = uniCloud.getCurrentUserInfo().uid;
	if (!uid) {
		cachedKey = '';
		cachedRequest = undefined;
		return withSessionHandling(() => Promise.reject({ errCode: 'uni-id-check-token-failed' }));
	}
	const key = `${uid}:${uni.getStorageSync('uni_id_token')}:${store.menuVersion}`;
	if (force || key !== cachedKey || !cachedRequest) {
		cachedKey = key;
		const request = withSessionHandling(() => importTenantAdmin().getCurrentMenus({ client_type: 'pc' }));
		cachedRequest = request;
		request.catch(() => { if (cachedRequest === request) cachedRequest = undefined; });
	}
	return cachedRequest;
}

export function normalizeMenuRoute(url = '', home = '') {
	const path = '/' + url.replace(/^\//, '').split(/[?#]/)[0];
	return path === '/' ? '/' + home.replace(/^\//, '') : path;
}

export function allowedMenuRoutes(tree, home) {
	return tree.flatMap(item => item.menu_type === 1 && item.url
		? [normalizeMenuRoute(item.url, home)] : allowedMenuRoutes(item.children || [], home));
}

export async function defaultMenuRoute() {
	const { data } = await loadNavigation();
	const home = normalizeMenuRoute(pagesJson.pages[0].path);
	const routes = allowedMenuRoutes(data, home);
	return routes.includes(home) ? home : routes[0];
}

// 登录后菜单为空或请求失败时，由首页布局展示无权限或重试入口。
export async function loginEntryRoute() {
	try {
		const url = await defaultMenuRoute();
		if (url) return url;
	} catch (error) {
		if (!store.isLogin) return;
		console.error('加载登录菜单失败', error);
	}
	return normalizeMenuRoute(pagesJson.pages[0].path);
}
