const { actorName } = require('./record-metadata');
const { PLATFORM_TENANT_ID } = require('./platform-tenant');
const fail = (errMsg, errCode = 'ADMIN_ACCESS_INVALID') => {
	throw { errCode, errMsg };
};
const { hasManagementIdentity } = require('./account-types');
function accessContext({ db, uid, appId }) {
	const all = async (table, where = {}, collection = db.collection(table)) => {
		const rows = [];
		for (let skip = 0; skip < 5000; skip += 100) {
			const { data } = await collection.where(where).orderBy('_id', 'asc').skip(skip).limit(100).get();
			rows.push(...data);
			if (data.length < 100) return rows;
		}
		fail('数据超过 5000 条，请联系管理员整理');
	};
	const actor = async (errorPrefix = 'ADMIN_ACCESS') => {
		if (db.tenantActor) return db.tenantActor;
		if (!uid) fail('请先登录', errorPrefix + '_UNAUTHORIZED');
		const { data } = await db.collection('uni-id-users').doc(uid).get();
		const user = Array.isArray(data) ? data[0] : data;
		const apps = user?.dcloud_appid;
		if (
			!user || !user.tenant_id || user.is_deleted || !hasManagementIdentity(user) ||
			(user.status || 0) !== 0 ||
			(apps != null && (!Array.isArray(apps) || (!apps.includes('*') && !apps.includes(appId))))
		)
			fail('当前账号已停用或无权登录此应用', errorPrefix + '_FORBIDDEN');
		const tenantId = user.tenant_id;
		const isAdmin = tenantId === PLATFORM_TENANT_ID && Array.isArray(user.role) && user.role.includes('admin');
		const roles = !isAdmin && user.role?.length ? await all('uni-id-roles', { is_deleted: false, tenant_id: tenantId, role_id: db.command.in(user.role) }) : [];
		const permissions = [...new Set(roles.flatMap((role) => role.permission || []))];
		const menuIds = [...new Set(roles.flatMap((role) => role.menu_ids || []))];
		return { uid, tenantId, name: actorName(user), isAdmin, permissions, menuIds, apps, role: user.role || [] };
	};
	const can = (auth, id) => auth.isAdmin || auth.permissions.includes(id);
	const requirePermission = (auth, id) => {
		if (!can(auth, id)) fail('没有此项操作权限', 'ADMIN_ACCESS_FORBIDDEN');
	};
	const capabilities = (auth, suffix) =>
		Object.fromEntries(
			['read', 'create', 'update', 'delete'].map((key) => [key, can(auth, `${key.toUpperCase()}_${suffix}`)])
		);
	const requireRead = (auth, suffix) => {
		if (!Object.values(capabilities(auth, suffix)).some(Boolean)) fail('没有查询权限', 'ADMIN_ACCESS_FORBIDDEN');
	};
	return { all, actor, can, requirePermission, capabilities, requireRead };
}
module.exports = { accessContext, fail };
