const {
  findUser
} = require('../../lib/utils/account')
const { accountConflict } = require('../../lib/utils/admin-conflict')
const PasswordUtils = require('../../lib/utils/password')
const { createUserAdmin } = require('./user-admin')
const { ACCOUNT_TYPE } = require('ucs-admin-common').accountTypes
const { normalizeIdentifiers } = require('../../lib/utils/account-policy')
const { writeSystemMobile } = require('../../lib/utils/system-mobile')

/**
 * 新增用户
 * @tutorial https://uniapp.dcloud.net.cn/uniCloud/uni-id-pages.html#add-user
 * @param {Object}  params
 * @param {String}  params.username       用户名
 * @param {String}  params.password       密码
 * @param {String}  params.nickname       昵称
 * @param {Array}   params.authorizedApp  允许登录的AppID列表
 * @param {Array}   params.role           用户角色列表
 * @param {String}  params.mobile         手机号
 * @param {String}  params.email          邮箱
 * @param {Number}  params.status         用户状态
 * @returns
 */
const { createFields } = require('ucs-admin-common').recordMetadata

module.exports = async function (params = {}) {
  params = normalizeIdentifiers(params)
  const accountType = ACCOUNT_TYPE.SYSTEM
  const admin = createUserAdmin({ db: this.adminDb, uid: this.authInfo?.uid, appId: this.getUniversalClientInfo().appId, accountType })
  const authorized = await admin.authorize('create')
  const schema = {
    avatar: { required: false, type: 'string' },
    gender: { required: true, type: 'number' },
    department_id: { required: false, type: 'string' },
    username: 'username',
    password: 'password',
    authorizedApp: {
      required: false,
      type: 'array<string>'
    }, // 指定允许登录的应用，空数组或不传表示不允许登录任何应用。
    nickname: {
      required: true,
      type: 'nickname'
    },
    role: {
      required: false,
      type: 'array<string>'
    },
    mobile: {
      required: true,
      type: 'mobile'
    },
    email: {
      required: false,
      type: 'email'
    },
    status: {
      required: false,
      type: 'number'
    }
  }
  this.middleware.validate(params, schema)
  await admin.validateChange(params, undefined, authorized)
  const {
    username,
    password,
    authorizedApp,
    nickname = '',
    role,
    mobile,
    email,
    status
  } = params
  const {
    userMatched
  } = await findUser({
    userQuery: {
      username,
      email
    },
    authorizedApp,
    uniqueAccountType: accountType,
    tenantId: this.adminDb.tenantActor.tenantId
  })
  if (userMatched.length) throw accountConflict(userMatched[0], { username, email, mobile }, authorized)
  const passwordUtils = new PasswordUtils({
    clientInfo: this.getUniversalClientInfo(),
    passwordSecret: this.config.passwordSecret
  })
  const {
    passwordHash,
    version
  } = passwordUtils.generatePasswordHash({
    password
  })
  const data = {
    account_type: accountType,
    avatar: params.avatar || '',
    gender: params.gender ?? 0,
    department_id: params.department_id || '',
    username,
    password: passwordHash,
    password_secret_version: version,
    dcloud_appid: authorizedApp || [],
    nickname,
    role: role || [],
    ...(mobile ? { mobile, mobile_confirmed: 0 } : {}),
    email,
    status: status ?? 0,
    register_date: Date.now()
  }
  if (email) {
    data.email_confirmed = 1
  }

  // 触发 beforeRegister 钩子
  const beforeRegister = this.hooks.beforeRegister
  let userRecord = data
  if (beforeRegister) {
    userRecord = await beforeRegister({
      userRecord,
      clientInfo: this.getUniversalClientInfo()
    })
  }

  userRecord = { ...normalizeIdentifiers(userRecord), is_deleted: false, account_type: accountType }
  if (userRecord.mobile) userRecord.mobile_confirmed = 0
  delete userRecord.is_root
  const record = { ...userRecord, ...createFields(authorized, data.register_date) }
  if (record.mobile) {
    const tenantId = this.adminDb.tenantActor.tenantId
    await writeSystemMobile({ db: uniCloud.database(), tenantId, mobile: record.mobile, auth: authorized },
      users => users.add({ ...record, tenant_id: tenantId }))
  } else {
    await this.adminDb.collection('uni-id-users').add(record)
  }
  return {
    errCode: 0,
    errMsg: ''
  }
}
