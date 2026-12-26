<template>
  <main class="login-page" :class="{ 'is-confirming-tenant': !tenantReady }">
    <el-scrollbar v-if="entryError" class="login-state-scroll" view-class="login-state-view">
    <UcsAdminException :icon="entryError.icon" :title="entryError.title"
      :description="entryError.description" retry @retry="resolveEntry">
      <el-button @click="returnToLogin">返回登录</el-button>
    </UcsAdminException>
    </el-scrollbar>
    <div v-else-if="!tenantReady" class="tenant-loading" role="status">
      <span class="tenant-loading-spinner" aria-hidden="true"></span>
      <span>正在确认登录系统…</span>
    </div>
    <section v-if="tenantReady" class="welcome-panel" aria-label="平台介绍">
      <div class="workspace-art" :class="{ 'is-loaded': workspaceArtLoaded }" aria-hidden="true">
        <img src="/uni_modules/ucs-design-admin/static/login-workspace-themed.png" alt="" @load="workspaceArtLoaded = true" />
      </div>
      <header class="brand">
        <img class="brand-logo" :class="{ 'is-loading': brandLogoLoading }"
          :src="brandLogoLoading ? undefined : brandLogo" alt="" @error="resetLogo" />
        <div class="brand-text">
          <div class="brand-name">{{ brandName }}</div>
          <p class="brand-caption">云端控制台</p>
        </div>
      </header>
      <div class="welcome-copy">
        <h1>让管理更简单<br /><span>让工作更专注</span></h1>
        <p>连接团队与业务，开启高效有序的一天</p>
      </div>
    </section>
    <el-scrollbar v-show="tenantReady" class="signin-scroll" view-class="signin-panel" aria-label="登录管理工作台">
      <div class="signin-content">
        <TenantSwitch v-if="switchInfo" :info="switchInfo" :action="switchAction"
          @check="checkTarget()" @confirm="checkTarget(true)" @back="returnToCurrent" />
        <account-login v-else-if="routeOptions" :key="routeOptions.tenant_no" :route-options="routeOptions"
          :resolved-tenant="verifiedTenant" @tenant-resolved="loginTenant = $event" />
      </div>
      <footer v-if="tenantReady" class="login-footer">© {{ currentYear }} {{ brandName }}</footer>
    </el-scrollbar>
  </main>
</template>

<script setup>
import { loginEntryRoute } from '../../common/navigation.js';
import store from '../../common/store.js';
import AccountLogin from './account-login.vue';
import TenantSwitch from './tenant-switch.vue';
import { computed, ref, onBeforeUnmount } from 'vue';
import { onLoad } from '@dcloudio/uni-app';
import { getLoginTenantNo, isTenantNo } from '../../common/login-tenant.js';
import { clearLocalSession } from '../../common/tenant-session.js';
import { describeLoginError, requestResult, loginTenantMessages } from '../../common/session-errors.js';
import UcsAdminException from '../../components/ucs-admin-exception/ucs-admin-exception.vue';
import { ElButton, ElScrollbar } from 'element-plus';
import 'element-plus/es/components/scrollbar/style/css.mjs';
import 'element-plus/es/components/button/style/css.mjs';
import { useTenantBrand } from '../../common/tenant-brand.js';
import { useTenantTheme } from '../../common/tenant-theme.js';

const routeOptions = ref(null);
const loginTenant = ref();
const workspaceArtLoaded = ref(false);
const switchInfo = ref(null);
const switchAction = ref('');
const verifiedTenant = ref(null);
const tenantReady = computed(() => !!switchInfo.value || (routeOptions.value !== null && loginTenant.value !== undefined));
const { name: brandName, logo: brandLogo, logoLoading: brandLogoLoading, resetLogo } = useTenantBrand(() => loginTenant.value);
useTenantTheme(() => !store.isLogin && tenantReady.value ? (loginTenant.value?.theme_color || '') : undefined);
const entryError = ref(null);
let options = {};
let pending = false;
let disposed = false;
onBeforeUnmount(() => { disposed = true; });

async function enterCurrent() {
  const url = await loginEntryRoute({ strict: true });
  if (disposed) return;
  store.isLogin = true;
  await uni.redirectTo({ url });
}

async function returnToCurrent() {
  if (disposed || switchAction.value || !switchInfo.value) return;
  switchAction.value = 'back';
  const info = switchInfo.value;
  try {
    await enterCurrent();
  } catch (error) {
    const { kind, message } = describeLoginError(error, 'session', '暂时无法返回当前系统，请重试');
    if (kind === 'session' || kind === 'account') showLoginForm(info.current.tenant_no);
    else info.error = message;
  } finally {
    switchAction.value = '';
  }
}

let entryToken;
async function checkTarget(confirm = false) {
  const info = switchInfo.value;
  if (disposed || switchAction.value || !info || (confirm && !info.available)) return;
  switchAction.value = confirm ? 'confirm' : 'check';
  info.error = '';
  let loggingOut = false;
  try {
    const api = uniCloud.importObject('uni-id-co', { customUI: true });
    const target = await api.getLoginTenant({ tenant_no: info.number });
    if (disposed) return;
    if (target?.errCode !== 0 || target.tenant_no !== info.number) throw target;
    info.target = target;
    info.available = target.login_status === 'available';
    if (!info.available) {
      info.error = loginTenantMessages[target.login_status] || '目标租户暂不可用，请联系平台管理员';
      return;
    }
    if (!confirm) return;
    if (uni.getStorageSync('uni_id_token') !== entryToken) {
      info.available = false;
      info.error = '登录状态已变化，请刷新页面后重试';
      return;
    }
    loggingOut = true;
    const result = await api.logout();
    if (result?.errCode) throw result;
    showLoginForm(info.number, target);
  } catch (error) {
    const { kind, message } = describeLoginError(error, 'session', loggingOut ? '退出失败，请重试' : '无法确认租户状态，请重试');
    if (loggingOut && kind === 'session') showLoginForm(info.number, info.target);
    else {
      info.available = loggingOut;
      info.error = message;
    }
  } finally {
    switchAction.value = '';
  }
}

async function resolveEntry() {
  if (pending || disposed) return;
  pending = true;
  entryError.value = null;
  // uniIdRouter may open the login page directly when a local token has expired.
  const expires = Number(uni.getStorageSync('uni_id_token_expired'));
  const fromExpiredSession = options.uniIdRedirectUrl && expires > 0 && expires <= Date.now();
  const tenantNo = options.tenant_no === undefined && fromExpiredSession ? getLoginTenantNo() : options.tenant_no;
  try {
    entryToken = uni.getStorageSync('uni_id_token');
    if (isTenantNo(tenantNo) && expires > Date.now() && entryToken) {
      const api = uniCloud.importObject('uni-id-co', { customUI: true });
      const session = await api.getTenantContext();
      if (disposed) return;
      if (session?.errCode || !isTenantNo(session?.tenant?.tenant_no)) throw session;
      if (session.tenant.tenant_no === tenantNo) return await enterCurrent();
      loginTenant.value = session.tenant;
      switchInfo.value = { current: session.tenant, number: tenantNo, available: false, error: '' };
      await checkTarget();
      return;
    }
  } catch (error) {
    if (disposed) return;
    const { kind, message } = describeLoginError(error, 'session', '暂时无法进入系统，请稍后重试');
    if (kind !== 'session' && kind !== 'account') {
      store.isLogin = false;
      const { title, icon } = requestResult(kind);
      const blocked = kind === 'permission' || kind === 'warning';
      entryError.value = { title: blocked ? '无法登录' : title, icon: blocked ? 'warning' : icon, description: message, tenantNo };
      return;
    }
  } finally {
    pending = false;
  }
  showLoginForm(tenantNo);
}

function returnToLogin() {
  if (pending || !entryError.value) return;
  showLoginForm(entryError.value.tenantNo);
}

function showLoginForm(tenantNo, target = null) {
  if (disposed) return;
  entryError.value = null;
  clearLocalSession();
  if (!switchInfo.value || !target) workspaceArtLoaded.value = false;
  switchInfo.value = null;
  verifiedTenant.value = target;
  loginTenant.value = target || undefined;
  routeOptions.value = { ...options, tenant_no: tenantNo };
}
onLoad((query = {}) => {
  options = query;
  resolveEntry();
});
const currentYear = new Date().getFullYear();
</script>

<style lang="scss" scoped>
.login-page {
  display: grid;
  grid-template-columns: 1fr 1fr;
  height: 100vh;
  height: 100dvh;
  min-height: 0;
  overflow: hidden;
  background: var(--el-bg-color);
  color: var(--el-text-color-primary);
  font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', 'PingFang SC', 'Microsoft YaHei', sans-serif;
  -webkit-font-smoothing: antialiased;
}
.login-page.is-confirming-tenant { grid-template-columns: minmax(0, 1fr); place-items: center; }
.tenant-loading {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 16px;
  color: var(--el-text-color-regular);
  font-size: 14px;
}
.tenant-loading-spinner {
  box-sizing: border-box;
  width: 32px;
  height: 32px;
  border: 2px solid var(--el-border-color);
  border-top-color: currentColor;
  border-radius: 50%;
  animation: tenant-loading-spin 0.8s linear infinite;
}
@keyframes tenant-loading-spin { to { transform: rotate(360deg); } }
.welcome-panel {
  --workspace-surface: color-mix(in srgb, var(--el-color-primary) 10%, white);
  position: relative;
  min-width: 0;
  min-height: 0;
  overflow: hidden;
  background: var(--workspace-surface);
}
.workspace-art {
  position: absolute;
  inset: auto 0 0;
  height: 86%;
  pointer-events: none;
  visibility: hidden;
  isolation: isolate;
  background: var(--el-color-primary);
  mask-image: linear-gradient(to bottom, transparent 0%, #000 74%);
}
.workspace-art.is-loaded { visibility: visible; }
.workspace-art img {
  display: block;
  width: 100%;
  height: 100%;
  object-fit: cover;
  object-position: center bottom;
  mix-blend-mode: screen;
}
.brand { position: relative; z-index: 1; display: flex; align-items: center; gap: 14px; padding: 44px 10.5% 0; }
.brand-logo { width: 46px; height: 46px; flex-shrink: 0; object-fit: contain; }
.brand-logo.is-loading { visibility: hidden; }
.brand-text { min-width: 0; overflow-wrap: anywhere; }
.brand-name { font-size: 22px; font-weight: 600; color: #1e2b40; letter-spacing: .5px; }
.brand-caption { margin: 4px 0 0; color: #738399; font-size: 13px; letter-spacing: 2px; }
.welcome-copy { position: relative; z-index: 1; margin: clamp(52px, 11vh, 120px) 10.5% 0; }
.welcome-copy h1 { margin: 0; color: #233650; font-size: clamp(30px, 3.15vw, 48px); line-height: 1.5; letter-spacing: 1.5px; font-weight: 600; }
.welcome-copy h1 span { color: var(--el-color-primary); }
.welcome-copy p { margin: 22px 0 0; max-width: 340px; font-size: clamp(14px, 1.1vw, 16px); color: #6b809b; line-height: 1.9; }
.signin-scroll :deep(.signin-panel) { position: relative; display: flex; flex-direction: column; align-items: center; justify-content: flex-start; box-sizing: border-box; min-width: 0; min-height: 0; padding: clamp(24px, 8vh, 96px) 48px 24px;  }
.signin-scroll { min-width: 0; min-height: 0; height: 100%; }
.signin-scroll :deep(.signin-panel) { min-height: 100%; }
.login-state-scroll { width: 100%; height: 100%; min-height: 0; }
.login-state-scroll :deep(.login-state-view) { display: flex; justify-content: center; align-items: center; min-height: 100%; }
.signin-content { width: 100%; max-width: 464px; flex-shrink: 0; }
.login-footer { flex-shrink: 0; margin-top: auto; padding-top: 24px; text-align: center; color: var(--el-text-color-secondary); font-size: 12px; line-height: 20px; }
@media (max-width: 1100px) {
  .brand { padding-left: 8%; padding-right: 8%; }
  .brand-name { font-size: 21px; }
  .welcome-copy { margin-left: 8%; margin-right: 8%; }
  .signin-scroll :deep(.signin-panel) { padding-left: 32px; padding-right: 32px; }
}
@media (min-width: 801px) and (max-height: 800px) {
  .brand { padding-top: 32px; }
  .welcome-copy { margin-top: 58px; }
  .signin-scroll :deep(.signin-panel) { padding-top: 32px; }
}
@media (max-width: 800px) {
  .login-page { display: flex; flex-direction: column; }
  .signin-scroll { flex: 1; height: auto; }
  .welcome-panel { flex-shrink: 0; background: var(--el-bg-color); }
  .workspace-art, .welcome-copy { display: none; }
  .brand { padding: 24px 28px 0; }
  .brand-logo { width: 44px; height: 44px; }
  .brand-name { color: var(--el-text-color-primary); font-size: 21px; }
  .brand-caption { font-size: 13px; }
  .signin-scroll :deep(.signin-panel) { flex: 1; padding: 24px 28px 20px; }
}
@media (prefers-reduced-motion: reduce) {
  .login-page :deep(*) { transition: none !important; }
  .tenant-loading-spinner { animation: none; }
}
</style>
