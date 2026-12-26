const { hasAccountType } = require('ucs-admin-common').accountTypes
const { writeSystemMobile } = require('../../lib/utils/system-mobile')
const { ownerOf } = require('ucs-admin-common').tenantScope
const fail = (errMsg) => { throw { errCode: 'USER_ADMIN_FORBIDDEN', errMsg } }
function rejectRootInput(params) {
  if (Object.hasOwn(params, 'is_root')) fail('初始管理员标记只能由系统设置')
}
function assertRootChange(user, patch) {
  rejectRootInput(patch)
  if (!user?.is_root) return
  if (patch.mobile !== undefined || patch.email !== undefined) fail('初始化管理员不支持修改手机号或邮箱')
  if (patch.account_type !== undefined && !hasAccountType(patch, 0)) fail('初始管理员必须保留系统身份')
  if (patch.status !== undefined && patch.status !== 0) fail('初始管理员不能禁用或注销')
  if (patch.role !== undefined && (!Array.isArray(patch.role) || !patch.role.includes('admin'))) fail('初始管理员必须保留系统管理员角色')
  if (patch.dcloud_appid !== undefined) {
    const apps = patch.dcloud_appid, old = user.dcloud_appid
    if (!Array.isArray(apps) || (!apps.includes('*') && (old == null || old.includes('*') || old.some(id => !apps.includes(id)))))
      fail('初始管理员不能取消已有应用的登录授权')
  }
}

async function updateRootAware({ db, uid, data, current, auth, personal = false }) {
  const users = db.collection('uni-id-users')
  let user = current || (await users.doc(uid).get()).data[0]
  if (!user) fail('账号不存在或已被删除')
  if (user.is_root && !personal) fail('初始管理员仅可通过个人中心维护')
  const patch = typeof data === 'function' ? data(user) : data
  assertRootChange(user, patch)
  if (patch.mobile && hasAccountType(user, 0)) {
    const tenantId = ownerOf(user)
    return writeSystemMobile({ db: uniCloud.database(), tenantId, mobile: patch.mobile, uid, auth }, async users => {
      const ref = users.doc(uid)
      const { data } = await ref.get()
      const latest = Array.isArray(data) ? data[0] : data
      if (!latest || ownerOf(latest) !== tenantId) fail('账号不存在或已被删除')
      if (latest.is_root) fail('不能修改初始管理员手机号')
      return ref.update(db.tenantActor ? { ...patch, tenant_id: tenantId } : patch)
    })
  }
  // Avoid overwriting a root promotion made between the read and the write.
  const result = await users.where({ _id: uid, is_root: user.is_root === true ? true : db.command.neq(true) }).update(patch)
  if (!result.updated) {
    const latest = (await users.doc(uid).get()).data[0]
    if (!latest || Boolean(latest.is_root) !== Boolean(user.is_root)) fail('账号保护状态已更新，请刷新后重试')
  }
  return result
}
module.exports = { rejectRootInput, assertRootChange, updateRootAware }
