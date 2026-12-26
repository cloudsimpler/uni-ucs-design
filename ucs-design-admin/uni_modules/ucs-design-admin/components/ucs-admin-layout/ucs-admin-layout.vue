<template>
	<div ref="layoutRef" class="admin-layout admin-viewport"
		:class="{ 'admin-viewport--spaced': ['card', 'table', 'split'].includes(mode) }">
		<ucs-admin-delegation v-if="store.delegation" class="layout-delegation" />
		<div v-if="accessLoading" class="layout-access-state"><el-skeleton :rows="5" animated /></div>
		<el-scrollbar v-else-if="!pageAllowed" class="layout-access-result" view-class="layout-access-view">
			<UcsAdminException :icon="result.icon" :title="result.title" :description="result.description"
				:retry="result.retry" :disabled="leaving" :loading="reloading" @retry="reloadAdmin">
				<el-button v-if="result.login" type="primary" @click="returnToLogin">{{ result.login }}</el-button>
				<template v-else>
					<el-button v-if="!result.retry && firstAllowedRoute" type="primary" :disabled="leaving" @click="goToAllowedPage">{{ firstAllowedRoute === homeRoute ? '返回首页' : '前往可访问页面' }}</el-button>
					<el-button :type="!firstAllowedRoute && !result.retry ? 'primary' : 'default'" :disabled="isLoggingOut" :loading="exitingDelegation" @click="leavePage">
						{{ store.delegation ? '退出代管' : '退出登录' }}
					</el-button>
				</template>
			</UcsAdminException>
		</el-scrollbar>
		<component v-else-if="!mode" :is="usesScrollbar() ? ElScrollbar : 'div'" class="layout-body"
			:view-class="usesScrollbar() ? 'layout-scroll-view' : undefined">
			<slot />
		</component>
		<div v-else :class="mode === 'split' ? 'layout-panel layout-split' : 'layout-flow'">
			<aside v-if="mode === 'split' && $slots.aside" class="split-aside"><el-scrollbar height="100%"><slot name="aside" /></el-scrollbar></aside>
			<section class="layout-main">
				<div v-if="hasHeader()" class="layout-header">
					<slot name="header">
						<div v-if="title || $slots['header-left']" class="layout-header-left">
							<slot name="header-left">
								<text v-if="title" class="layout-title">{{ title }}</text>
							</slot>
						</div>
						<div v-if="$slots['header-right']" class="layout-header-right">
							<slot name="header-right" />
						</div>
					</slot>
				</div>

				<div v-if="hasFooter()" class="layout-with-footer" :class="{
					'layout-panel': mode !== 'split',
					'layout-table': mode === 'table',
					'layout-card': mode === 'card'
				}">
                    <component :is="usesScrollbar() ? ElScrollbar : 'div'"
                        class="layout-body" :class="{ 'layout-table-body': mode === 'table' || !scrollable }"
                        :view-class="usesScrollbar() ? 'layout-scroll-view' + (mode === 'card' && padding ? ' layout-card--padded' : '') : undefined">
                        <slot />
                    </component>
					<div class="layout-footer">
						<slot name="footer">
							<div v-if="$slots['footer-left']" class="layout-footer-left">
								<slot name="footer-left" />
							</div>
							<el-scrollbar v-if="hasPagination() || $slots['footer-right']" class="layout-footer-right" height="40px">
								<slot name="footer-right">
									<el-pagination
										v-if="hasPagination()"
										background
										:disabled="loading"
										:page-sizes="pageSizes"
										:page-size="paginationOptions.size"
										:current-page="paginationOptions.current"
										:total="paginationOptions.count"
										:pager-count="PAGER_COUNT"
										layout="total, sizes, prev, pager, next, jumper"
										@update:current-page="onPageChange"
										@update:page-size="onPageSizeChange"
									/>
								</slot>
							</el-scrollbar>
						</slot>
					</div>
				</div>
                <component v-else :is="usesScrollbar() ? ElScrollbar : 'div'" class="layout-body"
                    :class="{ 'layout-panel layout-card': mode === 'card' }"
                    :view-class="usesScrollbar() ? 'layout-scroll-view' + (mode === 'card' && padding ? ' layout-card--padded' : '') : undefined">
                    <slot />
                </component>
			</section>
		</div>
	</div>
</template>

<script setup>
import UcsAdminException from '../ucs-admin-exception/ucs-admin-exception.vue';
import { PAGE_SIZE, PAGE_SIZES, PAGER_COUNT } from '../../common/pagination.js';
import '../../common/styles/variables.css';
import '../../common/styles/table.css';
import { ElButton, ElPagination, ElSkeleton, ElScrollbar } from 'element-plus';
import UcsAdminDelegation from '../ucs-admin-delegation/ucs-admin-delegation.vue';
import 'element-plus/es/components/button/style/css.mjs';
import 'element-plus/es/components/pagination/style/css.mjs';
import 'element-plus/es/components/skeleton/style/css.mjs';
import 'element-plus/es/components/scrollbar/style/css.mjs';

	import { computed, nextTick, onBeforeUnmount, reactive, ref, useSlots, watch } from 'vue';
	import { onShow } from '@dcloudio/uni-app';
	import store, { currentDelegationId, PROFILE_ROUTE } from '../../common/store.js';
	import pagesJson from '@/pages.json';
	import { loadNavigation, normalizeMenuRoute, allowedMenuRoutes } from '../../common/navigation.js';
	import { describeRequestError, requestResult, leaveAdmin, logoutAdmin, isLoggingOut } from '../../common/session-errors.js';
	import { exitDelegation } from '../../common/tenant-session.js';
	const accessLoading = ref(true), pageAllowed = ref(false), accessErrorKind = ref(''), firstAllowedRoute = ref('');
	const goToAllowedPage = () => uni.redirectTo({ url: firstAllowedRoute.value });
	const homeRoute = normalizeMenuRoute(pagesJson.pages[0].path);
	const exitingDelegation = ref(false);
	const leaving = computed(() => exitingDelegation.value || isLoggingOut.value);
	const reloading = ref(false);
	function reloadAdmin() {
		if (reloading.value || leaving.value) return;
		reloading.value = true;
		// 侧栏和页面权限监听同一版本，共享一次菜单请求。
		store.menuVersion++;
		store.userInfoVersion++;
		store.tenantBrandVersion++;
	}
	watch(pageAllowed, allowed => { store.accessBlocked = !allowed; }, { immediate: true });
	const result = computed(() => {
		switch (accessErrorKind.value) {
			case 'session': return { title: '登录已失效', description: '当前会话已过期，请重新登录', login: '重新登录' };
			case 'account': return { title: '账号不可用', description: '当前账号已停用或无权登录此应用', login: '返回登录页' };
			case 'permission': return { title: '暂无访问权限', description: '您没有访问该页面的权限' };
			case '': return firstAllowedRoute.value
				? { title: '暂无访问权限', description: '您没有访问该页面的权限' }
				: { title: '暂无可用菜单', description: '请联系管理员分配菜单权限', retry: true };
			default: return requestResult(accessErrorKind.value);
		}
	});
	function returnToLogin() {
		if (uni.getStorageSync('uni_id_token')) return checkPageAccess(true);
		leaveAdmin('', accessErrorKind.value);
	}
	async function leavePage() {
		if (leaving.value) return;
		if (!store.delegation) return logoutAdmin();
		exitingDelegation.value = true;
		try {
			await exitDelegation();
		} finally {
			exitingDelegation.value = false;
		}
	}
	let accessRequestId = 0;
	async function checkPageAccess(force = false, preserveAllowedPage = false) {
		const id = ++accessRequestId;
		// 同一会话内复查权限时保留已授权页面，避免表格和弹窗重新挂载。
		const keepContent = preserveAllowedPage && pageAllowed.value && !accessLoading.value;
		if (!keepContent && !reloading.value) {
			accessLoading.value = true;
			pageAllowed.value = false;
		}
		if (!reloading.value) accessErrorKind.value = '';
		firstAllowedRoute.value = '';
		try {
			const home = pagesJson.pages[0].path;
			const pages = getCurrentPages();
			const route = normalizeMenuRoute(pages[pages.length - 1]?.route || '', home);
			if (route === PROFILE_ROUTE && uniCloud.getCurrentUserInfo().uid) {
				pageAllowed.value = true;
				return;
			}
			const result = await loadNavigation(force);
			if (id !== accessRequestId) return;
			accessErrorKind.value = '';
			const routes = allowedMenuRoutes(result.data || [], home);
			firstAllowedRoute.value = routes.includes(homeRoute) ? homeRoute : routes[0] || '';
			pageAllowed.value = result.isAdmin || routes.includes(route);
		} catch (error) {
			if (id === accessRequestId) {
				pageAllowed.value = false;
				accessErrorKind.value = describeRequestError(error).kind;
			}
		} finally {
			if (id === accessRequestId) {
				accessLoading.value = false;
				reloading.value = false;
			}
		}
	}
	watch(
		[() => store.isLogin, currentDelegationId, () => store.menuVersion],
		([isLogin, delegationId], [wasLoggedIn, previousDelegationId] = []) => {
			if (wasLoggedIn !== undefined && !isLogin && !uni.getStorageSync('uni_id_token')) {
				accessRequestId++;
				pageAllowed.value = false;
				accessLoading.value = false;
				accessErrorKind.value = store.sessionEndReason === 'account' ? 'account' : 'session';
				return;
			}
			checkPageAccess(false, isLogin && wasLoggedIn && delegationId === previousDelegationId);
		},
		{ immediate: true }
	);
	onShow(() => checkPageAccess(false, true));
	onBeforeUnmount(() => { accessRequestId++; store.accessBlocked = false; });

	const emit = defineEmits(['change']);
	const props = defineProps({
		mode: { type: String, default: '' },
		title: { type: String, default: '' },
		padding: { type: Boolean, default: true },
		loading: Boolean,
        scrollable: { type: Boolean, default: true },
		total: { type: Number, default: 0 },
		pageSizes: { type: Array, default: () => PAGE_SIZES },
		pagination: { type: Object, default: () => ({ current: 1, size: PAGE_SIZE }) }
	});

	const slots = useSlots();
	function usesScrollbar() {
        return props.mode !== 'table' && props.scrollable;
    }
	function hasHeader() {
		return !!(props.title || slots.header || slots['header-left'] || slots['header-right']);
	}
	function hasPagination() {
		return props.mode === 'table' || (props.mode === 'split' && props.pagination.count !== undefined);
	}
	function hasFooter() {
		return hasPagination() || !!(slots.footer || slots['footer-left'] || slots['footer-right']);
	}

	const layoutRef = ref(null);
	const paginationOptions = reactive({ current: 1, size: PAGE_SIZE, count: 0 });
	watch(
		() => props.mode ? [props.pagination.current, props.pagination.size, props.pagination.count, props.total] : [],
		([current, size, count, total]) => {
			Object.assign(paginationOptions, {
				current: current ?? 1,
				size: size ?? PAGE_SIZE,
				count: count ?? total ?? 0
			});
		},
		{ immediate: true }
	);

	// 仅滚动当前布局内的表格，避免影响其他页面或弹窗中的表格。
	const scrollToTop = () => {
		const root = layoutRef.value?.$el || layoutRef.value;
		const scroller = root?.querySelector('.layout-table-body .el-table__body-wrapper .el-scrollbar__wrap');
		if (scroller) scroller.scrollTop = 0;
	};

	let changePending = false;
	let resettingPage = false;
	const notifyPaginationChange = () => {
		if (changePending) return;
		changePending = true;
		// 修改每页条数可能同时触发页码校正，合并为一次完整的分页通知。
		nextTick(() => {
			changePending = false;
			resettingPage = false;
			emit('change', { ...paginationOptions });
			scrollToTop();
		});
	};
	const onPageChange = (current) => {
		if (resettingPage || current === paginationOptions.current) return;
		paginationOptions.current = current;
		notifyPaginationChange();
	};
	const onPageSizeChange = (size) => {
		if (size === paginationOptions.size) return;
		resettingPage = true;
		paginationOptions.size = size;
		paginationOptions.current = 1;
		notifyPaginationChange();
	};
</script>

<style scoped src="../../common/styles/viewport.css"></style>
<style scoped>
	.layout-delegation {
		justify-content: space-between;
		flex-shrink: 0;
		padding: 6px 12px;
		background: var(--el-bg-color);
		border-bottom: 1px solid var(--el-border-color-light);
	}
	:global(uni-layout.uni-app--showtopwindow .layout-delegation) {
		display: none;
	}
	.layout-access-state { padding: 32px 16px; }
	.layout-access-result {
		flex: 1 1 auto;
		min-height: 0;
		display: flex;
		overflow: hidden;
	}
    .layout-access-result :deep(.layout-access-view) { display: flex; min-height: 100%; }
	.admin-layout :deep(table) {
		user-select: text;
	}
	.admin-layout {
		display: flex;
		flex-direction: column;
		min-width: 0;

		color: var(--el-text-color-primary);
	}

	.layout-header {
		display: flex;
		align-items: center;
		justify-content: space-between;
		flex-wrap: wrap;
		flex-shrink: 0;
		min-height: 56px;
		gap: 12px 16px;
		padding: 11px 16px;
		box-sizing: border-box;
		background: var(--el-bg-color);
		margin-top: 0;
		border-top: 1px solid var(--el-border-color-light);
		border-left: 1px solid var(--el-border-color-light);
		border-right: 1px solid var(--el-border-color-light);
	}
	.layout-title {
		min-width: 0;
		font-size: 16px;
		font-weight: 600;
		line-height: 24px;
		overflow-wrap: anywhere;
	}
	.layout-header-left { flex: 1 1 max-content; flex-wrap: wrap; }
	.layout-header-left:empty { display: none; }
	.layout-header-left > :deep(.el-form.el-form--inline) {
		display: flex;
		align-items: center;
		flex-wrap: wrap;
		gap: var(--admin-control-gap);
	}
	.layout-header-left > :deep(.el-form--inline > .el-form-item) { margin: 0; }
	.layout-header-left > :deep(.el-form--inline .el-button + .el-button) { margin-left: var(--admin-control-gap); }
	.layout-header-right {
		justify-content: flex-end;
		margin-left: auto;
		flex-wrap: wrap;
	}
	.layout-panel {
		min-width: 0;
		background: var(--el-bg-color);
		border: 1px solid var(--el-border-color-light);
		box-sizing: border-box;
	}
    .layout-body { flex: 1; min-width: 0; min-height: 0; overflow: hidden; }
    .layout-body:not(.el-scrollbar) { display: flex; flex-direction: column; }
    .layout-body :deep(.layout-scroll-view) { min-height: 100%; box-sizing: border-box; }
    .layout-body :deep(.layout-card--padded) { padding: 20px; }
    .layout-body :deep(.el-scrollbar__wrap) { overscroll-behavior: contain; }
    .layout-flow, .layout-flow > .layout-main { display: contents; }
	.layout-split, .layout-split > .layout-main {
		display: flex;
		flex: 1;
		min-width: 0;
		min-height: 0;
		overflow: hidden;
	}
	.split-aside {
		flex: 0 0 220px;
		overflow: hidden;
		border-right: 1px solid var(--el-border-color-light);
	}
	.layout-main { flex-direction: column; }
	.layout-split > .layout-main > .layout-header {
		border: 0;
		border-bottom: 1px solid var(--el-border-color-light);
	}
	@media (max-width: 760px) {
		.layout-split { flex-direction: column; }
		.split-aside {
			flex: none;
			border-right: 0;
			border-bottom: 1px solid var(--el-border-color-light);
		}
	}
	.layout-with-footer {
		display: flex;
		flex-direction: column;
		flex: 1;
		min-height: 0;
		overflow: hidden;
	}
	.layout-table-body {
		flex: 1;
		min-width: 0;
		min-height: 0;
		overflow: hidden;
	}
	/* unicloud-db 渲染为一层 view，使其向表格传递可用高度。 */
	.layout-table-body :deep(> uni-view),
	.layout-table-body :deep(> view) { height: 100%; min-height: 0; }

	.layout-footer {
		display: flex;
		/* 与表格底边重合，避免修改插槽内嵌套表格的边框。 */
		margin-top: -1px;
		align-items: center;
		flex-wrap: wrap;
		gap: 8px 16px;
		font-size: 14px;
		color: var(--el-text-color-secondary);
		border-top: 1px solid var(--el-border-color-lighter);
		flex-shrink: 0;
		min-height: 56px;
		padding: 11px 16px;
		box-sizing: border-box;
		overflow: hidden;
	}
	.layout-header-left, .layout-header-right,
	.layout-footer-left, .layout-footer-right {
		display: flex;
		align-items: center;
		gap: var(--admin-control-gap);
		min-width: 0;
		max-width: 100%;
	}
	.layout-footer-left {
		flex: 1 1 auto;
		flex-wrap: wrap;
		overflow-wrap: anywhere;
	}
	.layout-footer-right {
		margin-left: auto;
		overflow: hidden;
	}
	.layout-footer-right :deep(.el-pagination) { flex-shrink: 0; }
	.layout-header-left > :deep(.el-button + .el-button),
	.layout-header-right :deep(.el-button + .el-button),
	.layout-footer-left :deep(.el-button + .el-button),
	.layout-footer-right :deep(.el-button + .el-button) { margin-left: 0; }
	@media (max-width: 1100px) {
		.layout-header { padding-inline: 12px; gap: 12px; }
	}
	@media (max-width: 600px) {
		.layout-footer { padding-inline: 8px; }
	}
</style>
