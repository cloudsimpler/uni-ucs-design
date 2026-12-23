const { fail } = require('ucs-admin-common').adminAccess

module.exports = function businessCode(value, label, reject = fail) {
  if (typeof value !== 'string' || !value.trim()) reject('请输入' + label)
  const code = value.trim()
  if (!/^[A-Za-z][A-Za-z0-9_-]{0,31}$/.test(code)) {
    reject(label + '须为 1～32 位，以英文字母开头，仅支持字母、数字、下划线和短横线')
  }
  return code.toUpperCase()
}
