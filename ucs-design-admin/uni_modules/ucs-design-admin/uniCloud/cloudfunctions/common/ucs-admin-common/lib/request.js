const { authenticateAdmin } = require('./admin-token')
const { resolveUserDelegation } = require('./user-delegation')

async function authenticateRequest(context, credential, renew = true) {
  const user = credential && typeof credential === 'object' && !Array.isArray(credential)
  await authenticateAdmin(context, user ? credential.tenantDelegationToken : credential, renew)
  if (!user) return
  const { session, scope, renewal } = await resolveUserDelegation(context, credential.userDelegationToken)
  if (renewal) context.response.newUserDelegation = renewal
  context.adminScope = scope
  context.entryTenantId = scope.tenantId
  context.authInfo = { ...context.authInfo, uid: scope.uid, role: [], permission: scope.permissions }
  return session
}

module.exports = { authenticateRequest }
