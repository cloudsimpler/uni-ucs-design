const { claimsFor } = require('ucs-admin-common').adminToken
const { resolveTenantScope } = require('ucs-admin-common').tenantScope

function installAdminTokenIssuer(context) {
  const previous = context.uniIdCommon.interceptorMap?.get('customToken')
  context.uniIdCommon.setInterceptor('customToken', async (claims) => {
    const tokenClaims = previous ? await previous(claims) : claims
    if (!context.issueAdminScope) return tokenClaims
    const appId = context.getUniversalClientInfo().appId
    const db = uniCloud.database()
    const user = context.adminLoginUser?._id === claims.uid ? context.adminLoginUser : undefined
    const scope = await resolveTenantScope(db, claims.uid, appId, { user, tenant: user && context.entryTenant })
    // The Web SDK decodes the outer JWT payload with atob. Keep this claim ASCII-safe.
    const snapshot = Buffer.from(JSON.stringify(claimsFor(scope, appId))).toString('base64url')
    return { ...tokenClaims, ucsAdmin: snapshot }
  })
}

module.exports = { installAdminTokenIssuer }
