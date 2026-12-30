const { randomInt } = require('crypto')

const passwordRules = {
  // 密码必须包含大小写字母、数字和特殊符号
  super: /^(?=.*[0-9])(?=.*[a-z])(?=.*[A-Z])(?=.*[~!@#$%^&*_\-+=`|\\(){}[\]:;"'<>,.?/])[0-9a-zA-Z~!@#$%^&*_\-+=`|\\(){}[\]:;"'<>,.?/]{8,16}$/,
  // 密码必须包含字母、数字和特殊符号
  strong: /^(?=.*[0-9])(?=.*[a-zA-Z])(?=.*[~!@#$%^&*_\-+=`|\\(){}[\]:;"'<>,.?/])[0-9a-zA-Z~!@#$%^&*_\-+=`|\\(){}[\]:;"'<>,.?/]{8,16}$/,
  // 密码必须为字母、数字和特殊符号至少两种的组合
  medium: /^(?![0-9]+$)(?![a-zA-Z]+$)(?![~!@#$%^&*_\-+=`|\\(){}[\]:;"'<>,.?/]+$)[0-9a-zA-Z~!@#$%^&*_\-+=`|\\(){}[\]:;"'<>,.?/]{8,16}$/,
  // 密码必须包含字母和数字
  weak: /^(?=.*[0-9])(?=.*[a-zA-Z])[0-9a-zA-Z~!@#$%^&*_\-+=`|\\(){}[\]:;"'<>,.?/]{6,16}$/,

}

const resetLength = 8
const hints = {
  weak: '6–16 位，包含字母和数字',
  medium: '8–16 位，至少包含字母、数字、特殊字符中的两类',
  strong: '8–16 位，包含字母、数字和特殊字符',
  super: '8–16 位，包含大写字母、小写字母、数字和特殊字符'
}

function passwordPolicy(strength = 'medium') {
  if (!Object.hasOwn(passwordRules, strength)) throw new Error('Invalid password strength config')
  return { strength, resetLength, hint: hints[strength], pattern: passwordRules[strength].source }
}

function generateResetPassword() {
  const groups = ['ABCDEFGHJKLMNPQRSTUVWXYZ', 'abcdefghijkmnpqrstuvwxyz', '23456789', '!@#$%&*+-=?']
  const alphabet = groups.join('')
  const chars = groups.map(group => group[randomInt(group.length)])
  while (chars.length < resetLength) chars.push(alphabet[randomInt(alphabet.length)])
  for (let i = chars.length - 1; i > 0; i--) {
    const j = randomInt(i + 1)
    ;[chars[i], chars[j]] = [chars[j], chars[i]]
  }
  return chars.join('')
}

module.exports = { passwordPolicy, generateResetPassword }
