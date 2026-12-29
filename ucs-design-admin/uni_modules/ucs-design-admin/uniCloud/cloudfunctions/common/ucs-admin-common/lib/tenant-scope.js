const { actorName } = require('./record-metadata')
const { PLATFORM_TENANT_ID, TENANTS, PACKAGES, platformTenant, adminRole, isPlatformAdmin } = require('./platform-tenant')
const { hasManagementIdentity } = require('./account-types')
const { isEffectiveProductPage, isBuiltinPage, readMenuCatalog } = require('./menu-scope')
const { accessContext } = require('./admin-access')

const fail = (errMsg, errCode = 'TENANT_ACCESS_FORBIDDEN') => { throw { errCode, errMsg } }
const first = result => Array.isArray(result.data) ? result.data[0] : result.data
async function readDoc(db, name, id) {
  const row = first(await db.collection(name).doc(id).get())
  return row?.is_deleted === false ? row : null
}
const ownerOf = row => row.tenant_id
const tenantExpiry = tenant => tenant?.type === 'enterprise' && Number.isFinite(tenant.expires_at)
  ? tenant.expires_at : Infinity
function assertTenantUnexpired(tenant) {
  if (tenantExpiry(tenant) <= Date.now()) fail('企业租户使用有效期已到期，请联系平台管理员', 'TENANT_EXPIRED')
}

function tenantWhere(db, tenantId) {
  if (!tenantId) fail('缺少租户归属')
  return { tenant_id: tenantId }
}

async function platformActor(db, uid, appId, user) {
  user ??= await readDoc(db, 'uni-id-users', uid)
  const apps = user?.dcloud_appid
  if (!user || user.is_deleted || !hasManagementIdentity(user) || (user.status || 0) !== 0 ||
    (apps != null && (!Array.isArray(apps) || (!apps.includes('*') && !apps.includes(appId)))))
    fail('当前账号已停用或无权登录此应用')
  const tenantId = ownerOf(user)
  if (!tenantId) fail('账号缺少租户归属')
  const role = user.role || []
  const isAdmin = isPlatformAdmin(tenantId, role)
  const roles = !isAdmin && role.length ? (await db.collection('uni-id-roles')
    .where(db.command.and([tenantWhere(db, tenantId), { is_deleted: false, role_id: db.command.in(role) }])).limit(500).get()).data : []
  const actor = {
    user, uid, tenantId, name: actorName(user), apps, role, isAdmin,
    tenantAdmin: tenantId !== PLATFORM_TENANT_ID && roles.some(row => row.role_id === adminRole.role_id),
    permissions: [...new Set(roles.flatMap(row => row.permission || []))],
    menuIds: [...new Set(roles.flatMap(row => row.menu_ids || []))]
  }
  if (tenantId !== PLATFORM_TENANT_ID) return actor
  const { all } = accessContext({ db })
  const pages = await all('ucsdb-admin-menus', { is_deleted: false, feature_scope: 'builtin', menu_type: 1 })
  const { builtin, inactive } = await pageGrants(db, pages)
  return { ...actor, ...withBuiltin(actor, builtin, inactive) }
}

async function resolveTenantScope(db, uid, appId, { user, tenant, packageGrants } = {}) {
  const actor = await platformActor(db, uid, appId, user)
  if (actor.tenantId === PLATFORM_TENANT_ID) return { ...actor, tenant: platformTenant }
  if (tenant?._id !== actor.tenantId) {
    tenant = await readDoc(db, TENANTS, actor.tenantId)
    packageGrants = undefined
  }
  return enterpriseScope(db, actor, tenant, undefined, packageGrants)
}

function tenantPackageCodes(tenant) {
  return !tenant.is_deleted && Array.isArray(tenant.product_package_codes) ? tenant.product_package_codes : []
}

async function readByIds(db, collection, field, ids) {
  const values = [...new Set(ids)]
  const queries = []
  for (let offset = 0; offset < values.length; offset += 100) {
    queries.push(db.collection(collection).where({ is_deleted: false, [field]: db.command.in(values.slice(offset, offset + 100)) }).limit(100).get())
  }
  return (await Promise.all(queries)).flatMap(result => result.data)
}

function assertEnterprise(tenant) {
  if (tenant?.type !== 'enterprise' || tenant.is_deleted || !tenant.enabled)
    fail('企业租户未启用')
  assertTenantUnexpired(tenant)
}

async function packageSelection(db, tenant) {
  assertEnterprise(tenant)
  const packageCodes = tenantPackageCodes(tenant)
  const products = await readByIds(db, PACKAGES, 'package_code', packageCodes)
  if (products.length !== new Set(packageCodes).size) fail('企业租户的产品包已失效')
  return new Set(products.flatMap(row => row.menu_ids || []))
}

// 同批读取页面操作，内置授权独立于角色和产品包，只写入会话快照。
async function pageGrants(db, pages) {
  const empty = () => ({ menuIds: [], permissions: [] })
  const builtin = empty(), product = empty(), inactive = empty()
  const groups = new Map()
  for (const page of pages) {
    const group = page.enable === false ? inactive : isBuiltinPage(page) ? builtin : product
    group.menuIds.push(page.menu_id)
    groups.set(page.menu_id, group)
  }
  const ids = [...groups.keys()]
  const { all } = accessContext({ db })
  for (let offset = 0; offset < ids.length; offset += 100) {
    const rows = await all('uni-id-permissions', { is_deleted: false, menu_id: db.command.in(ids.slice(offset, offset + 100)) })
    for (const row of rows) groups.get(row.menu_id).permissions.push(row.permission_id)
  }
  return { builtin, product, inactive }
}

function withBuiltin(grants, builtin, inactive) {
  const merge = key => {
    const ids = new Set(grants[key])
    for (const id of inactive?.[key] || []) ids.delete(id)
    for (const id of builtin[key]) ids.add(id)
    return [...ids]
  }
  return { menuIds: merge('menuIds'), permissions: merge('permissions') }
}

async function enterprisePackageGrants(db, tenant) {
  const selected = await packageSelection(db, tenant)
  const menus = await readMenuCatalog(db)
  const { builtin, product } = await pageGrants(db, menus.filter(row =>
    isBuiltinPage(row) ? row.enable !== false : isEffectiveProductPage(row, selected)))
  return { ...product, builtin }
}

async function enterpriseScope(db, actor, tenant, sessionId, grants) {
  if (grants) assertEnterprise(tenant)
  const packageGrants = grants ?? await enterprisePackageGrants(db, tenant)
  const { menuIds, permissions, builtin } = packageGrants
  const allInPackage = Boolean(sessionId || actor.tenantAdmin)
  return {
    ...actor, tenant, tenantId: tenant._id, sessionId, isAdmin: false, packageGrants,
    packageAdministrator: allInPackage,
    ...withBuiltin(allInPackage ? packageGrants : {
      permissions: permissions.filter(id => actor.permissions.includes(id)),
      menuIds: menuIds.filter(id => actor.menuIds.includes(id))
    }, builtin),
    role: sessionId ? [] : actor.role
  }
}

module.exports = { fail, readDoc, ownerOf, tenantWhere, platformActor, tenantPackageCodes, readByIds, packageSelection, enterprisePackageGrants, enterpriseScope, resolveTenantScope, tenantExpiry, assertTenantUnexpired, first }
