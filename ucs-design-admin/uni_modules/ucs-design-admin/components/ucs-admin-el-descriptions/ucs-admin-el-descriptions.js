import { defineComponent, h } from 'vue';
import { ElDescriptions, ElDescriptionsItem } from 'element-plus';

// ElDescriptions 从默认插槽识别条目，父子节点在同一 VDOM 渲染函数内创建。
export default defineComponent({
	name: 'UcsAdminElDescriptions',
	inheritAttrs: false,
	props: {
		labelWidth: { type: [Number, String], default: 110 },
		items: { type: Array, required: true }
	},
	setup(props, { attrs, slots }) {
		return () => h(ElDescriptions, { ...attrs, labelWidth: props.labelWidth }, {
			default: () => props.items.map(({ name, value, ...item }) =>
				h(ElDescriptionsItem, { key: name ?? item.label, ...item }, {
					default: (name && slots[name]) || (() => String(value ?? ''))
				})
			)
		});
	}
});
