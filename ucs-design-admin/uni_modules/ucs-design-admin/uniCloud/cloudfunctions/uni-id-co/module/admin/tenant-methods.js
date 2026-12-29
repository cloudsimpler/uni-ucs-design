const { mergeGrants } = require('./merge-grants')
const { adminRole, normalizeRole } = require('./admin-role')
const { businessCode } = require('ucs-admin-common')
const { tenantBrand, readPlatformTenant } = require('./tenant-entry')
const { randomBytes } = require('crypto')
const { createFields, updateFields, deleteFields } = require('ucs-admin-common').recordMetadata
const { PLATFORM_TENANT_ID, TENANTS, PACKAGES } = require('ucs-admin-common').platformTenant
const { fail, readDoc, readByIds, tenantPackageCodes, enterpriseScope } = require('ucs-admin-common').tenantScope
const { signDelegation, verifyDelegation } = require('ucs-admin-common').adminToken
const { tenantRights, packageRights } = require('./tenant-catalog')
const { classifyPages, authorizationMenus, isGrantPage } = require('ucs-admin-common').menuScope

const allow = (actor, right) => actor.isAdmin || actor.permissions.includes(right)
const required = (actor, right) => { if (!allow(actor, right)) fail('没有此项平台操作权限') }
const { guardUniqueWrites } = require('./unique-write')
const invalid = message => fail(message, 'TENANT_INVALID')
function parseExpiry(date) {
  if (date === null) return null
  if (typeof date !== 'string' || !/^[1-9]\d{3}-\d{2}-\d{2}$/.test(date)) invalid('到期日期格式不正确')
  const midnight = Date.parse(`${date}T00:00:00Z`)
  if (!Number.isFinite(midnight) || new Date(midnight).toISOString().slice(0, 10) !== date)
    invalid('到期日期无效')
  // The selected day remains usable until the next midnight in UTC+08:00.
  return midnight + 16 * 60 * 60 * 1000
}
function parseEnterpriseInfo(input) {
  const info = {}
  for (const key of ['contact_name', 'contact_phone', 'business_license', 'credit_code']) {
    if (input[key] === undefined) continue
    if (typeof input[key] !== 'string') invalid('企业资料格式不正确')
    info[key] = input[key].trim()
  }
  if (info.contact_name?.length > 40) invalid('联系人最多输入 40 字')
  const phone = info.contact_phone
  if (phone && (phone.length > 32 || !/^\+?[\d() -]+(?:转\d+)?$/.test(phone) ||
    !/^\d{6,20}$/.test(phone.replace(/\D/g, '')))) invalid('请输入有效的联系电话')
  if (info.credit_code) {
    if (!/^[0-9A-HJ-NPQRTUWXY]{18}$/i.test(info.credit_code)) invalid('请输入有效的 18 位统一社会信用代码')
    info.credit_code = info.credit_code.toUpperCase()
  }
  const file = info.business_license
  if (file && (file.length > 2048 || !/^(https|cloud):\/\/[^\s<>]+\/tenant-licenses\/[\w-]+\.(jpg|png|webp)$/i.test(file)))
    invalid('请上传有效的营业执照图片')
  return info
}

function parseBrand({ system_name, system_logo, theme_color }) {
  const brand = {}
  if (system_name !== undefined) {
    if (typeof system_name !== 'string' || system_name.trim().length > 50) invalid('系统名称最多输入 50 字')
    brand.system_name = system_name.trim()
  }
  if (system_logo !== undefined) {
    if (typeof system_logo !== 'string' || system_logo.length > 2048 ||
      (system_logo && !/^(https:\/\/|cloud:\/\/)[^\s<>]+$/i.test(system_logo))) invalid('请上传有效的系统 Logo')
    brand.system_logo = system_logo
  }
  if (theme_color !== undefined) {
    if (typeof theme_color !== 'string' || (theme_color !== '' && !/^#[0-9a-f]{6}$/i.test(theme_color)))
      invalid('主题色必须是六位十六进制颜色值')
    brand.theme_color = theme_color.toUpperCase()
  }
  return brand
}
const capabilities = (actor, rights) => Object.fromEntries(Object.entries(rights).map(([key, value]) => [key, allow(actor, value)]))
const literal = value => new RegExp(value.trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i')

async function platform(context) {
  await context.middleware.auth()
  const loginScope = require('./management-scope').platformActor(context)
  const source = uniCloud.database()
  const db = guardUniqueWrites(require('ucs-admin-common').softDelete.activeDatabase(source), source, loginScope)
  return { db, actor: loginScope }
}

async function list(db, table, where = {}) {
  const rows = []
  for (let offset = 0; offset < 5000; offset += 100) {
    const page = (await db.collection(table).where(where).orderBy('_id', 'asc').skip(offset).limit(100).get()).data
    rows.push(...page)
    if (page.length < 100) return rows
  }
  invalid('数据超过 5000 条，请联系平台管理员')
}

async function searchTenants(db, { keyword = '', tenant_no = '', name = '', current = 1, size = 20 }) {
  if (typeof tenant_no !== 'string' || !/^\d{0,5}$/.test(tenant_no.trim()))
    invalid('租户号只能输入最多五位数字')
  if (typeof name !== 'string' || name.trim().length > 80) invalid('租户名称最多输入 80 字')
  if (typeof keyword !== 'string' || keyword.trim().length > 80) invalid('搜索关键词最多输入 80 字')
  let where = {}
  if (tenant_no.trim()) where.tenant_no = new RegExp(tenant_no.trim())
  if (name.trim()) where.name = literal(name)
  if (keyword.trim()) {
    const match = literal(keyword)
    const byKeyword = db.command.or([{ tenant_no: match }, { name: match }, { contact_name: match }, { contact_phone: match }])
    where = Object.keys(where).length ? db.command.and([where, byKeyword]) : byKeyword
  }

  return searchPage(db, TENANTS, where, 'tenant_no', { current, size })
}

async function searchPage(db, table, where, order, { current = 1, size = 20 }, fields) {
  if (!Number.isSafeInteger(current) || current < 1 || !Number.isInteger(size) || size < 1 || size > 100)
    invalid('分页参数不正确')
  const query = () => db.collection(table).where(where)
  const { total } = await query().count()
  current = Math.min(current, Math.max(1, Math.ceil(total / size)))
  let page = query().orderBy(order, 'asc').orderBy('_id', 'asc').skip((current - 1) * size).limit(size)
  if (fields) page = page.field(fields)
  const { data } = await page.get()
  return { data, pagination: { current, size, count: total } }
}

function searchPackages(db, params, fields) {
  if (!params || typeof params !== 'object' || Array.isArray(params)) invalid('产品包查询参数不正确')
  const { keyword = '' } = params
  if (typeof keyword !== 'string' || keyword.trim().length > 80) invalid('搜索关键词最多输入 80 字')
  const id = keyword.trim()
  const where = id ? db.command.or([{ package_code: id.toUpperCase() }, { _id: id }, { name: literal(id) }]) : {}
  return searchPage(db, PACKAGES, where, 'name', params, fields)
}

async function changeTenantPackages(db, actor, tenantId, additions, change) {
  return withPackageTransaction(db, additions, async transaction => {
    const ref = transaction.collection(TENANTS).doc(tenantId)
    const { data } = await ref.get()
    if (!data || data.is_deleted !== false || data.type !== 'enterprise') invalid('企业租户不存在')
    const product_package_codes = change(tenantPackageCodes(data))
    await ref.update({ product_package_codes, ...updateFields(actor) })
    return { errCode: 0, product_package_codes }
  })
}

// Assignment and deletion both write the package document to serialize changes to its references.
function withPackageTransaction(db, references, operation) {
  return withTransaction(db, async transaction => {
    const packages = transaction.collection(PACKAGES)
    const locked = []
    for (const { _id, package_code } of references.sort((a, b) => a._id.localeCompare(b._id))) {
      const ref = packages.doc(_id)
      const { data } = await ref.get()
      if (!data || data.is_deleted !== false || !data.package_code || (package_code !== undefined && data.package_code !== package_code))
        invalid('产品包不存在或已变更，请刷新后重试')
      locked.push(data.package_code)
      const { updated } = await ref.update({ assignment_revision: db.command.inc(1) })
      if (!updated) invalid('产品包不存在或已删除，请刷新后重试')
    }
    return operation(transaction, locked)
  })
}

async function withTransaction(db, operation) {
  const transaction = await db.startTransaction()
  try {
    const result = await operation(transaction)
    await transaction.commit()
    return result
  } catch (error) {
    await transaction.rollback().catch(() => {})
    throw error
  }
}

function nameOf(value) {
  if (typeof value !== 'string' || !value.trim() || value.trim().length > 80) invalid('请输入不超过 80 字的名称')
  return value.trim()
}

async function otherEnterprise(db, id, currentTenantId) {
  if (typeof id !== 'string' || !id || id.length > 100) invalid('租户 ID 无效')
  if (id === currentTenantId) fail('当前租户不可操作', 'TENANT_CURRENT_FORBIDDEN')
  const tenant = await readDoc(db, TENANTS, id)
  if (!tenant || tenant.type !== 'enterprise') invalid('企业租户不存在')
  return tenant
}

async function updateTenant(context, { _id, expires_on, name, ...branding }, allowPlatform = false) {
  const { db, actor } = await platform(context)
  required(actor, tenantRights.update)
  const details = name === undefined ? {} : { name: nameOf(name) }
  if (allowPlatform && _id === PLATFORM_TENANT_ID) {
    if (expires_on !== undefined) fail('系统平台不可设置到期日期', 'TENANT_CURRENT_FORBIDDEN')
    const brand = parseBrand(branding)
    const { updated } = await db.collection(TENANTS).doc(_id).update({ ...details, ...brand, ...updateFields(actor) })
    if (!updated && !(await readDoc(db, TENANTS, _id))) invalid('系统平台记录不存在')
    return { errCode: 0, ...details, ...brand }
  }
  const tenant = await otherEnterprise(db, _id, context.adminScope.tenantId)
  Object.assign(details, parseEnterpriseInfo(branding))
  const expiresAt = parseExpiry(expires_on)
  const brand = parseBrand(branding)
  await db.collection(TENANTS).doc(tenant._id).update({
    expires_at: expiresAt === null ? db.command.remove() : expiresAt, ...details, ...brand, ...updateFields(actor)
  })
  return { errCode: 0, expires_at: expiresAt, ...details, ...brand }
}

module.exports = {
  async listTenants(params = {}) {
    const { db, actor } = await platform(this)
    const auth = capabilities(actor, tenantRights)
    if (!auth.read) fail('没有租户管理权限')
    if (!params || typeof params !== 'object' || Array.isArray(params)) invalid('租户查询参数不正确')
    const paged = ['keyword', 'tenant_no', 'name', 'current', 'size'].some(key => Object.hasOwn(params, key))
    const tenants = paged ? searchTenants(db, params)
      : list(db, TENANTS).then(data => ({ data: data.sort((a, b) => a.tenant_no.localeCompare(b.tenant_no)) }))
    const [result, platformRecord] = await Promise.all([tenants, readPlatformTenant(db)])
    if (!auth.update) {
      for (const row of result.data) {
        delete row.business_license
        delete row.credit_code
      }
    }
    return { errCode: 0, auth, ...result, platform_brand: tenantBrand(platformRecord), currentTenantId: this.adminScope.tenantId }
  },
  async deleteTenant({ _id } = {}) {
    const { db, actor } = await platform(this)
    required(actor, tenantRights.delete)
    const tenant = await otherEnterprise(db, _id, this.adminScope.tenantId)
    if (tenant.type !== 'enterprise') invalid('系统平台不能删除')
    const result = await db.collection(TENANTS).doc(tenant._id).update(deleteFields(actor))
    if (!result.updated) invalid('租户已删除')
    return { errCode: 0 }
  },
  async createTenant({ tenant_no, name, expires_on = null, ...branding } = {}) {
    const { db, actor } = await platform(this)
    required(actor, tenantRights.create)
    if (typeof tenant_no !== 'string' || !/^\d{5}$/.test(tenant_no) || tenant_no === PLATFORM_TENANT_ID)
      invalid('请输入除 00000 之外的五位数字租户号')
    const expiresAt = parseExpiry(expires_on)
    const brand = parseBrand(branding)
    const info = parseEnterpriseInfo(branding)
    const tenant = {
      tenant_no, name: nameOf(name), type: 'enterprise', enabled: true, product_package_codes: [],
      ...(expiresAt === null ? {} : { expires_at: expiresAt }), ...brand, ...info, ...createFields(actor), is_deleted: false
    }
    return db.writeUnique(TENANTS, tenant, null, () => withTransaction(db, async transaction => {
      const { id } = await transaction.collection(TENANTS).add(tenant)
      await transaction.collection('uni-id-roles').add({
        ...normalizeRole(adminRole), tenant_id: id, ...createFields(actor), is_deleted: false
      })
      return { errCode: 0, id }
    }))
  },
  async listTenantPackages({ _id } = {}) {
    const { db, actor } = await platform(this)
    required(actor, tenantRights.read)
    const tenant = await otherEnterprise(db, _id, this.adminScope.tenantId)
    const codes = tenantPackageCodes(tenant)
    const rows = await readByIds(db, PACKAGES, 'package_code', codes)
    const byCode = new Map(rows.map(({ package_code, name, remark }) => [package_code, { package_code, name, remark }]))
    return { errCode: 0, data: codes.map(package_code => byCode.get(package_code) || { package_code, name: '已失效' }) }
  },
  async addTenantPackages({ _id, product_package_codes } = {}) {
    const { db, actor } = await platform(this)
    required(actor, tenantRights.update)
    const tenant = await otherEnterprise(db, _id, this.adminScope.tenantId)
    if (!Array.isArray(product_package_codes) || !product_package_codes.length) invalid('请选择有效的产品包')
    const codes = [...new Set(product_package_codes.map(code => businessCode(code, '产品包编码', invalid)))]
    const rows = await readByIds(db, PACKAGES, 'package_code', codes)
    if (rows.length !== codes.length) invalid('产品包不存在或已删除，请刷新后重试')
    return changeTenantPackages(db, actor, tenant._id, rows, current => [...new Set([...current, ...codes])])
  },
  async removeTenantPackage({ _id, product_package_code } = {}) {
    const { db, actor } = await platform(this)
    required(actor, tenantRights.update)
    const tenant = await otherEnterprise(db, _id, this.adminScope.tenantId)
    const code = businessCode(product_package_code, '产品包编码', invalid)
    return changeTenantPackages(db, actor, tenant._id, [], current => current.filter(item => item !== code))
  },
  async setTenantStatus({ _id, enabled } = {}) {
    const { db, actor } = await platform(this)
    required(actor, tenantRights.update)
    const tenant = await otherEnterprise(db, _id, this.adminScope.tenantId)
    if (typeof enabled !== 'boolean') invalid('租户状态无效')
    await db.collection(TENANTS).doc(tenant._id).update({
      enabled, ...updateFields(actor)
    })
    return { errCode: 0 }
  },
  async setTenantExpiry({ _id, expires_on } = {}) {
    return updateTenant(this, { _id, expires_on })
  },
  async updateTenant(params = {}) {
    return updateTenant(this, params, true)
  },
  async listProductPackages(params = {}) {
    const { db, actor } = await platform(this)
    const auth = capabilities(actor, packageRights)
    if (!auth.read) fail('没有租户产品操作权限')
    return { errCode: 0, auth, ...await searchPackages(db, params) }
  },
  async getProductPackageOptions({ _id, keyword = '', current = 1, size = 20 } = {}) {
    const { db, actor } = await platform(this)
    required(actor, tenantRights.update)
    await otherEnterprise(db, _id, this.adminScope.tenantId)
    const page = await searchPackages(db, { keyword, current, size }, { package_code: true, name: true, remark: true })
    return { errCode: 0, ...page }
  },
  async getProductPackageAuthorization() {
    const { db, actor } = await platform(this)
    required(actor, packageRights.read)
    const menuRows = await list(db, 'ucsdb-admin-menus')
    const { product } = classifyPages(menuRows)
    return { errCode: 0, menus: authorizationMenus(menuRows, product) }
  },
  async saveProductPackage({ _id, package_code, name, remark, menu_ids } = {}) {
    const { db, actor } = await platform(this)
    required(actor, _id ? packageRights.update : packageRights.create)
    if (remark !== undefined && (typeof remark !== 'string' || remark.trim().length > 500)) invalid('备注最多输入 500 字')
    const value = _id ? {} : { menu_ids: [] }
    if (!_id || name !== undefined) value.name = nameOf(name)
    if (remark !== undefined) value.remark = remark.trim()
    const packages = db.collection(PACKAGES)
    const current = _id && typeof _id === 'string' ? await readDoc(db, PACKAGES, _id) : null
    if (_id && !current) invalid('产品包不存在')
    if (menu_ids !== undefined) {
      if (!_id) invalid('请先新增产品包，再配置菜单')
      if (!Array.isArray(menu_ids) || menu_ids.length > 500 ||
        menu_ids.some(id => typeof id !== 'string' || !id || id.length > 100)) invalid('菜单格式无效')
      const menuRows = await list(db, 'ucsdb-admin-menus')
      const { product: pages } = classifyPages(menuRows)
      const existing = new Set(menuRows.filter(isGrantPage).map(row => row.menu_id))
      value.menu_ids = [...mergeGrants(new Set(current.menu_ids || []), menu_ids, pages, existing,
        () => invalid('产品包只允许选择产品功能页面'))]
      if (value.menu_ids.length > 500) invalid('产品包菜单不能超过500项')
    }
    if (_id) {
      if (package_code !== undefined && businessCode(package_code, '产品包编码', invalid) !== current.package_code) invalid('产品包编码不可修改')
      if (!Object.keys(value).length) invalid('请提供要更新的字段')
      await packages.doc(_id).update({ ...value, ...updateFields(actor) })
      return { errCode: 0, id: _id }
    }
    value.package_code = businessCode(package_code, '产品包编码', invalid)
    const { id } = await packages.add({ ...value, ...createFields(actor) })
    return { errCode: 0, id }
  },
  async deleteProductPackage({ _id } = {}) {
    const { db, actor } = await platform(this)
    required(actor, packageRights.delete)
    if (typeof _id !== 'string' || !_id || _id.length > 100) invalid('产品包 ID 不正确')
    await withPackageTransaction(db, [{ _id }], async (transaction, codes) => {
      const { data } = await db.collection(TENANTS)
        .where({ product_package_codes: db.command.in(codes) }).field({ _id: true }).limit(1).get()
      if (data.length) fail('该产品包已分配给租户，请先解除分配', 'PRODUCT_PACKAGE_IN_USE')
      await transaction.collection(PACKAGES).doc(_id).update(deleteFields(actor))
    })
    return { errCode: 0 }
  },
  async enterTenantManagement({ _id } = {}) {
    const { db, actor } = await platform(this)
    required(actor, tenantRights.enter)
    const tenant = await otherEnterprise(db, _id, this.adminScope.tenantId)
    const sessionId = randomBytes(24).toString('hex')
    const scope = await enterpriseScope(db, actor, tenant, sessionId)
    const credential = await signDelegation(this, scope)
    return { errCode: 0, sessionId, ...credential, tenant: { _id: tenant._id, tenant_no: tenant.tenant_no, name: tenant.name } }
  },
  async exitTenantManagement({ delegationToken } = {}) {
    await platform(this)
    await verifyDelegation(this, delegationToken)
    return { errCode: 0 }
  },
  async getTenantContext() {
    const scope = this.adminScope
    const { _id, name, tenant_no, type } = scope.tenant
    const db = require('ucs-admin-common').softDelete.activeDatabase(uniCloud.database())
    const platformRecord = await readPlatformTenant(db)
    const current = type === 'enterprise' ? await readDoc(db, TENANTS, _id) : platformRecord
    const brand = tenantBrand(current, tenantBrand(platformRecord))
    return { errCode: 0, tenant: { _id, name: current?.name || name, tenant_no, type, ...brand }, delegated: Boolean(scope.sessionId) }
  }
}
