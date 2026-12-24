// #ifdef WEB
import { provideGlobalConfig } from 'element-plus';
import zhCn from 'element-plus/es/locale/lang/zh-cn';
import 'element-plus/es/components/base/style/css.mjs';
import 'element-plus/theme-chalk/dark/css-vars.css';

import { normalizeTenantEntry } from './common/login-tenant.js';

// 在创建应用前解析租户短链接，确保首次路由能读取租户号。
normalizeTenantEntry();
// #endif

export default {
	install(app) {
		// #ifdef WEB
		provideGlobalConfig({ locale: zhCn }, app, true);
		// #endif
	}
};
