// #ifdef WEB
import { installElementInterop } from './common/vapor.js';
import * as Vue from 'vue';
// Keep :root variables under uni-app x without scoping Element Plus to App.uvue.
import './common/styles/index.css?componentType=app';
import { provideGlobalConfig } from 'element-plus';
import zhCn from 'element-plus/es/locale/lang/zh-cn';
import { normalizeTenantEntry } from './common/login-tenant.js';
import { syncMenuRoute } from './common/navigation.js';
import { handleNeedLogin } from './common/session-errors.js';

// 在创建应用前解析租户短链接，确保首次路由能读取租户号。
normalizeTenantEntry();
// #endif

export default {
	install(app) {
		// #ifdef WEB
		uniCloud.onNeedLogin?.(handleNeedLogin);
		app.onUnmount?.(() => uniCloud.offNeedLogin?.(handleNeedLogin));
		// uni-app 在 createApp 返回后安装 Web 路由。
		Vue.nextTick(() => syncMenuRoute(app));
		const interop = Reflect.get(Vue, 'vaporInteropPlugin');
		if (typeof interop === 'function' || typeof interop?.install === 'function') {
			app.use(interop);
			installElementInterop(app);
		}
		provideGlobalConfig({ locale: zhCn }, app, true);
		// #endif
	}
};
