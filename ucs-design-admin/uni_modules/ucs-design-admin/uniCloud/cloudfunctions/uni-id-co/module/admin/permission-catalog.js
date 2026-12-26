const { DICTIONARY, MENU_MANAGEMENT, permissions: tenantPermissions } = require('./tenant-catalog');
const { USER_DELEGATION_PERMISSION } = require('ucs-admin-common').userDelegation;
const groups = [
	['system_departments', 'UCSDB_DEPARTMENT', '部门', ['READ', 'CREATE', 'UPDATE', 'DELETE']],
	[DICTIONARY, 'UCSDB_DICT', '系统字典', ['READ', 'CREATE', 'UPDATE', 'DELETE']],
	['system_assets', 'UCSDB_ASSETS', '素材', ['READ', 'CREATE', 'UPDATE', 'DELETE']],
	['system_customers', 'UNI_ID_CUSTOMERS', '社区用户', ['READ', 'UPDATE', 'DELETE']],
	['system_apps', 'UCSDB_APP_LIST', '应用', ['READ', 'CREATE', 'UPDATE', 'DELETE']],
	['system_users', 'UNI_ID_USERS', '系统用户', ['READ', 'CREATE', 'UPDATE', 'DELETE']],
	['system_roles', 'UNI_ID_ROLES', '角色', ['READ', 'CREATE', 'UPDATE', 'DELETE']],
	[MENU_MANAGEMENT, 'UCSDB_ADMIN_MENUS', '菜单', ['READ', 'CREATE', 'UPDATE', 'DELETE']]
];
const names = { READ: '查看', CREATE: '新增', UPDATE: '编辑', DELETE: '删除' };
module.exports = [
	...tenantPermissions,
	...groups.flatMap(([menu_id, suffix, name, actions]) =>
		actions.map((action, index) => ({
			menu_id,
			permission_id: `${action}_${suffix}`,
			permission_name: names[action] + name,
			sort: index + 1
		}))
	),
	{ menu_id: 'system_users', permission_id: USER_DELEGATION_PERMISSION, permission_name: '用户代管', sort: 5 },
];
