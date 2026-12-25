const AuthConfig = require('./lib/config')
const { authenticateRequest } = require('./lib/request')
const { accessContext } = require('./lib/admin-access')
const { recordUserDelegation } = require('./lib/user-delegation')
const { PLATFORM_TENANT_ID } = require('./lib/platform-tenant')
const { fail, assertTenantUnexpired } = require('./lib/tenant-scope')
const { businessData, isDuplicate } = require('./lib/business-data')

// Only uni-id-co issues and renews credentials. Business objects consume signed snapshots.
async function createContext(object, { collections = [], softDelete = [] } = {}) {
  const clientInfo = object.getClientInfo()
  const token = object.getUniIdToken()
  if (!token || !clientInfo?.appId || !clientInfo.uniPlatform)
    fail('请先登录', 'uni-id-check-token-failed')

  const context = {
    getUniversalClientInfo: () => clientInfo,
    getUniversalUniIdToken: () => token,
    uniIdCommon: require('uni-id-common').createInstance({ clientInfo })
  }
  context.config = new AuthConfig({ context }).getPlatformConfig()
  context.config.tokenExpiresThreshold = 0
  const session = await authenticateRequest(context, object.getParams()[1], false)
  const scope = context.adminScope
  assertTenantUnexpired(scope.tenant)
  if (session) await recordUserDelegation(context, session, object.getMethodName())

  const { uid, name } = context.loginAdminScope
  const actor = { uid, name }
  const isPlatform = scope.tenantId === PLATFORM_TENANT_ID
  const db = uniCloud.database()
  const { can, requirePermission } = accessContext({ db, uid: scope.uid, appId: clientInfo.appId })
  return {
    uid: scope.uid, tenantId: scope.tenantId, tenantNo: scope.tenant.tenant_no,
    roles: scope.role, permissions: scope.permissions, isAdmin: scope.isAdmin,
    isPlatform, isDelegated: Boolean(session || scope.sessionId), actor,
    hasPermission: id => can(scope, id),
    checkPermission: id => requirePermission(scope, id),
    checkPlatform() {
      if (!isPlatform) fail('此功能由平台维护')
    },
    ...businessData(db, scope, actor, collections, softDelete)
  }
}

module.exports = {
  createContext,
  businessCode: require('./lib/business-code'),
  listPage: require('./lib/list-page'),
  isDuplicate,
  AuthConfig,
  accountTypes: require('./lib/account-types'),
  adminAccess: require('./lib/admin-access'),
  adminToken: require('./lib/admin-token'),
  softDelete: require('./lib/soft-delete'),
  database: require('./lib/database'),
  loginToken: require('./lib/login-token'),
  menuScope: require('./lib/menu-scope'),
  platformTenant: require('./lib/platform-tenant'),
  recordMetadata: require('./lib/record-metadata'),
  request: require('./lib/request'),
  tenantRights: require('./lib/tenant-rights'),
  tenantScope: require('./lib/tenant-scope'),
  userDelegation: require('./lib/user-delegation')
}
