const { authenticateAdmin } = require('./admin-token')
const { resolveUserDelegation } = require('./user-delegation')

const { TENANTS, PLATFORM_TENANT_ID } = require('./platform-tenant')
const { readDoc, fail } = require('./tenant-scope')

async function checkTenant(scope) {
  if (scope.tenantId !== PLATFORM_TENANT_ID && !await readDoc(uniCloud.database(), TENANTS, scope.tenantId))
    fail('企业租户不存在或已删除', 'TENANT_SESSION_INVALID')
}

async function authenticateRequest(context, credential, renew = true) {
  const user = credential && typeof credential === 'object' && !Array.isArray(credential)
  await authenticateAdmin(context, user ? credential.tenantDelegationToken : credential, renew)
  await checkTenant(context.adminScope)
  if (!user) return
  const { session, scope, renewal } = await resolveUserDelegation(context, credential.userDelegationToken)
  if (renewal) context.response.newUserDelegation = renewal
  if (scope.tenantId !== context.adminScope.tenantId) await checkTenant(scope)
  context.adminScope = { ...scope, loginUid: context.loginAdminScope.uid }
  context.entryTenantId = scope.tenantId
  context.authInfo = { ...context.authInfo, uid: scope.uid, role: [], permission: scope.permissions }
  return session
}

module.exports = { authenticateRequest }
