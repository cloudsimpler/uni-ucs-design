const { accessContext, fail } = require('ucs-admin-common').adminAccess
const { updateFields } = require('ucs-admin-common').recordMetadata
const { listMembers } = require('./member-list')
const { effectiveEnabled } = require('./department-admin')
const first = result => Array.isArray(result.data) ? result.data[0] : result.data
const configs = {
 department: { table: 'ucsdb-department', key: '_id', param: 'department_id', suffix: 'UCSDB_DEPARTMENT' },
 role: { table: 'uni-id-roles', key: 'role_id', param: 'role_id', suffix: 'UNI_ID_ROLES' }
}

function createMemberAdmin(context, type) {
 const { db } = context, cfg = configs[type], ctx = accessContext(context)
 async function authorize(params, action) {
  const auth = await ctx.actor()
  ctx.requirePermission(auth, action + '_' + cfg.suffix)
  const id = params?.[cfg.param]
  if (typeof id !== 'string' || !id || id.length > 100) fail('成员参数不正确')
  const target = first(await db.collection(cfg.table).where({ [cfg.key]: id }).limit(1).get())
  if (!target) fail('部门或角色不存在，请刷新')
  return { auth, target, id }
 }
 return {
  async candidates(params = {}) {
   const { id } = await authorize(params, 'CREATE')
   const filter = type === 'department' ? { department_id: db.command.neq(id) } : { role: db.command.nin([id]) }
   return listMembers(db, params, filter)
  },
  async change(params = {}, adding) {
   const { auth, target, id } = await authorize(params, adding ? 'CREATE' : 'DELETE')
   const selections = adding ? params.members : [{ uid: params.uid, department_id: params.expected_department_id }]
   if (!Array.isArray(selections) || !selections.length || selections.length > 100 ||
       selections.some(row => !row || typeof row.uid !== 'string' || !row.uid ||
        (type === 'department' && typeof row.department_id !== 'string')) ||
       new Set(selections.map(row => row.uid)).size !== selections.length) fail('请选择有效人员，每次最多 100 人')
   if (adding && type === 'department' && !effectiveEnabled(await ctx.all(cfg.table), id)) fail('部门已停用，无法添加人员')
   const tx = await db.startTransaction()
   try {
    const latestTarget = first(await tx.collection(cfg.table).doc(target._id).get())
    if (!latestTarget || latestTarget.is_deleted) fail('部门或角色已变化，请刷新')
    for (const selection of selections) {
     const ref = tx.collection('uni-id-users').doc(selection.uid)
     const user = first(await ref.get())
     if (!user || user.is_root || user.is_deleted || user.account_type !== 0 || ![0, 1].includes(user.status || 0))
      fail('人员不存在或不可维护，请刷新')
     const roles = user.role || []
     let patch
     if (type === 'department') {
      const actual = user.department_id || ''
      if (selection.department_id !== actual || (adding && actual === id))
       fail('人员所属部门已变化，请刷新')
      if (!adding) {
       let current = actual
       const seen = new Set()
       while (current && current !== id && !seen.has(current)) {
        seen.add(current)
        const department = first(await tx.collection(cfg.table).doc(current).get())
        current = department?.parent_id
       }
       if (current !== id) fail('人员不属于当前部门范围，请刷新')
      }
      if (actual && actual !== id) {
       const previous = first(await tx.collection(cfg.table).doc(actual).get())
       if (previous?.manager_uid === user._id) fail('请先变更原部门负责人，再调整人员归属')
      }
      if (!adding && latestTarget.manager_uid === user._id) fail('请先变更部门负责人，再移除该人员')
      patch = { department_id: adding ? id : '' }
     } else {
      if (roles.includes(id) === adding) fail('人员角色关系已变化，请刷新')
      patch = { role: adding ? [...roles, id] : roles.filter(role => role !== id) }
     }
     await ref.update({ ...patch, token: [], ...updateFields(auth) })
    }
    await tx.commit()
    return { errCode: 0 }
   } catch (error) {
    await tx.rollback().catch(() => {})
    throw error
   }
  }
 }
}

const methods = {}
for (const type of Object.keys(configs)) {
 const name = type === 'department' ? 'Department' : 'Role'
 for (const [prefix, operation] of [['search', 'candidates'], ['add', 'add'], ['remove', 'remove']]) {
  methods[prefix + name + (prefix === 'remove' ? 'Member' : prefix === 'search' ? 'MemberCandidates' : 'Members')] = function(params) {
   const api = createMemberAdmin({ db: this.adminDb, uid: this.authInfo.uid, appId: this.getUniversalClientInfo().appId }, type)
   return operation === 'candidates' ? api.candidates(params) : api.change(params, operation === 'add')
  }
 }
}
module.exports = { createMemberAdmin, methods }
