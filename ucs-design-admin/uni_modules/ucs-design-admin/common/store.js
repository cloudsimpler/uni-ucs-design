// 共享数据存储
import {
	reactive
} from "vue";
let store = reactive({
	// 是否登录
	isLogin: false,
	sessionEndReason: '',
	// 收缩左侧菜单
	isCollapsed: false,
	menuVersion: 0,
	accessBlocked: false,
	delegation: null,
	topWindowVisible: false,
	leftWindowVisible: false,
	userInfoVersion: 0,
	tenantBrandVersion: 0,
	// 面包屑菜单
	currentMenuRoute: '',
	breadcrumbMenu: []
});

export function currentDelegationId() {
	return store.delegation?.userDelegationId || store.delegation?.sessionId || '';
}

export default store;

export const PROFILE_ROUTE = '/uni_modules/ucs-design-admin/pages/profile/profile';
