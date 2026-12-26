const { createContext, businessCode, listPage, adminAccess: { fail } } = require('ucs-admin-common')

const TABLE = 'product'
const permissions = {
  read: 'READ_PRODUCT', create: 'CREATE_PRODUCT', update: 'UPDATE_PRODUCT', delete: 'DELETE_PRODUCT'
}

function idOf(id) {
  if (typeof id !== 'string' || !id.trim() || id.length > 100) fail('无效的商品 ID')
  return id.trim()
}

function productName(value) {
  if (typeof value !== 'string' || !value.trim() || value.trim().length > 100) fail('请输入 1～100 字的商品名称')
  return value.trim()
}

module.exports = {
  async _before() {
    this.admin = await createContext(this, { collections: [TABLE], softDelete: [TABLE] })
  },

  async listProducts(params = {}) {
    const admin = this.admin
    admin.checkPermission(permissions.read)
    const result = await listPage(admin.db, TABLE, params, ['name', 'product_code'],
      [['create_date', 'desc'], ['_id', 'asc']],
      { projection: { _id: true, name: true, product_code: true, create_date: true } })
    const auth = Object.fromEntries(Object.entries(permissions).map(([key, id]) => [key, admin.hasPermission(id)]))
    return { errCode: 0, ...result, auth }
  },

  async createProduct(params = {}) {
    const admin = this.admin
    admin.checkPermission(permissions.create)
    // 新增只写入基本字段，租户和审计信息由公共模块设置。
    const name = productName(params.name)
    const product_code = businessCode(params.product_code, '商品编码')
    const { id } = await admin.writeUnique(TABLE, { product_code }, null,
      () => admin.db.collection(TABLE).add({ name, product_code }), '商品编码')
    return { errCode: 0, id }
  },

  async updateProduct(params = {}) {
    const admin = this.admin
    admin.checkPermission(permissions.update)
    const record = admin.db.collection(TABLE).doc(idOf(params._id))
    const { data: [row] } = await record.get()
    if (!row) fail('商品不存在或已删除')
    if (params.product_code !== undefined && businessCode(params.product_code, '商品编码') !== row.product_code)
      fail('商品编码不可修改')
    const result = await record.update({ name: productName(params.name) })
    if (!result.updated) fail('商品未更新，请刷新后重试')
    return { errCode: 0 }
  },

  async deleteProduct({ _id } = {}) {
    this.admin.checkPermission(permissions.delete)
    const result = await this.admin.db.collection(TABLE).doc(idOf(_id)).remove()
    if (!result.updated) fail('商品不存在或已删除')
    return { errCode: 0 }
  },

  async listDeletedRecords(params = {}) {
    this.admin.checkPermission(permissions.delete)
    const result = await this.admin.listDeleted(TABLE, params, { title: 'name', code: 'product_code' })
    return { errCode: 0, ...result, auth: { restore: true } }
  },

  async restoreRecord({ _id } = {}) {
    this.admin.checkPermission(permissions.delete)
    await this.admin.restore(TABLE, idOf(_id))
    return { errCode: 0 }
  }
}
