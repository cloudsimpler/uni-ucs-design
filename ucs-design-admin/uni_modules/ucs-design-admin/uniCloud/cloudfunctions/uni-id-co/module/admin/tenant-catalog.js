const DIRECTORY = 'platform'
const TENANT_MENU = 'platform_tenants'
const PACKAGE_MENU = 'platform_product_packages'
const MENU_MANAGEMENT = 'platform_menus'
const DICTIONARY = 'platform_dictionaries'

const { tenantRights } = require('ucs-admin-common').tenantRights
const packageRights = {
  read: 'READ_UCSDB_PRODUCT_PACKAGES',
  create: 'CREATE_UCSDB_PRODUCT_PACKAGES',
  update: 'UPDATE_UCSDB_PRODUCT_PACKAGES',
  delete: 'DELETE_UCSDB_PRODUCT_PACKAGES'
}
const permissions = [
  [TENANT_MENU, tenantRights.read, '查看租户'],
  [TENANT_MENU, tenantRights.create, '开通租户'],
  [TENANT_MENU, tenantRights.update, '编辑租户'],
  [TENANT_MENU, tenantRights.enter, '进入代管'],
  [PACKAGE_MENU, packageRights.read, '查看产品包'],
  [PACKAGE_MENU, packageRights.create, '新增产品包'],
  [PACKAGE_MENU, packageRights.update, '编辑产品包'],
  [PACKAGE_MENU, packageRights.delete, '删除产品包'],
  [TENANT_MENU, tenantRights.delete, '删除租户']
].map(([menu_id, permission_id, permission_name], index) => ({ menu_id, permission_id, permission_name, sort: index + 1 }))

module.exports = { DIRECTORY, TENANT_MENU, MENU_MANAGEMENT, DICTIONARY, permissions, tenantRights, packageRights }
