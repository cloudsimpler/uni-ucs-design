<template>
	<ucs-admin-layout title="商品管理" mode="table" :pagination="pagination" :loading="busy" @change="changePage">
		<template #header-left>
			<el-form inline @submit.prevent="!busy && search()">
				<el-form-item>
					<el-input v-model="keyword" :prefix-icon="Search" placeholder="商品名称或编码" aria-label="商品名称或编码"
						class="product-search" maxlength="100" clearable :disabled="busy" @clear="search" />
				</el-form-item>
				<el-form-item><el-button type="primary" native-type="submit" :disabled="busy">查询</el-button></el-form-item>
			</el-form>
		</template>
		<template #header-right>
			<el-button v-if="auth.create" type="primary" :disabled="busy" @click="edit()">新增商品</el-button>
			<RecycleTools :object-name="objectName" kind="product" label="商品" :allowed="!!auth.delete" @restored="load">
				<el-button :icon="Refresh" :disabled="busy" aria-label="刷新商品" @click="load" />
			</RecycleTools>
		</template>
		<el-table v-loading="loading" :data="rows" row-key="_id" height="100%" :aria-busy="loading">
			<template #empty>
				<ucs-admin-table-empty :loading="loading" :error="error" description="暂无符合条件的商品" />
			</template>
			<el-table-column type="index" label="序号" width="75" align="center"
				:index="i => (pagination.current - 1) * pagination.size + i + 1" />
			<el-table-column prop="name" label="商品名称" min-width="180" show-overflow-tooltip />
			<el-table-column prop="product_code" label="商品编码" min-width="160" show-overflow-tooltip />
			<el-table-column label="创建时间" width="190" align="center">
				<template #default="{ row }">{{ dayjs(row.create_date).format('YYYY-MM-DD HH:mm:ss') }}</template>
			</el-table-column>
			<el-table-column v-if="auth.update || auth.delete" label="操作" width="160" fixed="right" align="center">
				<template #default="{ row }">
					<el-button v-if="auth.update" type="primary" size="small" plain :disabled="busy" @click="edit(row)">编辑</el-button>
					<el-button v-if="auth.delete" type="danger" size="small" plain :disabled="busy"
						:loading="deleting === row._id" @click="remove(row)">删除</el-button>
				</template>
			</el-table-column>
		</el-table>
	</ucs-admin-layout>
	<ProductEditor v-if="editorOpen" :row="selected" :api="api" @saved="load" @closed="editorOpen = false" />
</template>

<script setup>
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'
import dayjs from 'dayjs'
import { ElButton, ElForm, ElFormItem, ElInput, ElMessage, ElMessageBox, ElTable, ElTableColumn, vLoading } from 'element-plus'
import { Refresh, Search } from '@element-plus/icons-vue'
import 'element-plus/es/components/button/style/css.mjs'
import 'element-plus/es/components/form/style/css.mjs'
import 'element-plus/es/components/form-item/style/css.mjs'
import 'element-plus/es/components/input/style/css.mjs'
import 'element-plus/es/components/loading/style/css.mjs'
import 'element-plus/es/components/message/style/css.mjs'
import 'element-plus/es/components/message-box/style/css.mjs'
import 'element-plus/es/components/table/style/css.mjs'
import { useListPagination } from '@/uni_modules/ucs-design-admin/common/pagination.js'
import { importTenantAdmin, describeRequestError, tableLoadError } from '@/uni_modules/ucs-design-admin/common/session-errors.js'
import { showOperationError } from '@/uni_modules/ucs-design-admin/common/operation-error.js'
import RecycleTools from '@/uni_modules/ucs-design-admin/components/ucs-admin-recycle-bin/RecycleTools.vue'
import ProductEditor from './components/product-editor.vue'

const objectName = 'product-co'
const api = importTenantAdmin(objectName)
const rows = ref([]), auth = ref({}), error = ref(''), loading = ref(true)
const selected = ref(null), editorOpen = ref(false), deleting = ref('')
const busy = computed(() => loading.value || !!deleting.value)
const { keyword, pagination, search, changePage, listParams, syncPage } = useListPagination(load)
let sequence = 0

async function load() {
	const id = ++sequence
	loading.value = true
	error.value = ''
	try {
		const result = await api.listProducts(listParams())
		if (id !== sequence) return
		rows.value = result.data
		auth.value = result.auth
		syncPage(result)
	} catch (e) {
		if (id !== sequence) return
		rows.value = []
		pagination.count = 0
		error.value = tableLoadError(e)
	} finally {
		if (id === sequence) loading.value = false
	}
}

function edit(row = null) {
	if (busy.value || !(row ? auth.value.update : auth.value.create)) return
	selected.value = row
	editorOpen.value = true
}

async function remove(row) {
	if (busy.value || !auth.value.delete) return
	deleting.value = row._id
	try {
		await ElMessageBox.confirm('确定删除商品“' + row.name + '”？删除后可从回收站恢复。', '删除商品', {
			type: 'warning', confirmButtonText: '删除', cancelButtonText: '取消'
		})
		await api.deleteProduct({ _id: row._id })
		ElMessage.success('删除成功')
		await load()
	} catch (e) {
		if (e !== 'cancel' && e !== 'close') showOperationError(describeRequestError(e, '删除失败，请重试').message)
	} finally {
		deleting.value = ''
	}
}

onMounted(load)
onBeforeUnmount(() => { sequence++ })
</script>

<style scoped>
.product-search { width: var(--admin-search-width); max-width: 100%; }
.el-button + .el-button { margin-left: var(--admin-action-gap); }
</style>
