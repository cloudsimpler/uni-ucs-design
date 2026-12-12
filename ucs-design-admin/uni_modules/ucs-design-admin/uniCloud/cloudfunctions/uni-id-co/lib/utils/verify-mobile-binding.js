const {
  getNeedCaptcha,
  verifyCaptcha
} = require('./captcha')
const {
  LOG_TYPE,
  SMS_SCENE,
  CAPTCHA_SCENE
} = require('../../common/constants')
const {
  verifyMobileCode
} = require('./verify-code')

module.exports = async function verifyMobileBinding(params) {
  const schema = {
    mobile: 'mobile',
    code: 'string',
    captcha: {
      type: 'string',
      required: false
    }
  }
  const {
    mobile,
    code,
    captcha
  } = params
  this.middleware.validate(params, schema)
  const uid = this.authInfo.uid

  // 判断是否需要验证码
  const needCaptcha = await getNeedCaptcha.call(this, {
    uid,
    type: LOG_TYPE.BIND_MOBILE
  })
  if (needCaptcha) {
    await verifyCaptcha.call(this, {
      captcha,
      scene: CAPTCHA_SCENE.BIND_MOBILE_BY_SMS
    })
  }

  try {
    // 验证手机号验证码，验证不通过时写入失败日志
    // 管理端通过已鉴权的发送接口签发租户内验证码，普通绑定沿用公共发送接口的作用域。
    await verifyMobileCode.call(this.adminDb ? this : undefined, {
      mobile,
      code,
      scene: SMS_SCENE.BIND_MOBILE_BY_SMS
    })
  } catch (error) {
    await this.middleware.uniIdLog({
      data: {
        user_id: uid
      },
      type: LOG_TYPE.BIND_MOBILE,
      success: false
    })
    throw error
  }
}
