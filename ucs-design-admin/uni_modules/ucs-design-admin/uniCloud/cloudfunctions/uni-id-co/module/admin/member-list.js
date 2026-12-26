const { adminRole } = require('./admin-role')
const { listPage, tenantScope: { readByIds } } = require('ucs-admin-common')
const { memberFilter } = require('./admin-database')
const maskMobile = mobile => mobile ? (/^\d{11}$/.test(mobile) ? mobile.slice(0, 3) + '****' + mobile.slice(-4) : '****') : '';

// 调用方先校验页面查询权限和所属记录，只传入服务端构造的筛选条件。
async function listMembers(db, params, filter, departments) {
  const result = await listPage(db, 'uni-id-users', params, ['username', 'nickname', 'mobile'], [['_id', 'asc']], {
   where: { ...memberFilter(db), ...filter },
   projection: { _id: true, username: true, nickname: true, mobile: true, avatar: true, gender: true, role: true, department_id: true, status: true }
  });
  return { errCode: 0, ...result, data: await presentMembers(db, result.data, departments) };
}

async function presentMembers(db, data, departments) {
  if (!departments) {
   const ids = data.map(user => user.department_id).filter(Boolean);
   const rows = await readByIds(db, 'ucsdb-department', '_id', ids);
   departments = new Map(rows.map(row => [row._id, row]));
  }
  const roleIds = [...new Set(data.flatMap(user => user.role || []))].filter(id => id !== adminRole.role_id);
  const names = new Map([[adminRole.role_id, adminRole.role_name]]);
  for (let i = 0; i < roleIds.length; i += 100) {
   const { data } = await db.collection('uni-id-roles').where({ role_id: db.command.in(roleIds.slice(i, i + 100)), is_deleted: false })
    .field({ role_id: true, role_name: true }).limit(100).get();
   for (const role of data) names.set(role.role_id, role.role_name || role.role_id);
  }
  return data.map(({ department_id, mobile, role, ...user }) => ({
   role_names: [...new Set(role || [])].map(id => names.get(id) || id),
   ...user, department_id: department_id || '', department_name: departments.get(department_id)?.name || '',
   department_code: departments.get(department_id)?.department_code || '',
   mobile: maskMobile(mobile)
  }));
}

module.exports = { listMembers, maskMobile, presentMembers }
