const { test } = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const vm = require('node:vm')
const path = require('node:path')
const root = path.resolve(__dirname, '../uni_modules/ucs-design-admin')
const common = path.join(root, 'uniCloud/cloudfunctions/uni-id-co/common')
const { Validator } = require(path.join(common, 'validator'))
const { passwordPolicy, generateResetPassword } = require(path.join(common, 'password-policy'))

function form(getPasswordPolicy) {
  const source = fs.readFileSync(path.join(root, 'common/password-policy.js'), 'utf8')
  return vm.runInNewContext(source.replace(/^import .*$/m, '').replace('export function', 'function') + '\nusePasswordPolicy()', {
    ...require('vue'), uniCloud: { importObject: () => ({ getPasswordPolicy }) }
  })
}

test('未配置时使用 medium，非法配置不得降级，接口只提供公开策略', () => {
  const policy = passwordPolicy()
  assert.equal(policy.strength, 'medium')
  assert.deepEqual(Object.keys(policy).sort(), ['hint', 'pattern', 'resetLength', 'strength'])
  assert.throws(() => passwordPolicy('unsupported'))
  assert.ok(new Validator().validate({ password: 'abcdefgh' }, { password: 'password' }))
})

test('四档密码强度在客户端和云端校验一致，重置始终为 8 位', async () => {
  const samples = [
    ['abc123', ['weak']], ['abc12345', ['weak', 'medium']],
    ['abcdefgh', []], ['12345678', []], ['!!!!!!!!', []], ['abcdefg!', ['medium']],
    ['abc1234!', ['weak', 'medium', 'strong']], ['Ab12345!', ['weak','medium','strong','super']],
    ['Ab12345!'.repeat(2), ['weak','medium','strong','super']], ['Ab12345!'.repeat(2) + 'a', []],
    ['abc 1234', []], ['', []]
  ]
  for (const strength of ['weak','medium','strong','super']) {
    const validator = new Validator({ passwordStrength: strength })
    const policy = passwordPolicy(strength)
    const ui = form(() => policy)
    await ui.loadPolicy()
    assert.equal(ui.passwordHint.value, policy.hint)
    for (const [password, allowed] of samples) {
      const valid = allowed.includes(strength)
      assert.equal(!validator.validate({ password }, { password: 'password' }), valid, strength)
      assert.equal(!ui.passwordError(password), valid, strength)
    }
    for (let i = 0; i < 50; i++) {
      const password = generateResetPassword()
      assert.equal(password.length, 8)
      assert.equal(ui.passwordError(password), '')
      assert.ok(!validator.validate({ password }, { password: 'password' }))
    }
  }
})

test('并发加载合并，策略不可用时阻止提交，重新打开可以恢复', async () => {
  let calls = 0
  const ui = form(() => {
    if (++calls === 1) throw new Error('offline')
    return passwordPolicy()
  })
  await Promise.all([ui.loadPolicy(), ui.loadPolicy()])
  assert.equal(calls, 1)
  assert.match(ui.passwordError('abc12345'), /加载失败/)
  await ui.loadPolicy()
  assert.equal(ui.passwordError('abc12345'), '')
})
