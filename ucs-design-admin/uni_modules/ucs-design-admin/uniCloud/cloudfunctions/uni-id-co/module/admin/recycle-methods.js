const { createUserAdmin } = require('./user-admin')
const { ACCOUNT_TYPE } = require('ucs-admin-common').accountTypes

function methods(accountType) {
  const admin = context => createUserAdmin({
    db: context.adminDb, uid: context.authInfo.uid, appId: context.getUniversalClientInfo().appId, accountType
  })
  const type = accountType === ACCOUNT_TYPE.SYSTEM ? 'User' : 'Customer'
  return {
    ['delete' + type](params) { return admin(this).removeAccount(params) },
    ['restore' + type](params) { return admin(this).restoreAccount(params) },
    ['listDeleted' + type + 's'](params) { return admin(this).list(params, true) }
  }
}

module.exports = { ...methods(ACCOUNT_TYPE.SYSTEM), ...methods(ACCOUNT_TYPE.COMMUNITY) }
