const { createAccessAdmin } = require('./access-admin');
module.exports = Object.fromEntries(
	[
		'listPermissions',
		'listRoles',
		'listRoleMembers',
		'getRoleAuthorization',
		'savePermission',
		'saveRole',
		'deletePermission',
		'deleteRole'
	].map((name) => [
		name,
		function (params) {
			return createAccessAdmin({
				db: this.adminDb,
				uid: this.authInfo.uid,
				appId: this.getUniversalClientInfo().appId
			})[name](params);
		}
	])
);
