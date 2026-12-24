import App from './App.uvue';
import { createSSRApp } from 'vue';
import UcsDesignAdmin from './uni_modules/ucs-design-admin/index.js';

export function createApp() {
	const app = createSSRApp(App);
	app.use(UcsDesignAdmin);
	return { app };
}
