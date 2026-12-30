import pagesJson from '@/pages.json';
import store from './store.js';
import { importTenantAdmin, withSessionHandling } from './session-errors.js';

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
		const request = importTenantAdmin().getCurrentMenus({ client_type: 'pc' });
		cachedRequest = request;
		request.catch(() => { if (cachedRequest === request) cachedRequest = undefined; });
	}
	return cachedRequest;
}

export const homeRoute = '/' + pagesJson.pages[0].path.replace(/^\//, '');

export function normalizeMenuRoute(url = '') {
	const path = '/' + url.replace(/^\//, '').split(/[?#]/)[0];
	return path === '/' ? homeRoute : path;
}

const routeBindings = new WeakSet();

export function syncMenuRoute(app) {
	if (routeBindings.has(app)) return;
	routeBindings.add(app);
	let timer, stop, attempts = 0;
	const update = (to, from, failure) => {
		if (!failure && to?.path) store.currentMenuRoute = normalizeMenuRoute(to.path);
	};
	function bind() {
		const router = [app.router, app.config?.globalProperties?.$router]
			.find(candidate => typeof candidate?.afterEach === 'function');
		if (!router) {
			// Web 路由可能晚于插件安装。限制等待时间，避免永久轮询。
			if (++attempts < 40) timer = setTimeout(bind, 50);
			else {
				routeBindings.delete(app);
				console.warn('[Admin] Web 路由未就绪，菜单同步未启动');
			}
			return;
		}
		stop = router.afterEach(update);
		const current = router.currentRoute?.value ?? router.currentRoute;
		if (current && (!current.matched || current.matched.length)) update(current);
	}
	app.onUnmount?.(() => {
		clearTimeout(timer);
		stop?.();
		routeBindings.delete(app);
	});
	bind();
}

export function allowedMenuRoutes(tree) {
	return tree.flatMap(item => item.menu_type === 1 && item.url
		? [normalizeMenuRoute(item.url)] : allowedMenuRoutes(item.children || []));
}

export function indexMenuPages(tree, parents = [], labels = [], index = new Map()) {
	for (const item of tree) {
		const breadcrumb = [...labels, item.name];
		if (item.menu_type === 1 && item.url) {
			const url = item.url === '/' ? homeRoute : '/' + item.url.replace(/^\//, '');
			index.set(item._id, { key: item._id, url, path: normalizeMenuRoute(url), parents, breadcrumb });
		} else if (item.children?.length) {
			indexMenuPages(item.children, [...parents, item._id], breadcrumb, index);
		}
	}
	return index;
}

export async function defaultMenuRoute() {
	const { data } = await loadNavigation();
	const routes = allowedMenuRoutes(data);
	return routes.includes(homeRoute) ? homeRoute : routes[0];
}

// 登录后菜单为空或请求失败时，由首页布局展示无权限或重试入口。
export async function loginEntryRoute({ strict = false } = {}) {
	try {
		const url = await defaultMenuRoute();
		if (url) return url;
	} catch (error) {
		if (strict) throw error;
		if (!store.isLogin) return;
		console.error('加载登录菜单失败', error);
	}
	return homeRoute;
}
