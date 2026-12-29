import { defineComponent, h } from 'vue';
import { ElTag } from 'element-plus';

function tag(text, type = 'info') {
	return h(ElTag, { type, disableTransitions: true }, () => text);
}

export default defineComponent({
	name: 'VersionStatus',
	props: { row: Object, field: String },
	setup(props) {
		return () => {
			const { row, field } = props;
			if (field === 'status') return row.stable_publish ? tag('已发布', 'success') : tag('未发布');
			if (field === 'mandatory') return row.is_mandatory ? tag('开启', 'warning') : tag('关闭');
			if (row.type !== 'wgt') return tag('不适用');
			return row.is_silently ? tag('开启', 'success') : tag('关闭');
		};
	}
});
