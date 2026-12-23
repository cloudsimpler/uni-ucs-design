const { updateFields } = require('ucs-admin-common').recordMetadata
const { tenantWhere } = require('ucs-admin-common').tenantScope

// Run offline before creating tenant_id_group_code. Includes the recycle bin.
// Review the returned plan, then repeat with preview: false while writes are paused.
async function migrateGroupCodes(db, { tenantId, actor, preview = true }) {
  if (!tenantId || typeof tenantId !== 'string' || !actor?.uid || !actor.name) throw new Error('请提供租户 ID 和操作人')
  const groups = db.collection('ucsdb-asset-groups')
  const scope = tenantWhere(db, tenantId)
  const used = new Set()
  const missing = []
  for (let offset = 0; ; offset += 100) {
    const { data } = await groups.where(scope).field({ _id: true, name: true, group_code: true, is_deleted: true })
      .orderBy('_id', 'asc').skip(offset).limit(100).get()
    for (const row of data) {
      if (!row.group_code) missing.push(row)
      else if (used.has(row.group_code)) throw new Error('已有分组编号重复，请先核对')
      else used.add(row.group_code)
    }
    if (data.length < 100) break
  }
  let next = 1
  const plan = []
  for (const row of missing) {
    let code
    do { code = 'GROUP_' + String(next++).padStart(5, '0') } while (used.has(code))
    plan.push({ ...row, group_code: code })
    if (preview !== false) continue
    const filter = { _id: row._id, group_code: row.group_code === undefined ? db.command.exists(false) : row.group_code }
    const result = await groups.where(db.command.and([scope, filter])).update({ group_code: code, ...updateFields(actor) })
    if (!result.updated) throw new Error('分组已变更，请重新预览')
  }
  return plan
}

module.exports = { migrateGroupCodes }
