<template>
	<div class="admin-header">
		<div class="header-brand" :class="{ 'is-collapsed': store.isCollapsed }" :style="{ width: sidebarWidth }">
			<el-skeleton v-if="!brandTenant || brandLogoLoading" class="brand-skeleton" animated role="status" aria-label="正在加载系统品牌">
				<template #template>
					<el-skeleton-item variant="rect" class="brand-logo" />
					<el-skeleton-item v-if="!store.isCollapsed" variant="text" class="brand-name-placeholder" />
				</template>
			</el-skeleton>
			<template v-else>
				<image class="brand-logo" :src="brandLogo" mode="aspectFit" @error="resetLogo" />
				<text v-if="!store.isCollapsed" class="brand-name" :title="brandName">{{ brandName }}</text>
			</template>
		</div>
		<div class="header-navigation">
			<el-button class="header-icon" text :aria-label="store.isCollapsed ? '展开菜单' : '收起菜单'" :aria-expanded="!store.isCollapsed" @click="onCollapsed">
				<el-icon><Expand v-if="store.isCollapsed" /><Fold v-else /></el-icon>
			</el-button>
			<el-breadcrumb class="header-breadcrumb">
				<el-breadcrumb-item v-for="(item, index) in breadcrumbs" :key="index">{{ item }}</el-breadcrumb-item>
			</el-breadcrumb>
		</div>
		<div class="header-tools">
			<ucs-admin-delegation v-if="store.delegation" class="header-delegation" />
			<el-tooltip :content="isDark ? '切换浅色模式' : '切换深色模式'" placement="bottom">
				<el-button class="header-icon" text :aria-label="isDark ? '切换浅色模式' : '切换深色模式'" @click="onDarkMode">
					<el-icon><Sunny v-if="isDark" /><Moon v-else /></el-icon>
				</el-button>
			</el-tooltip>
			<el-tooltip :content="isFullScreen ? '退出全屏' : '进入全屏'" placement="bottom">
				<el-button class="header-icon" text :aria-label="isFullScreen ? '退出全屏' : '进入全屏'" @click="onFullscreen">
					<el-icon><ScaleToOriginal v-if="isFullScreen" /><FullScreen v-else /></el-icon>
				</el-button>
			</el-tooltip>
			<div class="tools-divider" />
			<el-skeleton v-if="accountLoading && !isLoggingOut" class="account-skeleton" animated role="status" aria-label="正在加载账号资料">
				<template #template>
					<el-skeleton-item variant="circle" class="account-avatar-placeholder" />
					<span class="account-info">
						<el-skeleton-item variant="text" class="account-name-placeholder" />
						<el-skeleton-item variant="text" class="account-username-placeholder" />
					</span>
					<el-skeleton-item v-if="hasAccountMenu" variant="text" class="account-arrow-placeholder" />
				</template>
			</el-skeleton>
			<el-dropdown v-else trigger="click" :disabled="!hasAccountMenu || isLoggingOut" @command="onUserSelect">
				<button type="button" class="account-trigger" aria-label="账号菜单" :disabled="!hasAccountMenu || isLoggingOut">
					<el-avatar :size="32" :src="account.avatarPreview" class="account-avatar"><el-icon><User /></el-icon></el-avatar>
					<span class="account-info">
						<span class="account-name" :title="accountError || displayName">{{ isLoggingOut ? '正在退出…' : displayName }}</span>
						<span v-if="account.username" class="account-username" :title="account.username">{{ account.username }}</span>
					</span>
					<el-icon v-if="hasAccountMenu" class="account-arrow"><ArrowDown /></el-icon>
				</button>
				<template #dropdown>
					<el-dropdown-menu>
						<el-dropdown-item v-if="accountError" command="reload-profile">重新加载用户资料</el-dropdown-item>
						<template v-if="!store.delegation">
							<el-dropdown-item command="profile" :icon="User">个人中心</el-dropdown-item>
							<el-dropdown-item v-if="showInstall" command="install" :icon="Download">安装桌面应用</el-dropdown-item>
						</template>
						<el-dropdown-item v-if="!store.delegation" divided command="logout" :icon="SwitchButton" :disabled="isLoggingOut">退出登录</el-dropdown-item>
					</el-dropdown-menu>
				</template>
			</el-dropdown>
		</div>
	</div>
</template>

<script setup>
import { ElAvatar, ElBreadcrumb, ElBreadcrumbItem, ElButton, ElDropdown, ElDropdownItem, ElDropdownMenu, ElIcon, ElMessage, ElMessageBox, ElSkeleton, ElSkeletonItem, ElTooltip } from 'element-plus';
import { useDesktopApp } from '../common/pwa.js';
import 'element-plus/es/components/message-box/style/css.mjs';
import UcsAdminDelegation from '../components/ucs-admin-delegation/ucs-admin-delegation.vue';
import 'element-plus/es/components/avatar/style/css.mjs';
import 'element-plus/es/components/breadcrumb/style/css.mjs';
import 'element-plus/es/components/breadcrumb-item/style/css.mjs';
import 'element-plus/es/components/button/style/css.mjs';
import 'element-plus/es/components/dropdown/style/css.mjs';
import 'element-plus/es/components/dropdown-item/style/css.mjs';
import 'element-plus/es/components/dropdown-menu/style/css.mjs';
import 'element-plus/es/components/icon/style/css.mjs';
import 'element-plus/es/components/skeleton/style/css.mjs';
import 'element-plus/es/components/tooltip/style/css.mjs';

	import { h, computed, onMounted, onBeforeUnmount, ref, watch } from 'vue';
	import { ArrowDown, ArrowRight, Expand, Fold, Download, User, SwitchButton, FullScreen, ScaleToOriginal, Moon, Sunny } from '@element-plus/icons-vue';
	import store, { currentDelegationId, PROFILE_ROUTE } from '../common/store.js';
	import { importTenantAdmin, setDelegation } from '../common/tenant-session.js';
	import { useTenantBrand } from '../common/tenant-brand.js';
	import { useTenantTheme, refreshTenantTheme } from '../common/tenant-theme.js';
	import { getLoginRedirectUrl, getLoginTenantNo, rememberLoginTenant } from '../common/login-tenant.js';
	import { sidebarWidth } from '../common/window-layout.js';
	import { resolveUserAvatars } from '../common/avatar.js';
	import { withSessionHandling, describeRequestError } from '../common/session-errors.js';

	const brandTenant = ref(null);
	const { name: brandName, logo: brandLogo, logoLoading: brandLogoLoading, resetLogo } = useTenantBrand(() => brandTenant.value);
	const { visible: showInstall, install } = useDesktopApp(
		() => store.isLogin && !store.delegation ? brandTenant.value : null,
		brandName, brandLogo, brandLogoLoading
	);
	useTenantTheme(() => store.isLogin && brandTenant.value ? (brandTenant.value.theme_color || '') : undefined);
	watch([() => store.isLogin, currentDelegationId, () => store.tenantBrandVersion], async ([isLogin, delegationId], previous, onCleanup) => {
		if (!isLogin || !previous?.[0] || delegationId !== previous[1]) brandTenant.value = null;
		if (!isLogin) return;
		let active = true;
		onCleanup(() => { active = false; });
		try {
			const result = await importTenantAdmin().getTenantContext();
			if (active) brandTenant.value = result.errCode ? {} : (result.tenant || {});
		} catch {
			if (active) brandTenant.value = {};
		}
	}, { immediate: true });

	const account = ref({});
	const accountLoading = ref(false);
	const accountError = ref('');
	const hasAccountMenu = computed(() => !store.delegation || Boolean(accountError.value));
	const displayName = computed(() => account.value.nickname || account.value.username || (accountError.value ? '资料加载失败' : '当前用户'));
	let accountRequest = 0;
	const loadAccount = async () => {
		const isLogin = store.isLogin;
		const request = ++accountRequest;
		accountError.value = '';
		const uid = isLogin ? uniCloud.getCurrentUserInfo().uid : '';
		if (!uid) {
			account.value = {};
			accountLoading.value = false;
			return;
		}
		accountLoading.value = true;
		if (account.value._id !== uid) account.value = {};
		try {
			const response = await withSessionHandling(() => uniCloud.importObject('uni-id-co', { customUI: true }).getCurrentUserProfile());
			const user = response.data;
			if (request !== accountRequest) return;
			account.value = user || {};
			if (user) {
				const [resolved] = await resolveUserAvatars([user], uniCloud);
				if (request === accountRequest) account.value = resolved;
			}
		} catch (error) {
			if (request === accountRequest) accountError.value = describeRequestError(error, '用户资料加载失败，请重试').message;
			console.warn('当前用户资料加载失败', error);
		} finally {
			if (request === accountRequest) accountLoading.value = false;
		}
	};
	watch(() => [store.isLogin, store.userInfoVersion], loadAccount, { immediate: true });

	const breadcrumbs = computed(() => store.breadcrumbMenu.length ? store.breadcrumbMenu : ['首页']);
	const onCollapsed = () => {
		store.isCollapsed = !store.isCollapsed;
	};
	const isDark = ref(document.documentElement.classList.contains('dark'));
	const onDarkMode = () => {
		isDark.value = document.documentElement.classList.toggle('dark');
		refreshTenantTheme();
	};
	const isFullScreen = ref(false);
	const syncFullscreen = () => {
		isFullScreen.value = Boolean(document.fullscreenElement || document.webkitFullscreenElement);
	};
	const onFullscreen = async () => {
		try {
			if (document.fullscreenElement || document.webkitFullscreenElement) {
				const exit = document.exitFullscreen || document.webkitExitFullscreen;
				await exit.call(document);
			} else {
				const element = document.documentElement;
				const request = element.requestFullscreen || element.webkitRequestFullscreen;
				if (!request) throw new Error('Fullscreen is unavailable');
				await request.call(element);
			}
			syncFullscreen();
		} catch {
			uni.showToast({ title: '暂时无法切换全屏，请重试', icon: 'none' });
		}
	};
	onMounted(() => {
		syncFullscreen();
		document.addEventListener('fullscreenchange', syncFullscreen);
		document.addEventListener('webkitfullscreenchange', syncFullscreen);
	});
	onBeforeUnmount(() => {
		accountRequest++;
		document.removeEventListener('fullscreenchange', syncFullscreen);
		document.removeEventListener('webkitfullscreenchange', syncFullscreen);
	});
	const isLoggingOut = ref(false);
	function shortcutGuide(address) {
		async function copyAddress() {
			try {
				await navigator.clipboard.writeText(address);
				ElMessage.success('应用管理地址已复制');
			} catch {
				ElMessage.warning('自动复制失败，请选中地址手动复制');
			}
		}
		return h('div', { class: 'shortcut-guide' }, [
			h('p', '当前无法直接安装。若已删除桌面图标，可按以下步骤恢复快捷方式。'),
			h('p', '1. 复制下方地址，粘贴到当前浏览器地址栏并打开。'),
			h('div', { class: 'shortcut-address' }, [
				h('code', address),
				h(ElButton, { type: 'primary', plain: true, size: 'small', onClick: copyAddress }, () => '复制')
			]),
			h('p', '2. 找到对应应用，右键点击或打开应用详情，选择“创建快捷方式”。'),
			h('small', '若地址无法打开，请从浏览器菜单进入应用管理。')
		]);
	}

	const onUserSelect = async (command) => {
		if (command === 'reload-profile' && !accountLoading.value) return loadAccount();
		if (command === 'install' && !store.delegation && !isLoggingOut.value) {
			const guide = await install();
			if (!guide) return;
			const message = guide.address ? shortcutGuide(guide.address) : guide;
			await ElMessageBox.alert(message, '桌面应用', { confirmButtonText: '知道了' }).catch(() => {});
			return;
		}
		if (command === 'profile' && !store.delegation && !isLoggingOut.value) {
			if ('/' + getCurrentPages().at(-1)?.route !== PROFILE_ROUTE) uni.redirectTo({ url: PROFILE_ROUTE });
			return;
		}
		if (command !== 'logout' || isLoggingOut.value || store.delegation) return;
		isLoggingOut.value = true;
		try {
			uni.showLoading({ title: '正在退出…', mask: true });
			if (!getLoginTenantNo()) {
				try {
					const session = await uniCloud.importObject('uni-id-co', { customUI: true }).getTenantContext();
					if (session?.errCode === 0) rememberLoginTenant(session.tenant?.tenant_no);
				} catch {
					// The user can still sign out if the tenant context is unavailable.
				}
			}
			const returnUrl = getLoginRedirectUrl();
			const uniIdCo = uniCloud.importObject('uni-id-co', { customUI: true });
			await withSessionHandling(() => uniIdCo.logout());
			setDelegation(null);
			store.isLogin = false;
			uni.reLaunch({ url: returnUrl });
		} catch (error) {
			const { kind, message } = describeRequestError(error, '退出登录失败，请重试');
			if (kind !== 'session') ElMessage.error(message);
			console.error('退出登录失败', error);
		} finally {
			uni.hideLoading();
			isLoggingOut.value = false;
		}
	};
</script>

<style scoped>
	.shortcut-guide { display: grid; gap: 12px; line-height: 1.6; }
	.shortcut-guide small { color: var(--el-text-color-secondary); }
	.shortcut-address {
		display: flex;
		align-items: center;
		justify-content: space-between;
		padding: 8px 12px;
		background: var(--el-fill-color-light);
		border-radius: var(--el-border-radius-base);
	}
	.shortcut-address code { user-select: all; }
	.admin-header { display: flex; align-items: center; height: 100%; box-sizing: border-box; background: var(--el-bg-color); border-bottom: 1px solid var(--el-border-color-light); color: var(--el-text-color-primary); }
	.header-brand { height: 100%; flex-shrink: 0; display: flex; align-items: center; gap: 10px; padding: 0 16px; box-sizing: border-box; overflow: hidden; }
	.header-brand.is-collapsed { padding: 0 16px; }
	.brand-skeleton { display: flex; align-items: center; gap: 10px; }
	.brand-logo { width: 32px; height: 32px; flex-shrink: 0; }
	.brand-name-placeholder { width: 96px; min-width: 0; height: 16px; }
	.brand-name { min-width: 0; font-size: 16px; font-weight: 600; letter-spacing: 0; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
	.header-navigation { display: flex; align-items: center; gap: 16px; flex: 1; min-width: 0; padding-left: 16px; }
	.header-breadcrumb { min-width: 0; overflow: hidden; white-space: nowrap; line-height: 20px; }
	.header-breadcrumb :deep(.el-breadcrumb__inner) { font-weight: 400; }
	.header-tools { display: flex; align-items: center; gap: 4px; padding: 0 20px 0 16px; flex-shrink: 0; }
	.header-delegation { max-width: 300px; margin-right: 12px; }
	.header-icon.el-button { width: 36px; height: 36px; padding: 0; margin: 0; border-radius: var(--el-border-radius-base); font-size: 19px; color: var(--el-text-color-regular); }
	.header-icon.el-button:hover { color: var(--el-color-primary); background: var(--el-color-primary-light-9); }
	.tools-divider { height: 22px; width: 1px; background: var(--el-border-color-lighter); margin: 0 12px; }
	.account-skeleton, .account-trigger { display: flex; align-items: center; gap: 10px; height: 42px; box-sizing: border-box; margin: 0; padding: 0 6px; }
	.account-skeleton { width: auto; }
	.account-avatar-placeholder { width: 32px; height: 32px; flex-shrink: 0; }
	.account-name-placeholder { width: 72px; height: 14px; }
	.account-username-placeholder { width: 44px; height: 10px; }
	.account-arrow-placeholder { width: 12px; height: 8px; flex-shrink: 0; }
	.account-trigger { background: transparent; border: 0; border-radius: var(--el-border-radius-base); color: var(--el-text-color-regular); font: inherit; cursor: pointer; }
	.account-trigger::after { border: 0; }
	.account-trigger:not(:disabled):hover { background: var(--el-fill-color-light); }
	.account-trigger:disabled { cursor: default; }
	.account-trigger:focus-visible { outline: 2px solid var(--el-color-primary); outline-offset: 2px; }
	.account-avatar { color: var(--el-color-primary); background: var(--el-color-primary-light-9); font-size: 18px; }
	.account-info { display: flex; flex-direction: column; align-items: flex-start; min-width: 0; max-width: 160px; gap: 2px; text-align: left; }
	.account-name, .account-username { display: block; max-width: 100%; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
	.account-name { font-size: 14px; font-weight: 500; line-height: 18px; }
	.account-username { font-size: 12px; line-height: 16px; color: var(--el-text-color-secondary); }
	.account-arrow { font-size: 12px; color: var(--el-text-color-secondary); }
	@media (max-width: 900px) {
		.header-navigation { gap: 10px; padding-left: 10px; }
		.header-tools { padding-right: 12px; padding-left: 8px; }
		.header-delegation { max-width: 220px; margin-right: 4px; }
		.account-info, .tools-divider { display: none; }
	}
</style>
