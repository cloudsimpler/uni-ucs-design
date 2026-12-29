import { defineComponent, h } from 'vue';
import { ElTabs, ElTabPane } from 'element-plus';

// ElTabs 按 VNode 顺序收集面板，父子组件需在同一个 VDOM 渲染函数中创建。
export default defineComponent({
	name: 'UcsAdminElTabs',
	inheritAttrs: false,
	props: {
		modelValue: [String, Number],
		items: { type: Array, required: true },
		disabled: Boolean
	},
	emits: ['update:modelValue'],
	setup(props, { attrs, emit, slots }) {
		return () => h(ElTabs, {
			...attrs,
			modelValue: props.modelValue,
			'onUpdate:modelValue': value => emit('update:modelValue', value)
		}, {
			default: () => props.items.map(item => h(ElTabPane, {
				key: item.name,
				...item,
				disabled: props.disabled || item.disabled
			}, slots[item.name]))
		});
	}
});
