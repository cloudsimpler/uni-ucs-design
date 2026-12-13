const { fail, readByIds } = require('ucs-admin-common').tenantScope
const { hasManagementIdentity } = require('ucs-admin-common').accountTypes
const { updateRootAware, assertRootChange } = require('./root-admin')
const { queryLoginLogs, validatePagination } = require('./user-admin')
const { actorName, updateFields } = require('ucs-admin-common').recordMetadata
const { PLATFORM_TENANT_ID } = require('ucs-admin-common').platformTenant

async function self(context) {
  const { adminDb: db, adminScope: scope, authInfo } = context
  if (!scope?.uid || scope.uid !== authInfo?.uid || scope.sessionId || scope.userDelegationId)
    fail('请使用本人账号进入个人中心')
  const user = (await db.collection('uni-id-users').doc(scope.uid).field({
    _id: true, tenant_id: true, username: true, nickname: true, gender: true, mobile: true,
    avatar: true, password: true, password_secret_version: true, role: true, department_id: true, account_type: true, status: true, is_root: true
  }).get()).data[0]
  if (!user || !hasManagementIdentity(user) || (user.status || 0) !== 0) fail('当前账号不可用')
  return { db, scope, user }
}

async function personalPlatforms(context) {
  const { db, user } = await self(context)
  const { data: [account] } = await db.collection('uni-id-users').doc(user._id).field({
    wx_openid: true, wx_unionid: true, qq_openid: true, qq_unionid: true
  }).get()
  const platforms = []
  const client = context.clientPlatform
  const web = ['web', 'h5'].includes(client)
  const app = ['app', 'app-plus', 'app-ios', 'app-android'].includes(client)
  for (const provider of ['weixin', 'qq']) {
    const supported = app || client === 'mp-' + provider || (web && provider === 'weixin')
    let config
    if (supported) {
      try {
        config = context.configUtils.getOauthConfig({ provider })
      } catch (error) {
        if (!error.message.startsWith('Config param required:')) throw error
      }
    }
    const prefix = provider === 'weixin' ? 'wx' : 'qq'
    const bound = Boolean(account[prefix + '_unionid'] || Object.values(account[prefix + '_openid'] || {}).some(Boolean))
    const status = !supported ? 'unsupported' : config?.appid && config.appsecret ? 'available' : 'unconfigured'
    const platform = { provider, bound, status }
    if (status === 'available') platform.appid = config.appid
    platforms.push(platform)
  }
  return { platforms, hasPassword: Boolean(user.username && user.password) }
}

function checkMobileChange(context, user, mobile, password) {
  assertRootChange(user, { mobile })
  if (typeof mobile !== 'string' || !/^1\d{10}$/.test(mobile) || mobile === user.mobile)
    fail('请输入新的手机号', 'PROFILE_INVALID')
  if (!user.mobile) return
  if (!user.password || typeof password !== 'string' || !password) fail('请验证当前登录密码', 'PROFILE_INVALID')
  const PasswordUtils = require('../../lib/utils/password')
  const verifier = new PasswordUtils({
    userRecord: user, clientInfo: context.getUniversalClientInfo(), passwordSecret: context.config.passwordSecret
  })
  if (!verifier.checkUserPassword({ password, autoRefresh: false }).success)
    fail('当前密码不正确', 'PROFILE_INVALID')
}

module.exports = {
  async listPersonalPlatforms() {
    const { platforms } = await personalPlatforms(this)
    return { errCode: 0, platforms }
  },
  async changePersonalBinding({ provider, action, code, accessToken, accessTokenExpired } = {}) {
    const { platforms, hasPassword } = await personalPlatforms(this)
    const platform = platforms.find(item => item.provider === provider)
    if (platform?.status !== 'available') fail('当前平台未开放授权')
    const weixin = provider === 'weixin'
    if (action === 'bind' && !platform.bound) {
      if (weixin) return require('../relate/bind-weixin').call(this, { code })
      return require('../relate/bind-qq').call(this, accessToken ? { accessToken, accessTokenExpired } : { code })
    }
    if (action !== 'unbind' || !platform.bound) fail('绑定状态已变化，请刷新后重试')
    if (!hasPassword) fail('请先设置可用的账号和密码，再解除绑定')
    const { postUnBind } = require('../../lib/utils/relate')
    const { LOG_TYPE, dbCmd } = require('../../common/constants')
    const prefix = weixin ? 'wx' : 'qq'
    return postUnBind.call(this, {
      uid: this.authInfo.uid,
      unBindAccount: { [prefix + '_openid']: dbCmd.remove(), [prefix + '_unionid']: dbCmd.remove() },
      logType: weixin ? LOG_TYPE.UNBIND_WEIXIN : LOG_TYPE.UNBIND_QQ
    })
  },
  async getPersonalProfile() {
    const { db, scope, user } = await self(this)
    const ids = user.role || []
    const [roles, departments] = await Promise.all([
      readByIds(db, 'uni-id-roles', 'role_id', ids),
      readByIds(db, 'ucsdb-department', '_id', user.department_id ? [user.department_id] : [])
    ])
    const { username, nickname, gender, mobile, avatar, is_root } = user
    return { errCode: 0, data: {
      username, nickname, gender, mobile, avatar, hasPassword: Boolean(user.password), is_root: Boolean(is_root),
      tenant: { name: scope.tenant.name, tenant_no: scope.tenant.tenant_no },
      departmentName: departments[0]?.name || '',
      roles: ids.map(id => id === 'admin' && scope.tenantId === PLATFORM_TENANT_ID
        ? '超级管理员' : roles.find(row => row.role_id === id)?.role_name || id)
    } }
  },
  async sendPersonalMobileCode({ mobile, captcha, password } = {}) {
    const { user } = await self(this)
    checkMobileChange(this, user, mobile, password)
    const send = require('../verify/send-sms-code')
    return send.call(this, { mobile, captcha, scene: 'bind-mobile-by-sms' })
  },
  async changePersonalMobile({ mobile, code, captcha, password } = {}) {
    const { db, user } = await self(this)
    checkMobileChange(this, user, mobile, password)
    if (typeof code !== 'string' || !/^\d{6}$/.test(code)) fail('请输入六位短信验证码', 'PROFILE_INVALID')
    const verifyMobileBinding = require('../../lib/utils/verify-mobile-binding')
    await verifyMobileBinding.call(this, { mobile, code, captcha })
    const uid = user._id
    await updateRootAware({ db, uid, current: user, data: {
      mobile, mobile_confirmed: 1, ...updateFields({ uid, name: actorName(user) })
    } })
    return { errCode: 0 }
  },
  async savePersonalProfile(params = {}) {
    const { db, user } = await self(this)
    const invalid = message => fail(message, 'PROFILE_INVALID')
    if (!params || typeof params !== 'object' || Array.isArray(params) ||
      Object.keys(params).some(key => !['nickname', 'gender', 'avatar'].includes(key)))
      invalid('仅支持修改本人基础资料')
    const { nickname, gender, avatar } = params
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
