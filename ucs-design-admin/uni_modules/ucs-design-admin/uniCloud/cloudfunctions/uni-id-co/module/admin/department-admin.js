const { listMembers, maskMobile } = require('./member-list')
const { excludeRoot } = require('./admin-database')
const { businessCode } = require('ucs-admin-common')
const { accessContext, fail } = require('ucs-admin-common').adminAccess;
const { hasManagementIdentity } = require('ucs-admin-common').accountTypes;
const { createFields, updateFields, deleteFields } = require('ucs-admin-common').recordMetadata;
const TABLE = 'ucsdb-department', SUFFIX = 'UCSDB_DEPARTMENT';
const one = result => Array.isArray(result.data) ? result.data[0] : result.data;
function effectiveEnabled(rows, id) {
 const byId = new Map(rows.map(row => [row._id, row])), seen = new Set();
 while (id) {
  const row = byId.get(id);
  if (!row || seen.has(id) || row.enabled === false) return false;
  seen.add(id); id = row.parent_id;
 }
 return true;
}
function createDepartmentAdmin({ db, uid, appId }) {
 const ctx = accessContext({ db, uid, appId });
 const authorize = async action => { const auth = await ctx.actor(); action === 'read' ? ctx.requireRead(auth, SUFFIX) : ctx.requirePermission(auth, `${action.toUpperCase()}_${SUFFIX}`); return auth; };
 const text = (value, max = 100) => { if (typeof value !== 'string' || value.length > max) fail('字段格式或长度不正确'); return value.trim(); };
 return {
  async list() {
   const auth = await authorize('read');
   const rows = await ctx.all(TABLE);
   const direct = await db.departmentMemberCounts(rows.map(row => row._id));
   const parents = new Map(rows.map(row => [row._id, row.parent_id]));
   const totals = new Map();
   for (const [id, count] of direct) {
    const seen = new Set();
    for (let current = id; parents.has(current) && !seen.has(current); current = parents.get(current)) {
     seen.add(current);
     totals.set(current, (totals.get(current) || 0) + count);
    }
   }
   const ids = [...new Set(rows.map(row => row.manager_uid).filter(Boolean))];
   const managers = ids.length ? await ctx.all('uni-id-users', { _id: db.command.in(ids), ...excludeRoot(db) }) : [];
   const managerNames = new Map(managers.map(user => [user._id, user.nickname || user.username || '']));
   return { errCode: 0, auth: ctx.capabilities(auth, SUFFIX), data: rows.map(row => ({
    ...row,
    direct_member_count: direct.get(row._id) || 0,
    member_count: totals.get(row._id) || 0,
    enabled: row.enabled !== false,
    effective_enabled: effectiveEnabled(rows, row._id),
    manager_uid: managerNames.has(row.manager_uid) ? row.manager_uid : '',
    manager_name: managerNames.get(row.manager_uid) || ''
   })) };
  },
  async members(params = {}) {
   const auth = await authorize('read');
   const { department_id: id, include_children = true } = params || {};
   if (typeof id !== 'string' || !id || typeof include_children !== 'boolean') fail('部门参数不正确');
   const rows = await ctx.all(TABLE);
   const departments = new Map(rows.map(row => [row._id, row]));
   if (!departments.has(id)) fail('部门不存在或已删除');
   const ids = new Set([id]);
   if (include_children) {
    const children = new Map();
    for (const row of rows) {
     if (!children.has(row.parent_id)) children.set(row.parent_id, []);
     children.get(row.parent_id).push(row._id);
    }
    for (const parent of ids) for (const child of children.get(parent) || []) ids.add(child);
   }
   return listMembers(db, params, { department_id: db.command.in([...ids]) }, departments);
  },
  async managers({ keyword = '', current = 1, size = 20 } = {}) {
   const auth = await authorize('read');
   if (!ctx.can(auth, 'CREATE_' + SUFFIX) && !ctx.can(auth, 'UPDATE_' + SUFFIX)) fail('没有编辑部门权限');
   keyword = text(keyword, 80);
   if (!Number.isInteger(current) || current < 1 || current > 100000 || ![20,40,60,80,100].includes(size)) fail('分页参数不正确');
   const regex = new RegExp(keyword.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i');
   const filters = [
    db.command.or([{ status: 0 }, { status: db.command.exists(false) }]),
    { account_type: 0, is_deleted: false, ...excludeRoot(db) }
   ];
   if (keyword) filters.push(db.command.or([{ nickname: regex }, { username: new RegExp(regex.source) }, { mobile: regex }]));
   const query = () => db.collection('uni-id-users').where(db.command.and(filters));
   const { total } = await query().count();
   current = Math.min(current, Math.max(1, Math.ceil(total / size)));
   const { data } = await query().field({ _id: true, nickname: true, username: true, mobile: true, department_id: true }).orderBy('_id', 'asc').skip((current - 1) * size).limit(size).get();
   const departmentIds = [...new Set(data.map(user => user.department_id).filter(Boolean))];
   const departments = departmentIds.length ? await ctx.all(TABLE, { _id: db.command.in(departmentIds) }) : [];
   const departmentNames = new Map(departments.map(department => [department._id, department.name]));
   return { errCode: 0, data: data.map(({ department_id, mobile, ...user }) => ({ ...user, mobile: maskMobile(mobile), department_name: departmentNames.get(department_id) || '' })), total, current };
  },
  async save(params = {}) {
   const auth = await authorize(params._id ? 'update' : 'create');
   const rows = await ctx.all(TABLE), old = params._id ? rows.find(row => row._id === params._id) : null;
   if (params._id && !old) fail('部门不存在，请刷新');
   const name = text(params.name, 50), parent_id = text(params.parent_id || ''), department_code = businessCode(params.department_code, '部门编码'), manager_uid = text(params.manager_uid || '');
   if (!name) fail('请输入部门名称');
   if (old && department_code !== old.department_code) fail('部门编码创建后不可修改');
   if (typeof params.enabled !== 'boolean' || !Number.isInteger(params.sort) || params.sort < 0 || params.sort > 999999) fail('状态或排序不正确');
   const description = text(params.description || '', 300);
   let id = parent_id, level = 1; const visited = new Set(old ? [old._id] : []);
   while (id) {
    if (visited.has(id)) fail('上级部门不能是自身或下级部门');
    visited.add(id); const parent = rows.find(row => row._id === id);
    if (!parent) fail('上级部门不存在');
    if ((!old || parent_id !== (old.parent_id || '')) && parent.enabled === false) fail('不能移入已停用的部门');
    id = parent.parent_id; level++;
   }
   if (rows.some(row => row._id !== old?._id && row.department_code !== department_code && (row.parent_id || '') === parent_id && row.name === name)) fail('同级部门名称已存在');

   if (manager_uid) {
    const user = one(await db.collection('uni-id-users').doc(manager_uid).get());
    if (!user || user.is_root || user.is_deleted || !hasManagementIdentity(user) || (user.status || 0) !== 0) fail('负责人必须是正常状态的系统用户');
   }
   const data = { name, parent_id, department_code, manager_uid, level, sort: params.sort, enabled: params.enabled, description };
   if (old) {
    const metadata = updateFields(auth);
    await db.collection(TABLE).doc(old._id).update({ ...data, ...metadata });
    // Recalculate descendant levels after reparenting; relations remain based on parent_id.
    const updateChildren = async (parent, depth, seen = new Set()) => {
     if (seen.has(parent)) return; seen.add(parent);
     for (const child of rows.filter(row => row.parent_id === parent)) { await db.collection(TABLE).doc(child._id).update({ level: depth + 1, ...metadata }); await updateChildren(child._id, depth + 1, seen); }
    };
    await updateChildren(old._id, level);
   } else await db.collection(TABLE).add({ ...data, ...createFields(auth) });
   return { errCode: 0 };
  },
  async remove({ _id } = {}) {
   const auth = await authorize('delete'); _id = text(_id);
   if (!one(await db.collection(TABLE).doc(_id).get())) fail('部门不存在');
   if (one(await db.collection(TABLE).where({ parent_id: _id }).limit(1).get())) fail('此部门有下级部门，请先迁移或删除下级');
   if (one(await db.collection('uni-id-users').where({ department_id: _id }).limit(1).get())) fail('此部门有关联用户，请先调整人员归属');
   await db.collection(TABLE).doc(_id).update(deleteFields(auth)); return { errCode: 0 };
  }
 };
}
module.exports = { createDepartmentAdmin, effectiveEnabled };
