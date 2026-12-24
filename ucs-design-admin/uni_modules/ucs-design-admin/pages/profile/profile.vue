<template>
	<ucs-admin-layout mode="split" :title="sections.find((item) => item.id === active).label">
		<template v-if="profile && !fetching && !profileError && !store.delegation" #aside>
			<div class="identity">
				<el-avatar :size="64" :src="profile.avatarPreview">
					{{ (profile.nickname || profile.username || '我').slice(0, 1) }}
				</el-avatar>
				<strong>{{ profile.nickname || profile.username }}</strong>
				<span>{{ profile.username }}</span>
			</div>
			<el-menu class="admin-sidebar-menu" :default-active="active" @select="active = $event">
				<el-menu-item v-for="item in sections" :key="item.id" :index="item.id" :disabled="busy">
					<el-icon><component :is="item.icon" /></el-icon>
					{{ item.label }}
				</el-menu-item>
			</el-menu>
		</template>
		<el-result v-if="store.delegation" class="profile-result" icon="warning" title="代管期间无法访问个人中心" />
		<el-skeleton v-else-if="fetching" :rows="6" animated />
		<el-result v-else-if="profileError" class="profile-result" role="status" icon="warning" title="个人资料加载失败" :sub-title="profileError">
			<template #extra><el-button type="primary" @click="loadProfile">重新加载</el-button></template>
		</el-result>
		<template v-else-if="profile">
			<div class="info-panel" v-show="active === 'profile'">
				<PersonalInfo :profile="profile" @busy="busy = $event" @saved="loadProfile" />
			</div>
			<AccountSecurity
				v-if="active === 'security'"
				:profile="profile"
				@busy="busy = $event"
				@mobile="profile.mobile = $event"
			/>
			<LoginRecord v-if="active === 'logs'" />
		</template>
	</ucs-admin-layout>
</template>
<script setup>
import { ref, watch } from 'vue';
import { User, Lock, Clock } from '@element-plus/icons-vue';
import { ElAvatar, ElButton, ElIcon, ElMenu, ElMenuItem, ElResult, ElSkeleton } from 'element-plus';
import 'element-plus/es/components/avatar/style/css.mjs';
import 'element-plus/es/components/button/style/css.mjs';
import 'element-plus/es/components/icon/style/css.mjs';
import 'element-plus/es/components/menu/style/css.mjs';
import 'element-plus/es/components/menu-item/style/css.mjs';
import 'element-plus/es/components/result/style/css.mjs';
import 'element-plus/es/components/skeleton/style/css.mjs';
import PersonalInfo from './personal-info.vue';
import AccountSecurity from './account-security.vue';
import LoginRecord from './login-record.vue';
import store from '../../common/store.js';
import { resolveUserAvatars } from '../../common/avatar.js';
const sections = [
	{ id: 'profile', label: '个人信息', icon: User },
	{ id: 'security', label: '账号安全', icon: Lock },
	{ id: 'logs', label: '登录记录', icon: Clock }
];
const active = ref('profile'),
	busy = ref(false),
	fetching = ref(false);
const profile = ref(null),
	profileError = ref('');
watch(
	() => store.delegation,
	(delegation) => {
		profile.value = null;
		busy.value = false;
		active.value = location.hash.includes('?binding=weixin') ? 'security' : 'profile';
		if (!delegation && uniCloud.getCurrentUserInfo().uid) loadProfile();
	},
	{ immediate: true }
);
async function loadProfile() {
	fetching.value = true;
	profileError.value = '';
	try {
		const { data } = await call('getPersonalProfile');
		const [user] = await resolveUserAvatars([data], uniCloud);
		profile.value = user;
	} catch (e) {
		profileError.value = describeRequestError(e, '请稍后重试或联系管理员').message;
	} finally {
		busy.value = false;
		fetching.value = false;
	}
}
import { call } from './profile-api.js';
import { describeRequestError } from '../../common/session-errors.js';
</script>
<style src="../../common/styles/sidebar-menu.css"></style>
<style scoped>
.profile-result {
	min-height: 100%;
	--el-result-icon-font-size: 56px;
	--el-result-title-font-size: 20px;
}
.profile-result :deep(.icon-warning) {
	color: var(--el-color-warning);
}
.profile-result :deep(.el-result__subtitle p) {
	font-size: 14px;
	color: var(--el-text-color-secondary);
}
.info-panel {
	height: 100%;
}
.identity {
	font-size: 14px;
	display: flex;
	flex-direction: column;
	align-items: center;
	gap: 8px;
	padding: 24px 16px;
	border-bottom: 1px solid var(--el-border-color-light);
	overflow-wrap: anywhere;
	color: var(--el-text-color-secondary);
}
.identity strong {
	font-size: 16px;
	color: var(--el-text-color-primary);
}
.el-skeleton {
	box-sizing: border-box;
	padding: 24px;
}
@media (max-width: 760px) {
	.identity,
	.el-icon {
		display: none;
	}
	.admin-sidebar-menu {
		display: flex;
		padding: 4px;
	}
	.admin-sidebar-menu .el-menu-item {
		margin-bottom: 0;
		flex: 1;
		justify-content: center;
		padding: 0;
		font-size: 13px;
		height: 44px;
	}
}
</style>
