<template>
	<el-input
		class="picker-input"
		:class="{ 'has-tags': items.length }"
		readonly
		:disabled="disabled"
		model-value=""
		:placeholder="items.length ? '' : '请选择' + label"
		:aria-label="label"
	>
		<template v-if="items.length" #prefix>
			<div ref="strip" class="picker-tags">
				<el-tag
					v-for="(item, index) in items"
					:key="item.id"
					:title="item.title || item.name"
					type="info"
					disable-transitions
					:class="{ concealed: index >= count }"
					:closable="!disabled && !item.locked"
					@close="emit('remove', item.id)"
				>
					{{ item.name }}
				</el-tag>
				<el-tooltip
					v-if="count < items.length"
					:content="
						items
							.slice(count)
							.map((item) => item.name)
							.join('、')
					"
					placement="top"
				>
					<el-tag type="info" disable-transitions tabindex="0">+{{ items.length - count }}</el-tag>
				</el-tooltip>
			</div>
		</template>
		<template #append>
			<el-link
				underline="never"
				role="button"
				aria-haspopup="dialog"
				:aria-label="'选择' + label"
				:disabled="disabled"
				:tabindex="disabled ? -1 : 0"
				@click="open"
				@keydown.enter.prevent="open"
				@keydown.space.prevent="open"
			>
				选择
			</el-link>
		</template>
	</el-input>
</template>

<script setup>
import { ref, watchPostEffect } from 'vue';
import { ElInput, ElLink, ElTag, ElTooltip } from 'element-plus';
import 'element-plus/es/components/link/style/css.mjs';
import 'element-plus/es/components/tag/style/css.mjs';
import 'element-plus/es/components/tooltip/style/css.mjs';

const props = defineProps({
	label: { type: String, required: true },
	items: { type: Array, required: true },

	disabled: Boolean
});
const emit = defineEmits(['open', 'remove']);
function open() {
	if (!props.disabled) emit('open');
}

const strip = ref(null);
const count = ref(0);
watchPostEffect((cleanup) => {
	const container = strip.value;
	if (!container) return;
	const tags = Array.from(container.children).slice(0, props.items.length);
	function fit() {
		const width = container.clientWidth;
		const gap = parseFloat(getComputedStyle(container).columnGap);
		let used = 0;
		const ends = tags.map((tag, index) => (used += tag.offsetWidth + (index ? gap : 0)));
		// Keep room for the overflow tag only when the full set does not fit.
		const limit = tags.length > 1 && used > width ? width - gap - 48 : width;
		count.value = tags.length === 1 ? 1 : ends.filter((end) => end <= limit).length;
	}
	const observer = new ResizeObserver(fit);
	observer.observe(container);
	tags.forEach((tag) => observer.observe(tag));
	cleanup(() => observer.disconnect());
	fit();
});
</script>

<style scoped>
.picker-input :deep(.el-input-group__append) {
	padding: 0;
}
.picker-input :deep(.el-input-group__append > .el-link) {
	flex: 1;
	align-self: stretch;
	padding-inline: 20px;
}
.has-tags :deep(.el-input__prefix),
.has-tags :deep(.el-input__prefix-inner) {
	width: 100%;
	min-width: 0;
	pointer-events: auto;
}
.has-tags :deep(.el-input__inner) {
	width: 0;
	flex: none;
}
.picker-input .picker-tags {
	display: flex;
	align-items: center;
	gap: 4px;
	width: 100%;
	margin: 0;
	overflow: hidden;
	position: relative;
}
.picker-tags .el-tag {
	flex: none;
	max-width: 100%;
}
.picker-tags :deep(.el-tag__content) {
	overflow: hidden;
	text-overflow: ellipsis;
}
.picker-tags .concealed {
	position: absolute;
	visibility: hidden;
}
</style>
