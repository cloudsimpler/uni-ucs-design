import { test } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { h, createSSRApp } from 'vue'
import { renderToString } from 'vue/server-renderer'
const read = file => fs.readFileSync(path.join(import.meta.dirname, '../uni_modules/ucs-design-admin', file), 'utf8')

test('描述列表保留原生布局、空值、零值、具名插槽及条目顺序', async () => {
  const source = read('components/ucs-admin-el-descriptions/ucs-admin-el-descriptions.js')
  const sourceUrl = source.replace(/from '([^']+)'/g, (_, pkg) => "from '" + import.meta.resolve(pkg) + "'")
  const { default: component } = await import('data:text/javascript;base64,' + Buffer.from(sourceUrl).toString('base64'))
  const items = [
    { label: '名称', value: '<test>' },
    { label: '备注', value: null },
    { label: '数量', value: 0 },
    { label: '操作', name: 'action' }
  ]
  const app = createSSRApp(() => h(component, { items, column: 1, border: true, class: 'detail' }, {
    action: () => h('button', '复制')
  }))
  const html = await renderToString(app)
  assert.match(html, /el-descriptions detail/)
  assert.match(html, /is-bordered/)
  assert.match(html, /<td[^>]*width:\s*110px[^>]*el-descriptions__label/)
  const custom = await renderToString(createSSRApp(() => h(component, { items, column: 1, labelWidth: 130, border: true })))
  assert.match(custom, /width:\s*130px/)
  assert.equal((html.match(/<tr\b/g) || []).length, 4)
  assert.match(html, /名称.*&lt;test&gt;.*备注.*数量.*>0<.*操作.*<button>复制<\/button>/s)
  assert.doesNotMatch(html, />null<|>undefined</)
})

test('版本列表与详情共用默认尺寸状态标签，原生包忽略静默开关', async () => {
  const page = read('pages/system/app/version-panel.vue')
  const source = read('pages/system/app/version-status.js')
    .replace(/from '([^']+)'/g, (_, pkg) => "from '" + import.meta.resolve(pkg) + "'")
  const { default: Status } = await import('data:text/javascript;base64,' + Buffer.from(source).toString('base64'))
  for (const [field, row, label, type] of [
    ['status', {}, '未发布', 'info'], ['status', { stable_publish: true }, '已发布', 'success'],
    ['mandatory', {}, '关闭', 'info'], ['mandatory', { is_mandatory: true }, '开启', 'warning'],
    ['silent', { is_silently: true }, '不适用', 'info'], ['silent', { type: 'wgt' }, '关闭', 'info'],
    ['silent', { type: 'wgt', is_silently: true }, '开启', 'success']
  ]) {
    for (const key of ['row', 'detail']) assert.ok(page.includes(`<VersionStatus :row="${key}" field="${field}"`))
    const html = await renderToString(createSSRApp(() => h(Status, { field, row })))
    assert.ok(html.includes('el-tag--' + type) && html.includes(label))
    assert.doesNotMatch(html, /el-tag--small/)
  }
})

test('主要状态使用默认尺寸，辅助标识保留小尺寸', () => {
  for (const file of ['pages/platform/dictionary/dictionary.vue', 'pages/system/user/user-detail.vue',
    'components/ucs-admin-login-log-table/ucs-admin-login-log-table.vue']) {
    const tags = read(file).match(/<el-tag :type="[^"]+"[^>]*>/g)
    assert.ok(tags?.every(tag => !tag.includes('size=')), file)
  }
  assert.match(read('components/ucs-admin-recycle-bin/ucs-admin-recycle-bin.vue'), /size="small">已删除/)
})

test('素材和应用版本详情统一使用公共描述列表', () => {
  for (const [file, count] of [['asset/asset.vue', 2], ['app/version-panel.vue', 1]]) {
    const page = read('pages/system/' + file)
    assert.equal(page.match(/<AdminElDescriptions\b/g)?.length, count)
    assert.doesNotMatch(page, /<el-descriptions\b|\bElDescriptionsItem\b/)
  }
})

test('公共日期格式化保留本地时间、零时间戳和无效值留白', async () => {
  const source = read('common/format.js').replace("'dayjs'", JSON.stringify(import.meta.resolve('dayjs')))
  const { formatDate, formatDateTime } = await import('data:text/javascript;base64,' + Buffer.from(source).toString('base64'))
  for (const value of [null, undefined, '', 'invalid']) {
    assert.equal(formatDate(value), '')
    assert.equal(formatDateTime(value), '')
  }
  assert.equal(formatDate(new Date(2026, 0, 2)), '2026-01-02')
  assert.equal(formatDateTime(new Date(2026, 0, 2, 3, 4, 5)), '2026-01-02 03:04:05')
  assert.match(formatDateTime(0), /^\d{4}-\d\d-\d\d \d\d:\d\d:\d\d$/)
})

test('显式引入的公共组件使用 Admin 前缀和实际存在的文件', () => {
  const root = path.join(import.meta.dirname, '../uni_modules/ucs-design-admin')
  for (const file of fs.readdirSync(root, { recursive: true }).filter(name => name.endsWith('.vue'))) {
    for (const [, alias, source, base] of read(file).matchAll(/^import (\w+) from ['"]([^'"]*\/(ucs-admin-[\w-]+|recycle-tools)\.(?:vue|js))['"]/gm)) {
      const expected = 'Admin' + base.replace(/^ucs-admin-/, '').split('-').map(word => word[0].toUpperCase() + word.slice(1)).join('')
      assert.equal(alias, expected, file)
      const target = source.startsWith('@/') ? path.resolve(root, '../..', source.slice(2)) : path.resolve(root, path.dirname(file), source)
      assert.ok(fs.existsSync(target), target)
    }
  }
})
