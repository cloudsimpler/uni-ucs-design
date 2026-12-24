import { ref } from 'vue';
import { ElLoading, ElMessage } from 'element-plus';
import 'element-plus/es/components/loading/style/css.mjs';
import 'element-plus/es/components/message/style/css.mjs';
import { clearLocalSession, createTenantAdmin } from './tenant-session.js';
import { getLoginRedirectUrl, getLoginTenantNo, rememberLoginTenant, loginPath } from './login-tenant.js';

const expiredCodes = new Set(['uni-id-token-expired', 'uni-id-check-token-failed', 'USER_ADMIN_UNAUTHORIZED', 'ADMIN_ACCESS_UNAUTHORIZED', 'MENU_ADMIN_UNAUTHORIZED']);
const accountForbiddenCodes = new Set(['USER_ADMIN_FORBIDDEN', 'ADMIN_ACCESS_FORBIDDEN', 'MENU_ADMIN_FORBIDDEN']);
const accountForbiddenMessage = '当前账号已停用或无权登录此应用';
let redirecting = false;

const failures = {
    network: ['网络连接异常', '请检查网络连接后重试'],
    timeout: ['请求超时', '服务器响应超时，请稍后重试'],
    rateLimit: ['服务繁忙', '当前请求过于频繁，请稍后重试'],
    service: ['服务暂不可用', '暂时无法连接服务器，请稍后重试'],
    request: ['系统加载失败', '请稍后重试或联系平台管理员']
};

export function requestResult(kind) {
    const [title, description] = failures[kind] || failures.request;
    return { title, description, retry: true, icon: ['service', 'request'].includes(kind) ? 'error' : 'warning' };
}

export function describeRequestError(error, fallback = '加载失败，请重试') {
    const code = error?.errCode || error?.code || '';
    if (expiredCodes.has(code)) return { kind: 'session', message: '登录已失效，请重新登录' };
    if (accountForbiddenCodes.has(code) && error?.errMsg === accountForbiddenMessage)
        return { kind: 'account', message: accountForbiddenMessage };
    if (/_FORBIDDEN$/.test(code) || code === 'uni-id-permission-denied')
        return { kind: 'permission', message: '您没有执行此操作的权限' };
    const status = Number(error?.statusCode ?? error?.response?.status ?? error?.status);
    const message = String(error?.errMsg || error?.message || (typeof error === 'string' ? error : '')).trim();
    const detail = [code, error?.code, error?.cause?.code, message].join(' ');
    let kind;
    if (status === 429 || /too many requests|请求过于频繁/i.test(detail)) kind = 'rateLimit';
    else if ([408, 504].includes(status) || /ETIMEDOUT|timed?\s*out|请求超时/i.test(detail)) kind = 'timeout';
    else if (/ERR_INTERNET_DISCONNECTED|ENETUNREACH|\boffline\b|网络已断开/i.test(detail) ||
        (typeof navigator !== 'undefined' && navigator.onLine === false && /request:fail|failed to fetch|network\s*error/i.test(detail))) kind = 'network';
    else if ((status >= 500 && status < 600) || /\bTLS\b|ECONN|ENOTFOUND|\bsocket\b|failed to fetch|network\s*error|request:fail|service unavailable|(?:云服务|服务空间|套餐).*(?:欠费|余额不足|停服|超限|额度耗尽)/i.test(detail))
        kind = 'service';
    if (kind) return { kind, message: failures[kind][1] };
    // 仅透传简短的中文业务提示，屏蔽堆栈、数据库和 SDK 异常。
    const readable = /^[\u4e00-\u9fff]/.test(message) && message.length <= 200 &&
        !/[\r\n<>]|error\b|exception|document is already exists|数据库|duplicate key|E11000|云函数|堆栈|https?:\/\/|欠费|额度耗尽/i.test(message);
    return { kind: 'request', message: readable ? message : fallback };
}

export const loginTenantMessages = {
    disabled: '当前租户已停用，请联系平台管理员',
    expired: '当前租户已到期，请联系平台管理员',
    unavailable: '当前租户的产品包不可用，请联系平台管理员'
};

const loginWarnings = new Map([
    ['ACCOUNT_ENTRY_FORBIDDEN', '当前账号无权登录此应用，请联系管理员'],
    ['TENANT_DISABLED', loginTenantMessages.disabled],
    ['TENANT_EXPIRED', loginTenantMessages.expired],
    ['TENANT_PACKAGE_UNAVAILABLE', loginTenantMessages.unavailable],
    ['uni-id-account-banned', '当前账号已停用，请联系管理员'],
    ['uni-id-password-error-exceed-limit', '密码错误次数过多，请稍后再试']
]);

export function describeLoginError(error, method = 'password', fallback = '登录失败，请重试') {
    const code = error?.errCode || error?.code;
    if (loginWarnings.has(code)) return { kind: 'warning', message: loginWarnings.get(code) };
    if (['TENANT_INVALID', 'TENANT_NOT_FOUND'].includes(code))
        return { kind: 'request', message: '租户号无效，请检查后重试' };
    if (['uni-id-password-error', 'uni-id-account-not-exists', 'uni-id-account-not-exists-in-current-app',
        'uni-id-account-closed', 'ACCOUNT_NOT_AVAILABLE'].includes(code)) {
        return { kind: 'request', message: method === 'password'
            ? '账号、密码或租户号错误，请检查后重试' : '请检查手机号和租户号后重试' };
    }
    if (code === 'uni-id-mobile-verify-code-error')
        return { kind: 'request', message: '短信验证码错误或已失效，请重新验证' };
    const result = describeRequestError(error, fallback);
    if (result.kind === 'permission')
        return { kind: 'permission', message: '当前账号无法登录，请联系管理员' };
    return result;
}

export function showLoginError(error, method, fallback) {
    const { kind, message } = describeLoginError(error, method, fallback);
    if (kind === 'warning' || kind === 'account') ElMessage.warning(message);
    else ElMessage.error(message);
}

export function tableLoadError(error) {
    const { kind, message } = describeRequestError(error);
    if (['permission', 'session', 'account'].includes(kind)) return message;
    return '数据加载失败，请刷新重试';
}

function currentRoute() {
    const pages = getCurrentPages();
    return pages[pages.length - 1]?.route || '';
}

export function leaveAdmin(requestToken, kind) {
    // SDK 可能已清空失效凭据。只有出现了另一份凭据才忽略旧请求。
    const token = uni.getStorageSync('uni_id_token');
    if ((token && requestToken !== token) || redirecting) return;
    const route = currentRoute();
    if ('/' + route.replace(/^\//, '') === loginPath) return;
    redirecting = true;
    const url = kind === 'account' ? loginPath : getLoginRedirectUrl(kind === 'session' ? route : '');
    clearLocalSession(kind);
    if (requestToken && kind === 'session') ElMessage.warning('登录已失效，请重新登录');
    // 路由初始化期间 reLaunch 可能失败或没有完成回调。
    let finished = false;
    const finish = () => {
        if (finished) return;
        finished = true;
        clearTimeout(timer);
        redirecting = false;
        if (uni.getStorageSync('uni_id_token') || '/' + currentRoute().replace(/^\//, '') === loginPath) return;
        if (typeof window !== 'undefined') {
            const target = new URL(window.location.href);
            target.searchParams.delete('tenant_no');
            target.hash = url;
            window.location.replace(target.href);
        } else {
            ElMessage.error('返回登录页失败，请点击重新登录');
        }
    };
    const timer = setTimeout(finish, 2000);
    try {
        uni.reLaunch({ url, fail: finish, success: finish });
    } catch {
        finish();
    }
}

export const isLoggingOut = ref(false);

export async function logoutAdmin() {
    if (isLoggingOut.value || redirecting) return;
    isLoggingOut.value = true;
    let loading;
    const timer = setTimeout(() => {
        loading = ElLoading.service({
            fullscreen: true,
            lock: true,
            background: 'var(--el-mask-color)',
            text: '正在退出登录…'
        });
    }, 200);
    try {
        await endAdminSession();
    } finally {
        clearTimeout(timer);
        isLoggingOut.value = false;
        loading?.close();
    }
}

async function endAdminSession() {
    const token = uni.getStorageSync('uni_id_token') || '';
    let api;
    try {
        api = uniCloud.importObject('uni-id-co', { customUI: true });
    } catch {
        leaveAdmin(token, 'logout');
        return;
    }
    if (!getLoginTenantNo() && token) {
        try {
            const session = await api.getTenantContext();
            if (session?.errCode === 0) rememberLoginTenant(session.tenant?.tenant_no);
        } catch {
            // 租户信息不可用时仍允许退出。
        }
    }
    if (token && uni.getStorageSync('uni_id_token') === token) {
        try {
            const result = await api.logout();
            if (result?.errCode) throw result;
        } catch (error) {
            const { kind } = describeRequestError(error);
            if (kind !== 'session' && kind !== 'account') ElMessage.warning('已退出本机，未能确认服务端注销');
        }
    }
    leaveAdmin(token, 'logout');
}

export function importTenantAdmin(objectName = 'uni-id-co') {
    return createTenantAdmin(objectName, withSessionHandling);
}

export async function withSessionHandling(request) {
    const requestToken = uni.getStorageSync('uni_id_token') || '';
    try {
        const result = await request();
        if (result?.errCode) throw result;
        return result;
    } catch (error) {
        const { kind } = describeRequestError(error);
        if (kind === 'session' || kind === 'account') leaveAdmin(requestToken, kind);
        throw error;
    }
}
