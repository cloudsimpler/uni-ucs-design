// Only pass records matched within the current tenant and account type.
function accountConflict(row, input, auth = {}) {
  const username = input.username && row.username === input.username
  const mobile = input.mobile && row.mobile === input.mobile
  const label = username ? '账号「' + input.username + '」' : mobile ? '该手机号' : '该邮箱'
  const key = username ? 'USERNAME' : mobile ? 'MOBILE' : 'EMAIL'
  if (row.is_deleted && auth.recycle) {
    const reason = username && mobile ? label + '和该手机号对应的用户已被删除。'
      : username ? label + '已被删除。' : label + '已被回收站中的用户占用。'
    const action = auth.restore ? '请前往回收站恢复原用户。' : '请联系有恢复权限的管理员。'
    return {
      errCode: 'ADMIN_' + key + '_RECYCLED',
      errMsg: reason + action
    }
  }
  return {
    errCode: key === 'MOBILE' && input.systemMobile ? 'SYSTEM_MOBILE_EXISTS' : 'ADMIN_' + key + '_EXISTS',
    errMsg: username ? label + '已存在，请更换账号。' : label + '已被其他用户使用，请更换' + (mobile ? '手机号。' : '邮箱。')
  }
}

module.exports = { accountConflict }
