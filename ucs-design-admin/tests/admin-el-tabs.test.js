const { test } = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const vm = require('node:vm')
const read = file => fs.readFileSync(path.join(__dirname, '../uni_modules/ucs-design-admin', file), 'utf8')

test('公共 Tabs 保留面板顺序、具名内容、禁用状态及平台切换事件', () => {
  const source = read('components/ucs-admin-el-tabs/ucs-admin-el-tabs.js')
  const tabs = vm.runInNewContext(source.replace(/^import .*$/gm, '').replace('export default', ''), {
    defineComponent: options => options,
    h: (type, props, children) => ({ type, props, children }),
    ElTabs: 'tabs', ElTabPane: 'pane'
  })
  assert.equal(tabs.name, 'UcsAdminElTabs')
  const props = { modelValue: 'base', items: [{ name: 'base' }, { name: 'other', disabled: true }], disabled: false }
  const events = []
  const render = tabs.setup(props, {
    attrs: { type: 'card', onTabChange: name => events.push(name) },
    slots: { base: () => '基础信息' },
    emit: (...args) => events.push(args)
  })
  const node = render()
  assert.equal(node.props.type, 'card')
  assert.equal(node.props.modelValue, 'base')
  const panes = node.children.default()
  assert.deepEqual(Array.from(panes, p => p.props.name), ['base', 'other'])
  assert.equal(panes[0].children(), '基础信息')
  assert.ok(!panes[0].props.disabled)
  assert.equal(panes[1].props.disabled, true)
  props.disabled = true
  assert.ok(render().children.default().every(p => p.props.disabled))
  node.props['onUpdate:modelValue']('other')
  node.props.onTabChange('other')
  assert.deepEqual(events, [['update:modelValue', 'other'], 'other'])
})

test('登录、用户详情与版本管理使用公共 Element Plus Tabs', () => {
  const detail = read('pages/system/user/user-detail.vue')
  const version = read('pages/system/app/version-panel.vue')
  const login = read('loginPages/login/account-login.vue')
  for (const page of [login, detail, version]) {
    assert.match(page, /import AdminElTabs from ['"](?:\.\.\/)+components\/ucs-admin-el-tabs\/ucs-admin-el-tabs\.js['"]/)
    assert.match(page, /<AdminElTabs\b/)
    assert.doesNotMatch(page, /<el-tabs\b|<el-tab-pane\b/i)
  }
  for (const name of ['base', 'realname', 'environment']) {
    assert.ok(detail.includes('<template #' + name + '>'))
  }
  assert.match(version, /:disabled="busy \|\| editor"[^>]*@tab-change="changePlatform"/)
})
