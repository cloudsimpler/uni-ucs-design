const { TENANTS, PACKAGES, PLATFORM_TENANT_ID, platformTenant } = require('ucs-admin-common').platformTenant
const { fail, first, readDoc, readByIds, tenantPackageCodes, tenantExpiry, assertTenantUnexpired } = require('ucs-admin-common').tenantScope

async function findEntryTenant(db, tenantNo) {
  if (typeof tenantNo !== 'string' || !/^\d{5}$/.test(tenantNo)) fail('请输入租户号', 'TENANT_INVALID')
  if (tenantNo === PLATFORM_TENANT_ID) return platformTenant
  const tenant = first(await db.collection(TENANTS).where({ tenant_no: tenantNo, is_deleted: false }).limit(1).get())
  if (tenant?.type === 'enterprise') return tenant
}

function tenantBrand(tenant, defaults = {}) {
  return {
    system_name: tenant?.system_name || defaults.system_name || '',
    system_logo: tenant?.system_logo || defaults.system_logo || '',
    theme_color: tenant?.theme_color || defaults.theme_color || ''
  }
}

async function readPlatformTenant(db) {
  return (await readDoc(db, TENANTS, PLATFORM_TENANT_ID)) || platformTenant
}

async function resolveEntryTenantInfo(db, tenantNo = PLATFORM_TENANT_ID) {
  const tenant = await findEntryTenant(db, tenantNo)
  if (tenant?.type === 'platform') return tenant
  await assertTenantCanEnter(db, tenant)
  return tenant
}

async function assertTenantCanEnter(db, tenant) {
  if (!tenant || tenant.type !== 'enterprise') fail('租户不存在', 'TENANT_NOT_FOUND')
  if (!tenant.enabled) fail('当前租户已停用，请联系平台管理员', 'TENANT_DISABLED')
  assertTenantUnexpired(tenant)
  const codes = [...new Set(tenantPackageCodes(tenant))]
  if (!codes.length || (await readByIds(db, PACKAGES, 'package_code', codes)).length !== codes.length) {
    fail('当前租户的产品包不可用，请联系平台管理员', 'TENANT_PACKAGE_UNAVAILABLE')
  }
}

async function getLoginTenantInfo(db, tenantNo = PLATFORM_TENANT_ID) {
  const tenant = await findEntryTenant(db, tenantNo)
  if (!tenant) fail('租户不存在', 'TENANT_NOT_FOUND')
  const { tenant_no, name } = tenant
  const platform = await readPlatformTenant(db)
  const platformBrand = tenantBrand(platform)
  if (tenant.type === 'platform') return { tenant_no, name: platform.name, login_status: 'available', ...platformBrand }
  let login_status = 'available'
  if (!tenant.enabled) login_status = 'disabled'
  else if (tenantExpiry(tenant) <= Date.now()) login_status = 'expired'
  else {
    try {
      await assertTenantCanEnter(db, tenant)
    } catch (error) {
      if (error.errCode !== 'TENANT_PACKAGE_UNAVAILABLE' && error.errCode !== 'TENANT_EXPIRED') throw error
      login_status = error.errCode === 'TENANT_EXPIRED' ? 'expired' : 'unavailable'
    }
  }
  return { tenant_no, name, login_status, ...tenantBrand(tenant, platformBrand) }
}

async function resolveEntryTenant(db, tenantNo) {
  return (await resolveEntryTenantInfo(db, tenantNo))._id
}

module.exports = { getLoginTenantInfo, resolveEntryTenantInfo, resolveEntryTenant, tenantBrand, readPlatformTenant }
