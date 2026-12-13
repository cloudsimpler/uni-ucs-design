import { ref, shallowRef, watch, computed } from 'vue';
import { isTenantNo, loginPath } from './login-tenant.js';
import { defaultTenantThemeColor, normalizeTenantThemeColor } from './tenant-theme.js';

export function tenantLoginUrl(no) {
	if (!isTenantNo(no)) throw new Error('租户号无效');
	const url = new URL(location.pathname, location.origin);
	url.hash = loginPath + '?tenant_no=' + no;
	return url.href;
}

async function makeIcons(src) {
	const image = new Image();
	image.crossOrigin = 'anonymous';
	image.src = src;
	await image.decode();
	return [192, 512].map(size => {
		const canvas = document.createElement('canvas');
		canvas.width = canvas.height = size;
		const scale = size / Math.max(image.naturalWidth, image.naturalHeight);
		const w = image.naturalWidth * scale;
		const h = image.naturalHeight * scale;
		canvas.getContext('2d').drawImage(image, (size - w) / 2, (size - h) / 2, w, h);
		return { src: canvas.toDataURL(), sizes: size + 'x' + size, type: 'image/png' };
	});
}

export function useDesktopApp(getTenant, name, logo, loading) {
	const display = window.matchMedia('(display-mode: standalone)');
	const standalone = ref(display.matches || navigator.standalone === true);
	const prompt = shallowRef(null);
	const ready = ref(false);
	const ios = /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
	const safari = /Mac/.test(navigator.platform) && /Safari/.test(navigator.userAgent) && !/Chrome|Chromium|Edg/.test(navigator.userAgent);
	const manual = ios || safari || /Android|Chrome|Chromium|Edg|QQBrowser/.test(navigator.userAgent) ||
		(/Windows/.test(navigator.userAgent) && /Firefox\/(\d+)/.exec(navigator.userAgent)?.[1] >= 143);
	const visible = computed(() => (manual || !!prompt.value || 'onbeforeinstallprompt' in window) && ready.value && !standalone.value);
	const tenantNo = computed(() => getTenant()?.tenant_no);

	watch([tenantNo, name, logo, loading, () => getTenant()?.theme_color], async ([no, title, src, pending, theme], _, cleanup) => {
		ready.value = false;
		if (!window.isSecureContext || !isTenantNo(no) || pending) return;
		let active = true;
		const link = document.createElement('link');
		link.rel = 'manifest';
		const onPrompt = event => {
			event.preventDefault();
			prompt.value = event;
		};
		const onInstalled = () => {
			prompt.value = null;
		};
		const onDisplay = () => { standalone.value = display.matches || navigator.standalone === true; };
		cleanup(() => {
			active = false;
			window.removeEventListener('beforeinstallprompt', onPrompt);
			window.removeEventListener('appinstalled', onInstalled);
			display.removeEventListener('change', onDisplay);
			prompt.value = null;
			link.remove();
			if (link.href) URL.revokeObjectURL(link.href);
		});
		let icons;
		try {
			icons = await makeIcons(src);
		} catch {
			if (!active) return;
			try {
				icons = await makeIcons('/uni_modules/ucs-design-admin/static/logo.svg');
			} catch {
				return;
			}
		}
		if (!active) return;
		const start = tenantLoginUrl(no);
		const manifest = {
			id: start.split('#')[0] + '?tenant_no=' + no,
			name: title, short_name: title, icons,
			start_url: start + '&desktop=1',
			scope: new URL('.', start).href,
			display: 'standalone', background_color: '#ffffff',
			theme_color: normalizeTenantThemeColor(theme) || defaultTenantThemeColor
		};
		link.href = URL.createObjectURL(new Blob([JSON.stringify(manifest)], { type: 'application/manifest+json' }));
		window.addEventListener('beforeinstallprompt', onPrompt);
		window.addEventListener('appinstalled', onInstalled);
		display.addEventListener('change', onDisplay);
		document.head.append(link);
		ready.value = true;
	}, { immediate: true });

	async function install() {
		if (!visible.value) return;
		const event = prompt.value;
		if (event) {
			prompt.value = null;
			try {
				await event.prompt();
				return;
			} catch {
				// The browser may have invalidated a previously captured prompt.
			}
		}
		if (ios)
			return '请打开浏览器的分享菜单，选择“添加到主屏幕”。';
		if (safari)
			return '请在 Safari 的“文件”菜单中选择“添加到程序坞”。';
		const ua = navigator.userAgent;
		if (/Android/.test(ua)) return '请在浏览器菜单中选择“安装应用”或“添加到主屏幕”。';
		if (/Firefox/.test(ua)) return '请使用 Firefox 地址栏中的 Web 应用图标，将应用固定到任务栏。';
		if (/Chrome|Chromium|Edg|QQBrowser/.test(ua))
			return { address: /Edg\//.test(ua) ? 'edge://apps/' : 'chrome://apps/' };
		return '请在浏览器菜单中查找“安装应用”，或在应用管理中恢复快捷方式。';
	}
	return { visible, install };
}
