const { claimsFor } = require('ucs-admin-common').adminToken
const { resolveTenantScope } = require('ucs-admin-common').tenantScope
const { cleanLoginRoleGrants } = require('./login-role-grants')

function installAdminTokenIssuer(context) {
  const previous = context.uniIdCommon.interceptorMap?.get('customToken')
  context.uniIdCommon.setInterceptor('customToken', async (claims) => {
    const tokenClaims = previous ? await previous(claims) : claims
    if (!context.issueAdminScope) return tokenClaims
    const appId = context.getUniversalClientInfo().appId
    const db = uniCloud.database()
    const user = context.adminLoginUser?._id === claims.uid ? context.adminLoginUser : undefined
    const cleanGrants = user && (async (roles, grants) => {
      try {
        await cleanLoginRoleGrants(db, user, roles, grants)
      } catch (error) {
        console.warn('登录时清理角色旧授权失败', error.errCode || error.code)
      }
    })
    const scope = await resolveTenantScope(db, claims.uid, appId, { user, tenant: user && context.entryTenant, cleanGrants })
    // The Web SDK decodes the outer JWT payload with atob. Keep this claim ASCII-safe.
    const snapshot = Buffer.from(JSON.stringify(claimsFor(scope, appId))).toString('base64url')
    return { ...tokenClaims, ucsAdmin: snapshot }
  })
}

module.exports = { installAdminTokenIssuer }
