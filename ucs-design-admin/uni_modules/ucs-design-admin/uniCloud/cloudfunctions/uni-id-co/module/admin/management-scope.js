const { platformTenant: { PLATFORM_TENANT_ID }, tenantScope: { fail } } = require('ucs-admin-common')

const isDelegating = actor => Boolean(actor.sessionId || actor.userDelegationId)

// 用户代管不得回退到原始登录人的平台权限。
function platformActor(context) {
  const actor = context.loginAdminScope || context.adminScope
  if (context.adminScope?.userDelegationId || actor?.tenantId !== PLATFORM_TENANT_ID || isDelegating(actor))
    fail('此功能仅供平台人员使用')
  return actor
}

module.exports = { isDelegating, platformActor }
