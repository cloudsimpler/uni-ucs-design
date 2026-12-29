<template>
	<div ref="sidebarRef" class="admin-sidebar" :class="{ 'is-collapsed': store.isCollapsed }" :style="{ width: sidebarWidth }">
		<el-scrollbar class="sidebar-scrollbar">
			<div v-if="loading" class="sidebar-state" role="status" aria-label="正在加载菜单">
				<el-skeleton :rows="store.isCollapsed ? 3 : 6" animated />
			</div>
			<div v-else-if="loadError" class="sidebar-state" role="alert">
				<el-icon class="state-icon"><Warning /></el-icon>
				<text v-if="!store.isCollapsed" class="state-description">{{ loadError }}</text>
				<el-button v-if="!store.accessBlocked" text type="primary" size="small" @click="getCurrentMenus()">重新加载</el-button>
			</div>
			<el-menu
				v-else-if="menus.length"
				ref="menuRef"
				class="admin-sidebar-menu"
				popper-class="admin-sidebar-menu-popup"
				:collapse="store.isCollapsed"
				:default-openeds="openedKeys"
				:default-active="activeKey"
				:collapse-transition="false"
				@select="onMenuItemClick"
			>
				<LeftWindowMenu :data="menus" />
			</el-menu>
			<div v-else class="sidebar-state">
				<el-icon class="state-icon"><FolderOpened /></el-icon>
				<text v-if="!store.isCollapsed" class="state-description">暂无可用菜单</text>
			</div>
		</el-scrollbar>
		<div class="sidebar-footer">
			<el-tooltip :content="'当前版本 v' + manifestJson.versionName" :disabled="!store.isCollapsed" placement="right">
				<div class="version-info">
					<el-icon><Monitor /></el-icon>
					<text v-if="!store.isCollapsed" class="version-label">系统版本 {{ manifestJson.versionName }}</text>
				</div>
			</el-tooltip>
		</div>
	</div>
</template>

<script setup>
import { ElButton, ElIcon, ElMenu, ElScrollbar, ElSkeleton, ElTooltip } from 'element-plus';

import { computed, nextTick, onBeforeMount, onMounted, onBeforeUnmount, ref, watch } from 'vue';
import { FolderOpened, Monitor, Warning } from '@element-plus/icons-vue';
import manifestJson from '@/manifest.json';
import store, { currentDelegationId, PROFILE_ROUTE } from '../common/store.js';
import { sidebarWidth, syncSidebarWidth, useWindowVisibility } from '../common/window-layout.js';
import LeftWindowMenu from './left-window-menu.vue';
import { loadNavigation, indexMenuPages } from '../common/navigation.js';

// Allocate space before the first menu render, and restore it on window remount.
const sidebarRef = useWindowVisibility('leftWindowVisible');
onBeforeMount(syncSidebarWidth);
watch(sidebarWidth, syncSidebarWidth, { flush: 'sync' });
const menus = ref([]);
const loading = ref(false);
const loadError = ref('');
const menuRef = ref();
const route = computed(() => store.currentMenuRoute);
const menuIndex = computed(() => indexMenuPages(menus.value));
const selected = computed(() => [...menuIndex.value.values()].find(item => item.path === route.value));
const activeKey = computed(() => selected.value?.key || '');
const openedKeys = computed(() => selected.value?.parents || []);
let requestId = 0;

watch([route, selected, () => store.isLogin], () => {
	store.breadcrumbMenu = !store.isLogin ? [] : route.value === PROFILE_ROUTE
		? ['个人中心'] : selected.value?.breadcrumb || [];
}, { immediate: true });

// 首次加载和收起后重新展开时，等待 ElMenu 及其子项挂载。
watch([menuRef, selected, () => store.isCollapsed], async ([menu, item, collapsed], _, onCleanup) => {
	if (!menu || !item?.parents.length || collapsed || loading.value) return;
	let cancelled = false;
	onCleanup(() => { cancelled = true; });
	await nextTick();
	if (!cancelled) menu.open(item.parents[item.parents.length - 1]);
}, { flush: 'post' });

const getCurrentMenus = async (preserveMenus = false) => {
	const id = ++requestId;
	loading.value = loading.value || !preserveMenus || !menus.value.length;
	loadError.value = '';
	try {
		const result = await loadNavigation();
		if (result.errCode) throw result;
		if (id !== requestId) return;
		menus.value = result.data || [];
	} catch (error) {
		if (id !== requestId) return;
		menus.value = [];
		loadError.value = '菜单暂不可用';
		console.error('菜单加载失败', error);
	} finally {
		if (id === requestId) loading.value = false;
	}
};
const onMenuItemClick = (key) => {
	const item = menuIndex.value.get(key);
	if (!item?.url) return;
	uni.redirectTo({
		url: item.url,
		fail: () => {
			// Element Plus 会先更新内部选中项；失败时恢复为当前页面。
			menuRef.value?.updateActiveIndex(activeKey.value);
			uni.showToast({ title: '页面打开失败，请重试', icon: 'none' });
		}
	});
};
watch(
	[() => store.isLogin, currentDelegationId, () => store.menuVersion],
	([isLogin, delegationId], [wasLoggedIn, previousDelegationId] = []) => {
		if (isLogin) {
			getCurrentMenus(wasLoggedIn && delegationId === previousDelegationId);
		} else {
			requestId++;
			store.currentMenuRoute = '';
			menus.value = [];
			loading.value = false;
			loadError.value = '';
		}
	},
	{ immediate: true }
);
onMounted(() => {
	syncSidebarWidth();
	if (!store.isLogin) store.isLogin = Boolean(uniCloud.getCurrentUserInfo().uid);
});
onBeforeUnmount(() => {
	requestId++;
});
</script>

<style scoped>
/* 侧栏展开时允许主区域收窄，并保持侧栏宽度。 */
:global(uni-main) {
	min-width: 0;
}
:global(uni-left-window) {
	flex-shrink: 0;
}
.admin-sidebar {
	display: flex;
	flex-direction: column;
	height: calc(100vh - var(--top-window-height, 56px));
	height: calc(100dvh - var(--top-window-height, 56px));
	position: fixed;
	box-sizing: border-box;
	background: var(--el-bg-color);
	border-right: 1px solid var(--el-border-color-light);
	overflow: hidden;
}
.sidebar-scrollbar {
	flex: 1;
	min-height: 0;
}
.sidebar-footer {
	flex-shrink: 0;
	margin: 0 16px;
	padding: 18px 0;
}
.version-info {
	display: flex;
	align-items: center;
	justify-content: center;
	gap: 8px;
	white-space: nowrap;
	color: var(--el-text-color-placeholder);
	font-size: 14px;
	line-height: 20px;
}
.version-label { position: relative; top: 1px; }
.version-info .el-icon,
.version-info .version-label {
	color: inherit;
	font-size: inherit;
	line-height: inherit;
}
.sidebar-state {
	padding: 24px 12px;
	display: flex;
	align-items: center;
	flex-direction: column;
	gap: 10px;
	color: var(--el-text-color-secondary);
}
.state-icon {
	font-size: 22px;
}
.state-description {
	font-size: 13px;
}
.is-collapsed .sidebar-state {
	padding: 24px 8px;
}
</style>
