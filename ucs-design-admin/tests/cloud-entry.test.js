const fs = require('node:fs')
const path = require('node:path')
const assert = require('node:assert/strict')
const { test } = require('node:test')
const { execFileSync } = require('node:child_process')
const cwd = path.resolve(__dirname, '../uni_modules/ucs-design-admin/uniCloud/cloudfunctions/uni-id-co')

test('uni-id-co 只通过公共模块入口引用 ucs-admin-common', () => {
  const common = require(path.join(cwd, '../common/ucs-admin-common'))
  for (const file of fs.readdirSync(cwd, { recursive: true })) {
    if (!file.endsWith('.js') || file.includes('node_modules')) continue
    const source = fs.readFileSync(path.join(cwd, file), 'utf8')
    assert.doesNotMatch(source, /ucs-admin-common\//, file)
    for (const [, key] of source.matchAll(/require\(['"]ucs-admin-common['"]\)\.(\w+)/g))
      assert.ok(Object.hasOwn(common, key), file + ' 缺少公共模块导出 ' + key)
  }
})

test('使用本地已安装依赖加载 uni-id-co 入口', {
  skip: !fs.existsSync(path.join(cwd, 'node_modules/ucs-admin-common')) && '尚未安装云对象本地依赖'
}, () => {
  const env = { ...process.env }
  delete env.NODE_PATH
  execFileSync(process.execPath, ['-e', `
    global.uniCloud = { database: () => ({ collection: () => ({}), command: {} }), initI18n: () => ({}) }
    const obj = require('./index.obj.js')
    for (const key of ['getTenantContext', 'getCurrentMenus', 'getPersonalProfile', 'getCurrentUserProfile',
      'deleteUser', 'restoreUser', 'listDeletedUsers', 'deleteCustomer', 'restoreCustomer', 'listDeletedCustomers'])
      require('node:assert/strict').equal(typeof obj[key], 'function', key)
  `], { cwd, env })
})
