<template>
	<AdminDialog v-model="visible" :title="row ? '编辑商品' : '新增商品'" class="admin-form-dialog"
		width="560px" align-center append-to-body :close-on-click-modal="false"
		:show-close="!saving" :close-on-press-escape="!saving" @closed="emit('closed')">
		<el-form ref="formRef" :model="form" :rules="rules" :disabled="saving" label-position="top" @submit.prevent="save">
			<el-form-item label="商品名称" prop="name">
				<el-input v-model="form.name" maxlength="100" show-word-limit placeholder="请输入商品名称" />
			</el-form-item>
			<el-form-item label="商品编码" prop="product_code">
				<el-input :model-value="form.product_code" :disabled="!!row" maxlength="32"
					:placeholder="codePlaceholder" @input="form.product_code = uppercaseCode($event)" />
			</el-form-item>
		</el-form>
		<template #footer>
			<el-button :disabled="saving" @click="visible = false">取消</el-button>
			<el-button type="primary" :loading="saving" @click="save">保存</el-button>
		</template>
	</AdminDialog>
</template>

<script setup>
import AdminDialog from "@/uni_modules/ucs-design-admin/components/ucs-admin-dialog/ucs-admin-dialog.vue";
import { reactive, ref } from 'vue'
import { ElButton, ElForm, ElFormItem, ElInput, ElMessage } from 'element-plus'
import '@/uni_modules/ucs-design-admin/common/styles/dialog.css'
import { codeHint, codePattern, codePlaceholder, uppercaseCode } from '@/uni_modules/ucs-design-admin/common/business-code.js'
import { describeRequestError } from '@/uni_modules/ucs-design-admin/common/session-errors.js'
import { showOperationError } from '@/uni_modules/ucs-design-admin/common/operation-error.js'

const props = defineProps({ row: Object, api: { type: Object, required: true } })
const emit = defineEmits(['saved', 'closed'])
const visible = ref(true), saving = ref(false), formRef = ref()
const form = reactive({ name: props.row?.name || '', product_code: props.row?.product_code || '' })
const rules = {
	name: [{ required: true, whitespace: true, max: 100, message: '请输入 1～100 字的商品名称', trigger: 'blur' }],
	product_code: [
		{ required: true, message: '请输入商品编码', trigger: 'blur' },
		{ pattern: codePattern, message: codeHint, trigger: 'blur' }
	]
}

async function save() {
	if (saving.value || !visible.value) return
	saving.value = true
	try {
		form.name = form.name.trim()
		if (!await formRef.value.validate().catch(() => false)) return
		if (props.row) await props.api.updateProduct({ _id: props.row._id, name: form.name })
		else await props.api.createProduct({ name: form.name, product_code: form.product_code })
		ElMessage.success(props.row ? '修改成功' : '新增成功')
		visible.value = false
		emit('saved')
	} catch (e) {
		showOperationError(describeRequestError(e, '保存失败，请重试').message)
	} finally {
		saving.value = false
	}
}
</script>
