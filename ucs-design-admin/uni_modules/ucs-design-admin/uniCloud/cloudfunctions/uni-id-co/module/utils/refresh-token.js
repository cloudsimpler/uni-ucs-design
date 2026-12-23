const { checkLoginToken, revoked } = require('ucs-admin-common').loginToken
const { TENANTS, PLATFORM_TENANT_ID } = require('ucs-admin-common').platformTenant
const { ownerOf, readDoc, assertTenantUnexpired } = require('ucs-admin-common').tenantScope

/**
 * 刷新token
 * @tutorial https://uniapp.dcloud.net.cn/uniCloud/uni-id-pages.html#refresh-token
 */
module.exports = async function () {
  const tokenToRefresh = this.getUniversalUniIdToken()
  const payload = await checkLoginToken(this, tokenToRefresh)
  if (payload.ucsAdmin) this.issueAdminScope = true
  const { data } = await uniCloud.database().collection('uni-id-users').doc(payload.uid).get()
  const user = Array.isArray(data) ? data[0] : data
  if (revoked(user, payload)) throw { errCode: 'ACCOUNT_NOT_AVAILABLE', errMsg: '账号不存在' }
  if (!this.issueAdminScope && ownerOf(user) !== PLATFORM_TENANT_ID) {
    const tenant = await readDoc(uniCloud.database(), TENANTS, ownerOf(user))
    assertTenantUnexpired(tenant)
  }
  // Shared by both entries: refresh the authenticated account, retaining app authorization.
  require('../../lib/utils/account-policy').assertAppAuthorization(this, user)
  require('../../lib/utils/login').checkLoginUserRecord(user)
  const refreshTokenRes = await this.uniIdCommon.refreshToken({
    token: tokenToRefresh
  })
  const {
    errCode,
    token,
    tokenExpired
  } = refreshTokenRes
  if (errCode) {
    throw refreshTokenRes
  }
  return {
    errCode: 0,
    newToken: {
      token,
      tokenExpired
    }
  }
}
