import * as Vue from 'vue';
import { vLoading as elementLoading } from 'element-plus';

// Vapor passes the binding as a getter and disposes the returned cleanup.
function vaporLoading(el, source, _arg, modifiers = {}) {
	let mounted = false;
	const stop = Vue.watchEffect(() => {
		const value = typeof source === 'function' ? source() : source;
		const binding = { value, modifiers };
		if (mounted) elementLoading.updated(el, binding);
		else {
			elementLoading.mounted(el, binding);
			mounted = true;
		}
	}, { flush: 'post' });
	return () => {
		stop();
		elementLoading.unmounted(el);
	};
}

export const vLoading = Reflect.get(Vue, 'vaporInteropPlugin') ? vaporLoading : elementLoading;
