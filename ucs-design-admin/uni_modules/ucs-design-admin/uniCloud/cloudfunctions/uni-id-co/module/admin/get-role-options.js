const { createUserAdmin } = require('./user-admin')
module.exports = function (params) {
  return createUserAdmin({ db: this.adminDb, uid: this.authInfo.uid, appId: this.getUniversalClientInfo().appId }).roleOptions(params)
}
