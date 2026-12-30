import { getCurrentInstance } from 'vue';

// uni-app x 5.41 adds ^ when Vapor forwards a scoped class to VDOM.
// Keep the original component boundary so refs, injection and slots still work.
const installed = new WeakSet();
const adapters = new WeakMap();

function adaptElement(component) {
	if (!component?.name?.startsWith('El') || typeof component.setup !== 'function') return component;
	if (!adapters.has(component)) {
		adapters.set(component, {
			...component,
			setup(props, context) {
				const instance = getCurrentInstance();
				if (!instance?.attrs) return component.setup(props, context);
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
	if (typeof bridge?.mount !== 'function' || installed.has(bridge)) return;
	const mount = bridge.mount;
	installed.add(bridge);
	bridge.mount = function (component, parent, props, ...args) {
		if (props?.class != null || props?.$) component = adaptElement(component);
		return mount.call(this, component, parent, props, ...args);
	};
}
