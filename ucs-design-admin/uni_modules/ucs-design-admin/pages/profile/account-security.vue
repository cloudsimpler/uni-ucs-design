<template>
	<ul class="auth-list">
		<li class="auth-item">
			<span class="platform">
				<el-icon aria-hidden="true"><Lock /></el-icon>
				登录密码
			</span>
			<div class="binding">
				<span class="description">
					{{ profile.hasPassword ? '已设置，可使用账号和密码登录。' : '尚未设置登录密码。' }}
				</span>
				<el-button v-if="profile.hasPassword" type="primary" plain :disabled="busy" @click="dialog = 'password'">
					修改
				</el-button>
				<el-button v-else disabled>请联系管理员</el-button>
			</div>
		</li>
		<li class="auth-item">
			<span class="platform">
				<el-icon aria-hidden="true"><Iphone /></el-icon>
				安全手机
			</span>
			<div class="binding">
				<span class="description" :class="{ unbound: !profile.mobile }">
					{{ profile.mobile ? '已绑定 ' + maskedMobile : '尚未绑定手机号。' }}
				</span>
				<el-button v-if="profile.is_root" disabled>初始管理员不可修改</el-button>
				<el-button v-else-if="profile.mobile && !profile.hasPassword" disabled>请先设置登录密码</el-button>
				<el-button v-else type="primary" plain :disabled="busy" @click="dialog = 'mobile'">
					{{ profile.mobile ? '更换' : '立即绑定' }}
				</el-button>
			</div>
		</li>
	</ul>
	<ThirdPartyAuth :platforms="profile.platforms" @busy="setBusy" @update:platforms="emit('platforms', $event)" />
	<AdminDialog
		v-if="dialog"
		:model-value="true"
		:title="dialog === 'password' ? '修改密码' : profile.mobile ? '更换手机号' : '绑定手机号'"
		class="admin-form-dialog"
		width="min(92vw, 520px)"
		align-center
		append-to-body
		:close-on-click-modal="false"
		:show-close="!busy"
		:close-on-press-escape="!busy"
		@closed="dialog = ''"
	>
		<ChangePassword v-if="dialog === 'password'" :tenant-no="profile.tenant.tenant_no" @busy="setBusy" />
		<ChangeMobile v-else :mobile="profile.mobile" @busy="setBusy" @saved="saved" />
	</AdminDialog>
</template>
<script setup>
import AdminDialog from "../../components/ucs-admin-dialog/ucs-admin-dialog.vue";
import { computed, ref } from 'vue';
import { Iphone, Lock } from '@element-plus/icons-vue';
import { ElButton, ElIcon } from 'element-plus';
import 'element-plus/es/components/button/style/css.mjs';
import 'element-plus/es/components/icon/style/css.mjs';
import '../../common/styles/dialog.css';
import ThirdPartyAuth from './third-party-auth.vue';
import ChangePassword from './change-password.vue';
import ChangeMobile from './change-mobile.vue';
import store from '../../common/store.js';
const props = defineProps({ profile: { type: Object, required: true } });
const emit = defineEmits(['mobile', 'busy', 'platforms']);
const dialog = ref(''),
	busy = ref(false);
const maskedMobile = computed(() => props.profile.mobile?.replace(/^(\d{3})\d+(\d{4})$/, '$1****$2'));
function setBusy(value) {
	busy.value = value;
	emit('busy', value);
}
function saved(mobile) {
	setBusy(false);
	dialog.value = '';
	emit('mobile', mobile);
	store.userInfoVersion++;
}
</script>
<style scoped src="./security-list.css"></style>
