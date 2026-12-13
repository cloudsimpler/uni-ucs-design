const { randomBytes } = require('crypto')
const { claimsFor } = require('ucs-admin-common').adminToken
const { forbidden, effectiveScope, signUserDelegation, verifyUserDelegation, recordUserDelegation } = require('ucs-admin-common').userDelegation

async function enterUserManagement({ uid } = {}) {
  if (this.adminScope.userDelegationId) forbidden('请先退出当前的用户代管')
  if (typeof uid !== 'string' || !uid || uid.length > 100) forbidden('请选择有效的系统用户')
  const db = uniCloud.database()
  const target = await effectiveScope(this, db, uid)
  if (!target.role.length) forbidden('该用户尚未分配角色，请先分配角色后再进入代管')
  const { appId } = this.getUniversalClientInfo()
  const session = {
    kind: 'user',
    version: 2,
    _id: randomBytes(24).toString('hex'),
    target_user_id: uid,
    appid: appId,
    tenant_id: target.tenantId,
    parent_session_id: this.adminScope.sessionId || '',
    authorization: claimsFor(target, appId)
  }
  const credential = await signUserDelegation(this, session)
  await recordUserDelegation(this, session, 'enterUserManagement')
  const { _id, name, tenant_no, type } = target.tenant
  return {
    errCode: 0, userDelegationId: session._id, ...credential,
    tenant: { _id, name, tenant_no, type },
    targetUser: { uid, name: target.name, username: target.user.username || '' }
  }
}

async function exitUserManagement({ userDelegationToken } = {}) {
  const { session } = await verifyUserDelegation(this, userDelegationToken)
  await recordUserDelegation(this, session, 'exitUserManagement')
  return { errCode: 0 }
}

module.exports = { enterUserManagement, exitUserManagement }
