const { fail, readByIds } = require('./tenant-scope')
const { hasManagementIdentity } = require('./account-types')
const { updateRootAware, assertRootChange } = require('./root-admin')
const { queryLoginLogs, validatePagination } = require('./user-admin')
const { actorName, updateFields } = require('../../lib/utils/record-metadata')
const { PLATFORM_TENANT_ID } = require('../../lib/utils/platform-tenant')

async function self(context) {
  const { adminDb: db, adminScope: scope, authInfo } = context
  if (!scope?.uid || scope.uid !== authInfo?.uid || scope.sessionId || scope.userDelegationId)
    fail('请使用本人账号进入个人中心')
  const user = (await db.collection('uni-id-users').doc(scope.uid).field({
    _id: true, tenant_id: true, username: true, nickname: true, gender: true, mobile: true,
    avatar: true, role: true, department_id: true, account_type: true, status: true, is_root: true
  }).get()).data[0]
  if (!user || !hasManagementIdentity(user) || (user.status || 0) !== 0) fail('当前账号不可用')
  return { db, scope, user }
}

module.exports = {
  async getPersonalProfile() {
    const { db, scope, user } = await self(this)
    const ids = user.role || []
    const [roles, departments] = await Promise.all([
      readByIds(db, 'uni-id-roles', 'role_id', ids),
      readByIds(db, 'ucsdb-department', '_id', user.department_id || [])
    ])
    const { username, nickname, gender, mobile, avatar, is_root } = user
    return { errCode: 0, data: {
      username, nickname, gender, mobile, avatar, is_root: Boolean(is_root),
      tenant: { name: scope.tenant.name, tenant_no: scope.tenant.tenant_no },
      departments: departments.map(row => row.name),
      roles: ids.map(id => id === 'admin' && scope.tenantId === PLATFORM_TENANT_ID
        ? '超级管理员' : roles.find(row => row.role_id === id)?.role_name || id)
    } }
  },
  async sendPersonalMobileCode({ mobile, captcha } = {}) {
    const { user } = await self(this)
    assertRootChange(user, { mobile })
    if (typeof mobile !== 'string' || !/^1\d{10}$/.test(mobile) || mobile === user.mobile)
      fail('请输入新的手机号', 'PROFILE_INVALID')
    const send = require('../verify/send-sms-code')
    return send.call(this, { mobile, captcha, scene: 'bind-mobile-by-sms' })
  },
  async savePersonalProfile(params = {}) {
    const { db, user } = await self(this)
    const invalid = message => fail(message, 'PROFILE_INVALID')
    if (!params || typeof params !== 'object' || Array.isArray(params) ||
      Object.keys(params).some(key => !['nickname', 'gender', 'avatar', 'mobile', 'code', 'captcha'].includes(key)))
      invalid('仅支持修改本人基础资料')
    const { nickname, gender, avatar, mobile, code, captcha } = params
    const patch = {}
    if (nickname !== undefined) {
      if (typeof nickname !== 'string' || !nickname.trim() || nickname.trim().length > 100) invalid('请输入 1 至 100 个字符的姓名')
      patch.nickname = nickname.trim()
    }
    if (gender !== undefined) {
      if (![1, 2].includes(gender)) invalid('请选择性别')
      patch.gender = gender
    }
    if (avatar !== undefined) {
      if (typeof avatar !== 'string' || avatar.length > 1024 || (avatar && !/^(https?:\/\/|cloud:\/\/)[^\s]+$/i.test(avatar))) invalid('头像地址无效')
      patch.avatar = avatar
    }
    if (mobile !== undefined && mobile !== user.mobile) {
      assertRootChange(user, { mobile })
      if (typeof mobile !== 'string' || !/^1\d{10}$/.test(mobile) || typeof code !== 'string' || !/^\d{6}$/.test(code))
        invalid('请输入有效手机号和短信验证码')
      const verifyMobileBinding = require('../../lib/utils/verify-mobile-binding')
      await verifyMobileBinding.call(this, { mobile, code, captcha })
      patch.mobile = mobile
      patch.mobile_confirmed = 1
    }
    if (Object.keys(patch).length) {
      const uid = user._id
      await updateRootAware({ db, uid, current: user, data: { ...patch, ...updateFields({ uid, name: actorName(user) }) } })
    }
    return { errCode: 0 }
  },
  async listPersonalLogs({ current = 1, size = 20 } = {}) {
    const { db, user } = await self(this)
    validatePagination(current, size)
    const pagination = { current, size }
    const { data } = await queryLoginLogs(db, user._id, true, pagination)
    return { errCode: 0, logs: data, pagination }
  }
}
