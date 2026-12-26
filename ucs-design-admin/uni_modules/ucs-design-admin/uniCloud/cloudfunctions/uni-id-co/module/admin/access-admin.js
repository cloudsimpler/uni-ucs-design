const { adminRole, normalizeRole } = require('./admin-role')
const { listMembers } = require('./member-list');
const { listPage } = require('ucs-admin-common');
const { accessContext, fail } = require('ucs-admin-common').adminAccess;
const { PLATFORM_TENANT_ID } = require('ucs-admin-common').platformTenant;
const { readByIds, readDoc } = require('ucs-admin-common').tenantScope;
const catalog = require('./permission-catalog');
const MENU_TYPE = require('./menu-types');
const { isPageScope } = require('ucs-admin-common').menuScope;
const isAssignablePage = menu => menu.menu_type === MENU_TYPE.PAGE &&
	isPageScope(menu.feature_scope) && menu.feature_scope !== 'builtin';
const builtinReads = new Map(catalog.filter(item => item.permission_id.startsWith('READ_')).map(item => [item.menu_id, item.permission_id]));
function pageReads(permissions) {
	const reads = new Map();
	for (const { menu_id, permission_id } of permissions) {
		if (!menu_id || !permission_id.startsWith('READ_')) continue;
		if (builtinReads.has(menu_id) && builtinReads.get(menu_id) !== permission_id) continue;
		if (reads.has(menu_id)) fail('同一页面只能配置一项基础查询权限');
		reads.set(menu_id, permission_id);
	}
	return reads;
}
function checkPageReads(menuIds, selected, permissions) {
	const reads = pageReads(permissions);
	for (const id of menuIds) {
		const read = builtinReads.get(id) || reads.get(id);
		if (read && !selected.has(read)) fail('选择页面或操作时必须同时授予该页面的查询权限');
	}
}
const tables = { permission: 'uni-id-permissions', role: 'uni-id-roles' };
const suffixes = { permission: 'UCSDB_ADMIN_MENUS', role: 'UNI_ID_ROLES' };
const text = (value, label, max, required = false) => {
	if (typeof value !== 'string' || value.length > max || (required && !value.trim())) fail(`${label}格式不正确`);
	return value.trim();
};
const { createFields, updateFields, deleteFields } = require('ucs-admin-common').recordMetadata;

function createAccessAdmin(context) {
	const { db, uid } = context;
	const { all, actor, capabilities, requireRead, requirePermission } = accessContext(context);
	const find = async (table, id) => {
		const row = await readDoc(db, table, text(id, '记录 ID', 100, true));
		if (!row) fail('记录不存在，请刷新列表');
		return row;
	};
	const grantable = (auth, ids) => {
		if (!auth.isAdmin && ids.some((id) => !auth.permissions.includes(id)))
			fail('不能新增超出当前授权范围的操作权限', 'ADMIN_ACCESS_FORBIDDEN');
	};
	const grantableMenus = (auth, ids) => {
		if (!auth.isAdmin && ids.some((id) => !auth.menuIds.includes(id)))
			fail('不能新增超出当前授权范围的页面', 'ADMIN_ACCESS_FORBIDDEN');
	};
	const list = async (kind, params = {}) => {
		if (!params || typeof params !== 'object' || Array.isArray(params)) fail('查询参数不正确');
		const menuId = params.menu_id === undefined ? undefined : text(params.menu_id, '菜单标识', 100, true);
		const auth = await actor();
		requireRead(auth, suffixes[kind]);
		if (kind === 'role') {
			const page = await listPage(db, tables.role, params, ['role_name', 'role_id'], [['role_id', 'asc']]);
			const counts = await db.roleMemberCounts(page.data.map(row => row.role_id));
			return {
				errCode: 0, ...page,
				data: page.data.map(row => ({ ...normalizeRole(row), member_count: counts.get(row.role_id) || 0 })),
				auth: { ...capabilities(auth, suffixes.role), isAdmin: auth.isAdmin,
					isPlatform: auth.tenantId === PLATFORM_TENANT_ID, packageAdministrator: auth.packageAdministrator === true, permission: auth.permissions, menu_ids: auth.menuIds }
			};
		}
		const [rows, menus] = await Promise.all([
			all(tables[kind], menuId === undefined ? {} : { menu_id: menuId }),
			all('ucsdb-admin-menus')
		]);
		return {
			errCode: 0,
			data: rows,
			menus,
			auth: capabilities(auth, suffixes[kind])
		};
	};
	const save = async (kind, params = {}) => {
		const auth = await actor();
		requirePermission(auth, `${params._id ? 'UPDATE' : 'CREATE'}_${suffixes[kind]}`);
		const old = params._id ? await find(tables[kind], params._id) : null;
		if (kind === 'role' && !old && (params.permission !== undefined || params.menu_ids !== undefined))
			fail('请先新增角色，再配置菜单权限');
		const roleDetailsOnly = kind === 'role' && old &&
			params.permission === undefined && params.menu_ids === undefined;
		const key = `${kind}_id`,
			label = kind === 'role' ? '角色' : '权限';
		const id = text(kind === 'role' ? params[key] ?? old?.[key] : params[key], label + '标识', 100, true);
		if (!/^[A-Za-z0-9][A-Za-z0-9_:-]*$/.test(id)) fail('标识仅支持字母、数字、下划线、冒号和短横线');
		if (old && old[key] !== id) fail('标识创建后不可修改');
		if (kind === 'role' && id === adminRole.role_id) fail('系统管理员为内置角色，不可维护');
		const value = {
			[key]: id,
			[`${kind}_name`]: text(
				kind === 'role' ? params.role_name ?? old?.role_name : params[`${kind}_name`],
				label + '名称',
				80,
				true
			),
			comment: text(params.comment ?? (kind === 'role' ? old?.comment : '') ?? '', '描述', 500)
		};
		if (kind === 'permission') {
			value.menu_id = text(params.menu_id ?? '', '所属页面', 100, true);
			const builtin = catalog.find(item => item.permission_id === id);
			if (builtin && builtin.menu_id !== value.menu_id) fail('内置权限不能更换所属页面');
			if (!builtin && id.startsWith('READ_')) {
				if (builtinReads.has(value.menu_id)) fail('该页面已预留内置查询权限');
				const existing = pageReads(await all('uni-id-permissions', { menu_id: value.menu_id }));
				if (existing.has(value.menu_id) && existing.get(value.menu_id) !== id) fail('该页面已有查询权限');
			}
			value.sort = params.sort ?? 0;
			if (!Number.isInteger(value.sort) || value.sort < 0 || value.sort > 999999) fail('排序必须是 0 到 999999 的整数');
			if (value.menu_id) {
				const { data: [menu] } = await db.collection('ucsdb-admin-menus').where({ menu_id: value.menu_id }).limit(1).get();
				if (!menu) fail('所属菜单不存在');
				if (menu.menu_type !== MENU_TYPE.PAGE) fail('操作权限只能归属页面，不能归属目录');
			}
		} else if (!roleDetailsOnly) {
			const oldPermissions = new Set(old?.permission || []);
			const oldMenus = new Set(old?.menu_ids || []);
			const selected = params.permission !== undefined ? params.permission : [...oldPermissions];
			if (
				!Array.isArray(selected) ||
				selected.length > 5000 ||
				selected.some((id) => typeof id !== 'string' || !id || id.length > 100)
			)
				fail('角色权限格式不正确');
			value.permission = [...new Set(selected)];
			const menuIds = params.menu_ids !== undefined ? params.menu_ids : [...oldMenus];
			if (!Array.isArray(menuIds) || menuIds.length > 5000 || menuIds.some(id => typeof id !== 'string' || !id || id.length > 100))
				fail('角色菜单格式不正确');
			value.menu_ids = [...new Set(menuIds)];
			if (params.permission !== undefined || params.menu_ids !== undefined) {
				const fullScope = auth.isAdmin || auth.packageAdministrator;
				grantable(auth, fullScope ? value.permission : value.permission.filter(id => !oldPermissions.has(id)));
				grantableMenus(auth, fullScope ? value.menu_ids : value.menu_ids.filter(id => !oldMenus.has(id)));
				const [menus, permissions] = await Promise.all([
					readByIds(db, 'ucsdb-admin-menus', 'menu_id', [...value.menu_ids, ...oldMenus]),
					all('uni-id-permissions')
				]);
				const pages = new Set(menus.filter(isAssignablePage).map(menu => menu.menu_id));
				const available = new Set(permissions.map(row => row.permission_id));
				if (value.permission.some(id => !available.has(id) && !oldPermissions.has(id))) fail('所选权限已被删除，请刷新后重新选择');
				if (value.menu_ids.some(id => !pages.has(id) && !oldMenus.has(id))) fail('所选页面不存在或不可分配，请刷新后重新选择');
				const nextPermissions = new Set(value.permission.filter(id => available.has(id)));
				const nextMenus = new Set(value.menu_ids.filter(id => pages.has(id)));
				grantableMenus(auth, permissions.filter(item => nextPermissions.has(item.permission_id) &&
					!oldPermissions.has(item.permission_id) && item.menu_id).map(item => item.menu_id));
				if (!fullScope) {
					for (const id of oldPermissions) if (available.has(id) && !auth.permissions.includes(id)) nextPermissions.add(id);
					for (const id of oldMenus) if (pages.has(id) && !auth.menuIds.includes(id)) nextMenus.add(id);
				}
				if (permissions.some(item => nextPermissions.has(item.permission_id) && item.menu_id && !nextMenus.has(item.menu_id) &&
					(fullScope || !oldPermissions.has(item.permission_id) || (oldMenus.has(item.menu_id) && pages.has(item.menu_id)))))
					fail('操作权限必须同时选择所属页面');
				checkPageReads([...nextMenus].filter(id => fullScope || auth.menuIds.includes(id)), nextPermissions, permissions);
				value.permission = [...nextPermissions];
				value.menu_ids = [...nextMenus];
			}
		}
		let resultId = old?._id;
		if (old) await db.collection(tables[kind]).doc(old._id).update({ ...value, ...updateFields(auth) });
		else resultId = (await db.collection(tables[kind]).add({ ...value, ...createFields(auth) })).id;
		const authorizationChanged = kind === 'role' && Boolean(old) && !roleDetailsOnly && ['permission', 'menu_ids'].some(key =>
			JSON.stringify([...(old[key] || [])].sort()) !== JSON.stringify([...(value[key] || [])].sort()));
		let requireLogin = false;
		if (
			authorizationChanged
		) {
			// Expire existing tokens so both uni-id and JQL pick up revoked permissions.
			await db.collection('uni-id-users').where({ role: db.command.in([id]) }).update({ token: [] });
			requireLogin = auth.role.includes(id);
		}
		return {
			errCode: 0,
			id: resultId,
			requireLogin,
			sessionsInvalidated: authorizationChanged
		};
	};
	const remove = async (kind, params = {}) => {
		const auth = await actor();
		requirePermission(auth, `DELETE_${suffixes[kind]}`);
		const old = await find(tables[kind], params._id);
		if (kind === 'role') {
			if (old.role_id === adminRole.role_id) fail('系统管理员为内置角色，不可删除');
			if ((await db.collection('uni-id-users').where({ role: db.command.in([old.role_id]) }).limit(1).get()).data.length)
				fail('角色已分配给用户，请先解除绑定');
		} else {
			if (db.authorizationInUse ? await db.authorizationInUse('permission', old.permission_id)
				: (await db.collection('uni-id-roles').where({ permission: db.command.in([old.permission_id]) }).limit(1).get()).data.length)
				fail('权限仍被角色引用，请先解除引用');
		}
		await db.collection(tables[kind]).doc(old._id).update(deleteFields(auth));
		return { errCode: 0 };
	};
	return {
		async getRoleAuthorization() {
			const auth = await actor();
			requireRead(auth, suffixes.role);
			const [menus, permissions] = await Promise.all([all('ucsdb-admin-menus'), all('uni-id-permissions')]);
			const reads = pageReads(permissions);
			const enterprise = auth.tenant?.type === 'enterprise';
			const unavailablePages = new Set(menus
				.filter(row => row.menu_type === MENU_TYPE.PAGE && !isAssignablePage(row))
				.map(row => row.menu_id));
			const visible = new Set(auth.menuIds);
			const byId = new Map(menus.map(row => [row.menu_id, row]));
			if (enterprise) for (const id of auth.menuIds) {
				let parent = byId.get(id)?.parent_id;
				while (parent && !visible.has(parent)) {
					visible.add(parent);
					parent = byId.get(parent)?.parent_id;
				}
			}
			return {
				errCode: 0,
				menus: menus.filter(row => !unavailablePages.has(row.menu_id) && (!enterprise || visible.has(row.menu_id)))
					.map(row => ({ ...row, readPermission: reads.get(row.menu_id) })),
				permissions: permissions.filter(row => !unavailablePages.has(row.menu_id) &&
					(!enterprise || auth.permissions.includes(row.permission_id))),
				auth: { ...capabilities(auth, suffixes.role), isAdmin: auth.isAdmin,
					isPlatform: auth.tenantId === PLATFORM_TENANT_ID, packageAdministrator: auth.packageAdministrator === true, permission: auth.permissions, menu_ids: auth.menuIds }
			};
		},
		listPermissions: (params) => list('permission', params),
		listRoles: params => list('role', params),
		async listRoleMembers(params = {}) {
			const auth = await actor();
			requireRead(auth, suffixes.role);
			const roleId = text(params?.role_id, '角色标识', 100, true);
			const [role] = await readByIds(db, tables.role, 'role_id', [roleId]);
			if (!role) fail('角色不存在或已删除');
			return listMembers(db, params, { role: db.command.in([roleId]) });
		},
		savePermission: (params) => save('permission', params),
		saveRole: (params) => save('role', params),
		deletePermission: (params) => remove('permission', params),
		deleteRole: (params) => remove('role', params)
	};
}
module.exports = { createAccessAdmin, checkPageReads };
