import { getCurrentInstance } from 'vue';

// uni-app x 5.41 adds ^ when Vapor forwards a scoped class to VDOM.
// Keep the original component boundary so refs, injection and slots still work.
const adapters = new WeakMap();

function adaptElement(component) {
	if (!component.name?.startsWith('El') || !component.setup) return component;
	if (!adapters.has(component)) {
		adapters.set(component, {
			...component,
			setup(props, context) {
				const instance = getCurrentInstance();
				instance.attrs = new Proxy(instance.attrs, {
					get(target, key) {
						const value = target[key];
						return key === 'class' && typeof value === 'string' ? value.replace(/(^|\s)\^+/g, '$1') : value;
					}
				});
				return component.setup(props, context);
			}
		});
	}
	return adapters.get(component);
}

export function installElementInterop(app) {
	const bridge = app._context?.vdom;
	if (typeof bridge?.mount !== 'function') return;
	const mount = bridge.mount;
	bridge.mount = function (component, parent, props, ...args) {
		if (props?.class != null || props?.$) component = adaptElement(component);
		return mount.call(this, component, parent, props, ...args);
	};
}
