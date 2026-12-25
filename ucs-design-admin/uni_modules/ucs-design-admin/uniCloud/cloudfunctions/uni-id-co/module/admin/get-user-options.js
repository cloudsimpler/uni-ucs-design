const { createUserAdmin } = require('./user-admin')
const { managementType } = require('ucs-admin-common').accountTypes
module.exports = function (params) {
  return createUserAdmin({ db: this.adminDb, uid: this.authInfo.uid, appId: this.getUniversalClientInfo().appId, accountType: managementType(this) }).options(params)
}
