const { createUserAdmin } = require('./user-admin')
const { ACCOUNT_TYPE } = require('ucs-admin-common').accountTypes
module.exports = function (params) {
  return createUserAdmin({ db: this.adminDb, uid: this.authInfo.uid,
    appId: this.getUniversalClientInfo().appId, accountType: ACCOUNT_TYPE.SYSTEM }).removeAccount(params)
}
