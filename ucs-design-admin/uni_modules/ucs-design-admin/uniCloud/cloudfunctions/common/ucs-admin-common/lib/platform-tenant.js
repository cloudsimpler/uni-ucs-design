const PLATFORM_TENANT_ID = '00000'
const TENANTS = 'ucsdb-tenants'
const PACKAGES = 'ucsdb-product-packages'

const adminRole = Object.freeze({ role_id: 'admin', role_name: '系统管理员' })

function isPlatformAdmin(tenantId, roles) {
  return tenantId === PLATFORM_TENANT_ID && Array.isArray(roles) && roles.includes(adminRole.role_id)
}

const platformTenant = {
  _id: PLATFORM_TENANT_ID,
  tenant_no: PLATFORM_TENANT_ID,
  name: '系统平台',
  type: 'platform',
  product_package_codes: [],
  enabled: true
}

module.exports = { PLATFORM_TENANT_ID, TENANTS, PACKAGES, platformTenant, adminRole, isPlatformAdmin }
