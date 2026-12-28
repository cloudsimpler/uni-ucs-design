const { actorName } = require('./record-metadata')
const { PLATFORM_TENANT_ID, TENANTS, PACKAGES, platformTenant, adminRole, isPlatformAdmin } = require('./platform-tenant')
const { hasManagementIdentity } = require('./account-types')
const { classifyPages, readMenuCatalog } = require('./menu-scope')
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
  return {
    user, uid, tenantId, name: actorName(user), apps, role, isAdmin, roleRows: roles,
    tenantAdmin: tenantId !== PLATFORM_TENANT_ID && roles.some(row => row.role_id === adminRole.role_id),
    permissions: [...new Set(roles.flatMap(row => row.permission || []))],
    menuIds: [...new Set(roles.flatMap(row => row.menu_ids || []))]
  }
}

async function resolveTenantScope(db, uid, appId, { user, tenant, packageGrants, cleanGrants } = {}) {
  const actor = await platformActor(db, uid, appId, user)
  if (actor.tenantId === PLATFORM_TENANT_ID) return { ...actor, tenant: platformTenant }
  if (tenant?._id !== actor.tenantId) {
    tenant = await readDoc(db, TENANTS, actor.tenantId)
    packageGrants = undefined
  }
  if (!tenant || tenant.type !== 'enterprise' || !tenant.enabled || !tenantPackageCodes(tenant).length)
    fail('企业租户未启用或尚未分配产品包')
  assertTenantUnexpired(tenant)
  const grants = packageGrants ?? await enterprisePackageGrants(db, tenant)
  if (cleanGrants) await cleanGrants(actor.roleRows, grants)
  return enterpriseScope(db, actor, tenant, undefined, grants)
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

async function enterprisePackageGrants(db, tenant) {
  const packageCodes = tenantPackageCodes(tenant)
  if (tenant.type !== 'enterprise' || !tenant.enabled || !packageCodes.length)
    fail('企业租户未启用或尚未分配产品包')
  assertTenantUnexpired(tenant)
  const products = await readByIds(db, PACKAGES, 'package_code', packageCodes)
  if (products.length !== new Set(packageCodes).size) fail('企业租户的产品包已失效')
  const menus = await readMenuCatalog(db)
  const { product } = classifyPages(menus)
  const selected = new Set(products.flatMap(row => row.menu_ids || []))
  const menuIds = menus
    .filter(row => selected.has(row.menu_id) && product.has(row.menu_id) && row.enable !== false)
    .map(row => row.menu_id)
  const { all } = accessContext({ db })
  const permissionPages = []
  for (let offset = 0; offset < menuIds.length; offset += 100) {
    permissionPages.push(all('uni-id-permissions', { is_deleted: false, menu_id: db.command.in(menuIds.slice(offset, offset + 100)) }))
  }
  const permissions = (await Promise.all(permissionPages)).flat().map(row => row.permission_id)
  return { menuIds, permissions }
}

async function enterpriseScope(db, actor, tenant, sessionId, grants) {
  const packageGrants = grants ?? await enterprisePackageGrants(db, tenant)
  const { menuIds, permissions } = packageGrants
  const allInPackage = Boolean(sessionId || actor.tenantAdmin)
  return {
    ...actor, tenant, tenantId: tenant._id, sessionId, isAdmin: false, packageGrants,
    packageAdministrator: allInPackage,
    permissions: allInPackage ? permissions : permissions.filter(id => actor.permissions.includes(id)),
    menuIds: allInPackage ? menuIds : menuIds.filter(id => actor.menuIds.includes(id)),
    role: sessionId ? [] : actor.role
  }
}

module.exports = { fail, readDoc, ownerOf, tenantWhere, platformActor, tenantPackageCodes, readByIds, enterprisePackageGrants, enterpriseScope, resolveTenantScope, tenantExpiry, assertTenantUnexpired, first }
