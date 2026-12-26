const { adminRole } = require('ucs-admin-common').platformTenant
const comment = '拥有当前租户全部可用权限'

function normalizeRole(row) {
  return row.role_id === adminRole.role_id ? { ...row, ...adminRole, comment, permission: [], menu_ids: [] } : row
}

function roleOption({ role_id, role_name }) {
  return role_id === adminRole.role_id ? adminRole : { role_id, role_name }
}

module.exports = { adminRole, normalizeRole, roleOption }
