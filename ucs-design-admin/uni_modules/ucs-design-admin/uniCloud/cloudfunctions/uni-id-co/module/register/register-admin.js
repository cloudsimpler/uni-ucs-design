const {
  dbCmd, userCollection
} = require('../../common/constants')
const {
  ERROR
} = require('../../common/error')
const {
  preRegisterWithPassword,
  postRegister
} = require('../../lib/utils/register')
const { PLATFORM_TENANT_ID } = require('ucs-admin-common').platformTenant
const { ACCOUNT_TYPE } = require('ucs-admin-common').accountTypes

/**
 * 注册管理员
 * @tutorial https://uniapp.dcloud.net.cn/uniCloud/uni-id-pages.html#register-admin
 * @param {Object} params
 * @param {String} params.username   用户名
 * @param {String} params.password   密码
 * @param {String} params.nickname   昵称
 * @returns
 */
module.exports = async function (params = {}) {
  const schema = {
    applicationName: { type: 'string', required: false },
    applicationType: { type: 'number', required: false },
    username: 'username',
    password: 'password',
    nickname: {
      type: 'nickname',
      required: false
    }
  }
  this.middleware.validate(params, schema)
  const {
    username,
    password,
    nickname = '初始管理员'
  } = params
  const getAdminRes = await userCollection.where({
    tenant_id: PLATFORM_TENANT_ID, account_type: ACCOUNT_TYPE.SYSTEM, role: dbCmd.in(['admin'])
  }).limit(1).get()
  if (getAdminRes.data.length > 0) {
    const [admin] = getAdminRes.data
    const appId = this.getUniversalClientInfo().appId

    if (!admin.dcloud_appid || (admin.dcloud_appid && admin.dcloud_appid.includes(appId))) {
      return {
        errCode: ERROR.ADMIN_EXISTS,
        errMsg: this.t('uni-id-admin-exists')
      }
    } else {
      return {
        errCode: ERROR.ADMIN_EXISTS,
        errMsg: this.t('uni-id-admin-exist-in-other-apps')
      }
    }
  }
  const {
    user,
    extraData
  } = await preRegisterWithPassword.call(this, {
    user: {
      username
    },
    password
  })
  return postRegister.call(this, {
    applicationName: params.applicationName,
    applicationType: params.applicationType,
    user,
    extraData: {
      ...extraData,
      nickname,
      role: ['admin']
    }
  })
}
