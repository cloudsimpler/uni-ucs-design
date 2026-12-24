<template>
	<div class="image-upload-field">
		<div class="image-upload-card" :style="cardStyle" :class="{ 'has-image': modelValue, 'is-disabled': uploadDisabled }"
			:aria-busy="uploading">
			<el-image v-if="modelValue && previewUrl" :src="previewUrl" :alt="label" :fit="fit" class="preview-image">
				<template #placeholder><span class="preview-state">加载中</span></template>
				<template #error><span class="preview-state">预览不可用</span></template>
			</el-image>
			<span v-else-if="modelValue" class="preview-state">{{ previewUrl === undefined ? '加载中' : '预览不可用' }}</span>
			<div class="image-controls">
				<button v-if="modelValue && previewUrl && !uploading" type="button" class="image-action"
					:aria-label="'预览' + label" title="预览图片" @click="viewerVisible = true">
					<el-icon aria-hidden="true"><ZoomIn /></el-icon>
				</button>
				<el-upload v-show="!modelValue || !uploadDisabled" ref="uploadRef" class="image-picker"
					:accept="acceptedImageTypes.join(',')" :limit="1" :show-file-list="false" :disabled="uploadDisabled"
					:before-upload="beforeUpload" :http-request="upload" :on-success="clearFiles" :on-error="uploadFailed">
					<span v-if="modelValue" class="image-action" title="更换图片">
						<span class="visually-hidden">更换{{ label }}</span>
						<el-icon aria-hidden="true"><Edit /></el-icon>
					</span>
					<span v-else class="picker-label">
						<el-icon aria-hidden="true"><Plus /></el-icon>
						<span>上传{{ label }}</span>
					</span>
				</el-upload>
				<button v-if="modelValue && !uploadDisabled" type="button" class="image-action remove-image"
					:aria-label="'删除' + label" title="删除图片" @click="remove">
					<el-icon aria-hidden="true"><Delete /></el-icon>
				</button>
			</div>
			<div v-if="uploading" class="upload-progress" role="status">
				<el-icon class="is-loading" aria-hidden="true"><Loading /></el-icon>
				<span class="visually-hidden">上传中</span>
			</div>
		</div>
		<el-image-viewer v-if="viewerVisible && previewUrl" :url-list="[previewUrl]" teleported @close="viewerVisible = false" />
		<span class="image-upload-hint">支持 JPG、PNG、WebP{{ maxSizeMb == null ? '。' : `，最大 ${maxSizeMb} MB。` }}</span>
	</div>
</template>

<script setup>
import { describeRequestError } from '../../common/session-errors.js';
import { computed, nextTick, onBeforeUnmount, ref, shallowRef, watch } from 'vue';
import { ElIcon, ElImage, ElImageViewer, ElUpload } from 'element-plus';
import { Delete, Edit, Loading, Plus, ZoomIn } from '@element-plus/icons-vue';
import 'element-plus/es/components/icon/style/css.mjs';
import 'element-plus/es/components/image/style/css.mjs';
import 'element-plus/es/components/upload/style/css.mjs';
import { uploadAvatarImage } from '../../common/avatar.js';
import { resolveFileUrls } from '../../common/storage.js';

const props = defineProps({
	modelValue: { type: String, default: '' },
	label: { type: String, default: '图片' },
	directory: { type: String, required: true },
	width: { type: [Number, String], default: 112 },
	aspectRatio: { type: [Number, String], default: 1 },
	maxSizeMb: { type: Number, default: 2 },
	fit: { type: String, default: 'contain' },
	initialPreview: { type: String, default: '' },
	disabled: Boolean
});
const emit = defineEmits(['update:modelValue', 'uploading-change', 'error']);
const acceptedImageTypes = ['image/jpeg', 'image/png', 'image/webp'];
const viewerVisible = ref(false);
const cardStyle = computed(() => ({
	width: /^\d+(\.\d+)?$/.test(props.width) ? props.width + 'px' : props.width,
	aspectRatio: String(props.aspectRatio)
}));
const uploadRef = ref();
const preview = shallowRef(props.modelValue && props.initialPreview
	? { file: props.modelValue, url: props.initialPreview }
	: null);
const previewUrl = computed(() => preview.value?.file === props.modelValue ? preview.value?.url : undefined);
const uploading = ref(false);
const uploadDisabled = computed(() => props.disabled || uploading.value);
let modelRevision = 0;
let disposed = false;

watch(() => props.modelValue, async (file, _previous, onCleanup) => {
	viewerVisible.value = false;
	modelRevision++;
	if (file === preview.value?.file) return;
	preview.value = null;
	if (!file) return;
	let active = true;
	onCleanup(() => { active = false; });
	const urls = await resolveFileUrls([file], uniCloud);
	if (active) preview.value = { file, url: urls.get(file) || '' };
}, { immediate: true, flush: 'sync' });

function beforeUpload(file) {
	if (uploadDisabled.value) return false;
	emit('error', '');
	if (!acceptedImageTypes.includes(file.type) || !file.size) {
		emit('error', '请选择有效的 JPG、PNG 或 WebP 图片');
		return false;
	}
	if (props.maxSizeMb == null || file.size <= props.maxSizeMb * 1024 * 1024) return true;
	emit('error', `${props.label}不能超过 ${props.maxSizeMb} MB`);
	return false;
}

async function upload({ file, onProgress }) {
	const filePath = URL.createObjectURL(file);
	const revision = modelRevision;
	uploading.value = true;
	emit('uploading-change', true);
	try {
		const result = await uploadAvatarImage({ path: filePath, type: file.type, size: file.size }, {
			storage: uniCloud,
			checkImage: src => uni.getImageInfo({ src }),
			onProgress: percent => onProgress({ percent }),
			directory: props.directory
		});
		if (!disposed && modelRevision === revision) {
			preview.value = { file: result.avatar, url: result.avatarPreview };
			emit('update:modelValue', result.avatar);
		}
	} catch (error) {
		if (!disposed && modelRevision === revision) throw error;
	} finally {
		URL.revokeObjectURL(filePath);
		uploading.value = false;
		if (!disposed) emit('uploading-change', false);
	}
}

function clearFiles() {
	uploadRef.value?.clearFiles();
}

function uploadFailed(error) {
	clearFiles();
	if (!disposed) emit('error', describeRequestError(error, '图片上传失败，请重试').message);
}

async function remove() {
	if (uploadDisabled.value || !props.modelValue) return;
	emit('error', '');
	emit('update:modelValue', '');
	await nextTick();
	uploadRef.value?.$el?.querySelector('[role="button"]')?.focus();
}

onBeforeUnmount(() => {
	disposed = true;
	if (uploading.value) emit('uploading-change', false);
});
</script>

<style scoped>
.image-upload-field {
	display: flex;
	width: 100%;
	flex-direction: column;
	align-items: flex-start;
	gap: 8px;
}
.image-upload-card {
	position: relative;
	max-width: 100%;
	box-sizing: border-box;
	overflow: hidden;
	border: 1px dashed var(--el-border-color);
	border-radius: 8px;
	background: var(--el-fill-color-lighter);
}
.image-upload-card.has-image {
	border-style: solid;
	background: var(--el-bg-color);
}
.image-upload-card:not(.is-disabled):hover,
.image-upload-card:not(.is-disabled):has(:focus-visible) {
	border-color: var(--el-color-primary);
}
.preview-image {
	display: block;
	width: 100%;
	height: 100%;
}
.preview-state {
	display: grid;
	height: 100%;
	place-items: center;
	color: var(--el-text-color-secondary);
	font-size: 12px;
}
.image-controls {
	position: absolute;
	inset: 0;
	display: flex;
	align-items: center;
	justify-content: center;
}
.image-picker :deep(.el-upload) {
	display: flex;
	color: var(--el-text-color-secondary);
}
.image-upload-card:not(.has-image) .image-picker,
.image-upload-card:not(.has-image) :deep(.el-upload) {
	width: 100%;
	height: 100%;
}
.image-upload-card:not(.has-image) :deep(.el-upload:not(.is-disabled):hover) {
	color: var(--el-color-primary);
}
.picker-label {
	display: flex;
	flex-direction: column;
	align-items: center;
	gap: 7px;
	font-size: 12px;
	line-height: 1.2;
}
.picker-label .el-icon {
	font-size: 22px;
}
.has-image .image-controls {
	gap: 2px;
	background: rgb(0 0 0 / 50%);
	opacity: 0;
	pointer-events: none;
	transition: opacity 200ms ease;
}
.has-image:hover .image-controls,
.has-image:has(:focus-visible) .image-controls {
	opacity: 1;
	pointer-events: auto;
}
@media (hover: none) {
	.has-image .image-controls {
		opacity: 1;
		pointer-events: auto;
	}
}
@media (prefers-reduced-motion: reduce) {
	.has-image .image-controls { transition: none; }
}
.image-action {
	display: grid;
	place-items: center;
	width: 28px;
	height: 28px;
	margin: 0;
	padding: 0;
	border: 0;
	border-radius: 50%;
	background: transparent;
	color: #fff;
	font-size: 18px;
	line-height: 1;
	cursor: pointer;
}
.image-action::after { border: 0; }
.image-action:hover { background: rgb(255 255 255 / 20%); }
.remove-image:hover { background: var(--el-color-danger); }
.image-action:focus-visible,
.image-picker :deep(.el-upload:focus-visible) {
	outline: 2px solid var(--el-color-primary);
	outline-offset: -2px;
}
.has-image :deep(.el-upload:focus-visible),
.has-image .image-action:focus-visible {
	border-radius: 50%;
	outline-color: #fff;
}
.upload-progress {
	position: absolute;
	inset: 0;
	display: grid;
	place-items: center;
	background: rgb(0 0 0 / 32%);
	color: #fff;
	font-size: 22px;
}
.visually-hidden {
	position: absolute;
	width: 1px;
	height: 1px;
	overflow: hidden;
	clip-path: inset(50%);
	white-space: nowrap;
}
.image-upload-hint {
	color: var(--el-text-color-secondary);
	font-size: 12px;
	line-height: 1.5;
}
</style>
