const assert = require('node:assert/strict')
const { test } = require('node:test')
const path = require('node:path')
const fs = require('node:fs')
const vm = require('node:vm')
const { createRequire } = require('node:module')
const root = path.resolve(__dirname, '../uni_modules/ucs-design-admin/uniCloud/cloudfunctions/uni-id-co')
process.env.NODE_PATH = path.join(root, '../common')
require('node:module').Module._initPaths()
const { resolveTenantScope, enterpriseScope } = require('ucs-admin-common').tenantScope
const { resolveEntryTenant, resolveEntryTenantInfo, getLoginTenantInfo } = require(path.join(root, 'module/admin/tenant-entry'))
const { scopedDatabase } = require(path.join(root, 'module/admin/admin-database'))
const { tenantRights } = require(path.join(root, 'module/admin/tenant-catalog'))
const { authenticateAdmin, signDelegation, verifyDelegation } = require('ucs-admin-common').adminToken
const { installAdminTokenIssuer } = require(path.join(root, 'module/admin/admin-token'))
const methods = require(path.join(root, 'module/admin/tenant-methods'))
const { registerRootWithApp } = require(path.join(root, 'lib/utils/register-root'))

test('部门负责人候选和分页总数排除初始管理员', async () => {
  const db = memoryDatabase()
  const users = db.collection('uni-id-users')
  await users.add({ _id: 'root', tenant_id: '00000', nickname: '候选初始管理员', account_type: 0, role: ['admin'], is_root: true })
  await users.add({ _id: 'admin', tenant_id: '00000', nickname: '候选普通管理员', mobile: '13800000001', account_type: 0, role: ['admin'], is_root: false })
  await users.add({ _id: 'employee', tenant_id: '00000', nickname: '候选员工', account_type: 0 })
  const { createDepartmentAdmin } = require(path.join(root, 'module/admin/department-admin'))
  await db.collection('ucsdb-department').add({ _id: 'rd', tenant_id: '00000', name: '研发', department_code: 'RD' })
  await db.collection('uni-id-roles').add({ role_id: 'dev', tenant_id: '00000', role_name: '研发人员' })
  await users.doc('employee').update({ department_id: 'rd', gender: 2, role: ['dev'], avatar: 'avatar.png' })
  const departments = createDepartmentAdmin({ db, uid: 'root', appId: 'test' })
  const result = await departments.managers({ keyword: '候选' })
  assert.deepEqual(result.data.map(user => user._id), ['admin', 'employee'])
  assert.equal(result.data[0].mobile, '138****0001')
  assert.equal(Object.hasOwn(result.data[0], 'role'), false)
  const employee = result.data.find(row => row._id === 'employee')
  assert.equal(employee.department_code, 'RD')
  assert.equal(employee.department_name, '研发')
  assert.equal(employee.gender, 2)
  assert.equal(employee.avatar, 'avatar.png')
  assert.deepEqual(employee.role_names, ['研发人员'])
  assert.equal(Object.hasOwn(employee, 'role'), false)
  assert.equal(result.total, 2)
  assert.equal((await departments.managers({ keyword: '初始管理员' })).total, 0)
})

test('部门名单与统计复用部门读取范围，支持多级、搜索、脱敏及服务端分页', async () => {
  const source = memoryDatabase()
  const { createDepartmentAdmin } = require(path.join(root, 'module/admin/department-admin'))
  const api = permissions => createDepartmentAdmin({ db: scopedDatabase(source, { tenantId: 'a', permissions, uid: 'staff' }) })
  for (const [_id, parent_id] of [['a1', ''], ['a2', 'a1'], ['a3', 'a2'], ['empty', ''], ['other', '']])
    await source.collection('ucsdb-department').add({ _id, parent_id, name: _id, department_code: _id.toUpperCase(), tenant_id: _id === 'other' ? 'b' : 'a', enabled: _id !== 'a3' })
  for (const user of [
    { department_id: 'a1', username: 'direct', role: ['admin'], is_root: false },
    { _id: 'initial', username: 'hidden-root', role: ['admin'], is_root: true },
    { department_id: 'a3', nickname: '研发', username: 'dev', gender: 2, role: ['dev', 'lead'], mobile: '13812345678', status: 1 },
    { account_type: 1 }, { status: 2 }, { status: 3 }, { status: 4 }, { is_deleted: true }, { tenant_id: 'b' }
  ]) await source.collection('uni-id-users').add({ tenant_id: 'a', department_id: 'a2', status: 0, account_type: 0, password: 'private', ...user })
  await source.collection('ucsdb-department').doc('a2').update({ manager_uid: 'initial' })
  for (const [tenant_id, role_id, role_name] of [['a', 'dev', '研发人员'], ['a', 'lead', '部门主管'], ['b', 'dev', '其他租户']])
    await source.collection('uni-id-roles').add({ tenant_id, role_id, role_name })
  const reader = api(['READ_UCSDB_DEPARTMENT'])
  const { data } = await reader.list()
  assert.deepEqual(data.map(r => [r._id, r.direct_member_count, r.member_count]),
    [['a1', 1, 2], ['a2', 0, 1], ['a3', 1, 1], ['empty', 0, 0]])
  const historical = data.find(row => row._id === 'a2')
  assert.equal(historical.manager_uid, '')
  assert.equal(historical.manager_name, '')
  const params = { department_id: 'a1' }
  assert.equal((await reader.members({ ...params, keyword: 'hidden-root' })).total, 0)
  assert.equal((await reader.members({ ...params, include_children: false })).total, 1)
  const page = await reader.members({ ...params, page: 2, pageSize: 1 })
  assert.equal(page.total, 2)
  assert.equal(page.data.length, 1)
  assert.equal(page.data[0].mobile, '138****5678')
  assert.equal(page.data[0].department_name, 'a3')
  assert.equal(page.data[0].department_code, 'A3')
  assert.equal(page.data[0].gender, 2)
  assert.deepEqual(page.data[0].role_names, ['研发人员', '部门主管'])
  assert.equal(Object.hasOwn(page.data[0], 'role'), false)
  assert.deepEqual((await reader.members({ ...params, include_children: false })).data[0].role_names, ['系统管理员'])
  assert.equal(page.data[0].password, undefined)
  for (const keyword of ['研发', 'dev', '12345678'])
    assert.equal((await reader.members({ ...params, keyword })).total, 1)
  await assert.rejects(reader.members({ department_id: 'other' }), { errMsg: /部门不存在/ })
  await assert.rejects(api([]).members(params), { errCode: 'ADMIN_ACCESS_FORBIDDEN' })
  await assert.rejects(api(['UPDATE_UCSDB_DEPARTMENT']).members(params), { errCode: 'ADMIN_ACCESS_FORBIDDEN' })
})

test('部门编码查重包含回收站，按租户和删除权限提示', async () => {
  const db = memoryDatabase()
  const { createDepartmentAdmin } = require(path.join(root, 'module/admin/department-admin'))
  const save = (tenantId, permissions) => createDepartmentAdmin({
    db: scopedDatabase(db, { tenantId, permissions, uid: 'operator' })
  }).save({ name: '云简科技', department_code: 'yjkj', enabled: true, sort: 0 })
  const rights = ['CREATE_UCSDB_DEPARTMENT', 'DELETE_UCSDB_DEPARTMENT']
  await db.collection('ucsdb-department').add({ tenant_id: 'a', department_code: 'YJKJ', is_deleted: true })
  await assert.rejects(save('a', rights), { errCode: 'DEPARTMENT_CODE_RECYCLED', errMsg: /YJKJ.*回收站/ })
  await assert.rejects(save('a', rights.slice(0, 1)), { errCode: 'DEPARTMENT_CODE_EXISTS' })
  await save('b', rights)
  await assert.rejects(save('b', rights), { errCode: 'DEPARTMENT_CODE_EXISTS' })
})

test('角色标识冲突区分已删除、正常、无回收站权限及其他租户', async () => {
  const db = memoryDatabase()
  const { createAccessAdmin } = require(path.join(root, 'module/admin/access-admin'))
  const save = (tenantId, permissions) => createAccessAdmin({
    db: scopedDatabase(db, { tenantId, permissions, uid: 'operator', menuIds: [] })
  }).saveRole({ role_name: '测试', role_id: 'TS' })
  const rights = ['CREATE_UNI_ID_ROLES', 'DELETE_UNI_ID_ROLES']
  await db.collection('uni-id-roles').add({ tenant_id: 'a', role_id: 'TS', is_deleted: true })
  await assert.rejects(save('a', rights), { errCode: 'ROLE_ID_RECYCLED', errMsg: /TS.*回收站/ })
  await assert.rejects(save('a', rights.slice(0, 1)), { errCode: 'ROLE_ID_EXISTS' })
  await save('b', rights)
  await assert.rejects(save('b', rights), { errCode: 'ROLE_ID_EXISTS' })
})

test('管理表唯一字段覆盖回收站、作用域、编辑及并发冲突', async () => {
  const source = memoryDatabase()
  const { guardUniqueWrites } = require(path.join(root, 'module/admin/unique-write'))
  const actor = { tenantId: '00000', isAdmin: true }
  const db = guardUniqueWrites(source, source, actor)
  for (const [table, data] of [
    ['ucsdb-app-list', { tenant_id: '00000', appid: 'demo' }],
    ['ucsdb-asset-groups', { tenant_id: '00000', name: '图片', group_code: 'PIC' }],
    ['ucsdb-admin-menus', { menu_id: 'reports' }],
    ['uni-id-permissions', { permission_id: 'READ_REPORTS' }],
    ['ucsdb-dict-types', { dict_code: 'COLOR' }],
    ['ucsdb-dict-items', { dict_id: 'colors', value: 'red' }],
    ['ucsdb-tenants', { tenant_no: '10001' }],
    ['ucsdb-product-packages', { package_code: 'A0001' }]
  ]) {
    await source.collection(table).add({ ...data, is_deleted: true })
    await assert.rejects(db.collection(table).add(data), { errMsg: /回收站/ })
  }
  const foreign = guardUniqueWrites(source, source, { tenantId: 'other', isAdmin: true })
  await assert.rejects(foreign.collection('ucsdb-app-list').add({ appid: 'demo' }), { errCode: 'APP_ID_EXISTS' })
  const item = { dict_id: 'another', value: 'red' }
  const { id } = await db.collection('ucsdb-dict-items').add(item)
  await assert.rejects(db.collection('ucsdb-dict-items').add(item), { errCode: 'DICT_VALUE_EXISTS' })
  assert.equal(await db.writeUnique('ucsdb-dict-items', item, id, async () => true), true)
  await assert.rejects(db.writeUnique('ucsdb-asset-groups', { name: '视频' }, 'edit', async () => {
    await source.collection('ucsdb-asset-groups').add({ tenant_id: '00000', name: '视频', group_code: 'VIDEO', is_deleted: true })
    throw { errMsg: 'document is already exists' }
  }), { errCode: 'GROUP_NAME_RECYCLED' })
  await assert.rejects(db.writeUnique('ucsdb-asset-groups', { name: '文件' }, 'edit', async () => {
    throw new Error('timeout')
  }), /timeout/)
  await assert.rejects(db.writeUnique('ucsdb-asset-groups', { name: '其他' }, 'edit', async () => {
    throw { errMsg: 'document is already exists' }
  }), { errMsg: '素材分组数据已存在，请刷新后重试。' })
})


test('业务编码统一格式、大小写及数据库约束', () => {
  const normalize = require('ucs-admin-common').businessCode
  const schemas = [
    ['department', 'department_code'], ['dict-types', 'dict_code'],
    ['product-packages', 'package_code'], ['asset-groups', 'group_code']
  ].map(([table, field]) => {
    const schema = require(path.join(root, '../../database', 'ucsdb-' + table + '.schema.json'))
    assert.ok(schema.required.includes(field))
    return new RegExp(schema.properties[field].pattern)
  })
  for (const value of ['a', 'a_0-B', 'x'.repeat(32)]) {
    const code = normalize(value, '编码')
    assert.equal(code, value.toUpperCase())
    for (const pattern of schemas) assert.ok(pattern.test(code))
  }
  for (const value of ['', '1A', '_A', '-A', 'A B', 'ß', 'A*', 'A'.repeat(33)]) {
    assert.throws(() => normalize(value, '编码'))
    for (const pattern of schemas) assert.ok(!pattern.test(value))
  }
})

function memoryDatabase() {
  const tables = new Map()
  let sequence = 0
  const removeField = Symbol('removeField')
  const command = {
    aggregate: { sum: value => value },
    and: operands => row => operands.every(filter => matches(row, filter)),
    or: operands => row => operands.some(filter => matches(row, filter)),
    exists: exists => value => exists === (value !== undefined),
    in: values => value => Array.isArray(value) ? value.some(entry => values.includes(entry)) : values.includes(value),
    neq: expected => value => value !== expected,
    nin: values => value => Array.isArray(value) ? value.every(entry => !values.includes(entry)) : !values.includes(value),
    inc: amount => ({ increment: amount }),
    remove: () => removeField
  }
  function matches(row, filter) {
    return typeof filter === 'function' ? filter(row) : Object.entries(filter).every(([key, value]) => {
      if (typeof value === 'function') return value(row[key])
      if (value instanceof RegExp) return value.test(row[key])
      return row[key] === value
    })
  }
  function collection(name) {
    if (!tables.has(name)) tables.set(name, new Map())
    const table = tables.get(name)
    function query(filter = {}, fields, offset = 0, limit = 100) {
      const selected = () => [...table.values()].filter(row => matches(row, filter)).slice(offset, offset + limit)
      return {
        aggregate() {
          let rows = [...table.values()]
          const field = (row, key) => key.slice(1).split('.').reduce((value, part) => value[part], row)
          return {
            match(value) { rows = rows.filter(row => matches(row, value)); return this },
            unwind(key) {
              rows = rows.flatMap(row => field(row, key).map(value => ({ ...row, [key.slice(1)]: value })))
              return this
            },
            group({ _id, count }) {
              const groups = new Map()
              for (const row of rows) {
                const id = typeof _id === 'string' ? field(row, _id)
                  : Object.fromEntries(Object.entries(_id).map(([key, path]) => [key, field(row, path)]))
                const key = JSON.stringify(id)
                const entry = groups.get(key) || { _id: id }
                if (count) entry.count = (entry.count || 0) + count
                groups.set(key, entry)
              }
              rows = [...groups.values()]
              return this
            },
            limit(value) { rows = rows.slice(0, value); return this },
            async end() {
              return { data: rows }
            }
          }
        },
        where: where => query(command.and([filter, where]), fields, offset, limit),
        doc: id => query({ _id: id }),
        field: fields => query(filter, fields, offset, limit),
        orderBy: () => query(filter, fields, offset, limit),
        skip: offset => query(filter, fields, offset, limit),
        limit: limit => query(filter, fields, offset, limit),
        async count() { return { total: [...table.values()].filter(row => matches(row, filter)).length } },
        async get() {
          return { data: selected().map(row => structuredClone(fields
            ? Object.fromEntries(Object.entries(row).filter(([key]) => fields[key] || key === '_id'))
            : row)) }
        },
        async add(value) {
          const id = value._id || 'id-' + ++sequence
          if (table.has(id) || (name === 'ucsdb-tenants' && [...table.values()].some(row => row.tenant_no === value.tenant_no)))
            throw new Error('duplicate')
          table.set(id, structuredClone({ is_deleted: false, ...value, _id: id }))
          return { id }
        },
        async update(patch) {
          const rows = selected()
          for (const row of rows) {
            for (const [key, value] of Object.entries(patch)) {
              if (value === removeField) delete row[key]
              else row[key] = value?.increment ? (row[key] || 0) + value.increment : structuredClone(value)
            }
          }
          return { updated: rows.length }
        },
        async remove() {
          const rows = selected()
          rows.forEach(row => table.delete(row._id))
          return { deleted: rows.length }
        }
      }
    }
    return query()
  }
  return { command, collection, async startTransaction() {
    const snapshot = structuredClone(tables)
    const transactionCollection = name => {
      const raw = collection(name)
      return { ...raw, doc(id) {
        const ref = raw.doc(id)
        return { ...ref, async get() { return { data: (await ref.get()).data[0] ?? null } } }
      } }
    }
    return { collection: transactionCollection, async commit() {}, async rollback() {
      for (const [name, table] of tables) {
        table.clear()
        for (const [id, row] of snapshot.get(name) || []) table.set(id, row)
      }
    } }
  } }
}

test('标准业务模板：公共字段与新增、修改、软删除、恢复的审计数据一致', async () => {
  const template = path.join(root, '../../../templates/business')
  const { base, softDelete } = require(path.join(template, 'config/common-fields.example.json'))
  const schema = require(path.join(template, 'database/product.schema.json'))
  const fields = { ...base.properties, ...softDelete.properties }
  for (const [key, definition] of Object.entries(fields)) {
    assert.deepEqual(schema.properties[key], definition)
    assert.equal(schema.required.includes(key), [...base.required, ...softDelete.required].includes(key))
  }
  assert.equal(fields.is_deleted.defaultValue, false)
  const source = memoryDatabase()
  const data = actor => require('ucs-admin-common/lib/business-data').businessData(
    source, { tenantId: 'A', uid: 'effective' }, { uid: actor, name: actor + '姓名' }, ['product'], ['product'])
  const product = data('creator').db.collection('product')
  const { id } = await product.add({ name: '测试', product_code: 'TEST' })
  const read = async () => (await source.collection('product').doc(id).get()).data[0]
  const created = await read()
  for (const key of schema.required) assert.ok(Object.hasOwn(created, key), key)
  assert.equal(created.is_deleted, false)
  assert.equal(created.create_date, created.update_date)
  assert.equal(created.create_id, created.update_id)
  assert.equal(created.create_name, created.update_name)
  assert.equal(created.delete_date, undefined)
  const editor = data('editor').db.collection('product').doc(id)
  for (const key of ['create_name', 'update_date', 'delete_id', 'is_deleted']) {
    assert.throws(() => editor.update({ [key]: 'forged' }))
  }
  await editor.update({ name: '修改' })
  assert.equal((await read()).update_id, 'editor')
  await editor.remove()
  const deleted = await read()
  assert.equal(deleted.is_deleted, true)
  assert.equal(deleted.delete_date, deleted.update_date)
  await data('restorer').restore('product', id)
  const restored = await read()
  assert.equal(restored.is_deleted, false)
  assert.equal(restored.create_date, created.create_date)
  assert.equal(restored.delete_date, deleted.delete_date)
  for (const [action, actor] of Object.entries({ create: 'creator', update: 'restorer', delete: 'editor' })) {
    assert.equal(restored[action + '_id'], actor)
    assert.equal(restored[action + '_name'], actor + '姓名')
    assert.ok(Number.isFinite(restored[action + '_date']))
    assert.equal(fields[action + '_date'].bsonType, 'timestamp')
  }
})

test('独立商品云对象按租户分页、编码防重、逻辑删除和恢复', async () => {
  const product = require(path.join(root, '../../../templates/business/cloudfunctions/product-co/index.obj.js'))
  const { businessData } = require('ucs-admin-common/lib/business-data')
  const source = memoryDatabase()
  function context(tenantId, permissions) {
    const actor = { uid: 'operator', name: '实际管理员' }
    const admin = businessData(source, { tenantId }, actor, ['product', 'other'], ['product'])
    admin.hasPermission = id => !permissions || permissions.includes(id)
    admin.checkPermission = id => { if (!admin.hasPermission(id)) throw new Error('无权限') }
    return { admin }
  }
  const a = context('A'), b = context('B'), viewer = context('A', ['READ_PRODUCT'])
  const input = { product_code: 'ab-1', name: '商品 [A]', tenant_id: 'B', create_id: 'forged' }
  await assert.rejects(product.createProduct.call(viewer, input), /无权限/)
  const { id } = await product.createProduct.call(a, input)
  await product.createProduct.call(b, input)
  await assert.rejects(product.createProduct.call(a, input), { errCode: 'BUSINESS_DUPLICATE' })
  await assert.rejects(product.updateProduct.call(b, { _id: id, name: '越权' }))
  await assert.rejects(product.deleteProduct.call(b, { _id: id }))
  await assert.rejects(product.updateProduct.call(a, { _id: id, name: '修改', product_code: 'NEW' }))
  await product.updateProduct.call(a, { _id: id, name: '修改 [A]' })
  await product.createProduct.call(a, { name: '其他', product_code: 'abcd' })
  const page = await product.listProducts.call(viewer, { keyword: '[A]', pageSize: 1, page: 5 })
  assert.equal(page.total, 1)
  assert.equal(page.page, 1)
  assert.equal(page.data[0].product_code, 'AB-1')
  assert.equal(page.auth.delete, false)
  assert.equal(page.data[0].create_id, undefined)
  await assert.rejects(product.listProducts.call(a, { pageSize: 101 }))
  const items = a.admin.db.collection('product')
  assert.throws(() => items.doc(id).update({ is_deleted: true }))
  await product.deleteProduct.call(a, { _id: id })
  assert.equal((await items.doc(id).get()).data.length, 0)
  assert.equal((await product.listProducts.call(a)).total, 1)
  await assert.rejects(product.createProduct.call(a, input), { errCode: 'BUSINESS_RECYCLED' })
  await assert.rejects(product.listDeletedRecords.call(viewer), /无权限/)
  await assert.rejects(product.restoreRecord.call(viewer, { _id: id }), /无权限/)
  assert.equal((await product.listDeletedRecords.call(b)).pagination.count, 0)
  await assert.rejects(product.restoreRecord.call(b, { _id: id }))
  const trash = await product.listDeletedRecords.call(a)
  assert.equal(trash.data[0].delete_name, '实际管理员')
  assert.equal(trash.data[0].code, 'AB-1')
  const tx = await a.admin.db.startTransaction()
  await assert.rejects(tx.collection('product').doc(id).update({ name: '已删除' }))
  await tx.rollback()
  await assert.rejects(a.admin.restore('product', id, { validate() { throw new Error('父记录已停用') } }), /父记录/)
  await product.restoreRecord.call(a, { _id: id })
  await assert.rejects(product.restoreRecord.call(a, { _id: id }))
  const [row] = (await items.doc(id).get()).data
  assert.equal(row.tenant_id, 'A')
  assert.equal(row.create_id, 'operator')
  assert.equal(row.delete_id, 'operator')
  assert.equal(row.is_deleted, false)
  const filtered = await require('ucs-admin-common').listPage(a.admin.db, 'product',
    { keyword: 'AB' }, ['product_code'], [['_id', 'asc']], { where: { _id: id } })
  assert.deepEqual(filtered.data.map(item => item._id), [id])
  const deletion = await a.admin.db.startTransaction()
  await deletion.collection('product').doc(id).remove()
  await deletion.commit()
  assert.equal((await items.doc(id).get()).data.length, 0)
  assert.equal((await product.listDeletedRecords.call(a)).pagination.count, 1)
  await assert.rejects(a.admin.restore('other', id))
  await assert.rejects(a.admin.writeUnique('product', { product_code: 'RACE' }, null, () => {
    throw new Error('duplicate key')
  }), { errCode: 'BUSINESS_DUPLICATE' })
})

test('标准业务模板：页面、表单、回收站与独立云对象契约一致', async () => {
  const compiler = require('vue/compiler-sfc')
  const { ref, reactive, computed } = require('vue')
  const adminRoot = path.resolve(root, '../../..')
  const template = path.join(adminRoot, 'templates/business')
  const read = file => fs.readFileSync(path.join(adminRoot, file), 'utf8')
  const config = key => require(path.join(template, 'config', key + '.example.json'))
  const [route] = config('pages').pages
  const [menu] = config('menu')
  const permissions = config('permissions')
  assert.equal(menu.url, '/' + route.path)
  assert.equal(menu.name, route.style.navigationBarTitleText)
  assert.equal(menu.feature_scope, 'product')
  assert.ok(menu.enable && menu.client_type.includes('pc'))
  assert.ok(permissions.every(item => item.menu_id === menu.menu_id && !item.is_deleted))

  // Execute the actual Vue setup functions and cloud methods. Replace UI, transport and storage only.
  const grants = new Set(permissions.map(item => item.permission_id))
  const checked = new Set()
  const expected = {
    listProducts: 'READ_PRODUCT', createProduct: 'CREATE_PRODUCT', updateProduct: 'UPDATE_PRODUCT',
    deleteProduct: 'DELETE_PRODUCT', listDeletedRecords: 'DELETE_PRODUCT', restoreRecord: 'DELETE_PRODUCT'
  }
  const admin = require('ucs-admin-common/lib/business-data').businessData(
    memoryDatabase(), { tenantId: 'A' }, { uid: 'manager', name: '测试员' }, ['product'], ['product'])
  admin.hasPermission = key => grants.has(key)
  admin.checkPermission = key => {
    assert.ok(grants.has(key), '权限示例缺少 ' + key)
    checked.add(key)
  }
  const calls = []
  function importTenantAdmin(name) {
    const folder = path.join(template, 'cloudfunctions', name)
    assert.equal(require(path.join(folder, 'package.json')).name, name)
    const methods = require(path.join(folder, 'index.obj.js'))
    return Object.fromEntries(Object.entries(methods).map(([method, fn]) => [method, async params => {
      calls.push([method, JSON.parse(JSON.stringify(params))])
      const checkPermission = key => {
        assert.equal(key, expected[method], method)
        admin.checkPermission(key)
      }
      const result = await fn.call({ admin: { ...admin, checkPermission } }, params)
      assert.equal(result.errCode, 0)
      return result
    }]))
  }
  const context = {
    AdminDialog: {}, usePaginationProps: () => ({}), ref, reactive, computed, importTenantAdmin, AdminRecycleTools: {}, ProductEditor: {}, onMounted() {}, onBeforeUnmount() {},
    ElMessageBox: { confirm: async () => true }, ElMessage: { success() {} },
    tableLoadError(e) { throw e }, describeRequestError(e) { throw e }
  }
  for (const file of ['pagination', 'business-code']) {
    const source = read('common/' + file + '.js').replace(/^import .*$/gm, '')
    const names = [...source.matchAll(/export (?:function|const) (\w+)/g)].map(match => match[1])
    Object.assign(context, vm.runInNewContext(source.replace(/^export /gm, '') + '\n({' + names + '})', context))
  }
  const events = []
  function setup(filename, props = {}) {
    const { descriptor, errors } = compiler.parse(read(filename), { filename })
    assert.deepEqual(errors, [])
    const script = compiler.compileScript(descriptor, { id: 'test', genDefaultAs: 'component' })
    const view = compiler.compileTemplate({ source: descriptor.template.content, filename, id: 'test',
      compilerOptions: { bindingMetadata: script.bindings } })
    assert.deepEqual(view.errors, [])
    const component = vm.runInNewContext(script.content.replace(/^import .*$/gm, '') + '\ncomponent', { ...context })
    return component.setup(props, { expose() {}, emit: event => events.push(event) })
  }
  const page = setup('templates/business/' + route.path + '.vue')
  const editor = row => setup('templates/business/pages/product/components/product-editor.vue', { api: page.api, row })
  const create = editor(null)
  create.formRef.value = { validate: async () => true }
  Object.assign(create.form, { name: ' 商品A ', product_code: create.uppercaseCode('abc-01') })
  await Promise.all([create.save(), create.save()])
  assert.deepEqual(calls, [['createProduct', { name: '商品A', product_code: 'ABC-01' }]])
  page.keyword.value = ' ABC-01 '
  await page.search()
  assert.deepEqual(calls.at(-1), ['listProducts', { keyword: 'ABC-01', page: 1, pageSize: 20 }])
  assert.equal(page.pagination.count, 1)
  assert.deepEqual({ ...page.auth.value }, { read: true, create: true, update: true, delete: true })
  const [row] = page.rows.value
  assert.ok(row._id && row.create_date)
  assert.equal(row.name, '商品A')
  const edit = editor(row)
  assert.equal(edit.form.product_code, 'ABC-01')
  edit.form.name = '商品B'
  assert.equal(row.name, '商品A')
  edit.formRef.value = { validate: async () => true }
  await edit.save()
  assert.deepEqual(calls.at(-1), ['updateProduct', { _id: row._id, name: '商品B' }])
  await page.remove(row)
  assert.equal(page.pagination.count, 0)
  const bin = setup('components/ucs-admin-recycle-bin/ucs-admin-recycle-bin.vue',
    { objectName: page.objectName, kind: 'product', title: menu.name })
  await bin.load()
  assert.equal(bin.page.count, 1)
  assert.equal(bin.canRestore.value, true)
  assert.equal(bin.rows.value[0].name, '商品B')
  await bin.restore(bin.rows.value[0])
  assert.equal(bin.page.count, 0)
  await page.load()
  assert.equal(page.rows.value[0]._id, row._id)
  assert.deepEqual(events, ['saved', 'saved', 'restored'])
  assert.deepEqual(checked, grants)
  assert.deepEqual(new Set(calls.map(([method]) => method)), new Set(Object.keys(expected)))
  grants.clear()
  grants.add('READ_PRODUCT')
  await page.load()
  assert.deepEqual({ ...page.auth.value }, { read: true, create: false, update: false, delete: false })
  const count = calls.length
  await page.remove(page.rows.value[0])
  assert.equal(calls.length, count)
})

test('登录链接识别有效租户，重新登录链接携带原租户号', async () => {
  const db = memoryDatabase()
  const tenants = db.collection('ucsdb-tenants')
  await db.collection('ucsdb-product-packages').add({ _id: 'package', package_code: 'BASE' })
  const tenant = { _id: 'tenant-a', tenant_no: '00001', name: '测试企业', type: 'enterprise', enabled: true, product_package_codes: ['BASE'] }
  await tenants.add(tenant)
  assert.equal((await resolveEntryTenantInfo(db, '00001')).name, '测试企业')
  assert.equal(await resolveEntryTenant(db, '00001'), tenant._id)
  assert.equal((await resolveEntryTenantInfo(db, '00000')).tenant_no, '00000')
  await assert.rejects(resolveEntryTenantInfo(db, 'bad'), { errCode: 'TENANT_INVALID' })
  await assert.rejects(resolveEntryTenantInfo(db, '99999'), { errCode: 'TENANT_NOT_FOUND' })
  await tenants.doc(tenant._id).update({ enabled: false })
  await assert.rejects(resolveEntryTenantInfo(db, '00001'), { errCode: 'TENANT_DISABLED' })
  await tenants.doc(tenant._id).update({ enabled: true, product_package_codes: [] })
  assert.equal((await getLoginTenantInfo(db, '00001')).login_status, 'available')
  assert.equal(await resolveEntryTenant(db, '00001'), tenant._id)
  await tenants.doc(tenant._id).update({ product_package_codes: ['missing'] })
  await assert.rejects(resolveEntryTenantInfo(db, '00001'), { errCode: 'TENANT_PACKAGE_UNAVAILABLE' })
  assert.equal((await getLoginTenantInfo(db, '00001')).login_status, 'unavailable')

  const source = fs.readFileSync(path.resolve(__dirname, '../uni_modules/ucs-design-admin/common/login-tenant.js'), 'utf8')
  const storage = new Map()
  const uni = { getStorageSync: key => storage.get(key), setStorageSync: (key, value) => storage.set(key, value), removeStorageSync: key => storage.delete(key) }
  const { loginPath, rememberLoginTenant, getLoginRedirectUrl } = vm.runInNewContext(
    source.replace(/^export /gm, '') + '\n({ loginPath, rememberLoginTenant, getLoginRedirectUrl })', { uni }
  )
  assert.equal(getLoginRedirectUrl(), loginPath)
  rememberLoginTenant('00000')
  assert.equal(getLoginRedirectUrl('/example'), `${loginPath}?tenant_no=00000&uniIdRedirectUrl=%2Fexample`)
  rememberLoginTenant('00001')
  assert.equal(getLoginRedirectUrl(), `${loginPath}?tenant_no=00001`)
  rememberLoginTenant('invalid')
  assert.equal(getLoginRedirectUrl(), loginPath)
})

test('复制租户登录地址只保留部署路径和指定租户号', () => {
  const source = fs.readFileSync(path.resolve(__dirname, '../uni_modules/ucs-design-admin/common/login-tenant.js'), 'utf8')
  const location = new URL('http://localhost:5173/#/platform/tenant')
  const tenantLoginUrl = vm.runInNewContext(source.replace(/^export /gm, '') + '\ntenantLoginUrl', { URL, location })
  assert.equal(tenantLoginUrl('00000'), 'http://localhost:5173/?tenant_no=00000')
  location.href = 'https://example.com/admin/?tenant_no=00000&desktop=1#/platform/tenant'
  assert.equal(tenantLoginUrl('00001'), 'https://example.com/admin/?tenant_no=00001')
  assert.throws(() => tenantLoginUrl('1'), /租户号无效/)
})

test('启用的内置页面及全部操作自动进入无角色、无产品包和代管快照，停用后重新计算', async t => {
  const db = memoryDatabase()
  const previous = global.uniCloud
  global.uniCloud = { database: () => db }
  t.after(() => { global.uniCloud = previous })
  const tenant = { _id: 'org', type: 'enterprise', enabled: true, product_package_codes: [] }
  await db.collection('ucsdb-tenants').add(tenant)
  const menus = db.collection('ucsdb-admin-menus')
  const rights = db.collection('uni-id-permissions')
  const users = db.collection('uni-id-users')
  for (const tenant_id of ['00000', 'org']) {
    await users.add({ _id: tenant_id, tenant_id, role: [], account_type: 0 })
  }
  for (const feature_scope of ['builtin', 'product', 'platform']) {
    await menus.add({ _id: feature_scope, menu_id: feature_scope, menu_type: 1, feature_scope, enable: true })
    await rights.add({ menu_id: feature_scope, permission_id: 'READ_' + feature_scope })
  }
  await rights.add({ menu_id: 'builtin', permission_id: 'OLD', is_deleted: true })
  await rights.add({ menu_id: 'builtin', permission_id: 'CREATE_example' })
  const scope = uid => resolveTenantScope(db, uid, 'test')
  const check = (actor, expected) => {
    assert.deepEqual(actor.menuIds, expected.length ? ['builtin'] : [])
    assert.deepEqual([...actor.permissions].sort(), [...expected].sort())
  }
  const initial = ['CREATE_example', 'READ_builtin']
  const platform = await scope('00000')
  check(platform, initial)
  check(await scope('org'), initial)
  const delegated = await enterpriseScope(db, platform, tenant, 'session')
  check(delegated, initial)
  assert.equal(delegated.tenantId, 'org')
  let issue
  installAdminTokenIssuer({
    issueAdminScope: true, getUniversalClientInfo: () => ({ appId: 'test' }),
    uniIdCommon: { setInterceptor(_name, interceptor) { issue = interceptor } }
  })
  const snapshot = async uid => JSON.parse(Buffer.from((await issue({ uid })).ucsAdmin, 'base64url'))
  const original = await snapshot('org')
  check(original, initial)
  await rights.add({ menu_id: 'builtin', permission_id: 'UPDATE_example' })
  for (const uid of ['00000', 'org']) check(await snapshot(uid), [...initial, 'UPDATE_example'])
  check(original, initial)
  const roles = db.collection('uni-id-roles')
  await roles.add({ tenant_id: '00000', role_id: 'legacy', menu_ids: ['builtin'], permission: ['READ_builtin'] })
  await users.doc('00000').update({ role: ['legacy'] })
  check(await scope('00000'), [...initial, 'UPDATE_example'])
  await users.add({ _id: 'target', tenant_id: 'org', role: ['member'], account_type: 0 })
  await rights.add({ menu_id: 'builtin', permission_id: 'ENTER_USER_DELEGATION' })
  const { effectiveScope } = require('ucs-admin-common').userDelegation
  const context = { loginAdminScope: { uid: 'org' }, adminScope: {}, getUniversalClientInfo: () => ({ appId: 'test' }) }
  check(await effectiveScope(context, db, 'target'), [...initial, 'ENTER_USER_DELEGATION', 'UPDATE_example'])
  await assert.rejects(effectiveScope(context, db, '00000'), { errCode: 'USER_DELEGATION_FORBIDDEN' })
  await menus.doc('builtin').update({ enable: false })
  await assert.rejects(effectiveScope(context, db, 'target'), { errCode: 'USER_DELEGATION_FORBIDDEN' })
  for (const uid of ['00000', 'org']) check(await scope(uid), [])
  await menus.doc('builtin').update({ enable: true, feature_scope: 'product' })
  check(await scope('org'), [])
  check(await scope('00000'), ['READ_builtin'])
})

test('登录仅签发当前有效权限快照，产品包缩减和恢复均不改写角色', async t => {
  const db = memoryDatabase()
  const roles = db.collection('uni-id-roles')
  await db.collection('ucsdb-tenants').add({
    _id: 'tenant-a', type: 'enterprise', enabled: true, product_package_codes: ['FIRST', 'SECOND']
  })
  const packages = db.collection('ucsdb-product-packages')
  await packages.add({ _id: 'first', package_code: 'FIRST', menu_ids: ['paused'] })
  await packages.add({ _id: 'second', package_code: 'SECOND', menu_ids: ['active'] })
  for (const [menu_id, enable] of [['active', true], ['paused', false], ['removed', true]]) {
    await db.collection('ucsdb-admin-menus').add({ menu_id, enable, menu_type: 1, feature_scope: 'product' })
    await db.collection('uni-id-permissions').add({ menu_id, permission_id: `read-${menu_id}` })
  }
  const grants = { menu_ids: ['active', 'paused', 'removed'], permission: ['read-active', 'read-paused', 'read-removed', 'deleted'] }
  await roles.add({ _id: 'bound', role_id: 'reader', tenant_id: 'tenant-a', ...grants })
  await roles.add({ _id: 'unbound', role_id: 'editor', tenant_id: 'tenant-a', ...grants })
  await roles.add({ _id: 'other', role_id: 'reader', tenant_id: 'tenant-b', ...grants })
  const user = { _id: 'user-a', tenant_id: 'tenant-a', account_type: 0, role: ['reader'] }
  const tenant = (await db.collection('ucsdb-tenants').doc(user.tenant_id).get()).data[0]
  const reads = []
  const previous = global.uniCloud
  let transactions = 0
  global.uniCloud = { database: () => ({ ...db, collection(name) {
    reads.push(name)
    return db.collection(name)
  }, startTransaction() {
    transactions++
    return db.startTransaction()
  } }) }
  t.after(() => { global.uniCloud = previous })
  let issue
  installAdminTokenIssuer({
    issueAdminScope: true, adminLoginUser: user, entryTenant: tenant,
    getUniversalClientInfo: () => ({ appId: 'test' }),
    uniIdCommon: { setInterceptor(_name, interceptor) { issue = interceptor } }
  })

  const originalRoles = JSON.stringify((await roles.get()).data)
  const decode = token => JSON.parse(Buffer.from(token.ucsAdmin, 'base64url'))
  const login = async () => {
    const token = await issue({ uid: user._id })
    assert.equal(JSON.stringify((await roles.get()).data), originalRoles)
    assert.equal(transactions, 0)
    return token
  }
  const token = await login()
  assert.deepEqual(decode(token).menuIds, ['active'])
  assert.deepEqual(decode(token).permissions, ['read-active'])
  assert.deepEqual(reads.sort(), ['ucsdb-admin-menus', 'ucsdb-product-packages', 'uni-id-permissions', 'uni-id-roles'].sort())
  await packages.doc('second').update({ menu_ids: [] })
  const reduced = decode(await login())
  assert.deepEqual(reduced.menuIds, [])
  assert.deepEqual(reduced.permissions, [])
  assert.deepEqual(decode(token).permissions, ['read-active'])

  await packages.doc('second').update({ menu_ids: ['active', 'removed'] })
  const restored = decode(await login())
  assert.deepEqual(restored.menuIds.sort(), ['active', 'removed'])
  assert.deepEqual(restored.permissions.sort(), ['read-active', 'read-removed'])
})

test('代管到期按层级退出，过期凭证不会发给云函数', async () => {
  const source = fs.readFileSync(path.resolve(root, '../../../common/tenant-session.js'), 'utf8')
    .replace(/^import .*$/m, '').replaceAll('export ', '')
  const store = { menuVersion: 0 }
  const redirects = []
  let timeout, calls = 0, now = 10
  const browser = vm.runInNewContext(source + '\n({ createTenantAdmin, setDelegation, tenantListRoute, systemUserRoute })', {
    store, Date: { now: () => now }, setTimeout: callback => { timeout = callback },
    clearTimeout: () => {}, sessionStorage: { getItem() {}, setItem() {}, removeItem() {} },
    uni: { redirectTo: ({ url }) => redirects.push(url) },
    uniCloud: { getCurrentUserInfo: () => ({ uid: 'operator' }),
      importObject: () => ({ listUsers: async () => { calls++; return { errCode: 0 } } }) }
  })
  const api = browser.createTenantAdmin('uni-id-co', request => request())
  const tenant = { delegationToken: 'tenant', tokenExpired: 30 }
  browser.setDelegation({ userDelegationToken: 'employee', tokenExpired: 20, parent: tenant })
  now = 20
  timeout()
  assert.equal(store.delegation, tenant)
  assert.deepEqual(redirects, [browser.systemUserRoute])
  await api.listUsers()
  now = 30
  await assert.rejects(api.listUsers(), { errCode: 'TENANT_SESSION_INVALID' })
  assert.equal(calls, 1)
  assert.equal(store.delegation, null)
  assert.deepEqual(redirects, [browser.systemUserRoute, browser.tenantListRoute])
})

test('个人中心只读本人授权，限制修改字段并隔离登录记录', async () => {
  const db = memoryDatabase()
  const personal = require(path.join(root, 'module/admin/personal-methods'))
  const scope = { uid: 'me', tenantId: 'a', tenant: { name: '甲', tenant_no: '00001' } }
  const ctx = { adminDb: scopedDatabase(db, scope), adminScope: scope, authInfo: { uid: 'me' } }
  const users = db.collection('uni-id-users')
  await users.add({ _id: 'me', tenant_id: 'a', account_type: 0, username: 'test', password: 'secret',
    role: ['staff'], department_id: 'sales', nickname: '原名' })
  await db.collection('uni-id-roles').add({ tenant_id: 'b', role_id: 'staff', role_name: '其他租户员工' })
  await db.collection('uni-id-roles').add({ tenant_id: 'a', role_id: 'staff', role_name: '员工' })
  await db.collection('ucsdb-department').add({ tenant_id: 'a', _id: 'sales', name: '销售部' })
  const web = { ...ctx, clientPlatform: 'web', configUtils: { getOauthConfig: () => ({ appid: 'wx-test', appsecret: 'private' }) } }
  assert.deepEqual((await personal.getPersonalProfile.call(web)).data.platforms,
    [{ provider: 'weixin', appid: 'wx-test', bound: false, status: 'available' },
      { provider: 'qq', bound: false, status: 'unsupported' }])
  const disabled = { ...web, configUtils: { getOauthConfig() { throw new Error('Config param required: web.oauth.weixin-web') } } }
  assert.deepEqual((await personal.getPersonalProfile.call(disabled)).data.platforms[0],
    { provider: 'weixin', bound: false, status: 'unconfigured' })
  await assert.rejects(personal.changePersonalBinding.call(disabled, { provider: 'weixin', action: 'bind' }),
    { errMsg: '当前平台未开放授权' })
  await assert.rejects(personal.changePersonalBinding.call(web, { provider: 'qq', action: 'bind' }))
  await assert.rejects(personal.getPersonalProfile.call({ ...web, adminScope: { ...scope, sessionId: 's' } }))
  await users.doc('me').update({ wx_openid: { web: 'hidden' } })
  assert.equal((await personal.getPersonalProfile.call(web)).data.platforms[0].bound, true)
  assert.equal((await personal.getPersonalProfile.call(disabled)).data.platforms[0].bound, true)
  const { data } = await personal.getPersonalProfile.call(ctx)
  assert.equal(JSON.stringify(data).includes('hidden'), false)
  assert.deepEqual(data.roles, ['员工'])
  assert.equal(data.departmentName, '销售部')
  assert.equal(Object.hasOwn(data, 'password'), false)
  assert.equal(data.hasPassword, true)
  for (const patch of [{ uid: 'other' }, { role: ['admin'] }, { department_id: [] }, { mobile: '13900000000' },
    { tenant_id: 'b' }, { nickname: ' ' }, { avatar: 'invalid' }, { gender: 9 }]) {
    await assert.rejects(personal.savePersonalProfile.call(ctx, patch), { errCode: 'PROFILE_INVALID' })
  }
  await personal.savePersonalProfile.call(ctx, { nickname: ' 新姓名 ', gender: 2, avatar: 'cloud://avatar' })
  const saved = (await users.doc('me').get()).data[0]
  assert.equal(saved.nickname, '新姓名')
  assert.equal(saved.gender, 2)
  assert.equal(saved.avatar, 'cloud://avatar')
  assert.deepEqual(saved.role, ['staff'])
  await db.collection('ucsdb-app-list').add({ tenant_id: 'a', appid: 'profile-app', name: '管理后台' })
  for (const [tenant_id, user_id] of [['a', 'me'], ['a', 'other'], ['b', 'me']]) {
    await db.collection('uni-id-log').add({ tenant_id, user_id, appid: 'profile-app', type: 'login', create_date: 1 })
  }
  const logs = await personal.listPersonalLogs.call(ctx, { uid: 'other' })
  assert.equal(logs.pagination.count, 1)
  assert.equal(logs.logs.length, 1)
  assert.equal(logs.logs[0].app_name, '管理后台')
  for (const extra of [{ sessionId: 's' }, { userDelegationId: 'd' }, { uid: 'different' }]) {
    await assert.rejects(personal.getPersonalProfile.call({ ...ctx, adminScope: { ...scope, ...extra } }),
      { errCode: 'TENANT_ACCESS_FORBIDDEN' })
  }
  await users.doc('me').update({ is_root: true })
  assert.equal((await personal.getPersonalProfile.call(ctx)).data.is_root, true)
  assert.equal((await personal.listPersonalLogs.call(ctx)).pagination.count, 1)
  await assert.rejects(personal.changePersonalMobile.call(ctx, { mobile: '13900000000', code: '000000' }),
    { errCode: 'USER_ADMIN_FORBIDDEN' })
})

test('个人中心换绑手机号需验证新号码，且不能占用同租户其他系统用户的号码', async t => {
  const db = memoryDatabase()
  const personal = require(path.join(root, 'module/admin/personal-methods'))
  const scope = { uid: 'me', tenantId: 'a' }
  const ctx = { adminDb: scopedDatabase(db, scope), adminScope: scope, authInfo: { uid: 'me' }, entryTenantId: 'a' }
  const users = db.collection('uni-id-users')
  await db.collection('ucsdb-tenants').add({ _id: 'a' })
  await users.add({ _id: 'me', tenant_id: 'a', account_type: 0, mobile: '13900000000' })
  await users.add({ _id: 'other', tenant_id: 'a', account_type: 0, mobile: '13900000001' })
  const file = require.resolve(path.join(root, 'lib/utils/verify-mobile-binding'))
  const cached = require.cache[file]
  const previous = global.uniCloud
  global.uniCloud = { database: () => db }
  t.after(() => {
    global.uniCloud = previous
    if (cached) require.cache[file] = cached
    else delete require.cache[file]
  })
  require.cache[file] = { loaded: true, exports: async function ({ mobile, code }) {
    assert.equal(this.entryTenantId, 'a')
    if (code !== mobile.slice(-6)) throw { errCode: 'INVALID_CODE' }
  } }
  await assert.rejects(personal.changePersonalMobile.call(ctx, { mobile: '13900000002', code: '000002' }),
    { errCode: 'PROFILE_INVALID' })
  await assert.rejects(personal.sendPersonalMobileCode.call(ctx, { mobile: '13900000002' }), { errCode: 'PROFILE_INVALID' })
  const passwordFile = require.resolve(path.join(root, 'lib/utils/password'))
  const original = require.cache[passwordFile]
  t.after(() => {
    if (original) require.cache[passwordFile] = original
    else delete require.cache[passwordFile]
  })
  require.cache[passwordFile] = { loaded: true, exports: class {
    checkUserPassword({ password }) { return { success: password === 'correct' } }
  } }
  ctx.config = {}
  ctx.getUniversalClientInfo = () => ({})
  await users.doc('me').update({ password: 'hash' })
  const change = (mobile, code, password = 'correct') => personal.changePersonalMobile.call(ctx, { mobile, code, password })
  await assert.rejects(change('13900000002', '000002', 'wrong'), { errCode: 'PROFILE_INVALID' })
  await assert.rejects(change('13900000002', '000001'), { errCode: 'INVALID_CODE' })
  await assert.rejects(change('13900000001', '000001'), { errCode: 'SYSTEM_MOBILE_EXISTS' })
  assert.equal((await users.doc('me').get()).data[0].mobile, '13900000000')
  await change('13900000002', '000002')
  const saved = (await users.doc('me').get()).data[0]
  assert.equal(saved.mobile, '13900000002')
  assert.equal(saved.mobile_confirmed, 1)
  await users.add({ _id: 'new-user', tenant_id: 'a', account_type: 0 })
  const firstScope = { ...scope, uid: 'new-user' }
  const first = { ...ctx, adminDb: scopedDatabase(db, firstScope), adminScope: firstScope, authInfo: { uid: 'new-user' } }
  await personal.changePersonalMobile.call(first, { mobile: '13900000003', code: '000003' })
  assert.equal((await users.doc('new-user').get()).data[0].mobile, '13900000003')
})

test('系统用户操作按令牌授权，旧角色授权不拦截操作', async () => {
  const db = memoryDatabase()
  const users = db.collection('uni-id-users')
  const employee = { account_type: 0, tenant_id: 'tenant-a' }
  await users.add({ ...employee, _id: 'target', role: ['old'] })
  await users.add({ ...employee, _id: 'tenant-admin', role: ['admin'], department_id: 'a', mobile: '13900000000' })
  await users.add({ ...employee, _id: 'community-user', account_type: 1, mobile: '13900000000' })
  await users.add({ ...employee, _id: 'other-admin', tenant_id: '00000', role: ['admin'] })
  await users.add({ ...employee, _id: 'initial-admin', tenant_id: '00000', is_root: true, role: ['admin'] })
  await users.add({ ...employee, _id: 'foreign', tenant_id: 'tenant-b' })
  await db.collection('uni-id-roles').add({
    tenant_id: 'tenant-a', role_id: 'old', permission: ['OLD_PERMISSION'], menu_ids: ['old-menu']
  })
  const { createUserAdmin } = require(path.join(root, 'module/admin/user-admin'))
  const permissions = ['READ_UNI_ID_USERS', 'UPDATE_UNI_ID_USERS', 'DELETE_UNI_ID_USERS']
  const adminWith = claims => createUserAdmin({
    db: scopedDatabase(db, { tenantId: 'tenant-a', user: employee, permissions: claims, menuIds: [] }),
    uid: 'operator', appId: 'test'
  })
  const admin = adminWith(permissions)
  const customerAdmin = createUserAdmin({
    db: scopedDatabase(db, { tenantId: 'tenant-a', user: employee, permissions: ['READ_UNI_ID_CUSTOMERS'] }),
    uid: 'operator', appId: 'test', accountType: 1
  })
  assert.deepEqual((await customerAdmin.list({ keyword: '1390000' })).data.map(row => row._id), ['community-user'])
  const logs = db.collection('uni-id-log')
  await logs.add({ _id: 'own-login', tenant_id: 'tenant-a', user_id: 'target', type: 'login' })
  await logs.add({ _id: 'own-logout', tenant_id: 'tenant-a', user_id: 'target', type: 'logout' })
  await logs.add({ _id: 'other-tenant-login', tenant_id: 'tenant-b', user_id: 'target', type: 'login' })
  await logs.add({ _id: 'delegation-log', tenant_id: 'tenant-a', user_id: 'target', type: 'user-delegation' })
  const logViewer = adminWith(['READ_UNI_ID_USERS'])
  const profile = await logViewer.detail({ uid: 'target', view: 'profile' })
  assert.equal(Object.hasOwn(profile, 'logs'), false)
  const logView = await logViewer.detail({ uid: 'target', view: 'logs' })
  assert.equal(Object.hasOwn(logView, 'data'), false)
  assert.deepEqual(logView.logs.map(row => row._id), ['own-login', 'own-logout'])
  assert.deepEqual(logView.pagination, { current: 1, size: 20, count: 2 })
  const secondPage = await logViewer.detail({ uid: 'target', view: 'logs', current: 2, size: 1 })
  assert.deepEqual(secondPage.logs.map(row => row._id), ['own-logout'])
  assert.deepEqual(secondPage.pagination, { current: 2, size: 1, count: 2 })
  const outOfRange = await logViewer.detail({ uid: 'target', view: 'logs', current: 3, size: 1 })
  assert.deepEqual(outOfRange, secondPage)
  await assert.rejects(logViewer.detail({ uid: 'target', view: 'logs', size: 101 }), { errCode: 'USER_ADMIN_INVALID' })
  await assert.rejects(adminWith(['READ_UNI_ID_LOG']).detail({ uid: 'target', view: 'logs' }),
    { errCode: 'USER_ADMIN_FORBIDDEN' })
  const target = await admin.getUser('target')
  const setUserStatus = require(path.join(root, 'module/admin/set-user-status'))
  const changeStatus = (claims, uid, status) => setUserStatus.call({
    adminDb: scopedDatabase(db, { tenantId: 'tenant-a', user: employee, permissions: claims }),
    authInfo: { uid: 'operator' },
    getUniversalClientInfo: () => ({ appId: 'test' }),
    getMethodName: () => 'setUserStatus'
  }, { uid, status })
  await assert.rejects(changeStatus(['READ_UNI_ID_USERS'], 'target', 1), { errCode: 'USER_ADMIN_FORBIDDEN' })
  await assert.rejects(changeStatus(['UPDATE_UNI_ID_USERS'], 'community-user', 1), { errCode: 'USER_ADMIN_FORBIDDEN' })
  await assert.rejects(changeStatus(['UPDATE_UNI_ID_USERS'], 'foreign', 1), { errCode: 'ACCOUNT_IDENTITY_INVALID' })
  await changeStatus(['UPDATE_UNI_ID_USERS'], 'tenant-admin', 1)
  await changeStatus(['UPDATE_UNI_ID_USERS'], 'tenant-admin', 0)
  await changeStatus(['UPDATE_UNI_ID_USERS'], 'target', 1)
  const disabled = await admin.getUser('target')
  assert.equal(disabled.status, 1)
  assert.deepEqual(disabled.token, [])
  assert.ok(disabled.valid_token_date > 0)
  await changeStatus(['UPDATE_UNI_ID_USERS'], 'target', 0)
  assert.equal((await admin.getUser('target')).status, 0)
  await admin.validateChange({ uid: 'target', nickname: '新名称' }, target)
  await assert.rejects(admin.validateChange({ uid: 'target', nickname: ' ' }, target), { errMsg: '请输入姓名' })
  await assert.rejects(admin.validateChange({ uid: 'target', mobile: '' }, target), { errMsg: '请输入手机号' })
  const userOptions = await admin.options()
  assert.equal(Object.hasOwn(userOptions, 'roles'), false)
  assert.deepEqual((await admin.roleOptions()).data.map(role => role.role_id), ['old'])
  await assert.rejects(customerAdmin.roleOptions(), { errCode: 'USER_ADMIN_FORBIDDEN' })
  assert.equal(Object.hasOwn(userOptions, 'tags'), false)
  assert.equal(Object.hasOwn(await customerAdmin.options(), 'tags'), false)
  await admin.validateChange({ uid: 'target', role: [] }, target)
  await assert.rejects(adminWith(['CREATE_UNI_ID_USERS']).validateChange({ nickname: '新用户', gender: 1, role: ['old'] }),
    { errMsg: '绑定角色需要编辑系统用户权限' })
  const editor = adminWith(['UPDATE_UNI_ID_USERS'])
  await assert.rejects(logViewer.validateChange({ uid: 'target', password: 'NewPassword123' }, target), { errCode: 'USER_ADMIN_FORBIDDEN' })
  await editor.validateChange({ uid: 'target', password: 'NewPassword123' }, target)
  await editor.validateChange({ uid: 'tenant-admin', password: 'NewPassword123' }, await admin.getUser('tenant-admin'))
  await admin.validateChange({ uid: 'target', role: ['old'] }, target)
  assert.equal(Object.hasOwn((await admin.roleOptions()).data[0], 'permission'), false)
  await admin.validateChange({ uid: 'target', role: ['old'] }, { ...target, role: [] })
  await assert.rejects(admin.validateChange({ uid: 'target', role: ['admin'] }, target), { errMsg: '所选角色已不存在，请刷新后重新选择' })
  await assert.rejects(admin.removeAccount({ uid: 'foreign' }), { errCode: 'USER_ADMIN_NOT_FOUND' })
  await assert.rejects(adminWith(['UPDATE_UNI_ID_USERS']).removeAccount({ uid: 'tenant-admin' }), { errCode: 'USER_ADMIN_FORBIDDEN' })
  await assert.rejects(admin.removeAccount({ uid: 'community-user' }), { errCode: 'USER_ADMIN_FORBIDDEN' })
  assert.equal((await admin.removeAccount({ uid: 'tenant-admin' })).deleted, true)
  assert.equal((await db.collection('uni-id-users').doc('tenant-admin').get()).data[0].is_deleted, true)
  assert.equal((await db.collection('uni-id-users').doc('community-user').get()).data[0].account_type, 1)
  const platformEditor = createUserAdmin({
    db: scopedDatabase(db, { tenantId: '00000', user: employee, isAdmin: false, permissions: ['READ_UNI_ID_USERS', 'UPDATE_UNI_ID_USERS'] }),
    uid: 'operator', appId: 'test'
  })
  assert.equal((await platformEditor.roleOptions()).data[0].role_id, 'admin')
  await platformEditor.validateChange({ uid: 'operator', role: ['admin'] }, { ...employee, _id: 'operator', role: [] })
  const platformOperator = createUserAdmin({
    db: scopedDatabase(db, { tenantId: '00000', user: employee, isAdmin: false, permissions: ['DELETE_UNI_ID_USERS'] }),
    uid: 'operator', appId: 'test'
  })
  assert.equal((await platformOperator.removeAccount({ uid: 'other-admin' })).deleted, true)
  const delegatedAdmin = createUserAdmin({
    db: scopedDatabase(db, { tenantId: '00000', user: employee, isAdmin: true, userDelegationId: 'delegation' }),
    uid: 'delegated-admin', appId: 'test'
  })
  const initial = await delegatedAdmin.getUser('initial-admin')
  for (const fields of [{ nickname: '修改' }, { password: 'NewPassword123' }, { role: [] }, { authorizedApp: [] }, { status: 1 }]) {
    await assert.rejects(delegatedAdmin.validateChange({ uid: initial._id, ...fields }, initial), { errMsg: '初始管理员仅可通过个人中心维护' })
  }
  await assert.rejects(delegatedAdmin.removeAccount({ uid: 'initial-admin' }), { errMsg: '初始管理员不可删除' })
  assert.ok((await db.collection('uni-id-users').doc('initial-admin').get()).data.length)
  assert.equal((await admin.removeAccount({ uid: 'target' })).deleted, true)
  assert.equal((await admin.list({}, true)).auth.restore, true)
  await assert.rejects(editor.list({}, true), { errCode: 'USER_ADMIN_FORBIDDEN' })
  await assert.rejects(editor.restoreAccount({ uid: 'target' }), { errCode: 'USER_ADMIN_FORBIDDEN' })
  const manager = type => createUserAdmin({
    db: scopedDatabase(db, { tenantId: 'tenant-a', user: employee, name: '操作员', isAdmin: true }),
    uid: 'operator', appId: 'test', accountType: type
  })
  const system = manager(0), community = manager(1)
  await users.add({ ...employee, _id: 'archived', account_type: 1, nickname: '回收测试', status: 1,
    password: 'hidden', token: ['old'], update_name: '原修改人' })
  await community.removeAccount({ uid: 'archived' })
  const bin = await community.list({ keyword: '回收', size: 1 }, true)
  assert.equal(bin.pagination.count, 1)
  assert.equal(bin.data[0].delete_name, '操作员')
  assert.equal(bin.data[0].password, undefined)
  assert.equal(await community.getUser('archived'), null)
  assert.ok(!(await community.list()).data.some(row => row._id === 'archived'))
  assert.ok(!(await system.list({}, true)).data.some(row => row._id === 'archived'))
  await assert.rejects(system.restoreAccount({ uid: 'archived' }), { errCode: 'USER_ADMIN_FORBIDDEN' })
  await assert.rejects(system.restoreAccount({ uid: 'foreign' }), { errCode: 'USER_ADMIN_NOT_FOUND' })
  const { revoked } = require(path.join(root, '../common/ucs-admin-common/lib/login-token'))
  const removed = (await users.doc('archived').get()).data[0]
  await assert.rejects(community.validateChange({ uid: 'archived', status: 0 }, removed, { status: true }, { statusAction: true }), { errCode: 'USER_ADMIN_NOT_FOUND' })
  assert.equal(removed.delete_id, 'operator')
  assert.ok(removed.delete_date > 0)
  assert.deepEqual(removed.token, [])
  assert.ok(revoked(removed, { iat: Date.now() }))
  await community.restoreAccount({ uid: 'archived' })
  const restored = await community.getUser('archived')
  assert.equal(restored.status, 1)
  assert.equal(restored.update_name, removed.delete_name)
  assert.equal(restored.is_deleted, false)
  assert.ok(revoked(restored, { iat: 1 }))
  for (const key of ['delete_id', 'delete_name', 'delete_date']) assert.equal(restored[key], removed[key])
  await admin.restoreAccount({ uid: 'target' })
  assert.equal((await system.getUser('target')).is_deleted, false)
})

test('企业管理员保存只覆盖可编辑授权，产品包和页面归属恢复后可主动取消', async () => {
  const db = memoryDatabase()
  const tenant = { _id: 'org', type: 'enterprise', enabled: true, product_package_codes: ['TEAM'] }
  await db.collection('ucsdb-tenants').add(tenant)
  const packages = db.collection('ucsdb-product-packages')
  const menus = db.collection('ucsdb-admin-menus')
  const ids = ['editable', 'outside', 'internal', 'platform', 'paused', 'extra']
  const read = id => 'READ_' + id
  await packages.add({ _id: 'pkg', package_code: 'TEAM', menu_ids: ids })
  for (const menu_id of ids) {
    await menus.add({ _id: menu_id, menu_id, menu_type: 1, feature_scope: 'product', enable: true })
    await db.collection('uni-id-permissions').add({ menu_id, permission_id: read(menu_id) })
  }
  const roles = db.collection('uni-id-roles')
  const original = ids.slice(0, 5)
  await roles.add({ _id: 'role', role_id: 'staff', role_name: '成员', tenant_id: tenant._id,
    menu_ids: original, permission: original.map(read) })
  const { createAccessAdmin } = require(path.join(root, 'module/admin/access-admin'))
  const admin = createAccessAdmin({ db: scopedDatabase(db, {
    tenant, tenantId: tenant._id, uid: 'operator', role: [], packageAdministrator: true, menuIds: ids,
    permissions: ['READ_UNI_ID_ROLES', 'UPDATE_UNI_ID_ROLES', ...ids.map(read)]
  }) })
  // 令牌仍包含全部页面，但产品和菜单配置已变化。
  await packages.doc('pkg').update({ menu_ids: ['editable', 'internal', 'platform', 'paused'] })
  await menus.doc('internal').update({ feature_scope: 'builtin' })
  await menus.doc('platform').update({ feature_scope: 'platform' })
  await menus.doc('paused').update({ enable: false })
  const options = await admin.getRoleAuthorization()
  assert.deepEqual(options.menus.map(row => row.menu_id).sort(), ['editable', 'internal'])
  assert.deepEqual(options.permissions.map(row => row.permission_id), [read('editable')])
  const save = menu_ids => admin.saveRole({ _id: 'role', menu_ids, permission: menu_ids.map(read) })
  await assert.rejects(save(['extra']), { errMsg: /不可分配/ })
  await assert.rejects(admin.saveRole({ _id: 'role', menu_ids: [], permission: [read('extra')] }),
    { errCode: 'ADMIN_ACCESS_FORBIDDEN' })
  assert.equal((await save(['editable'])).sessionsInvalidated, false)
  await save([])
  const [saved] = (await roles.doc('role').get()).data
  assert.deepEqual(saved.menu_ids.sort(), original.slice(1).sort())
  assert.deepEqual(saved.permission.sort(), original.slice(1).map(read).sort())
  await packages.doc('pkg').update({ menu_ids: ids })
  for (const id of ['internal', 'platform', 'paused']) await menus.doc(id).update({ feature_scope: 'product', enable: true })
  await save([])
  const [cleared] = (await roles.doc('role').get()).data
  assert.deepEqual(cleared.menu_ids, [])
  assert.deepEqual(cleared.permission, [])
})

test('普通角色管理员可以维护含有旧授权的角色，新增授权限定在令牌范围内', async () => {
  const db = memoryDatabase()
  const tenant = { _id: 'tenant-a', type: 'enterprise', enabled: true, product_package_codes: ['TEAM'] }
  await db.collection('ucsdb-tenants').add(tenant)
  await db.collection('ucsdb-product-packages').add({ package_code: 'TEAM', menu_ids: ['editable', 'restricted'] })
  const roles = db.collection('uni-id-roles')
  for (const menu_id of ['editable', 'restricted']) {
    await db.collection('ucsdb-admin-menus').add({ menu_id, menu_type: 1, feature_scope: 'product' })
    await db.collection('uni-id-permissions').add({ menu_id, permission_id: `READ_${menu_id}` })
  }
  const role = { _id: 'target-role', tenant_id: tenant._id, role_id: 'target', role_name: '旧名称', menu_ids: ['restricted', 'deleted-page'], permission: ['READ_restricted', 'DELETED_PERMISSION'] }
  await roles.add(role)
  const { createAccessAdmin } = require(path.join(root, 'module/admin/access-admin'))
  const admin = createAccessAdmin({ db: scopedDatabase(db, {
    tenant, tenantId: tenant._id, uid: 'operator', role: [], menuIds: ['editable'],
    permissions: ['UPDATE_UNI_ID_ROLES', 'DELETE_UNI_ID_ROLES', 'READ_editable']
  }) })

  const saved = await admin.saveRole({ _id: role._id, role_name: '新名称' })
  assert.equal(saved.sessionsInvalidated, false)
  const [edited] = (await roles.doc(role._id).get()).data
  assert.equal(edited.role_name, '新名称')
  assert.deepEqual(edited.permission, role.permission)

  await admin.saveRole({ _id: role._id, menu_ids: ['editable'], permission: ['READ_editable'] })
  const [updated] = (await roles.doc(role._id).get()).data
  assert.deepEqual(updated.menu_ids.sort(), ['editable', 'restricted'])
  assert.deepEqual(updated.permission.sort(), ['READ_editable', 'READ_restricted'])
  await db.collection('uni-id-permissions').add({ menu_id: 'restricted', permission_id: 'WRITE_restricted' })
  await assert.rejects(admin.saveRole({ _id: role._id, permission: ['WRITE_restricted'] }), { errCode: 'ADMIN_ACCESS_FORBIDDEN' })
  const users = db.collection('uni-id-users')
  await users.add({ _id: 'assigned-user', tenant_id: tenant._id, role: [role.role_id] })
  await assert.rejects(admin.deleteRole({ _id: role._id }), { errMsg: '角色已分配给用户，请先解除绑定' })
  await users.doc('assigned-user').remove()
  await admin.deleteRole({ _id: role._id })
  assert.equal((await roles.doc(role._id).get()).data[0].is_deleted, true)
})

test('平台角色种子与开通租户使用同一内置角色定义，平台全权仅限平台租户', () => {
  const { adminRole, normalizeRole } = require(path.join(root, 'module/admin/admin-role'))
  const { isPlatformAdmin } = require('ucs-admin-common').platformTenant
  const [seed] = require(path.join(root, '../../database/uni-id-roles.init_data.json'))
  assert.deepEqual(seed, { ...normalizeRole(adminRole), tenant_id: '00000', create_date: 0, is_deleted: false })
  assert.equal(isPlatformAdmin('00000', ['admin']), true)
  assert.equal(isPlatformAdmin('00001', ['admin']), false)
  assert.equal(isPlatformAdmin('00000', ['系统管理员']), false)
})

test('内置 admin 禁止维护，企业租户仅获得本租户产品权限', async () => {
  const db = memoryDatabase()
  const tenant = { _id: 'tenant-a', tenant_no: '00001', type: 'enterprise', enabled: true, product_package_codes: ['BASE'] }
  await db.collection('ucsdb-tenants').add(tenant)
  await db.collection('ucsdb-product-packages').add({ _id: 'package', package_code: 'BASE', menu_ids: ['product', 'platform'] })
  for (const [menu_id, feature_scope] of [['product', 'product'], ['platform', 'platform']]) {
    await db.collection('ucsdb-admin-menus').add({ menu_id, menu_type: 1, feature_scope })
    await db.collection('uni-id-permissions').add({ menu_id, permission_id: `READ_${menu_id}` })
  }
  const users = db.collection('uni-id-users')
  await users.add({ _id: 'root', tenant_id: '00000', account_type: 0, role: ['admin'] })
  await users.add({ _id: 'tenant-user', tenant_id: tenant._id, account_type: 0, role: ['admin'] })
  await db.collection('uni-id-roles').add({ tenant_id: '00000', role_id: 'admin', role_name: '系统管理员' })
  assert.deepEqual((await resolveTenantScope(db, 'tenant-user', 'test')).permissions, [])
  const { createAccessAdmin } = require(path.join(root, 'module/admin/access-admin'))
  const { createUserAdmin } = require(path.join(root, 'module/admin/user-admin'))
  const rootScope = await resolveTenantScope(db, 'root', 'test')
  const platform = createAccessAdmin({ db: scopedDatabase(db, rootScope) })
  await assert.rejects(platform.saveRole({ role_id: 'admin', role_name: '平台管理员' }), { errMsg: '系统管理员为内置角色，不可维护' })
  const operator = {
    ...await enterpriseScope(db, rootScope, tenant, 'tenant-session'),
    permissions: ['READ_UNI_ID_ROLES', 'CREATE_UNI_ID_ROLES', 'UPDATE_UNI_ID_ROLES', 'DELETE_UNI_ID_ROLES', 'UPDATE_UNI_ID_USERS']
  }
  const tenantDb = scopedDatabase(db, operator)
  const access = createAccessAdmin({ db: tenantDb })
  assert.deepEqual((await access.listRoles()).data, [])
  const builtin = { role_id: 'admin', role_name: '系统管理员' }
  await assert.rejects(access.saveRole(builtin), { errMsg: '系统管理员为内置角色，不可维护' })
  const { id } = await db.collection('uni-id-roles').add({ ...builtin, tenant_id: tenant._id })
  for (const patch of [{ permission: ['READ_platform'] }, { role_name: '改名' }, { menu_ids: [] }]) {
    await assert.rejects(access.saveRole({ _id: id, ...patch }), { errMsg: '系统管理员为内置角色，不可维护' })
  }
  const admin = createUserAdmin({ db: tenantDb, uid: 'root', appId: 'test' })
  await admin.validateChange({ uid: 'tenant-user', role: ['admin'] }, { account_type: 0, role: [] })
  const regular = createUserAdmin({ db: scopedDatabase(db, { ...operator, packageAdministrator: false }), uid: 'root', appId: 'test' })
  await regular.validateChange({ uid: 'tenant-user', role: ['admin'] }, { account_type: 0, role: [] })
  const tenantAdmin = await resolveTenantScope(db, 'tenant-user', 'test')
  assert.equal(tenantAdmin.isAdmin, false)
  assert.equal(tenantAdmin.packageAdministrator, true)
  assert.deepEqual(tenantAdmin.permissions, ['READ_product'])
  assert.deepEqual(tenantAdmin.menuIds, ['product'])
  await assert.rejects(access.deleteRole({ _id: id }), { errMsg: '系统管理员为内置角色，不可删除' })
})

test('菜单操作权限定义复用菜单增删查改，编辑不能新增或删除', async () => {
  const source = memoryDatabase()
  const { createAccessAdmin } = require(path.join(root, 'module/admin/access-admin'))
  const access = (...actions) => createAccessAdmin({ db: scopedDatabase(source, {
    tenantId: '00000', uid: 'operator', permissions: actions.map(action => action + '_UCSDB_ADMIN_MENUS')
  }) })
  const menu_id = 'custom'
  await source.collection('ucsdb-admin-menus').add({ menu_id, menu_type: 1, feature_scope: 'product' })
  const data = { menu_id, permission_id: 'READ_CUSTOM', permission_name: '查看示例' }
  const editor = access('READ', 'UPDATE')
  await assert.rejects(editor.savePermission(data), { errCode: 'ADMIN_ACCESS_FORBIDDEN' })
  const { id } = await access('CREATE').savePermission(data)
  await editor.savePermission({ ...data, _id: id, permission_name: '查看' })
  assert.equal((await editor.listPermissions({ menu_id })).data[0].permission_name, '查看')
  await assert.rejects(editor.deletePermission({ _id: id }), { errCode: 'ADMIN_ACCESS_FORBIDDEN' })
  await access('DELETE').deletePermission({ _id: id })
  assert.equal((await editor.listPermissions({ menu_id })).data.length, 0)
})

test('角色和租户产品共用权限树与弹窗宽度，保留各自的提交入口', () => {
  const compiler = require('vue/compiler-sfc')
  const name = 'ucs-admin-permission-tree'
  const files = ['pages/system/role/role', 'pages/platform/package/package', 'components/' + name + '/' + name]
  for (const file of files) {
    const filename = path.resolve(root, '../../../' + file + '.vue')
    const { descriptor, errors } = compiler.parse(fs.readFileSync(filename, 'utf8'), { filename })
    assert.deepEqual(errors, [])
    compiler.compileScript(descriptor, { id: name, inlineTemplate: true })
    const template = descriptor.template.content
    if (file.startsWith('pages/')) {
      assert.match(descriptor.scriptSetup.content, /components\/ucs-admin-permission-tree\/ucs-admin-permission-tree.vue/)
      assert.match(template, /<AdminPermissionTree\b[^>]*@toggle="toggleNode"[^>]*@retry="loadAuthorization"/)
      assert.match(template, /:width="(?:permissionMode|editingPermissions) \? '760px'/)
      assert.match(template, /@submit.prevent="save"/)
      assert.doesNotMatch(template, /<el-tree\b|代管权限需单独勾选|勾选页面即包含|勾选目录或页面/)
    } else {
      assert.match(template, /:indeterminate="states.get\(data.key\)\?\.partial"/)
      assert.match(template, /disabled \|\| data.disabled/)
      assert.match(template, /v-if="data.permissionId"/)
      assert.doesNotMatch(template, /<el-scrollbar/)
    }
  }
})

function authorizationTestTree(menus, form, permissions, auth) {
  const { ref, computed } = require('vue')
  const source = ['menu', 'authorization-tree'].map(name =>
    fs.readFileSync(path.resolve(root, '../../../common/' + name + '.js'), 'utf8')
      .replace(/^import .*$/gm, '').replace(/^export /gm, '')).join('\n')
  const useTree = vm.runInNewContext(source + '\nuseAuthorizationTree', { computed })
  return useTree(ref(menus), form, permissions && ref(permissions), auth && ref(auth))
}

test('内置页面固定勾选，不联动父目录、不回填操作或写入授权', () => {
  const menus = [{ menu_id: 'dir', menu_type: 0 },
    { menu_id: 'home', parent_id: 'dir', menu_type: 1, feature_scope: 'builtin', readPermission: 'READ_HOME' },
    { menu_id: 'users', parent_id: 'dir', menu_type: 1, feature_scope: 'product' }]
  for (const role of [true, false]) {
    const form = require('vue').reactive(role ? { menu_ids: ['home'], permission: [] } : { menu_ids: [] })
    const tree = authorizationTestTree(menus, form, role ? [{ menu_id: 'home', permission_id: 'READ_HOME' }] : undefined,
      role ? { isAdmin: true } : undefined)
    if (role) tree.restoreDependencies()
    assert.equal(form.menu_ids.length, 0)
    const [dir] = tree.permissionTree.value
    const home = dir.children.find(item => item.builtin)
    assert.equal(home.disabled, true)
    assert.equal(home.children.length, 0)
    assert.equal(tree.states.value.get(dir.key).partial, false)
    assert.equal(tree.states.value.get(dir.key).checked, false)
    tree.toggleNode(home, false)
    tree.toggleNode(dir, true)
    assert.equal(tree.states.value.get(dir.key).checked, true)
    assert.deepEqual([...form.menu_ids], ['users'])
    if (role) assert.equal(form.permission.length, 0)
    tree.toggleNode(dir, false)
    assert.equal(form.menu_ids.length, 0)
    assert.equal(tree.states.value.get(home.key).checked, true)
    assert.equal(tree.states.value.get(dir.key).partial, false)
  }
})

test('角色目录只联动可授予项，租户产品全选和半选只改变页面范围', () => {
  const menus = [{ menu_id: 'dir', menu_type: 0 }, ...['a', 'b', 'c'].map(menu_id =>
    ({ menu_id, parent_id: 'dir', menu_type: 1 }))]
  const { reactive } = require('vue')
  const role = reactive({ menu_ids: [], permission: [] })
  const t = authorizationTestTree(menus, role, ['custom', 'locked'].map(permission_id =>
    ({ permission_id, menu_id: 'a' })), { menu_ids: ['a', 'b'], permission: ['custom'] })
  const dir = t.permissionTree.value[0]
  t.toggleNode(dir, true)
  assert.deepEqual([...role.menu_ids], ['a', 'b'])
  assert.deepEqual([...role.permission], ['custom'])
  assert.equal(t.states.value.get(dir.key).checked, true)
  t.toggleNode(dir.children[0], false)
  assert.equal(t.states.value.get(dir.key).partial, true)
  t.toggleNode(dir, false)
  assert.equal(role.menu_ids.length + role.permission.length, 0)
  const product = reactive({ menu_ids: ['b'] })
  const p = authorizationTestTree(menus, product)
  const parent = p.permissionTree.value[0]
  assert.ok(p.states.value.get(parent.key).partial)
  p.toggleNode(parent, true)
  assert.deepEqual([...product.menu_ids].sort(), ['a', 'b', 'c'])
  assert.equal(p.states.value.get(parent.key).checked, true)
  assert.equal(product.permission, undefined)
  p.toggleNode(parent, false)
  assert.equal(product.menu_ids.length, 0)
})

test('角色全选包含代管，单项补齐查询，云端拒绝缺少查询的角色', async () => {
  const db = memoryDatabase()
  const menu_id = 'system_users'
  await db.collection('ucsdb-admin-menus').add({ menu_id, name: '系统用户', menu_type: 1, feature_scope: 'product' })
  const catalog = require(path.join(root, 'module/admin/permission-catalog'))
  for (const item of catalog.filter(row => row.menu_id === menu_id)) await db.collection('uni-id-permissions').add(item)
  const { createAccessAdmin } = require(path.join(root, 'module/admin/access-admin'))
  const admin = createAccessAdmin({ db: scopedDatabase(db, { tenantId: '00000', isAdmin: true, uid: 'root', role: ['admin'], permissions: [], menuIds: [] }) })
  const base = { role_id: 'tester', role_name: '测试' }
  await assert.rejects(admin.saveRole({ ...base, menu_ids: [menu_id] }), { errMsg: /先新增角色/ })
  const { id } = await admin.saveRole(base)
  const payload = { _id: id, menu_ids: [menu_id] }
  const read = 'READ_UNI_ID_USERS', delegate = 'ENTER_USER_DELEGATION'
  await assert.rejects(admin.saveRole({ ...payload, permission: [delegate] }), { errMsg: /查询权限/ })
  const result = await admin.getRoleAuthorization()
  assert.equal(result.menus[0].readPermission, read)
  const form = require('vue').reactive({ menu_ids: [menu_id], permission: [] })
  const tree = authorizationTestTree(result.menus, form, result.permissions, result.auth)
  tree.restoreDependencies()
  const page = tree.permissionTree.value[0]
  const click = (id, checked) => tree.toggleNode(page.children.find(p => p.permissionId === id), checked)
  assert.equal(tree.states.value.get(page.key).partial, true)
  assert.deepEqual([...form.permission], [read])
  tree.toggleNode(page, true)
  assert.deepEqual([...form.permission].sort(), result.permissions.map(p => p.permission_id).sort())
  assert.equal(tree.states.value.get(page.key).checked, true)
  click('UPDATE_UNI_ID_USERS', false)
  assert.equal(tree.states.value.get(page.key).partial, true)
  assert.ok(form.permission.includes(delegate))
  click(read, false)
  assert.equal(form.permission.length + form.menu_ids.length, 0)
  click(delegate, true)
  assert.deepEqual([...form.menu_ids], [menu_id])
  assert.deepEqual([...form.permission].sort(), [read, delegate].sort())
  await admin.saveRole({ ...payload, permission: [...form.permission] })
  tree.toggleNode(page, false)
  assert.equal(form.permission.length, 0)
})

test('初始菜单和权限完整，全部初始化记录显式标记为正常', () => {
  const seed = name => require(path.join(root, '../../database', name + '.init_data.json'))
  const menus = seed('ucsdb-admin-menus')
  const rights = seed('uni-id-permissions')
  const roles = seed('uni-id-roles')
  assert.equal(rights.length, 41)
  assert.deepEqual(rights.map(row => row.permission_id).filter(id => !/^(READ|CREATE|UPDATE|DELETE)_/.test(id)).sort(),
    ['ENTER_UCSDB_TENANT_MANAGEMENT', 'ENTER_USER_DELEGATION'])
  for (const row of [...menus, ...rights, ...roles]) assert.equal(row.is_deleted, false)
  const ids = new Set(menus.map(row => row.menu_id))
  for (const row of rights) assert.ok(ids.has(row.menu_id), row.permission_id)
  const catalog = require(path.join(root, 'module/admin/permission-catalog'))
  assert.deepEqual(rights, catalog.map(item => ({ is_deleted: false, ...item })))
  assert.equal(new Set(rights.map(row => row.permission_id)).size, rights.length)
  for (const menuId of new Set(rights.map(row => row.menu_id))) {
    const actions = rights.filter(item => item.menu_id === menuId).map(item => item.permission_id)
    const reads = actions.filter(id => id.startsWith('READ_'))
    assert.equal(reads.length, 1, menuId)
    const suffix = reads[0].slice(5)
    for (const action of ['UPDATE', 'DELETE', ...(menuId === 'system_customers' ? [] : ['CREATE'])])
      assert.ok(actions.includes(action + '_' + suffix), menuId)
  }
  assert.equal(roles.find(row => row.role_id === 'admin').tenant_id, '00000')
})

test('平台不接管缺少租户的账号，正常查询不包含缺少删除标记的记录', async () => {
  const db = memoryDatabase()
  const scope = { tenantId: '00000', isAdmin: true }
  const admin = scopedDatabase(db, scope)
  for (const tenant_id of [undefined, null]) {
    const { id } = await db.collection('uni-id-users').add({ tenant_id, account_type: 0, role: ['admin'] })
    await assert.rejects(resolveTenantScope(db, id, 'test'), { errCode: 'TENANT_ACCESS_FORBIDDEN' })
    await db.collection('ucsdb-department').add({ tenant_id })
  }
  await db.collection('ucsdb-department').add({ tenant_id: '00000', is_deleted: undefined })
  assert.deepEqual((await admin.collection('ucsdb-department').where({}).get()).data, [])
})

test('首次注册同事务建立平台、管理员和实际应用类型', async () => {
  const db = memoryDatabase()
  const root = await registerRootWithApp(db, { is_root: true, role: ['admin'], username: 'admin' }, { appId: 'test' }, '管理端', 1)
  assert.equal((await db.collection('uni-id-users').doc(root.id).get()).data[0].tenant_id, '00000')
  const [platform] = (await db.collection('ucsdb-tenants').doc('00000').get()).data
  assert.equal(platform.type, 'platform')
  assert.equal(platform.name, '系统平台')
  const [app] = (await db.collection('ucsdb-app-list').where({ appid: 'test' }).get()).data
  assert.equal(app.is_deleted, false)
  assert.equal(app.app_type, 1)
  assert.equal(app.tenant_id, '00000')
})

test('用户查重按字段和回收站权限提示，不返回原用户资料', () => {
  const conflict = require(path.join(root, 'lib/utils/admin-conflict')).accountConflict
  const row = { _id: 'private', username: 'test', mobile: '13800000000', is_deleted: true }
  const auth = { delete: true }
  assert.deepEqual(conflict(row, { username: 'test', mobile: row.mobile }, auth), {
    errCode: 'ADMIN_USERNAME_RECYCLED', errMsg: '账号「test」和该手机号对应的用户已被删除。请前往回收站恢复原用户。'
  })
  assert.equal(conflict(row, { username: 'test' }, auth).errMsg, '账号「test」已被删除。请前往回收站恢复原用户。')
  assert.match(conflict(row, { mobile: row.mobile }, { delete: true }).errMsg, /手机号.*回收站.*恢复/)
  assert.doesNotMatch(conflict(row, { username: 'test' }, {}).errMsg, /删除|回收站/)
  assert.equal(conflict({ ...row, is_deleted: false }, { username: 'test' }, auth).errCode, 'ADMIN_USERNAME_EXISTS')
})

test('签名权限按租户隔离，新的签发读取最新的产品包', async t => {
  const db = memoryDatabase()
  global.uniCloud = { database: () => db }
  const users = db.collection('uni-id-users')
  const roles = db.collection('uni-id-roles')
  const permissions = db.collection('uni-id-permissions')
  const menus = db.collection('ucsdb-admin-menus')
  const credentials = new Map()
  let sequence = 0
  const actor = (uid, sessionId) => {
    const appId = 'test'
    const expiry = Math.floor(Date.now() / 1000) + 7 * 86400
    const auth = {
      middleware: { async auth() {} }, authInfo: { uid },
      getUniversalClientInfo: () => ({ appId }),
      getUniversalUniIdToken: () => 'token-' + uid,
      getParams: () => [{}, sessionId], platformTokenExpires: expiry * 1000,
      config: { tokenExpiresThreshold: 3 * 86400, tokenExpiresIn: 7 * 86400, tokenSecret: 'test-tenant-delegation-key' },
      response: {}, issueAdminScope: true,
      uniIdCommon: {
        setInterceptor(_name, issuer) { this.issuer = issuer },
        async checkToken(token) { return credentials.get(token) || { errCode: 'INVALID' } },
        async refreshToken({ token }) {
          const { uid } = credentials.get(token)
          const fresh = 'renewed-' + ++sequence
          credentials.set(fresh, { ...await this.issuer({ uid, role: [], permission: [] }), exp: expiry })
          return { token: fresh, tokenExpired: expiry * 1000 }
        }
      }
    }
    installAdminTokenIssuer(auth)
    return auth
  }
  const run = async (method, uid, arg) => {
    const context = actor(uid)
    context.adminScope = await resolveTenantScope(db, uid, 'test')
    return methods[method].call(context, arg)
  }
  await users.add({ _id: 'root', nickname: '平台管理员', role: ['admin'], account_type: 0, tenant_id: '00000' })
  await users.add({ _id: 'operator', nickname: '运营', role: ['ops'], account_type: 0, tenant_id: '00000' })
  await roles.add({ role_id: 'ops', tenant_id: '00000', menu_ids: ['platform_tenants'], permission: [tenantRights.enter] })
  await db.collection('ucsdb-tenants').add(require('ucs-admin-common').platformTenant.platformTenant)
  for (const table of ['ucsdb-admin-menus', 'uni-id-permissions']) {
    const rows = require(path.join(root, '../../database', table + '.init_data.json'))
    for (const row of rows.filter(row => row.menu_id.startsWith('platform'))) await db.collection(table).add(row)
  }
  assert.equal((await menus.where({ menu_id: 'platform_tenants' }).get()).data.length, 1)
  assert.equal((await menus.where({ menu_id: 'platform' }).get()).data[0].name, '系统运维')
  assert.equal((await menus.where({ menu_id: 'platform_product_packages' }).get()).data[0].name, '租户产品')
  const [menuManagement] = (await menus.where({ menu_id: 'platform_menus' }).get()).data
  assert.equal(menuManagement.parent_id, 'platform')
  assert.equal(menuManagement.url, '/uni_modules/ucs-design-admin/pages/platform/menu/menu')
  await menus.add({ menu_id: 'system', menu_type: 0, enable: true })
  await menus.add({ menu_id: 'custom_ops', name: '自定义目录', menu_type: 0, enable: true })
  await menus.add({ menu_id: 'custom_ops_sub', parent_id: 'custom_ops', menu_type: 0 })
  await menus.add({ menu_id: 'custom_report', parent_id: 'custom_ops_sub', menu_type: 1, feature_scope: 'platform', url: '/ops/report' })
  await menus.add({ menu_id: 'system_users', parent_id: 'system', menu_type: 1, feature_scope: 'product', enable: true, url: '/system/user' })
  await permissions.add({ menu_id: 'system_users', permission_id: 'READ_UNI_ID_USERS' })
  await permissions.add({ menu_id: 'system_users', permission_id: 'CREATE_UNI_ID_USERS' })
  const { id: pkg } = await run('saveProductPackage', 'root', {
    package_code: ' erp01 ', name: '系统人员', remark: '  用于人员管理  '
  })
  await run('saveProductPackage', 'root', { _id: pkg, menu_ids: ['system_users'] })
  const packageData = await run('listProductPackages', 'root')
  assert.equal(packageData.auth.delete, true)
  assert.equal(Object.hasOwn(packageData, 'menus'), false)
  assert.deepEqual(packageData.pagination, { current: 1, size: 20, count: 1 })
  const packageAuthorization = await run('getProductPackageAuthorization', 'root')
  assert.deepEqual(packageAuthorization.menus.map(row => row.menu_id).sort(), ['system', 'system_users'])
  assert.equal(Object.hasOwn(packageAuthorization, 'permissions'), false)
  const savedPackage = packageData.data.find(row => row._id === pkg)
  assert.equal(savedPackage.package_code, 'ERP01')
  for (const package_code of [undefined, '123', '_A', 'A'.repeat(33), 'erp01']) {
    await assert.rejects(run('saveProductPackage', 'root', { package_code, name: '重复或无效' }), { errCode: 'TENANT_INVALID' })
  }
  await assert.rejects(run('saveProductPackage', 'root', { _id: pkg, package_code: 'NEW1', name: '改号' }), { errCode: 'TENANT_INVALID' })
  assert.deepEqual((await run('listProductPackages', 'root', { keyword: 'erp01' })).data.map(row => row._id), [pkg])
  assert.deepEqual(savedPackage.menu_ids, ['system_users'])
  assert.equal(Object.hasOwn(savedPackage, 'permission_ids'), false)
  await assert.rejects(run('saveProductPackage', 'root', { _id: pkg, menu_ids: ['system'] }), { errCode: 'TENANT_INVALID' })
  const fullMenuIds = ['platform_tenants', 'platform_product_packages', 'platform_menus', 'platform_dictionaries']
  await assert.rejects(run('saveProductPackage', 'root', { _id: pkg, menu_ids: ['platform_tenants'] }), { errCode: 'TENANT_INVALID' })
  await assert.rejects(run('saveProductPackage', 'root', { _id: pkg, menu_ids: ['custom_report'] }), { errCode: 'TENANT_INVALID' })
  const dictionaryMethods = require(path.join(root, 'module/admin/dictionary-methods'))
  const dictionaryContext = scope => ({
    adminDb: scopedDatabase(db, scope),
    authInfo: { uid: scope.uid },
    getUniversalClientInfo: () => ({ appId: 'test' })
  })
  const platformDictionary = dictionaryContext(await resolveTenantScope(db, 'root', 'test'))
  const [dictionaryMenu] = (await menus.where({ menu_id: 'platform_dictionaries' }).get()).data
  assert.equal(dictionaryMenu.parent_id, 'platform')
  assert.equal(dictionaryMenu.name, '系统字典')
  assert.equal(dictionaryMenu.url, '/uni_modules/ucs-design-admin/pages/platform/dictionary/dictionary')
  const [dictionaryPermission] = (await permissions.where({ permission_id: 'READ_UCSDB_DICT' }).get()).data
  assert.equal(dictionaryPermission.permission_name, '查看系统字典')
  assert.equal(dictionaryPermission.menu_id, 'platform_dictionaries')
  await assert.rejects(run('saveProductPackage', 'root', { _id: pkg, menu_ids: ['platform_dictionaries'] }), { errCode: 'TENANT_INVALID' })
  const { id: operationsPackage } = await db.collection('ucsdb-product-packages').add({
    package_code: 'OPS1', name: '历史运营菜单', menu_ids: fullMenuIds
  })
  const packagePage = await run('listProductPackages', 'root', { keyword: '运营', size: 1 })
  assert.deepEqual(packagePage.data.map(row => row._id), [operationsPackage])
  assert.deepEqual(packagePage.pagination, { current: 1, size: 1, count: 1 })
  await assert.rejects(run('saveProductPackage', 'root', { _id: operationsPackage, package_code: 'OPS2' }), { errCode: 'TENANT_INVALID' })
  const byPackageId = await run('listProductPackages', 'root', { keyword: ' ' + pkg + ' ' })
  assert.deepEqual(byPackageId.data.map(row => row._id), [pkg])
  await assert.rejects(run('deleteProductPackage', 'operator', { _id: pkg }), { errCode: 'TENANT_ACCESS_FORBIDDEN' })
  const productRemark = async () => (await run('listProductPackages', 'root')).data.find(row => row._id === pkg).remark
  assert.equal(await productRemark(), '用于人员管理')
  const startTransaction = db.startTransaction
  db.startTransaction = async () => {
    const tx = await startTransaction.call(db)
    return { ...tx, collection: name => name === 'uni-id-roles'
      ? { async add() { throw new Error('模拟角色写入失败') } } : tx.collection(name) }
  }
  try {
    await assert.rejects(run('createTenant', 'root', { tenant_no: '00001', name: '测试回滚' }), /模拟角色写入失败/)
    assert.equal((await db.collection('ucsdb-tenants').where({ tenant_no: '00001' }).count()).total, 0)
  } finally {
    db.startTransaction = startTransaction
  }
  const { id: a } = await run('createTenant', 'root', { tenant_no: '00001', name: '企业甲' })
  const { id: b } = await run('createTenant', 'root', { tenant_no: '00002', name: '企业乙' })
  const { id: addOn } = await run('saveProductPackage', 'root', {
    package_code: 'A-01', name: '增值包'
  })
  await run('saveProductPackage', 'root', { _id: addOn, menu_ids: ['system_users'] })
  const page = await run('listTenants', 'root', { tenant_no: '0000', name: '企业', current: 2, size: 1 })
  assert.deepEqual(page.pagination, { current: 2, size: 1, count: 2 })
  assert.deepEqual(page.data.map(row => row._id), [b])
  assert.equal(Object.hasOwn(page.data[0], 'product_package_names'), false)
  const numberMatch = await run('listTenants', 'root', { keyword: '00002' })
  const nameMatch = await run('listTenants', 'root', { keyword: '企业乙' })
  assert.deepEqual(numberMatch.data.map(row => row._id), [b])
  assert.deepEqual(nameMatch.data.map(row => row._id), [b])
  const noMatch = await run('listTenants', 'root', { name: '.*', size: 1 })
  assert.deepEqual(noMatch.pagination, { current: 1, size: 1, count: 0 })
  await assert.rejects(run('createTenant', 'operator', { tenant_no: '00003', name: '企业丙' }), { errCode: 'TENANT_ACCESS_FORBIDDEN' })
  await t.test('企业资料新增、查询、更新及清空', async () => {
    const info = {
      contact_name: '测试联系人', contact_phone: '010-12345678',
      business_license: 'cloud://test/tenant-licenses/license.png', credit_code: '91350100M000100Y43'
    }
    const { id } = await run('createTenant', 'root', { tenant_no: '87878', name: '资料验证', ...info })
    const lookup = async keyword => (await run('listTenants', 'root', { keyword })).data[0]
    assert.equal((await lookup(info.contact_phone)).business_license, info.business_license)
    assert.equal((await lookup(info.contact_name)).credit_code, info.credit_code)
    const login = await getLoginTenantInfo(db, '87878')
    for (const key of Object.keys(info)) assert.equal(Object.hasOwn(login, key), false)
    for (const patch of [{ credit_code: '123' }, { contact_phone: 'abc' }, { business_license: 'data:text/plain,abc' }]) {
      await assert.rejects(run('updateTenant', 'root', { _id: id, expires_on: null, ...patch }), { errCode: 'TENANT_INVALID' })
    }
    await run('updateTenant', 'root', { _id: id, expires_on: null, contact_name: '新联系人', contact_phone: '', business_license: '', credit_code: '' })
    const updated = await lookup('新联系人')
    assert.equal(updated._id, id)
    assert.equal(updated.business_license + updated.contact_phone + updated.credit_code, '')
    await db.collection('ucsdb-tenants').doc(id).remove()
  })
  const packageOptions = await run('getProductPackageOptions', 'root', { _id: a, current: 2, size: 1 })
  assert.equal(packageOptions.pagination.current, 2)
  assert.equal(packageOptions.data.length, 1)
  const filteredOptions = await run('getProductPackageOptions', 'root', { _id: a, keyword: '增值包' })
  assert.deepEqual((await db.collection('ucsdb-tenants').doc(a).get()).data[0].product_package_codes, [])
  await assert.rejects(run('addTenantPackages', 'root', { _id: a, product_package_codes: [pkg] }), { errCode: 'TENANT_INVALID' })
  await assert.rejects(run('addTenantPackages', 'root', { _id: a, product_package_codes: ['ERP01', 'UNKNOWN'] }), { errCode: 'TENANT_INVALID' })
  assert.deepEqual((await run('listTenantPackages', 'root', { _id: a })).data, [])
  assert.deepEqual(filteredOptions.data.map(item => item.package_code), ['A-01'])
  for (const _id of [a, b]) await run('addTenantPackages', 'root', { _id, product_package_codes: ['ERP01'] })
  const addedPackages = await run('addTenantPackages', 'root', { _id: a, product_package_codes: ['ERP01', ' a-01 ', 'A-01'] })
  assert.deepEqual((await run('listTenantPackages', 'root', { _id: a })).data.map(row => row.package_code), ['ERP01', 'A-01'])
  assert.deepEqual(addedPackages.product_package_codes, ['ERP01', 'A-01'])
  await assert.rejects(run('addTenantPackages', 'root', { _id: a, product_package_codes: [] }), { errCode: 'TENANT_INVALID' })
  await assert.rejects(run('removeTenantPackage', 'root', { _id: a }), { errCode: 'TENANT_INVALID' })
  const assigned = await run('listTenants', 'root', { keyword: '00001' })
  assert.deepEqual(assigned.data[0].product_package_codes, ['ERP01', 'A-01'])
  assert.deepEqual((await db.collection('ucsdb-tenants').doc(a).get()).data[0].product_package_codes, ['ERP01', 'A-01'])
  await assert.rejects(run('deleteProductPackage', 'root', { _id: addOn }), { errCode: 'PRODUCT_PACKAGE_IN_USE' })
  const { id: unusedPackage } = await run('saveProductPackage', 'root', { package_code: 'TEMP', name: '待删除产品包' })
  await run('deleteProductPackage', 'root', { _id: unusedPackage })
  assert.equal((await db.collection('ucsdb-product-packages').doc(unusedPackage).get()).data[0].is_deleted, true)
  await assert.rejects(run('addTenantPackages', 'root', { _id: b, product_package_codes: ['TEMP'] }), { errCode: 'TENANT_INVALID' })
  assert.deepEqual((await db.collection('ucsdb-tenants').doc(b).get()).data[0].product_package_codes, ['ERP01'])
  assert.equal(await resolveEntryTenant(db, '00001'), a)
  assert.equal(await resolveEntryTenant(db, '00002'), b)
  for (const tenant_id of [a, b]) {
    const { data } = await db.collection('uni-id-roles').where({ tenant_id }).get()
    assert.equal(data.length, 1)
    const { role_id, role_name, permission, menu_ids, is_deleted, comment } = data[0]
    assert.deepEqual({ role_id, role_name, permission, menu_ids, is_deleted, comment }, {
      role_id: 'admin', role_name: '系统管理员', permission: [], menu_ids: [], is_deleted: false, comment: '拥有当前租户全部可用权限'
    })
  }
  await users.add({ _id: 'a-admin', username: 'admin', tenant_id: a, account_type: 0, role: ['admin'] })
  await users.add({ _id: 'b-admin', username: 'admin', tenant_id: b, account_type: 0, role: ['admin'] })
  await users.add({ _id: 'a-community', tenant_id: a, account_type: 1 })
  await users.add({ _id: 'b-community', tenant_id: b, account_type: 1 })
  const session = await run('enterTenantManagement', 'operator', { _id: a })
  const operator = actor('operator')
  const platform = await operator.uniIdCommon.issuer({ uid: 'operator', role: [], permission: [] })
  credentials.set('token-operator', { ...platform, exp: operator.platformTokenExpires / 1000 })
  const scope = () => authenticateAdmin(actor('operator'), session.delegationToken)
  global.uniCloud.database = () => ({ collection(name) { assert.equal(name, 'uni-id-users'); return db.collection(name) } })
  assert.equal((await scope()).tenantId, a)
  await assert.rejects(authenticateAdmin(actor('operator'), session.sessionId), { errCode: 'TENANT_SESSION_INVALID' })
  global.uniCloud.database = () => db
  const tenantDb = scopedDatabase(db, await scope())
  assert.deepEqual((await tenantDb.collection('uni-id-users').where({}).get()).data.map(row => row._id), ['a-admin', 'a-community'])
  assert.equal((await tenantDb.collection('uni-id-users').doc('b-admin').get()).data.length, 0)
  assert.equal((await tenantDb.collection('uni-id-users').doc('b-admin').update({ nickname: '不应生效' })).updated, 0)
  const addUserFile = path.join(root, 'module/admin/add-user.js')
  const addUserModule = { exports: {} }
  const localRequire = createRequire(addUserFile)
  const addUserSource = fs.readFileSync(addUserFile, 'utf8')
  vm.runInThisContext('(function(require,module){' + addUserSource + '\n})')((name) =>
    name === '../../lib/utils/password' ? class {
      generatePasswordHash() { return { passwordHash: 'stub-hash', version: 1 } }
    } : localRequire(name), addUserModule)
  const addUser = addUserModule.exports
  const createAdmin = {
    username: 'enterprise_admin', nickname: '首任管理员', gender: 1,
    mobile: '13900000000', email: 'shared@example.com', password: 'test-password', authorizedApp: ['test']
  }
  await users.add({ _id: 'b-employee', username: createAdmin.username, mobile: createAdmin.mobile, tenant_id: b, account_type: 0 })
  await users.doc('a-community').update({ username: createAdmin.username, mobile: createAdmin.mobile, mobile_confirmed: 1, email: createAdmin.email, email_confirmed: 1 })
  const { Validator } = require(path.join(root, 'common/validator'))
  const validate = require(path.join(root, 'middleware/validate')).bind({ validator: new Validator() })
  const createSystemUser = params => addUser.call({
    ...actor('operator', session.sessionId), adminDb: tenantDb, middleware: { validate },
    getMethodName: () => 'addUser', hooks: {}, config: {}
  }, params)
  await createSystemUser(createAdmin)
  await assert.rejects(createSystemUser({ ...createAdmin, mobile: '13800000001', email: 'another@example.com' }), { errCode: 'ADMIN_USERNAME_EXISTS' })
  await assert.rejects(createSystemUser({ ...createAdmin, mobile: '13800000001', username: 'another_employee' }), { errCode: 'ADMIN_EMAIL_EXISTS' })
  await assert.rejects(createSystemUser({ ...createAdmin, username: 'another_employee', email: 'another@example.com' }), {
    errCode: 'SYSTEM_MOBILE_EXISTS'
  })
  const noMobile = { ...createAdmin, username: 'no_mobile', mobile: undefined, email: 'no-mobile@example.com' }
  await assert.rejects(createSystemUser(noMobile), {
    errCode: 'uni-id-param-required', errMsgValue: { param: 'mobile' }
  })
  await assert.rejects(createSystemUser({ ...noMobile, mobile: '  ' }), {
    errCode: 'uni-id-param-required', errMsgValue: { param: 'mobile' }
  })
  await createSystemUser({ ...noMobile, username: 'second_employee', mobile: '13800000002' })
  const { data: created } = await tenantDb.collection('uni-id-users').where({ username: createAdmin.username, account_type: 0 }).get()
  assert.equal(created[0].tenant_id, a)
  assert.equal(created[0].create_id, 'operator')
  assert.equal(created[0].is_root, undefined)
  assert.equal(created[0].account_type, 0)
  const updateRootAware = require(path.join(root, 'module/admin/root-admin')).updateRootAware
  const { data: secondEmployee } = await tenantDb.collection('uni-id-users').where({ username: 'second_employee' }).get()
  await assert.rejects(updateRootAware({ db: tenantDb, uid: secondEmployee[0]._id, current: secondEmployee[0], data: { mobile: createAdmin.mobile } }), {
    errCode: 'SYSTEM_MOBILE_EXISTS'
  })
  await updateRootAware({ db: tenantDb, uid: created[0]._id, current: created[0], data: { mobile: createAdmin.mobile } })
  assert.equal(created[0].mobile_confirmed, 0)
  assert.equal((await users.doc('a-community').get()).data[0].mobile_confirmed, 1)
  assert.equal((await tenantDb.collection('uni-id-users').where({ username: 'second_employee' }).get()).data[0].mobile, '13800000002')
  const { findUser } = require(path.join(root, 'lib/utils/account'))
  const mobileQuery = { userQuery: { mobile: createAdmin.mobile }, tenantId: a, matchAllApps: true }
  assert.deepEqual((await findUser({ ...mobileQuery, accountTypes: [0] })).userMatched, [])
  assert.deepEqual((await findUser({ ...mobileQuery, accountTypes: [1] })).userMatched.map(user => user._id), ['a-community'])
  assert.deepEqual((await findUser({ ...mobileQuery, uniqueAccountType: 0 })).userMatched.map(user => user._id), [created[0]._id])
  assert.deepEqual((await findUser({ ...mobileQuery, uniqueAccountType: 1 })).userMatched.map(user => user._id), ['a-community'])
  for (const userQuery of [{ username: createAdmin.username }, { email: createAdmin.email }]) {
    const query = { userQuery, tenantId: a, matchAllApps: true }
    assert.deepEqual((await findUser({ ...query, uniqueAccountType: 0 })).userMatched.map(user => user._id), [created[0]._id])
    assert.deepEqual((await findUser({ ...query, uniqueAccountType: 1 })).userMatched.map(user => user._id), ['a-community'])
  }
  const contactFile = path.join(root, 'lib/utils/contact-auth.js')
  const contactModule = { exports: {} }
  const requireContact = createRequire(contactFile)
  vm.runInThisContext('(function(require,module){' + fs.readFileSync(contactFile, 'utf8') + '\n})')(name => {
    if (name === './verify-code') return { async verifyMobileCode() {} }
    if (name === './captcha') return { async getNeedCaptcha() { return false } }
    if (name === './account-selection') return {
      issueSelection(_context, users) { return users.map(user => user._id) }
    }
    return requireContact(name)
  }, contactModule)
  const recover = method => contactModule.exports[method === 'adminBeginAccountRecovery' ? 'beginAdminAccountRecovery' : 'beginAccountRecovery'].call({
    entryTenantId: a, getMethodName: () => method, middleware: { validate() {} },
    getUniversalClientInfo: () => ({ appId: 'test' })
  }, { ...(method === 'beginAccountRecovery' ? { channel: 'mobile' } : {}), mobile: createAdmin.mobile, code: '123456' })
  assert.deepEqual(await recover('adminBeginAccountRecovery'), [])
  assert.deepEqual(await recover('beginAccountRecovery'), ['a-community'])
  await users.doc(created[0]._id).update({ mobile_confirmed: 1 })
  assert.deepEqual(await recover('adminBeginAccountRecovery'), [created[0]._id])
  assert.deepEqual(await recover('beginAccountRecovery'), ['a-community'])
  assert.throws(() => tenantDb.collection('ucsdb-department').add({ name: '部门' }), { errMsg: /部门编码不能为空/ })
  const added = await tenantDb.collection('ucsdb-department').add({ name: '部门', department_code: 'DEPT' })
  assert.equal((await db.collection('ucsdb-department').doc(added.id).get()).data[0].tenant_id, a)
  assert.throws(() => tenantDb.collection('ucsdb-department').add({ tenant_id: b }), { errCode: 'TENANT_ACCESS_FORBIDDEN' })
  const tx = await tenantDb.startTransaction()
  await assert.rejects(tx.collection('uni-id-users').doc('b-community').remove(), { errCode: 'TENANT_ACCESS_FORBIDDEN' })
  await tx.rollback()
  await assert.rejects(verifyDelegation(actor('root'), session.delegationToken), { errCode: 'TENANT_SESSION_INVALID' })
  assert.deepEqual((await resolveTenantScope(db, 'a-admin', 'test')).permissions, ['READ_UNI_ID_USERS', 'CREATE_UNI_ID_USERS'])
  await assert.rejects(run('listTenants', 'a-admin'), { errCode: 'TENANT_ACCESS_FORBIDDEN' })
  await run('saveProductPackage', 'root', { _id: pkg, menu_ids: [] })
  await db.collection('uni-id-permissions').add({ menu_id: 'system_users', permission_id: 'EXPORT_UNI_ID_USERS' })
  const currentPermissions = ['READ_UNI_ID_USERS', 'CREATE_UNI_ID_USERS', 'EXPORT_UNI_ID_USERS']
  assert.deepEqual((await resolveTenantScope(db, 'a-admin', 'test')).permissions, currentPermissions)
  await db.collection('uni-id-roles').add({
    tenant_id: a, role_id: 'reader', menu_ids: ['system_users'], permission: ['READ_UNI_ID_USERS']
  })
  await db.collection('uni-id-users').add({ _id: 'a-reader', tenant_id: a, account_type: 0, role: ['reader'] })
  assert.deepEqual((await resolveTenantScope(db, 'a-reader', 'test')).permissions, ['READ_UNI_ID_USERS'])
  assert.equal(await productRemark(), '用于人员管理')
  assert.deepEqual((await scope()).permissions, ['READ_UNI_ID_USERS', 'CREATE_UNI_ID_USERS'])
  await run('saveProductPackage', 'root', { _id: pkg, name: '系统人员·更新', remark: '' })
  assert.equal(await productRemark(), '')
  assert.deepEqual((await scope()).permissions, ['READ_UNI_ID_USERS', 'CREATE_UNI_ID_USERS'])
  assert.deepEqual((await scope()).menuIds, ['system_users'])
  const originalDelegation = await verifyDelegation(operator, session.delegationToken)
  const expiringDelegation = await signDelegation({ ...operator, platformTokenExpires: Date.now() + 3600000 }, originalDelegation.scope)
  const cappedDelegation = await signDelegation({ ...operator, config: { ...operator.config, tokenExpiresIn: 60 } }, originalDelegation.scope)
  assert.ok(cappedDelegation.tokenExpired <= Date.now() + 60000)
  const renewal = actor('operator')
  assert.deepEqual((await authenticateAdmin(renewal, expiringDelegation.delegationToken)).permissions, currentPermissions)
  assert.ok(renewal.response.newDelegation.delegationToken)
  assert.equal((await run('exitTenantManagement', 'operator', { delegationToken: session.delegationToken })).errCode, 0)
  assert.equal((await scope()).tenantId, a)
  const second = await run('enterTenantManagement', 'operator', { _id: a })
  assert.deepEqual((await verifyDelegation(actor('operator'), second.delegationToken)).scope.permissions, currentPermissions)
  await run('setTenantStatus', 'root', { _id: a, enabled: false })
  await assert.rejects(resolveEntryTenant(db, '00001'), { errCode: 'TENANT_DISABLED' })
  await run('setTenantStatus', 'root', { _id: a, enabled: true })
  const afterRemoval = await run('removeTenantPackage', 'root', { _id: a, product_package_code: 'A-01' })
  assert.deepEqual(afterRemoval.product_package_codes, ['ERP01'])
  assert.deepEqual((await run('listTenantPackages', 'root', { _id: a })).data.map(row => row.package_code), ['ERP01'])
  const third = await run('enterTenantManagement', 'operator', { _id: a })
  assert.deepEqual((await verifyDelegation(actor('operator'), third.delegationToken)).scope.permissions, [])
  const originalPlatform = credentials.get('token-operator')
  await db.collection('uni-id-roles').where({ role_id: 'ops' }).update({ permission: [] })
  credentials.set('token-operator', { ...originalPlatform, exp: Math.floor(Date.now() / 1000) + 3600 })
  const platformRenewal = actor('operator')
  assert.deepEqual((await authenticateAdmin(platformRenewal)).permissions, [])
  assert.ok(platformRenewal.response.newToken.token)
  await run('addTenantPackages', 'root', { _id: b, product_package_codes: ['OPS1'] })
  assert.deepEqual((await run('listTenantPackages', 'root', { _id: b })).data.map(row => row.package_code), ['ERP01', 'OPS1'])
  await run('removeTenantPackage', 'root', { _id: b, product_package_code: 'ERP01' })
  const operationsSession = await run('enterTenantManagement', 'root', { _id: b })
  const rootActor = actor('root')
  credentials.set('token-root', {
    ...await rootActor.uniIdCommon.issuer({ uid: 'root', role: [], permission: [] }),
    exp: rootActor.platformTokenExpires / 1000
  })
  const operationsScope = await authenticateAdmin(rootActor, operationsSession.delegationToken)
  assert.equal(operationsScope.tenantId, b)
  assert.equal(operationsScope.isAdmin, false)
  assert.deepEqual(operationsScope.menuIds, [])
  assert.ok(!operationsScope.permissions.includes(tenantRights.enter))
  const { createMenuAdmin } = require(path.join(root, 'module/admin/menu-admin'))
  const menusFor = async scope => (await createMenuAdmin({
    db: scopedDatabase(db, scope), uid: 'root', appId: 'test'
  }).current()).data
  assert.deepEqual(await menusFor(operationsScope), [])
  const sidebar = await menusFor({ ...operationsScope, menuIds: ['system_users', ...fullMenuIds] })
  assert.deepEqual(sidebar.map(directory => directory.menu_id), ['system'])
  assert.deepEqual(sidebar[0].children.map(page => page.menu_id), ['system_users'])
  const platformSidebar = await menusFor(rootActor.loginAdminScope)
  assert.deepEqual(platformSidebar.find(directory => directory.menu_id === 'platform')
    .children.map(page => page.menu_id).sort(), [...fullMenuIds].sort())
  const fromDelegation = await methods.listTenants.call(rootActor, { tenant_no: '00002' })
  assert.deepEqual(fromDelegation.data.map(row => row._id), [b])
  assert.equal(fromDelegation.currentTenantId, b)
  assert.equal(fromDelegation.auth.create, true)
  for (const [method, params] of [
    ['listTenantPackages', { _id: b }],
    ['removeTenantPackage', { _id: b, product_package_code: 'OPS1' }],
    ['addTenantPackages', { _id: b, product_package_codes: ['ERP01'] }],
    ['setTenantStatus', { _id: b, enabled: false }],
    ['setTenantExpiry', { _id: b, expires_on: null }],
    ['enterTenantManagement', { _id: b }]
  ]) await assert.rejects(methods[method].call(rootActor, params), { errCode: 'TENANT_CURRENT_FORBIDDEN' })
  assert.equal((await methods.setTenantStatus.call(rootActor, { _id: a, enabled: true })).errCode, 0)
  assert.equal((await methods.listProductPackages.call(rootActor)).errCode, 0)
  const readOnlyOperator = {
    ...rootActor,
    loginAdminScope: { ...rootActor.loginAdminScope, isAdmin: false, permissions: [tenantRights.read] }
  }
  assert.equal((await methods.listTenants.call(readOnlyOperator)).auth.create, false)
  const { id: editableTenant } = await run('createTenant', 'root', { tenant_no: '00028', name: '待停用租户' })
  const editor = {
    ...rootActor,
    loginAdminScope: { ...rootActor.loginAdminScope, isAdmin: false, permissions: [tenantRights.update] }
  }
  await methods.addTenantPackages.call(editor, { _id: editableTenant, product_package_codes: ['ERP01'] })
  assert.equal((await methods.listTenantPackages.call(readOnlyOperator, { _id: editableTenant })).data.length, 1)
  await assert.rejects(methods.removeTenantPackage.call(readOnlyOperator, { _id: editableTenant, product_package_code: 'ERP01' }))
  await assert.rejects(methods.listTenants.call(editor), { errCode: 'TENANT_ACCESS_FORBIDDEN' })
  await methods.setTenantStatus.call(editor, { _id: editableTenant, enabled: false })
  assert.equal((await getLoginTenantInfo(db, '00028')).login_status, 'disabled')
  await assert.rejects(methods.deleteTenant.call(readOnlyOperator, { _id: editableTenant }), { errCode: 'TENANT_ACCESS_FORBIDDEN' })
  await assert.rejects(run('deleteTenant', 'root', { _id: '00000' }))
  await run('deleteTenant', 'root', { _id: editableTenant })
  await assert.rejects(resolveEntryTenant(db, '00028'))
  const recycle = require(path.join(root, 'module/admin/business-recycle'))
  const operatorContext = { adminScope: await resolveTenantScope(db, 'root', 'test') }
  const delegated = { loginAdminScope: operatorContext.adminScope, adminScope: { tenantId: 'tenant-a', sessionId: 'tenant-session', permissions: [] } }
  const platformTrash = await recycle.listDeletedRecords.call(delegated, { kind: 'tenant' })
  assert.equal(platformTrash.data[0]._id, editableTenant)
  for (const adminScope of [delegated.adminScope, { tenantId: '00000', userDelegationId: 'direct', isAdmin: true }]) {
    const ctx = { ...delegated, adminScope }
    await assert.rejects(recycle.listDeletedRecords.call(ctx, { kind: 'app' }), { errMsg: /退出代管/ })
    if (adminScope.userDelegationId) await assert.rejects(recycle.listDeletedRecords.call(ctx, { kind: 'tenant' }), { errMsg: /平台/ })
  }
  const deletedTenants = await recycle.listDeletedRecords.call(operatorContext, { kind: 'tenant' })
  assert.deepEqual(deletedTenants.data.map(row => row._id), [editableTenant])
  const deletedTenant = db.collection('ucsdb-tenants').doc(editableTenant)
  await deletedTenant.update({ product_package_codes: ['TEMP'] })
  await assert.rejects(recycle.restoreRecord.call(operatorContext, { kind: 'tenant', _id: editableTenant }), { errMsg: /关联记录已失效/ })
  await deletedTenant.update({ product_package_codes: ['ERP01'] })
  await recycle.restoreRecord.call(operatorContext, { kind: 'tenant', _id: editableTenant })
  assert.equal((await getLoginTenantInfo(db, '00028')).login_status, 'disabled')
  await assert.rejects(methods.createTenant.call(readOnlyOperator, { tenant_no: '00003', name: '企业丙' }), {
    errCode: 'TENANT_ACCESS_FORBIDDEN'
  })
  const withoutOperationsPermission = {
    ...rootActor, loginAdminScope: { ...rootActor.loginAdminScope, isAdmin: false, permissions: [] }
  }
  await assert.rejects(methods.listTenants.call(withoutOperationsPermission), { errCode: 'TENANT_ACCESS_FORBIDDEN' })
  assert.deepEqual((await resolveTenantScope(db, 'b-admin', 'test')).menuIds, [])
  const type = { dict_code: 'status', name: '状态', description: '', enabled: true, sort: 0 }
  await dictionaryMethods.saveDictionaryType.call(platformDictionary, type)
  const [savedType] = (await db.collection('ucsdb-dict-types').where({ dict_code: 'STATUS' }).get()).data
  assert.equal(Object.hasOwn(savedType, 'tenant_id'), false)
  await dictionaryMethods.saveDictionaryItem.call(platformDictionary, {
    dict_id: savedType._id, label: '平台选项', value: 'platform', enabled: true, sort: 0
  })
  const [savedItem] = (await db.collection('ucsdb-dict-items').where({ dict_id: savedType._id }).get()).data
  assert.equal(Object.hasOwn(savedItem, 'tenant_id'), false)
  const tenantScope = await resolveTenantScope(db, 'b-admin', 'test')
  const tenantDictionary = dictionaryContext(tenantScope)
  const { data: options } = await dictionaryMethods.getDictionaryOptions.call(tenantDictionary, { codes: ['status'] })
  assert.deepEqual(options.status.map(option => option.value), ['platform'])
  await assert.rejects(dictionaryMethods.saveDictionaryType.call(tenantDictionary, {
    ...type, dict_code: 'tenant_status'
  }), { errCode: 'ADMIN_ACCESS_FORBIDDEN' })

  // Dictionary icons use direct storage without registering assets.
  const saveIcon = (icon, remark = '') => dictionaryMethods.saveDictionaryItem.call(platformDictionary, { ...savedItem, icon, remark })
  const cloudIcon = 'cloud://space/dict-icons/123-abc.png'
  const nextIcon = 'https://example.org/dict-icons/124-def.webp'
  const assetsBefore = await db.collection('ucsdb-assets').where({}).count()
  await assert.rejects(saveIcon('cloud://space/private.png'))
  await assert.rejects(saveIcon('cloud://space/movie.mp4'))
  await assert.rejects(saveIcon('https://example.org/arbitrary.png'))
  await assert.rejects(saveIcon('', '字'.repeat(201)))
  await saveIcon(cloudIcon, ' 内部备注 ')
  assert.equal((await db.collection('ucsdb-dict-items').doc(savedItem._id).get()).data[0].remark, '内部备注')
  const originalCloud = global.uniCloud
  let received
  try {
    global.uniCloud = { ...originalCloud, async getTempFileURL({ fileList }) {
      received = fileList
      return { fileList: [{ fileID: cloudIcon, tempFileURL: 'https://example.org/signed' }] }
    } }
    const result = await dictionaryMethods.getDictionaryOptions.call(tenantDictionary, { codes: ['status'] })
    assert.deepEqual(received, [cloudIcon])
    assert.equal(result.data.status[0].icon, 'https://example.org/signed')
    assert.equal(Object.hasOwn(result.data.status[0], 'remark'), false)
  } finally { global.uniCloud = originalCloud }
  await saveIcon(nextIcon)
  assert.equal((await dictionaryMethods.getDictionaryOptions.call(tenantDictionary, { codes: ['status'] })).data.status[0].icon, nextIcon)
  await saveIcon('')
  assert.equal((await db.collection('ucsdb-dict-items').doc(savedItem._id).get()).data[0].icon, '')
  assert.deepEqual(await db.collection('ucsdb-assets').where({}).count(), assetsBefore)

  const rootMenus = createMenuAdmin({ db: platformDictionary.adminDb, uid: 'root', appId: 'test' })
  const menuTable = db.collection('ucsdb-admin-menus')
  const { data: menuEditorRows } = await rootMenus.list({ includePermissions: false })
  for (const id of fullMenuIds) assert.equal(menuEditorRows.find(row => row.menu_id === id).feature_scope, 'platform')
  const legacyReport = menuEditorRows.find(row => row.menu_id === 'custom_report')
  assert.equal(legacyReport.feature_scope, 'platform')
  const legacyDirectory = menuEditorRows.find(row => row.menu_id === 'custom_ops_sub')
  const { data: savedDirectory } = await rootMenus.update({ _id: legacyDirectory._id, name: ' 历史目录 ', parent_id: '' })
  assert.equal(savedDirectory._id, legacyDirectory._id)
  assert.equal(savedDirectory.name, '历史目录')
  assert.equal(savedDirectory.parent_id, '')
  assert.equal((await menuTable.doc(legacyReport._id).get()).data[0].feature_scope, 'platform')

  const newPage = { menu_id: 'new_page', name: '新页面', menu_type: 1, url: '/new-page', parent_id: 'custom_ops', client_type: ['pc'] }
  for (const feature_scope of [undefined, 'inherit']) {
    await assert.rejects(rootMenus.create({ ...newPage, feature_scope }), { errMsg: '请选择有效的功能归属' })
  }
  const { id: productPage } = await rootMenus.create({ ...newPage, feature_scope: 'product' })
  await assert.rejects(rootMenus.create({ ...newPage, feature_scope: 'product', client_type: [] }),
    { errMsg: '请选择有效的显示端：PC 或 App' })
  assert.equal((await menuTable.doc(productPage).get()).data[0].feature_scope, 'product')
  const { data: savedConversion } = await rootMenus.update({ _id: productPage, menu_type: 0, url: '' })
  assert.equal(savedConversion.menu_type, 0)
  assert.equal(Object.hasOwn(savedConversion, 'feature_scope'), false)
  assert.equal(Object.hasOwn(savedConversion, 'client_type'), false)
  const [convertedDirectory] = (await menuTable.doc(productPage).get()).data
  assert.equal(Object.hasOwn(convertedDirectory, 'feature_scope'), false)
  assert.equal(Object.hasOwn(convertedDirectory, 'client_type'), false)
  await rootMenus.create({ ...newPage, menu_id: 'custom_ops_public', feature_scope: 'builtin', url: '/public' })
  const parent = menuEditorRows.find(row => row.menu_id === 'custom_ops')
  await menuTable.doc(parent._id).update({ client_type: ['pc'] })
  await rootMenus.create({
    ...newPage, menu_id: 'custom_ops_public_app', feature_scope: 'builtin', client_type: ['app'], url: '', app_url: '/public-app'
  })
  await menuTable.add({ ...newPage, menu_id: 'custom_ops_legacy', feature_scope: 'inherit', url: '/legacy' })
  const rowsWithBuiltin = (await rootMenus.list({ includePermissions: false })).data
  const { visibleTree } = require(path.join(root, 'module/admin/menu-admin'))
  const regular = { isAdmin: false, menuIds: [] }
  const visible = visibleTree(rowsWithBuiltin, regular)
  assert.deepEqual(visible.map(row => row.menu_id), ['custom_ops'])
  assert.deepEqual(visible[0].children.map(row => row.menu_id), ['custom_ops_public'])
  assert.deepEqual(visibleTree(rowsWithBuiltin, regular, 'app')[0].children.map(row => row.menu_id), ['custom_ops_public_app'])
  await rootMenus.update({ _id: parent._id, enable: false })
  assert.equal(Object.hasOwn((await menuTable.doc(parent._id).get()).data[0], 'client_type'), false)
  const { data: afterDisabling } = await rootMenus.current({ client_type: 'app' })
  assert.equal(afterDisabling.some(row => row.menu_id === 'custom_ops'), false)
  assert.deepEqual(visibleTree(rowsWithBuiltin, { ...regular, sessionId: 'delegated' }), visible)
  assert.deepEqual(visibleTree(rowsWithBuiltin, { ...regular, userDelegationId: 'delegated' }), visible)
  assert.equal(visibleTree(rowsWithBuiltin, { ...regular, isAdmin: true })
    .find(row => row.menu_id === 'custom_ops').children.some(row => row.menu_id === 'custom_ops_legacy'), false)
  const { createAccessAdmin } = require(path.join(root, 'module/admin/access-admin'))
  const rootAccess = createAccessAdmin({ db: platformDictionary.adminDb, uid: 'root', appId: 'test' })
  const roleOptions = await rootAccess.getRoleAuthorization()
  const productOptions = await run('getProductPackageAuthorization', 'root')
  for (const options of [roleOptions, productOptions]) {
    assert.ok(options.menus.some(row => row.menu_id === 'custom_ops'))
    assert.ok(options.menus.some(row => row.menu_id === 'custom_ops_public' && row.feature_scope === 'builtin'))
  }
  assert.ok(!roleOptions.permissions.some(row => row.menu_id === 'custom_ops_public'))
  const builtinTest = await rootAccess.saveRole({ role_id: 'builtin_test', role_name: '内置页面测试' })
  await assert.rejects(rootAccess.saveRole({ _id: builtinTest.id, menu_ids: ['custom_ops_public'] }),
    { errMsg: '所选页面不存在或不可分配，请刷新后重新选择' })
  await assert.rejects(run('saveProductPackage', 'root', { package_code: 'TEST01', name: '内置页面测试', menu_ids: ['custom_ops_public'] }),
    { errCode: 'TENANT_INVALID' })
  const tenantPage = menuEditorRows.find(row => row.menu_id === 'platform_tenants')
  await rootMenus.update({ _id: tenantPage._id, feature_scope: 'product' })
  const changedPackage = await run('saveProductPackage', 'root', { package_code: 'TEST02', name: '按页面归属选配' })
  await run('saveProductPackage', 'root', { _id: changedPackage.id, menu_ids: ['platform_tenants'] })
  assert.equal(changedPackage.errCode, 0)
  await rootMenus.update({ _id: tenantPage._id, feature_scope: 'platform' })
  await assert.rejects(run('saveProductPackage', 'root', {
    _id: changedPackage.id, menu_ids: ['platform_tenants']
  }), { errCode: 'TENANT_INVALID' })
  const packageMenus = async () => (await db.collection('ucsdb-product-packages').doc(changedPackage.id).get()).data[0].menu_ids
  for (const feature_scope of ['platform', 'builtin', 'product']) {
    await rootMenus.update({ _id: tenantPage._id, feature_scope })
    await run('saveProductPackage', 'root', { _id: changedPackage.id, menu_ids: [] })
    assert.deepEqual(await packageMenus(), feature_scope === 'product' ? [] : ['platform_tenants'])
  }
  await rootMenus.update({ _id: tenantPage._id, feature_scope: 'platform' })

  const { id: datedTenant } = await run('createTenant', 'root', {
    tenant_no: '00019', name: '测试有效期', expires_on: '2030-12-31',
    system_name: ' 测试管理平台 ', system_logo: 'cloud://test/tenant-logos/old.png', theme_color: '#f53f3f'
  })
  assert.equal((await getLoginTenantInfo(db, '00019')).login_status, 'available')
  await run('addTenantPackages', 'root', { _id: datedTenant, product_package_codes: ['ERP01'] })
  const expiresAt = Date.parse('2030-12-31T16:00:00Z')
  const tenantDoc = db.collection('ucsdb-tenants').doc(datedTenant)
  assert.equal((await tenantDoc.get()).data[0].expires_at, expiresAt)
  assert.equal((await tenantDoc.get()).data[0].theme_color, '#F53F3F')
  await assert.rejects(run('setTenantExpiry', 'root', { _id: datedTenant, expires_on: '2030-02-30' }),
    { errCode: 'TENANT_INVALID' })
  await assert.rejects(run('setTenantExpiry', 'operator', { _id: datedTenant, expires_on: null }),
    { errCode: 'TENANT_ACCESS_FORBIDDEN' })
  await assert.rejects(getLoginTenantInfo(db, '99999'), { errCode: 'TENANT_NOT_FOUND' })
  await assert.rejects(getLoginTenantInfo(db, 'wrong'), { errCode: 'TENANT_INVALID' })
  assert.equal((await getLoginTenantInfo(db, '00000')).system_name, '')
  assert.equal((await getLoginTenantInfo(db, '00000')).theme_color, '')
  const platformBrand = { system_name: '平台工作台', system_logo: 'cloud://test/tenant-logos/platform.png', theme_color: '#165DFF' }
  await assert.rejects(run('updateTenant', 'operator', { _id: '00000', ...platformBrand }),
    { errCode: 'TENANT_ACCESS_FORBIDDEN' })
  await assert.rejects(run('updateTenant', 'root', { _id: '00000', expires_on: null, ...platformBrand }),
    { errCode: 'TENANT_CURRENT_FORBIDDEN' })
  await assert.rejects(run('setTenantExpiry', 'root', { _id: '00000', expires_on: null }),
    { errCode: 'TENANT_CURRENT_FORBIDDEN' })
  const updatedPlatform = await run('updateTenant', 'root', {
    _id: '00000', name: ' 运营平台 ', ...platformBrand, theme_color: '#165dff', enabled: false
  })
  assert.equal(updatedPlatform.name, '运营平台')
  assert.deepEqual(await getLoginTenantInfo(db), { tenant_no: '00000', name: '运营平台', login_status: 'available', ...platformBrand })
  const platformContext = await run('getTenantContext', 'root')
  assert.equal(platformContext.tenant.name, '运营平台')
  assert.equal(platformContext.tenant.theme_color, platformBrand.theme_color)
  assert.equal(platformContext.tenant.system_logo, platformBrand.system_logo)
  assert.deepEqual((await run('listTenants', 'root', { keyword: '00019' })).platform_brand, platformBrand)
  assert.equal((await db.collection('ucsdb-tenants').doc('00000').get()).data[0].enabled, true)
  const { id: inheritingTenant } = await run('createTenant', 'root', { tenant_no: '00029', name: '继承平台品牌' })
  assert.equal((await getLoginTenantInfo(db, '00029')).theme_color, platformBrand.theme_color)
  await db.collection('ucsdb-tenants').doc(inheritingTenant).remove()
  assert.equal((await getLoginTenantInfo(db, '00019')).theme_color, '#F53F3F')
  await run('updateTenant', 'root', { _id: '00000', system_name: '', system_logo: '', theme_color: '' })
  assert.equal((await getLoginTenantInfo(db)).theme_color, '')
  assert.equal((await getLoginTenantInfo(db)).name, '运营平台')
  for (const name of ['  ', '名'.repeat(81)]) {
    await assert.rejects(run('updateTenant', 'root', { _id: datedTenant, expires_on: null, name }), { errCode: 'TENANT_INVALID' })
  }
  await assert.rejects(run('updateTenant', 'root', {
    _id: datedTenant, expires_on: null, system_logo: 'javascript:invalid'
  }), { errCode: 'TENANT_INVALID' })
  for (const theme_color of ['red', '#F53F3FAA', 123]) {
    await assert.rejects(run('updateTenant', 'root', { _id: datedTenant, expires_on: null, theme_color }),
      { errCode: 'TENANT_INVALID' })
  }
  let time = expiresAt - 60000
  const expiryClock = t.mock.method(Date, 'now', () => time)
  try {
    const publicBrand = {
      tenant_no: '00019', name: '测试有效期',
      system_name: '测试管理平台', system_logo: 'cloud://test/tenant-logos/old.png', theme_color: '#F53F3F'
    }
    assert.deepEqual(await getLoginTenantInfo(db, '00019'), { ...publicBrand, login_status: 'available' })
    const active = await run('enterTenantManagement', 'root', { _id: datedTenant })
    assert.equal(active.tokenExpired, expiresAt)
    await run('setTenantExpiry', 'root', { _id: datedTenant, expires_on: '2030-12-30' })
    assert.equal((await verifyDelegation(actor('root'), active.delegationToken)).scope.tenant.expires_at, expiresAt)
    await assert.rejects(resolveEntryTenant(db, '00019'), { errCode: 'TENANT_EXPIRED' })
    assert.deepEqual(await getLoginTenantInfo(db, '00019'), { ...publicBrand, login_status: 'expired' })
    await assert.rejects(run('enterTenantManagement', 'root', { _id: datedTenant }), { errCode: 'TENANT_EXPIRED' })
    const updatedBrand = await run('updateTenant', 'root', {
      _id: datedTenant, name: ' 有效期租户 ', expires_on: '2030-12-30', system_name: '', system_logo: 'cloud://test/tenant-logos/new.png',
      theme_color: '#123ABC'
    })
    const { scope: adminScope } = await verifyDelegation(actor('root'), active.delegationToken)
    const { tenant: delegatedBrand } = await methods.getTenantContext.call({ adminScope })
    assert.equal(updatedBrand.name, '有效期租户')
    assert.equal(delegatedBrand.name, '有效期租户')
    assert.equal(delegatedBrand.system_name, updatedBrand.system_name)
    assert.equal(delegatedBrand.system_logo, updatedBrand.system_logo)
    assert.equal(delegatedBrand.theme_color, '#123ABC')
    time = expiresAt
    await assert.rejects(verifyDelegation(actor('root'), active.delegationToken), { errCode: 'TENANT_SESSION_INVALID' })
    await run('setTenantStatus', 'root', { _id: datedTenant, enabled: false })
    assert.deepEqual(await getLoginTenantInfo(db, '00019'), {
      ...publicBrand, name: '有效期租户', system_name: '', system_logo: updatedBrand.system_logo, theme_color: '#123ABC', login_status: 'disabled'
    })
    await run('setTenantExpiry', 'root', { _id: datedTenant, expires_on: null })
    assert.equal((await tenantDoc.get()).data[0].enabled, false)
    assert.equal(Object.hasOwn((await tenantDoc.get()).data[0], 'expires_at'), false)
    assert.equal((await tenantDoc.get()).data[0].theme_color, '#123ABC')
    await run('updateTenant', 'root', { _id: datedTenant, expires_on: null, theme_color: '' })
    assert.equal((await getLoginTenantInfo(db, '00019')).theme_color, '')
    await run('setTenantStatus', 'root', { _id: datedTenant, enabled: true })
    assert.equal(await resolveEntryTenant(db, '00019'), datedTenant)
  } finally {
    expiryClock.mock.restore()
  }
})

test('签名用户代管限制租户和权限，绑定操作者与父会话并按时到期', async t => {
  const db = memoryDatabase()
  global.uniCloud = { database: () => db }
  const { USER_DELEGATION_PERMISSION, resolveUserDelegation, recordUserDelegation } = require('ucs-admin-common').userDelegation
  const { enterUserManagement, exitUserManagement } = require(path.join(root, 'module/admin/user-delegation'))
  const tokenLibrary = { exports: {} }
  const tokenSource = fs.readFileSync(path.resolve(__dirname,
    '../uni_modules/uni-id-common/uniCloud/cloudfunctions/common/uni-id-common/index.js'), 'utf8')
  vm.runInNewContext(tokenSource, {
    module: tokenLibrary, Buffer, Date,
    require: name => name === 'uni-config-center' ? () => ({ hasFile: () => false }) : require(name),
    uniCloud: { database: () => db, initI18n: () => ({ locale: 'zh-Hans', t: key => key }) }
  })
  const config = { tokenSecret: 'test-user-delegation-key', tokenExpiresIn: 604800, tokenExpiresThreshold: 259200 }
  const tokenOptions = {
    clientInfo: { appId: 'test', platform: 'web', locale: 'zh-Hans' },
    config
  }
  const uniIdCommon = tokenLibrary.exports.createInstance(tokenOptions)
  const read = 'READ_UNI_ID_USERS'
  const update = 'UPDATE_UNI_ID_USERS'
  await db.collection('ucsdb-admin-menus').add({ menu_id: 'system_users', menu_type: 1, feature_scope: 'product', enable: true })
  for (const permission_id of [read, update, USER_DELEGATION_PERMISSION]) {
    await db.collection('uni-id-permissions').add({ menu_id: 'system_users', permission_id })
  }
  await db.collection('ucsdb-product-packages').add({
    package_code: 'BASE', menu_ids: ['system_users']
  })
  const tenant = { _id: 'tenant-a', tenant_no: '00001', name: '企业甲', type: 'enterprise', enabled: true, product_package_codes: ['BASE'] }
  await db.collection('ucsdb-tenants').add(tenant)
  await db.collection('ucsdb-tenants').add({ ...tenant, _id: 'tenant-b', tenant_no: '00002' })

  const users = db.collection('uni-id-users')
  const roles = db.collection('uni-id-roles')
  for (const [id, role_id, permission] of [
    ['role-operator', 'operator', [read, USER_DELEGATION_PERMISSION]],
    ['role-target', 'target', [read, update]],
    ['role-manager', 'admin', []]
  ]) {
    await roles.add({ _id: id, role_id, tenant_id: tenant._id, menu_ids: ['system_users'], permission })
  }
  for (const user of [
    { _id: 'operator', tenant_id: tenant._id, role: ['operator'], nickname: '测试员𠮷🙂' },
    { _id: 'target', tenant_id: tenant._id, role: ['target'] },
    { _id: 'manager', tenant_id: tenant._id, role: ['admin'] },
    { _id: 'unassigned', tenant_id: tenant._id, role: [] },
    { _id: 'other', tenant_id: 'tenant-b' },
    { _id: 'disabled', tenant_id: tenant._id, status: 1 },
    { _id: 'community', tenant_id: tenant._id, account_type: 1 },
    { _id: 'root', tenant_id: '00000', role: ['admin'], is_root: true }
  ]) await users.add({ account_type: 0, ...user })
  const context = async uid => {
    const scope = await resolveTenantScope(db, uid, 'test')
    return {
      loginAdminScope: scope, adminScope: scope,
      authInfo: { uid }, uniIdCommon,
      config,
      platformTokenExpires: Date.now() + 3600000, getUniversalClientInfo: () => ({ appId: 'test' })
    }
  }
  const operator = await context('operator')
  const login = {
    ...operator, response: {}, issueAdminScope: true,
    getUniversalUniIdToken: () => loginToken.token
  }
  installAdminTokenIssuer(login)
  const loginToken = await uniIdCommon.createToken({ uid: 'operator', role: ['operator'], permission: [read] })
  assert.equal(loginToken.errCode, 0)
  const webPayload = token => JSON.parse(atob(token.split('.')[1]))
  const loginPayload = webPayload(loginToken.token)
  assert.equal(loginPayload.uid, 'operator')
  assert.equal(typeof loginPayload.ucsAdmin, 'string')
  const loginScope = await authenticateAdmin(login)
  assert.equal(loginScope.tenant.name, '企业甲')
  assert.equal(loginScope.name, '测试员𠮷🙂')
  assert.deepEqual(loginScope.permissions, operator.adminScope.permissions)
  assert.equal(login.response.newToken, undefined)
  await assert.rejects(authenticateAdmin({
    ...login, getUniversalClientInfo: () => ({ appId: 'other-app' })
  }), { errCode: 'uni-id-check-token-failed' })

  await t.test('业务云对象复用身份、权限、租户隔离与代管审计', async child => {
    const { createContext } = require('ucs-admin-common')
    const Module = require('node:module')
    const load = Module._load
    child.mock.method(Module, '_load', function (id, ...args) {
      if (id === 'uni-id-common') return { createInstance: () => uniIdCommon }
      if (id === 'uni-config-center/uni-id/config.json') return [{ ...config, dcloudAppid: 'test' }]
      return load.call(this, id, ...args)
    })
    const object = {
      getClientInfo: () => ({ appId: 'test', uniPlatform: 'web' }),
      getUniIdToken: () => loginToken.token,
      getMethodName: () => 'getOrders',
      getParams: () => [{ tenant_id: 'tenant-b' }]
    }
    await assert.rejects(createContext({ ...object, getUniIdToken: () => '' }), { errCode: 'uni-id-check-token-failed' })
    const product = require(path.join(root, '../../../templates/business/cloudfunctions/product-co/index.obj.js'))
    const instance = { ...object, getMethodName: () => 'listProducts' }
    await product._before.call(instance)
    assert.equal(instance.admin.tenantId, 'tenant-a')
    assert.throws(() => instance.admin.db.collection('orders'))
    await assert.rejects(product.listProducts.call(instance), { errCode: 'ADMIN_ACCESS_FORBIDDEN' })
    const ctx = await createContext(object, { collections: ['orders'] })
    assert.equal(ctx.tenantId, 'tenant-a')
    assert.equal(ctx.tenantNo, '00001')
    assert.equal(ctx.hasPermission(read), true)
    assert.throws(() => ctx.checkPermission(update), { errCode: 'ADMIN_ACCESS_FORBIDDEN' })
    assert.throws(() => ctx.checkPlatform(), { errCode: 'TENANT_ACCESS_FORBIDDEN' })
    assert.throws(() => ctx.db.collection('uni-id-users'), { errCode: 'TENANT_ACCESS_FORBIDDEN' })
    const orders = ctx.db.collection('orders')
    await db.collection('orders').add({ _id: 'foreign', tenant_id: 'tenant-b' })
    await orders.add({ _id: 'local' })
    const rows = (await orders.where({}).get()).data
    assert.equal(rows.length, 1)
    assert.equal(rows[0].create_id, 'operator')
    assert.equal(rows[0].tenant_id, 'tenant-a')
    assert.throws(() => orders.add({ tenant_id: 'tenant-b' }), { errCode: 'TENANT_ACCESS_FORBIDDEN' })
    assert.throws(() => orders.doc('local').update({ update_id: 'other' }), { errCode: 'TENANT_ACCESS_FORBIDDEN' })
    await orders.doc('foreign').remove()
    assert.equal((await db.collection('orders').where({}).get()).data.length, 2)
    const entry = await enterUserManagement.call(operator, { uid: 'target' })
    const delegated = await createContext({ ...object, getParams: () => [{}, { userDelegationToken: entry.userDelegationToken }] }, { collections: ['orders'] })
    assert.equal(delegated.uid, 'target')
    assert.equal(delegated.actor.uid, 'operator')
    const { id: orderId } = await delegated.db.collection('orders').add({ name: '代管记录' })
    const [order] = (await db.collection('orders').doc(orderId).get()).data
    assert.equal(order.tenant_id, delegated.tenantId)
    assert.equal(order.create_id, 'operator')
    assert.equal(order.update_id, 'operator')
    assert.equal(delegated.isDelegated, true)
    assert.equal(delegated.hasPermission(update), false)
    assert.equal((await db.collection('uni-id-log').where({ operation: 'getOrders' }).get()).data.length, 1)
  })

  const loginClock = t.mock.method(Date, 'now', () => (loginPayload.exp - 60) * 1000)
  try {
    const scope = await authenticateAdmin(login)
    assert.equal(scope.name, '测试员𠮷🙂')
    const renewedPayload = webPayload(login.response.newToken.token)
    assert.equal(renewedPayload.uid, 'operator')
    assert.ok(renewedPayload.exp > loginPayload.exp)
  } finally {
    loginClock.mock.restore()
  }

  const tenantDoc = db.collection('ucsdb-tenants').doc(tenant._id)
  const signedExpiry = (loginPayload.exp - 30) * 1000
  await tenantDoc.update({ expires_at: signedExpiry })
  const limitedToken = await uniIdCommon.createToken({ uid: 'operator', role: ['operator'], permission: [read] })
  const limitedLogin = { ...login, response: {}, getUniversalUniIdToken: () => limitedToken.token }
  await tenantDoc.update({ expires_at: signedExpiry - 90000 })
  let time = signedExpiry - 30000
  const expiryClock = t.mock.method(Date, 'now', () => time)
  try {
    assert.equal((await authenticateAdmin(limitedLogin)).tenant.expires_at, signedExpiry)
    assert.equal(limitedLogin.response.newToken, undefined)
    assert.equal(limitedLogin.platformTokenExpires, signedExpiry)
    time = signedExpiry
    await assert.rejects(authenticateAdmin(limitedLogin), { errCode: 'TENANT_EXPIRED' })
  } finally {
    expiryClock.mock.restore()
    await tenantDoc.update({ expires_at: db.command.remove() })
  }

  const legacyIssuer = tokenLibrary.exports.createInstance(tokenOptions)
  legacyIssuer.setInterceptor('customToken', claims => ({ ...claims, ucsDelegation: { version: 1 } }))
  const legacyCredential = await legacyIssuer.createToken({ uid: 'operator', role: [], permission: [] })
  assert.equal(legacyCredential.errCode, 0)
  await assert.rejects(authenticateAdmin({ ...login, getUniversalUniIdToken: () => legacyCredential.token }),
    { errCode: 'uni-id-check-token-failed' })

  await assert.rejects(enterUserManagement.call({
    ...operator,
    config: {}
  }, { uid: 'unassigned' }), {
    errCode: 'USER_DELEGATION_FORBIDDEN',
    errMsg: '该用户尚未分配角色，请先分配角色后再进入代管'
  })
  assert.equal((await db.collection('uni-id-log').where({ target_user_id: 'unassigned' }).count()).total, 0)
  for (const uid of ['operator', 'other', 'disabled', 'community']) {
    await assert.rejects(enterUserManagement.call(operator, { uid }),
      error => ['USER_DELEGATION_FORBIDDEN', 'TENANT_ACCESS_FORBIDDEN'].includes(error.errCode))
  }
  const target = await context('target')
  await assert.rejects(enterUserManagement.call(target, { uid: 'operator' }), { errCode: 'USER_DELEGATION_FORBIDDEN' })
  const managerEntry = await enterUserManagement.call(operator, { uid: 'manager' })
  const managerDelegation = await resolveUserDelegation(operator, managerEntry.userDelegationToken)
  assert.equal(managerDelegation.scope.uid, 'manager')
  assert.equal(managerDelegation.scope.packageAdministrator, false)
  assert.deepEqual([...managerDelegation.scope.permissions].sort(), [...operator.adminScope.permissions].sort())

  await roles.add({ role_id: 'platform-delegator', tenant_id: '00000', permission: [read, USER_DELEGATION_PERMISSION] })
  await users.add({ _id: 'platform-delegator', tenant_id: '00000', account_type: 0, role: ['platform-delegator'], dcloud_appid: ['test'] })
  await users.add({ _id: 'platform-admin', tenant_id: '00000', account_type: 0, role: ['admin'] })
  const platformDelegator = await context('platform-delegator')
  const restrictedEntry = await enterUserManagement.call(platformDelegator, { uid: 'platform-admin' })
  const restrictedDelegation = await resolveUserDelegation(platformDelegator, restrictedEntry.userDelegationToken)
  assert.equal(restrictedDelegation.scope.isAdmin, false)
  assert.deepEqual([...restrictedDelegation.scope.permissions].sort(), [read, USER_DELEGATION_PERMISSION].sort())
  assert.deepEqual([...restrictedDelegation.scope.apps], ['test'])
  const platformAdmin = await context('platform-admin')
  await assert.rejects(enterUserManagement.call(platformAdmin, { uid: 'root' }), { errCode: 'USER_DELEGATION_FORBIDDEN' })
  await users.add({ _id: 'second-admin', tenant_id: '00000', account_type: 0, role: ['admin'] })
  const adminEntry = await enterUserManagement.call(platformAdmin, { uid: 'second-admin' })
  assert.equal((await resolveUserDelegation(platformAdmin, adminEntry.userDelegationToken)).scope.isAdmin, true)
  await assert.rejects(resolveUserDelegation({ ...platformAdmin, adminScope: { ...platformAdmin.adminScope, isAdmin: false } }, adminEntry.userDelegationToken),
    { errCode: 'USER_DELEGATION_INVALID' })

  const { userDelegationId, userDelegationToken, tokenExpired } = await enterUserManagement.call(operator, { uid: 'target' })
  assert.equal(tokenExpired, Math.floor(operator.platformTokenExpires / 1000) * 1000)
  const database = global.uniCloud.database
  let active
  try {
    global.uniCloud.database = () => ({ collection(name) { assert.equal(name, 'uni-id-users'); return database().collection(name) } })
    active = await resolveUserDelegation(operator, userDelegationToken)
  } finally {
    global.uniCloud.database = database
  }
  assert.equal(active.scope.uid, 'target')
  assert.equal(active.scope.isAdmin, false)
  assert.deepEqual([...active.scope.menuIds], ['system_users'])
  assert.deepEqual([...active.scope.permissions], [read])
  assert.match(active.session._id, /^[a-f0-9]{48}$/)
  assert.equal(active.session._id, userDelegationId)
  assert.equal(active.renewal, undefined)
  await assert.rejects(enterUserManagement.call({ ...operator, adminScope: active.scope }, { uid: 'target' }),
    { errCode: 'USER_DELEGATION_FORBIDDEN' })
  await assert.rejects(resolveUserDelegation(target, userDelegationToken), { errCode: 'USER_DELEGATION_INVALID' })
  await assert.rejects(verifyDelegation(operator, userDelegationToken), { errCode: 'TENANT_SESSION_INVALID' })
  assert.equal((await uniIdCommon.checkToken(userDelegationToken)).errCode, 'uni-id-check-token-failed')
  const parts = userDelegationToken.split('.')
  parts[2] = (parts[2][0] === 'A' ? 'B' : 'A') + parts[2].slice(1)
  await assert.rejects(resolveUserDelegation(operator, parts.join('.')), { errCode: 'USER_DELEGATION_INVALID' })
  await recordUserDelegation(operator, active.session, 'listUsers')
  const [log] = (await db.collection('uni-id-log').where({ operation: 'listUsers' }).get()).data
  assert.equal(log.user_id, 'operator')
  assert.equal(log.target_user_id, 'target')
  assert.equal(log.tenant_id, tenant._id)
  await exitUserManagement.call(operator, { userDelegationToken })
  assert.equal((await resolveUserDelegation(operator, userDelegationToken)).scope.uid, 'target')
  const [exitLog] = (await db.collection('uni-id-log').where({ operation: 'exitUserManagement' }).get()).data
  assert.equal(exitLog.delegation_id, active.session._id)
  const renewedOperator = { ...operator, platformTokenExpires: Date.now() + 7 * 86400000 }
  await roles.doc('role-target').update({ permission: [update] })
  assert.deepEqual([...(await resolveUserDelegation(operator, userDelegationToken)).scope.permissions], [read])
  const { renewal, scope: renewedScope } = await resolveUserDelegation(renewedOperator, userDelegationToken)
  assert.equal(renewal.tokenExpired, Math.floor(renewedOperator.platformTokenExpires / 1000) * 1000)
  assert.deepEqual([...renewedScope.permissions], [])
  const renewed = await resolveUserDelegation(renewedOperator, renewal.userDelegationToken)
  assert.equal(renewed.session._id, userDelegationId)
  assert.deepEqual([...renewed.scope.permissions], [])
  assert.equal(renewed.renewal, undefined)
  await roles.doc('role-target').update({ permission: [read, update] })

  await roles.add({ role_id: 'platform-operator', tenant_id: '00000', permission: [tenantRights.enter] })
  await users.add({ _id: 'platform-operator', tenant_id: '00000', account_type: 0, role: ['platform-operator'] })
  const platformOperator = await context('platform-operator')
  assert.ok(!platformOperator.adminScope.permissions.includes(USER_DELEGATION_PERMISSION))
  const nested = { ...platformOperator,
    adminScope: await enterpriseScope(db, platformOperator.adminScope, tenant, 'tenant-session'),
    tenantDelegationExpires: Date.now() + 1800000 }
  assert.ok(nested.adminScope.permissions.includes(USER_DELEGATION_PERMISSION))
  const { createUserAdmin } = require(path.join(root, 'module/admin/user-admin'))
  const options = await createUserAdmin({
    db: scopedDatabase(db, nested.adminScope), uid: 'platform-operator', appId: 'test'
  }).options()
  assert.equal(options.auth.delegate, true)
  const nestedEntry = await enterUserManagement.call(nested, { uid: 'target' })
  const nestedToken = nestedEntry.userDelegationToken
  assert.equal(nestedEntry.tokenExpired, Math.floor(nested.tenantDelegationExpires / 1000) * 1000)
  const nestedScope = await resolveUserDelegation(nested, nestedToken)
  assert.deepEqual([...nestedScope.scope.permissions].sort(), [read, update].sort())
  assert.equal(nestedScope.scope.packageAdministrator, false)
  await assert.rejects(resolveUserDelegation(platformOperator, nestedToken), { errCode: 'USER_DELEGATION_INVALID' })
  const anotherParent = { ...nested, adminScope: { ...nested.adminScope, sessionId: 'another-session' } }
  await assert.rejects(resolveUserDelegation(anotherParent, nestedToken), { errCode: 'USER_DELEGATION_INVALID' })
  const renewedParent = { ...nested, tenantDelegationExpires: Date.now() + 2700000 }
  const nestedRenewal = (await resolveUserDelegation(renewedParent, nestedToken)).renewal
  assert.equal(nestedRenewal.tokenExpired, Math.floor(renewedParent.tenantDelegationExpires / 1000) * 1000)
  const clock = t.mock.method(Date, 'now', () => nestedEntry.tokenExpired)
  await assert.rejects(resolveUserDelegation(nested, nestedToken), { errCode: 'USER_DELEGATION_INVALID' })
  clock.mock.restore()
  const employeeExpiry = (Math.floor(Date.now() / 1000) + 60) * 1000
  await tenantDoc.update({ expires_at: employeeExpiry })
  try {
    const entry = await enterUserManagement.call(operator, { uid: 'target' })
    assert.equal(entry.tokenExpired, employeeExpiry)
    const clock = t.mock.method(Date, 'now', () => employeeExpiry)
    try {
      await assert.rejects(resolveUserDelegation(operator, entry.userDelegationToken),
        { errCode: 'USER_DELEGATION_INVALID' })
    } finally {
      clock.mock.restore()
    }
  } finally {
    await tenantDoc.update({ expires_at: db.command.remove() })
  }
  await db.collection('uni-id-permissions').where({ permission_id: USER_DELEGATION_PERMISSION }).remove()
  assert.deepEqual([...(await resolveUserDelegation(nested, nestedToken)).scope.permissions].sort(), [read, update].sort())
  await assert.rejects(resolveUserDelegation(renewedParent, nestedToken), { errCode: 'USER_DELEGATION_INVALID' })
  const platform = await context('root')
  const parentWithoutPermission = await enterpriseScope(db, platform.adminScope, tenant, 'root-session')
  await assert.rejects(enterUserManagement.call({ ...platform, adminScope: parentWithoutPermission }, { uid: 'target' }),
    { errCode: 'USER_DELEGATION_FORBIDDEN' })
  const withoutPermission = await createUserAdmin({
    db: scopedDatabase(db, parentWithoutPermission), uid: 'root', appId: 'test'
  }).options()
  assert.equal(withoutPermission.auth.delegate, false)
})

test('应用归属登录租户，版本访问受所属应用限制', async () => {
  const db = memoryDatabase()
  const createAppAdmin = require(path.join(root, 'module/admin/app-admin')).createAppAdmin
  const createVersionAdmin = require(path.join(root, 'module/admin/version-admin')).createVersionAdmin
  const appId = 'platform-app'
  await db.collection('ucsdb-app-list').add({ tenant_id: '00000', appid: appId, name: '平台应用' })
  const permissions = ['CREATE_UCSDB_APP_LIST', 'READ_UCSDB_APP_LIST', 'DELETE_UCSDB_APP_LIST',
    'UPDATE_UCSDB_APP_LIST']
  await db.collection('ucsdb-admin-menus').add({ menu_id: 'system_apps', menu_type: 1, feature_scope: 'product', enable: true })
  for (const permission_id of permissions)
    await db.collection('uni-id-permissions').add({ menu_id: 'system_apps', permission_id })
  await db.collection('ucsdb-product-packages')
    .add({ package_code: 'BASE', menu_ids: ['system_apps'] })
  const entry = async (tenantId, tenantNo) => {
    const tenant = { _id: tenantId, tenant_no: tenantNo, type: 'enterprise', enabled: true, product_package_codes: ['BASE'] }
    const actor = { uid: tenantId, name: tenantNo, user: {}, tenantAdmin: true }
    const scope = await enterpriseScope(db, actor, tenant)
    assert.ok(scope.permissions.includes('CREATE_UCSDB_APP_LIST'))
    assert.deepEqual((await enterpriseScope(db, actor, tenant, 'delegated')).menuIds, ['system_apps'])
    return { uid: tenantId, appId, db: scopedDatabase(db, scope) }
  }
  const a = await entry('enterprise-a', '00001')
  const b = await entry('enterprise-b', '00002')
  const aApps = createAppAdmin({ ...a, referenceDb: db })
  const bApps = createAppAdmin({ ...b, referenceDb: db })
  const saved = await aApps.save({ appid: 'enterprise-app', name: '企业应用', app_type: 1, tenant_id: 'enterprise-b' })
  const [app] = (await aApps.list()).data
  assert.equal(app.tenant_id, a.uid)
  assert.equal(app.tenant_no, '00001')
  assert.deepEqual((await bApps.list()).data, [])
  assert.deepEqual((await b.db.appCatalog({}).get()).data.map(row => row.appid), [appId])
  assert.deepEqual((await a.db.appCatalog({}).get()).data.map(row => row.appid), [appId, 'enterprise-app'])
  await assert.rejects(bApps.remove({ _id: saved.id }), { errCode: 'APP_ADMIN_NOT_FOUND' })
  const aVersions = createVersionAdmin({ ...a, versionDb: db })
  const bVersions = createVersionAdmin({ ...b, versionDb: db })
  const limited = createVersionAdmin({ versionDb: db, db: scopedDatabase(db, {
    ...a.db.tenantActor, permissions: ['READ_UCSDB_APP_LIST']
  }) })
  const { auth } = await limited.list({ appid: app.appid })
  assert.ok(auth.read && !auth.update)
  await assert.rejects(limited.publish({ appid: app.appid, published: true }), { errCode: 'ADMIN_ACCESS_FORBIDDEN' })
  const version = { appid: app.appid, version: '1.0.0', platform: ['Android'], type: 'native_app',
    contents: '首次发布', url: 'https://example.com/app.apk' }
  await aVersions.save(version)
  const [stored] = (await db.collection('ucsdb-app-versions').where({ appid: app.appid }).get()).data
  assert.equal(stored.tenant_id, undefined)
  for (const platform of ['Android', 'iOS', 'Harmony']) {
    const { id } = await aVersions.save({
      ...version, platform: [platform], type: 'wgt', min_uni_version: '1.0.0',
      url: 'cloud://test/app-packages/update.wgt', url_source: 'upload'
    })
    await aVersions.publish({ appid: app.appid, _id: id, published: true })
    assert.equal((await db.collection('ucsdb-app-versions').doc(id).get()).data[0].stable_publish, true)
  }
  await assert.rejects(bVersions.list({ appid: app.appid }), { errMsg: '应用不存在或已被删除' })
  await assert.rejects(aApps.remove({ _id: saved.id }), { errMsg: '应用存在版本记录，不能删除' })
})


test('业务回收站限制权限、租户和父记录，素材恢复保留文件与删除痕迹', async t => {
  const db = memoryDatabase()
  const previous = global.uniCloud
  global.uniCloud = { database: () => db }
  t.after(() => { global.uniCloud = previous })
  const recycle = require(path.join(root, 'module/admin/business-recycle'))
  const { createAssetAdmin } = require(path.join(root, 'module/admin/asset-admin'))
  function context(tenantId, permissions) {
    const adminScope = { uid: 'manager', name: '管理员', tenantId, permissions }
    return { adminScope, adminDb: scopedDatabase(db, adminScope) }
  }
  const rights = ['READ_UCSDB_ASSETS', 'CREATE_UCSDB_ASSETS', 'DELETE_UCSDB_ASSETS', 'UPDATE_UCSDB_ASSETS']
  const owner = context('one', rights)
  const updateOnly = context('one', ['UPDATE_UCSDB_ASSETS'])
  const groups = createAssetAdmin({ db: updateOnly.adminDb })
  await assert.rejects(groups.saveGroup({ name: '测试', group_code: 'TEST' }), { errCode: 'ADMIN_ACCESS_FORBIDDEN' })
  await assert.rejects(groups.deleteGroup({ _id: 'group' }), { errCode: 'ADMIN_ACCESS_FORBIDDEN' })
  await assert.rejects(recycle.listDeletedRecords.call(updateOnly, { kind: 'group' }))
  const foreign = context('two', rights)
  const admin = createAssetAdmin({ db: owner.adminDb, uid: 'manager', appId: 'test' })
  await db.collection('ucsdb-asset-groups').add({ _id: 'group', tenant_id: 'one', group_code: 'PHOTO', name: '照片' })
  await assert.rejects(admin.saveGroup({ name: '缺少编号' }), { errMsg: '请输入分组编码' })
  await assert.rejects(admin.saveGroup({ name: '非法编号', group_code: 'a b' }), { errMsg: /分组编码/ })
  await admin.saveGroup({ _id: 'group', name: '照片', group_code: 'photo' })
  await assert.rejects(admin.saveGroup({ _id: 'group', name: '照片', group_code: 'OTHER' }), { errMsg: /不可修改/ })
  await assert.rejects(admin.saveGroup({ name: '封面', group_code: 'PHOTO' }), { errCode: 'GROUP_CODE_EXISTS' })
  await createAssetAdmin({ db: foreign.adminDb }).saveGroup({ name: '照片', group_code: 'PHOTO' })
  const files = db.collection('ucsdb-assets')
  await files.add({ _id: 'file', name: '封面', state: 'ready', group_id: 'group', tenant_id: 'one', file_id: 'https://example.org/file' })
  await assert.rejects(admin.deleteGroup({ _id: 'group' }), { errMsg: /分组内还有素材/ })
  await files.add({ _id: 'other-file', state: 'ready', tenant_id: 'two' })
  await files.add({ _id: 'pending-file', state: 'uploading', tenant_id: 'one' })
  await assert.rejects(admin.remove({ _id: 'other-file' }))
  await admin.remove({ _id: 'file' })
  assert.equal((await owner.adminDb.collection('ucsdb-assets').doc('file').get()).data.length, 0)
  const params = { kind: 'asset', _id: 'file' }
  await assert.rejects(recycle.listDeletedRecords.call(context('one', []), params))
  await assert.rejects(recycle.listDeletedRecords.call(owner, { kind: '__proto__' }))
  assert.equal((await recycle.listDeletedRecords.call(foreign, params)).pagination.count, 0)
  await assert.rejects(recycle.restoreRecord.call(foreign, params))
  const list = await recycle.listDeletedRecords.call(owner, params)
  assert.equal(list.data[0].delete_name, '管理员')
  assert.equal(list.data[0].file_id, undefined)
  assert.equal(list.data[0].group_name, '照片')
  assert.equal(list.data[0].group_code, 'PHOTO')
  assert.equal(list.data[0].group_state, 'active')
  await admin.deleteGroup({ _id: 'group' })
  await assert.rejects(admin.saveGroup({ name: '封面', group_code: 'PHOTO' }), { errCode: 'GROUP_CODE_RECYCLED' })
  const archived = await recycle.listDeletedRecords.call(owner, params)
  assert.equal(archived.data[0].group_name, '照片')
  assert.equal(archived.data[0].group_code, 'PHOTO')
  assert.equal(archived.data[0].group_state, 'deleted')
  await assert.rejects(recycle.restoreRecord.call(owner, params))
  await recycle.restoreRecord.call(owner, { kind: 'group', _id: 'group' })
  await recycle.restoreRecord.call(owner, params)
  await assert.rejects(recycle.restoreRecord.call(owner, params))
  const row = (await files.doc('file').get()).data[0]
  await files.add({ _id: 'batch-file', state: 'ready', tenant_id: 'one' })
  const batch = await admin.removeBatch({ ids: ['batch-file', 'other-file', 'pending-file', 'batch-file'] })
  assert.deepEqual(batch.deleted, ['batch-file'])
  assert.deepEqual(batch.failed.map(item => item.id).sort(), ['other-file', 'pending-file'])
  for (const id of ['other-file', 'pending-file', 'batch-file']) {
    assert.equal((await files.doc(id).get()).data[0].is_deleted, id === 'batch-file')
  }
  assert.equal(row.file_id, 'https://example.org/file')
  assert.equal(row.is_deleted, false)
  assert.equal(row.delete_date, list.data[0].delete_date)
})

test('部门、角色、应用及版本、字典、菜单权限和产品包均可删除和恢复', async t => {
  const db = memoryDatabase()
  const previous = global.uniCloud
  global.uniCloud = { database: () => db }
  t.after(() => { global.uniCloud = previous })
  const adminScope = { uid: 'root', tenantId: '00000', isAdmin: true, name: '管理员', permissions: [] }
  const context = { adminScope, middleware: { async auth() {} }, adminDb: scopedDatabase(db, adminScope), authInfo: { uid: 'root' },
    getUniversalClientInfo: () => ({ appId: 'admin' }) }
  const api = { ...methods }
  for (const file of ['department-methods', 'access-methods', 'menu-methods', 'dictionary-methods',
    'business-recycle', 'app-methods', 'version-methods']) {
    Object.assign(api, require(path.join(root, 'module/admin', file)))
  }
  const run = (name, params) => api[name].call(context, params)
  const rows = [
    ['department', 'ucsdb-department', 'deleteDepartment', { department_code: 'D', name: '研发' }],
    ['role', 'uni-id-roles', 'deleteRole', { role_id: 'dev', role_name: '研发人员' }],
    ['version', 'ucsdb-app-versions', 'deleteAppVersion', { appid: 'client', version: '1.0.0' }, 'client'],
    ['app', 'ucsdb-app-list', 'deleteApp', { appid: 'client', name: '客户端' }],
    ['item', 'ucsdb-dict-items', 'deleteDictionaryItem', { dict_id: 'dictionary', label: '蓝色', value: 'blue' }, 'dictionary'],
    ['dictionary', 'ucsdb-dict-types', 'deleteDictionaryType', { dict_code: 'COLOR', name: '颜色' }],
    ['permission', 'uni-id-permissions', 'deletePermission', { permission_id: 'VIEW', menu_id: 'page' }, 'page'],
    ['product', 'ucsdb-product-packages', 'deleteProductPackage', { package_code: 'TEST', name: '产品包', menu_ids: ['page'] }],
    ['menu', 'ucsdb-admin-menus', 'deleteMenu', { menu_type: 1, menu_id: 'page', feature_scope: 'product' }]
  ]
  for (const [kind, table, , fields] of rows)
    await db.collection(table).add({ _id: kind, tenant_id: '00000', ...fields })
  await assert.rejects(run('deleteApp', { _id: 'app' }))
  await assert.rejects(run('deleteDictionaryType', { _id: 'dictionary' }))
  await db.collection('uni-id-roles').add({ _id: 'external', tenant_id: 'other', permission: ['VIEW'] })
  await assert.rejects(run('deletePermission', { _id: 'permission' }))
  await db.collection('uni-id-roles').doc('external').update({ is_deleted: true })
  for (const [kind, table, method, fields, parent] of rows) {
    if (kind === 'product') await assert.rejects(run('deleteMenu', { _id: 'menu' }))
    await run(method, { _id: kind, appid: fields.appid })
    const row = (await db.collection(table).doc(kind).get()).data[0]
    assert.equal(row.is_deleted, true, kind)
    assert.equal(row.delete_id, 'root', kind)
    const list = await run('listDeletedRecords', { kind, parent })
    assert.deepEqual(list.data.map(item => item._id), [kind])
    const expectedCode = fields.department_code ?? fields.dict_code ?? fields.package_code
    if (expectedCode) assert.equal(list.data[0].code, expectedCode)
  }
  await assert.rejects(run('restoreRecord', { kind: 'product', _id: 'product' }))
  for (const [kind, table, , , parent] of rows.reverse()) {
    await run('restoreRecord', { kind, parent, _id: kind })
    const row = (await db.collection(table).doc(kind).get()).data[0]
    assert.equal(row.is_deleted, false)
    assert.equal(row.update_id, 'root')
    assert.ok(row.delete_date)
  }
})

test('角色、应用和字典服务端分页按租户搜索、排除回收站并校正末页', async () => {
  const db = memoryDatabase()
  await db.collection('uni-id-users').add({ _id: 'root', tenant_id: '00000', account_type: 0, role: ['admin'] })
  const ctx = { db: scopedDatabase(db, await resolveTenantScope(db, 'root', 'test')), appId: 'test' }
  const roles = require(path.join(root, 'module/admin/access-admin')).createAccessAdmin(ctx)
  const apps = require(path.join(root, 'module/admin/app-admin')).createAppAdmin(ctx)
  const dict = require(path.join(root, 'module/admin/dictionary-admin')).createDictionaryAdmin(ctx)
  for (const [table, code, name, list] of [
    ['uni-id-roles', 'role_id', 'role_name', roles.listRoles],
    ['ucsdb-app-list', 'appid', 'name', apps.list],
    ['ucsdb-dict-types', 'dict_code', 'name', dict.types]
  ]) {
    const records = db.collection(table)
    for (let i = 0; i < (table === 'ucsdb-dict-types' ? 22 : 23); i++) {
      await records.add({ tenant_id: i === 22 ? 'other' : '00000', is_deleted: i === 21,
        [code]: 'KEY' + String(i).padStart(2, '0'), [name]: '名称[' + i + ']' })
    }
    const last = await list({ keyword: 'key', page: 2 })
    assert.equal(last.total, 21)
    assert.equal(last.data.length, 1)
    assert.equal((await list({ keyword: '[1]' })).total, 1)
    await records.doc(last.data[0]._id).update({ is_deleted: true })
    const corrected = await list({ page: 2 })
    assert.equal(corrected.page, 1)
    assert.equal(corrected.data.length, 20)
    await assert.rejects(list({ pageSize: 101 }))
  }
})

test('角色选项分页保留平台内置角色、排除其他租户并按当前用户页回显', async () => {
  const db = memoryDatabase()
  await db.collection('uni-id-users').add({ _id: 'root', tenant_id: '00000', account_type: 0, role: ['admin', 'editor'] })
  const scope = await resolveTenantScope(db, 'root', 'test')
  const admin = require(path.join(root, 'module/admin/user-admin')).createUserAdmin({
    db: scopedDatabase(db, scope), uid: 'root', appId: 'test'
  })
  const table = db.collection('uni-id-roles')
  for (const role_id of ['admin', 'editor', 'viewer', 'deleted', 'foreign']) {
    await table.add({ tenant_id: role_id === 'foreign' ? 'other' : '00000', role_id, role_name: '[' + role_id + ']', is_deleted: role_id === 'deleted' })
  }
  const first = await admin.roleOptions({ size: 2 })
  const last = await admin.roleOptions({ size: 2, current: 2 })
  assert.equal(first.pagination.count, 3)
  assert.equal(last.data.length, 1)
  assert.deepEqual([...first.data, ...last.data].map(row => row.role_id), ['admin', 'editor', 'viewer'])
  assert.equal((await admin.roleOptions({ size: 1 })).data[0].role_name, '系统管理员')
  assert.equal((await admin.roleOptions({ keyword: '[EDIT' })).pagination.count, 1)
  assert.deepEqual((await admin.list()).roles.map(row => row.role_id).sort(), ['admin', 'editor'])
  await assert.rejects(admin.roleOptions({ size: 101 }))
})

test('用户代管同时保护两个账号，初始管理员应用授权只读', async () => {
  const db = memoryDatabase()
  const actor = { uid: 'target', loginUid: 'operator', tenantId: '00000', userDelegationId: 'session',
    isAdmin: true, user: { tenant_id: '00000', account_type: 0 } }
  const admin = require(path.join(root, 'module/admin/user-admin')).createUserAdmin({
    db: scopedDatabase(db, actor), uid: actor.uid, appId: 'test'
  })
  for (const uid of [actor.uid, actor.loginUid]) {
    const user = { ...actor.user, _id: uid }
    await assert.rejects(admin.removeAccount({ uid }), { errMsg: /当前登录/ })
    await assert.rejects(admin.validateChange({ uid, password: 'NewPassword123' }, user), { errMsg: /自己的密码/ })
    await assert.rejects(admin.validateChange({ uid, status: 1 }, user, undefined, { statusAction: true }), { errMsg: /当前登录/ })
  }
  const { updateRootAware } = require(path.join(root, 'module/admin/root-admin'))
  await db.collection('uni-id-users').add({ _id: 'initial', is_root: true, dcloud_appid: ['test'] })
  await assert.rejects(updateRootAware({ db, uid: 'initial', data: { dcloud_appid: ['test', 'other'] } }), { errCode: 'USER_ADMIN_FORBIDDEN' })
})

test('回收站保留历史授权，企业角色仅检查生效范围，产品包仍校验所有页面', async t => {
  const db = memoryDatabase()
  const previous = global.uniCloud
  global.uniCloud = { database: () => db }
  t.after(() => { global.uniCloud = previous })
  const recycle = require(path.join(root, 'module/admin/business-recycle'))
  const restore = (actor, kind, _id) => recycle.restoreRecord.call({
    adminScope: actor, adminDb: scopedDatabase(db, actor)
  }, { kind, _id })
  const menus = db.collection('ucsdb-admin-menus')
  const packages = db.collection('ucsdb-product-packages')
  const roles = db.collection('uni-id-roles')
  const permissions = db.collection('uni-id-permissions')
  const ids = ['active', 'outside', 'builtin', 'platform', 'paused']
  for (const menu_id of ids) {
    const feature_scope = ['builtin', 'platform'].includes(menu_id) ? menu_id : 'product'
    await menus.add({ _id: menu_id, menu_id, menu_type: 1, feature_scope, enable: menu_id !== 'paused' })
    await permissions.add({ menu_id, permission_id: 'READ_' + menu_id })
  }
  await db.collection('ucsdb-tenants').add({ _id: 'org', type: 'enterprise', enabled: true, product_package_codes: ['TEAM'] })
  await packages.add({ package_code: 'TEAM', menu_ids: ids.filter(id => id !== 'outside') })
  const deleted = { is_deleted: true, delete_date: 1, menu_ids: ids }
  await packages.add({ ...deleted, _id: 'pkg', package_code: 'OLD' })
  const platform = { tenantId: '00000', uid: 'root', isAdmin: true }
  await menus.doc('builtin').update({ menu_type: 0 })
  await assert.rejects(restore(platform, 'product', 'pkg'), { errMsg: /关联菜单/ })
  await menus.doc('builtin').update({ menu_type: 1 })
  await restore(platform, 'product', 'pkg')
  assert.deepEqual((await packages.doc('pkg').get()).data[0].menu_ids, ids)

  const actor = { tenantId: 'org', uid: 'staff', menuIds: [], permissions: ['DELETE_UNI_ID_ROLES'] }
  const run = () => restore(actor, 'role', 'role')
  await roles.add({ ...deleted, _id: 'role', tenant_id: 'org', role_id: 'staff', permission: ['WRITE_outside'] })
  await assert.rejects(run(), { errMsg: /关联记录/ })
  await permissions.add({ _id: 'write', menu_id: 'another', permission_id: 'WRITE_outside' })
  await assert.rejects(run(), { errMsg: /归属/ })
  await permissions.doc('write').update({ menu_id: 'outside' })
  await assert.rejects(run(), { errMsg: /超出当前权限/ })
  actor.menuIds.push('active')
  await assert.rejects(run(), { errMsg: /查询权限/ })
  const permission = ['WRITE_outside', 'READ_active']
  await roles.doc('role').update({ permission })
  await assert.rejects(run(), { errMsg: /超出当前权限/ })
  actor.permissions.push('READ_active')
  await run()
  const restored = (await roles.doc('role').get()).data[0]
  assert.equal(restored.is_deleted, false)
  assert.deepEqual(restored.menu_ids, ids)
  assert.deepEqual(restored.permission, permission)

  await roles.add({ ...deleted, _id: 'platform-role', tenant_id: platform.tenantId, role_id: 'operator',
    menu_ids: ['platform', 'builtin'], permission: ['READ_platform', 'READ_builtin'] })
  const operator = { tenantId: platform.tenantId, uid: 'operator', menuIds: ['platform'], permissions: ['DELETE_UNI_ID_ROLES'] }
  await assert.rejects(restore(operator, 'role', 'platform-role'), { errMsg: /超出当前权限/ })
  operator.permissions.push('READ_platform')
  await restore(operator, 'role', 'platform-role')
})

test('角色恢复必须保留查询权限，代管菜单隐藏应用管理', async t => {
  const db = memoryDatabase()
  const previous = global.uniCloud
  global.uniCloud = { database: () => db }
  t.after(() => { global.uniCloud = previous })
  const actor = { tenantId: '00000', uid: 'operator', isAdmin: true }
  const ctx = { adminScope: actor, adminDb: scopedDatabase(db, actor) }
  const menu = { menu_id: 'system_apps', menu_type: 1, feature_scope: 'product', client_type: ['pc'], url: '/apps', enable: true }
  const { visibleTree } = require(path.join(root, 'module/admin/menu-admin'))
  assert.equal(visibleTree([menu], actor).length, 1)
  for (const scope of [{ sessionId: 'tenant' }, { userDelegationId: 'user' }])
    assert.equal(visibleTree([menu], { ...actor, ...scope }).length, 0)
  await db.collection('ucsdb-admin-menus').add(menu)
  await db.collection('uni-id-permissions').add({ menu_id: menu.menu_id, permission_id: 'READ_UCSDB_APP_LIST' })
  const roles = db.collection('uni-id-roles')
  await roles.add({ _id: 'deleted', tenant_id: actor.tenantId, role_id: 'test', menu_ids: [menu.menu_id], permission: [], is_deleted: true, delete_date: 1 })
  const recycle = require(path.join(root, 'module/admin/business-recycle'))
  const restore = () => recycle.restoreRecord.call(ctx, { kind: 'role', _id: 'deleted' })
  await assert.rejects(restore(), { errMsg: /查询权限/ })
  await roles.doc('deleted').update({ permission: ['READ_UCSDB_APP_LIST'] })
  await restore()
})

test('初始管理员能解析登录身份，但人员管理不返回本人、详情、日志或回收记录', async () => {
  const db = memoryDatabase()
  const users = db.collection('uni-id-users')
  const base = { tenant_id: '00000', account_type: 0, status: 0, role: ['admin'] }
  await users.add({ ...base, _id: 'root', username: 'hidden-root', is_root: true })
  await users.add({ ...base, _id: 'admin', username: 'normal', is_root: false })
  await users.add({ ...base, _id: 'staff', username: 'staff', role: [] })
  await users.add({ ...base, _id: 'trash-root', is_root: true, is_deleted: true })
  await users.add({ ...base, _id: 'trash-admin', is_deleted: true })
  const scope = await resolveTenantScope(db, 'root', 'test')
  assert.equal(scope.isAdmin, true)
  const admin = require(path.join(root, 'module/admin/user-admin')).createUserAdmin({
    db: scopedDatabase(db, scope), uid: 'root', appId: 'test'
  })
  const first = await admin.list({ size: 1 })
  assert.equal(first.pagination.count, 2)
  const last = await admin.list({ current: 3, size: 1 })
  assert.equal(last.pagination.current, 2)
  const rows = [...first.data, ...last.data]
  assert.deepEqual(rows.map(row => row._id).sort(), ['admin', 'staff'])
  assert.ok(rows.every(row => !Object.hasOwn(row, 'is_root')))
  assert.equal((await admin.list({ keyword: 'hidden-root' })).pagination.count, 0)
  assert.equal((await admin.detail({ uid: 'admin', view: 'profile' })).data.username, 'normal')
  for (const view of ['profile', 'logs', undefined]) {
    await assert.rejects(admin.detail({ uid: 'root', view }), { errCode: 'USER_ADMIN_NOT_FOUND' })
  }
  const trash = await admin.list({}, true)
  assert.equal(trash.pagination.count, 1)
  assert.equal(trash.data[0]._id, 'trash-admin')
  await assert.rejects(admin.restoreAccount({ uid: 'trash-root' }), { errCode: 'USER_ADMIN_FORBIDDEN' })
})

test('角色成员按当前页聚合去重，名单与人数共用角色查询权限及租户范围', async () => {
  const source = memoryDatabase()
  const { createAccessAdmin } = require(path.join(root, 'module/admin/access-admin'))
  const api = permissions => createAccessAdmin({ db: scopedDatabase(source, { tenantId: 'a', uid: 'staff', permissions }) })
  const roles = source.collection('uni-id-roles')
  for (const role_id of ['dev', 'lead', 'empty', 'admin', 'deleted'])
    await roles.add({ tenant_id: 'a', role_id, role_name: '本地-' + role_id, is_deleted: role_id === 'deleted' })
  for (const role_id of ['dev', 'other']) await roles.add({ tenant_id: 'b', role_id, role_name: '外部' })
  await source.collection('ucsdb-department').add({ _id: 'dept', tenant_id: 'a', name: '开发部', department_code: 'KF' })
  for (const user of [
    { username: 'alice', nickname: '小李', mobile: '13812345678', department_id: 'dept', role: ['dev', 'lead', 'dev'] },
    { username: 'bob', status: 1 }, { role: ['admin'] }, { role: ['admin', 'dev'], is_root: true },
    { is_deleted: true }, { account_type: 1 }, { status: 2 }, { tenant_id: 'b' }
  ]) await source.collection('uni-id-users').add({ tenant_id: 'a', account_type: 0, status: 0, role: ['dev'], password: 'private', ...user })
  const reader = api(['READ_UNI_ID_ROLES'])
  const page = await reader.listRoles()
  assert.deepEqual(Object.fromEntries(page.data.map(row => [row.role_id, row.member_count])), { dev: 2, lead: 1, empty: 0, admin: 1 })
  for (const { role_id, member_count } of page.data)
    assert.equal((await reader.listRoleMembers({ role_id })).total, member_count)
  const members = params => reader.listRoleMembers({ role_id: 'dev', ...params })
  const last = await members({ page: 2, pageSize: 1 })
  assert.equal(last.total, 2)
  assert.equal(last.data.length, 1)
  assert.equal(last.data[0].username, 'bob')
  for (const keyword of ['alice', '小李', '12345678']) {
    const result = await members({ keyword })
    assert.equal(result.total, 1)
    const [user] = result.data
    assert.deepEqual(user.role_names, ['本地-dev', '本地-lead'])
    assert.equal(user.department_code, 'KF')
    assert.equal(user.mobile, '138****5678')
    assert.equal(user.password, undefined)
  }
  for (const role_id of ['other', 'deleted']) await assert.rejects(members({ role_id }), { errMsg: /角色不存在/ })
  const denied = api(['READ_UCSDB_DEPARTMENT', 'READ_UNI_ID_USERS'])
  await assert.rejects(denied.listRoleMembers({ role_id: 'dev' }), { errCode: 'ADMIN_ACCESS_FORBIDDEN' })
})

test('角色和部门成员弹窗及角色标签在编译时绑定到实际组件文件', () => {
  const compiler = require('vue/compiler-sfc')
  for (const [file, name] of [
    ['pages/system/role/role.vue', 'AdminMemberDialog'],
    ['pages/system/department/department.vue', 'AdminMemberDialog'],
    ['components/ucs-admin-member-dialog/ucs-admin-member-dialog.vue', 'MemberCell'],
    ['components/ucs-admin-user-picker/ucs-admin-user-picker.vue', 'MemberCell'],
    ['components/ucs-admin-member-dialog/ucs-admin-member-dialog.vue', 'AdminUserPicker'],
    ['components/ucs-admin-member-dialog/member-cell.vue', 'AdminRoleTags'],
    ['pages/system/user/user-manager.vue', 'AdminRoleTags']
  ]) {
    const filename = path.resolve(root, '../../..', file)
    const { descriptor } = compiler.parse(fs.readFileSync(filename, 'utf8'), { filename })
    const script = compiler.compileScript(descriptor, { id: 'member', inlineTemplate: true })
    assert.ok(script.imports[name], file)
    assert.ok(fs.existsSync(path.resolve(path.dirname(filename), script.imports[name].source)), file)
    assert.ok(script.content.includes('(' + name + ',') || script.content.includes('(' + name + ')'), file)
  }
})

test('角色标签组件自行引入 ElTag，编译后无需运行时解析 el-tag', () => {
  const compiler = require('vue/compiler-sfc')
  const filename = path.resolve(root, '../../../components/ucs-admin-role-tags/ucs-admin-role-tags.vue')
  const { descriptor } = compiler.parse(fs.readFileSync(filename, 'utf8'), { filename })
  const script = compiler.compileScript(descriptor, { id: 'role-tags', inlineTemplate: true })
  assert.equal(script.imports.ElTag.source, 'element-plus')
  assert.match(script.content, /_createBlock\((?:_unref\(ElTag\)|ElTag),/)
  assert.doesNotMatch(script.content, /resolveComponent\(["']el-tag["']/)
})

test('部门和角色成员添加复用新增、移除复用删除，隔离租户和初始管理员', async () => {
 const source = memoryDatabase()
 const { createMemberAdmin, methods: memberMethods } = require(path.join(root, 'module/admin/member-management'))
 const permissionConfig = require(path.join(root, 'config/permission'))
 const adminSource = fs.readFileSync(path.join(root, 'module/admin/index.js'), 'utf8')
 assert.ok(adminSource.includes("...require('./member-management').methods"))
 for (const method of Object.keys(memberMethods)) assert.equal(permissionConfig[method].auth, true)
 const make = (type, permissions) => createMemberAdmin({ db: scopedDatabase(source, { tenantId: 'a', uid: 'staff', permissions }) }, type)
 await source.collection('ucsdb-department').add({ _id: 'dept', tenant_id: 'a', enabled: true })
 await source.collection('ucsdb-department').add({ _id: 'child', tenant_id: 'a', parent_id: 'dept', enabled: true })
 await source.collection('uni-id-roles').add({ role_id: 'admin', tenant_id: 'a' })
 for (const [_id, extra] of [['staff', {}], ['initial', { is_root: true }], ['foreign', { tenant_id: 'b' }], ['child-user', { department_id: 'child' }]]) {
  await source.collection('uni-id-users').add({ _id, tenant_id: 'a', account_type: 0, status: 0, role: ['other'], ...extra })
 }
 for (const [type, suffix, target] of [
  ['department', 'UCSDB_DEPARTMENT', { department_id: 'dept' }],
  ['role', 'UNI_ID_ROLES', { role_id: 'admin' }]
 ]) {
  const reader = make(type, ['READ_' + suffix]), creator = make(type, ['CREATE_' + suffix]), remover = make(type, ['DELETE_' + suffix])
  await assert.rejects(reader.candidates(target), { errCode: 'ADMIN_ACCESS_FORBIDDEN' })
  await assert.rejects(reader.change({ ...target, members: [{ uid: 'staff', department_id: '' }] }, true), { errCode: 'ADMIN_ACCESS_FORBIDDEN' })
  const candidates = await creator.candidates(target)
  assert.ok(candidates.data.some(row => row._id === 'staff'))
  assert.ok(!candidates.data.some(row => ['initial','foreign'].includes(row._id)))
  for (const uid of ['initial', 'foreign']) await assert.rejects(creator.change({ ...target, members: [{ uid, department_id: '' }] }, true))
  await creator.change({ ...target, members: [{ uid: 'staff', department_id: '' }] }, true)
  assert.ok(!(await creator.candidates(target)).data.some(row => row._id === 'staff'))
  await assert.rejects(creator.change({ ...target, uid: 'staff', expected_department_id: 'dept' }, false), { errCode: 'ADMIN_ACCESS_FORBIDDEN' })
  await remover.change({ ...target, uid: 'staff', expected_department_id: 'dept' }, false)
  const user = (await source.collection('uni-id-users').doc('staff').get()).data[0]
  assert.deepEqual(user.role, ['other'])
  assert.deepEqual(user.token, [])
  await assert.rejects(remover.change({ ...target, uid: 'staff', expected_department_id: 'dept' }, false))
 }
 const remover = make('department', ['DELETE_UCSDB_DEPARTMENT'])
 await remover.change({ department_id: 'dept', uid: 'child-user', expected_department_id: 'child' }, false)
 await source.collection('uni-id-users').doc('staff').update({ department_id: 'dept' })
 await source.collection('ucsdb-department').doc('dept').update({ manager_uid: 'staff' })
 await assert.rejects(remover.change({ department_id: 'dept', uid: 'staff', expected_department_id: 'dept' }, false), { errMsg: /负责人/ })
 const creator = make('role', ['CREATE_UNI_ID_ROLES'])
 await assert.rejects(creator.change({ role_id: 'admin', members: [{ uid: 'staff' }, { uid: 'initial' }] }, true))
 assert.deepEqual((await source.collection('uni-id-users').doc('staff').get()).data[0].role, ['other'])
})

test('部门和角色允许一次添加超过100人，保留参数验证和事务回滚', async () => {
 const db = memoryDatabase()
 const { createMemberAdmin } = require(path.join(root, 'module/admin/member-management'))
 await db.collection('ucsdb-department').add({ _id: 'dept', tenant_id: 'a', enabled: true })
 await db.collection('uni-id-roles').add({ role_id: 'team', tenant_id: 'a' })
 const members = Array.from({ length: 101 }, (_, i) => ({ uid: 'user-' + i, department_id: '' }))
 for (const { uid } of members) await db.collection('uni-id-users').add({
  _id: uid, tenant_id: 'a', account_type: 0, status: 0, role: ['other']
 })
 for (const [type, suffix, target] of [
  ['department', 'UCSDB_DEPARTMENT', { department_id: 'dept' }],
  ['role', 'UNI_ID_ROLES', { role_id: 'team' }]
 ]) {
  const api = createMemberAdmin({ db: scopedDatabase(db, { tenantId: 'a', uid: 'operator', permissions: ['CREATE_' + suffix] }) }, type)
  for (const invalid of [[], null, [members[0], members[0]], [{ uid: '' }]])
   await assert.rejects(api.change({ ...target, members: invalid }, true))
  await assert.rejects(api.change({ ...target, members: [...members, { uid: 'missing', department_id: '' }] }, true))
  assert.deepEqual((await db.collection('uni-id-users').doc('user-0').get()).data[0].role, ['other'])
  if (type === 'department') assert.equal((await db.collection('uni-id-users').doc('user-0').get()).data[0].department_id, undefined)
  await api.change({ ...target, members }, true)
  const users = await Promise.all(members.map(async ({ uid }) => (await db.collection('uni-id-users').doc(uid).get()).data[0]))
  assert.equal(users.length, 101)
  for (const user of users) {
   if (type === 'department') assert.equal(user.department_id, 'dept')
   else assert.deepEqual(user.role, ['other', 'team'])
  }
 }
})

test('公共弹窗正文使用单个滚动容器，表格直通，底部插槽固定在外层', async () => {
 const Vue = require('vue')
 const { renderToString } = require('@vue/server-renderer')
 const filename = path.resolve(root, '../../../components/ucs-admin-dialog/ucs-admin-dialog.vue')
 const compiler = require('vue/compiler-sfc')
 const { descriptor } = compiler.parse(fs.readFileSync(filename, 'utf8'), { filename })
 const script = compiler.compileScript(descriptor, { id: 'dialog', inlineTemplate: true })
 const source = script.content
  .replace(/import \{([^}]+)\} from ['"]vue['"];?/g, (_, names) => 'const {' + names.replace(/ as /g, ': ') + '} = Vue;')
  .replace(/^import .*$/gm, '')
  .replace('export default', 'const component =')
 const ElDialog = { inheritAttrs: false, setup(_, { attrs, slots }) {
  return () => Vue.h('section', { class: attrs.class }, [slots.default?.(), Vue.h('footer', slots.footer?.())])
 } }
 const ElScrollbar = { setup(_, { slots }) { return () => Vue.h('article', { 'data-scroll': 'true' }, slots.default?.()) } }
 const component = vm.runInNewContext(source + '\ncomponent', { Vue, ElDialog, ElScrollbar })
 async function render(attrs) {
  return renderToString(Vue.createSSRApp({ render: () => Vue.h(component, attrs, {
   default: () => Vue.h('span', '正文'), footer: () => Vue.h('button', '保存')
  }) }))
 }
 const form = await render({ class: 'admin-form-dialog', modelValue: true })
 assert.equal((form.match(/data-scroll/g) || []).length, 1)
 assert.ok(form.indexOf('</article>') < form.indexOf('<footer>'))
 const table = await render({ class: 'admin-form-dialog admin-table-dialog', modelValue: true })
 assert.match(table, /class="admin-form-dialog admin-table-dialog admin-scroll-dialog"/)
 assert.equal(table.includes('data-scroll'), false)
 assert.ok(table.includes('正文'))
})

test('菜单编辑权限查询只返回当前菜单，保留菜单查询权限校验', async () => {
 const source = memoryDatabase()
 const { createMenuAdmin } = require(path.join(root, 'module/admin/menu-admin'))
 for (const menu_id of ['a', 'b']) await source.collection('uni-id-permissions').add({ menu_id, permission_id: 'READ_' + menu_id })
 const api = permissions => createMenuAdmin({ db: scopedDatabase(source, { tenantId: '00000', uid: 'operator', permissions }) })
 const result = await api(['READ_UCSDB_ADMIN_MENUS']).list({ includeMenus: false, permission_menu_id: 'a' })
 assert.deepEqual(result.data, [])
 assert.deepEqual(result.permissions.map(p => p.permission_id), ['READ_a'])
 await assert.rejects(api([]).list({ includeMenus: false, permission_menu_id: 'a' }))
 await assert.rejects(api(['READ_UCSDB_ADMIN_MENUS']).list({ permission_menu_id: '' }))
})

test('菜单新增直接默认0且不查询，编辑仅请求当前菜单权限', async () => {
 const source = fs.readFileSync(path.resolve(root, '../../../pages/platform/menu/menu.vue'), 'utf8')
 assert.match(source, /form.feature_scope === 'builtin'.*所有后台用户/)
 assert.doesNotMatch(source, /确认开放权限|启用后，所有后台用户|originalScope/)
 const code = source.slice(source.indexOf('async function openEditor('), source.indexOf('function changeType('))
 const calls = []
 const ctx = {
  editorSession: 0, emptyForm: () => ({ sort: 0, menu_type: 0, app_icon: '' }),
  MENU_TYPE: { DIRECTORY: 0, PAGE: 1 }, MENU_TYPE_OPTIONS: [{ value: 0 }, { value: 1 }], menuClients: () => ['pc'],
  form: {}, auth: {}, permissions: { value: [{ menu_id: 'other', permission_id: 'READ_other' }] },
  nextTick: async () => {}, formRef: { value: null }, check: value => value,
  api: { listMenus: async params => { calls.push(params); return { permissions: [{ menu_id: 'target', permission_id: 'READ_target' }], auth: {} } } },
  showOperationError(e) { throw e }, message: e => e
 }
 for (const name of ['editing', 'originalUrl', 'editorReady', 'editorLoading', 'editorVisible']) ctx[name] = { value: '' }
 const open = vm.runInNewContext(code + '\nopenEditor', ctx)
 await open(undefined, 'parent')
 assert.equal(ctx.form.sort, 0)
 assert.equal(ctx.form.parent_id, 'parent')
 assert.equal(calls.length, 0)
 await open({ _id: 'id', menu_id: 'target', menu_type: 1, sort: 8 })
 assert.deepEqual(JSON.parse(JSON.stringify(calls)), [{ includeMenus: false, permission_menu_id: 'target' }])
 assert.equal(ctx.form.sort, 8)
 assert.equal(ctx.permissions.value.length, 2)
})

test('系统用户应用选项只在部分应用模式加载，并复用已加载选项', async () => {
 const source = fs.readFileSync(path.resolve(root, '../../../pages/system/user/user-manager.vue'), 'utf8')
 const loader = source.slice(source.indexOf('async function loadOptions('), source.indexOf('async function recycleRequest('))
 const start = source.indexOf('watch(() => [editorVisible.value, appAccessMode.value]')
 const watcher = source.slice(start, source.indexOf('const selectableApps =', start))
 const requests = []
 let callback
 const ctx = {
  options: { value: {} }, disposed: false, appsLoading: { value: false }, appsError: { value: '' },
  props: { customer: false }, editorVisible: { value: false }, appAccessMode: { value: 'all' },
  message: e => e.message, watch: (_, fn) => { callback = fn },
  call: async (method, params) => { requests.push({ method, params }); return { apps: [{ appid: 'app' }] } }
 }
 vm.runInNewContext(loader + '\n' + watcher, ctx)
 await callback([false, 'partial'])
 await callback([true, 'all'])
 assert.equal(requests.length, 0)
 await callback([true, 'partial'])
 assert.equal(requests.length, 1)
 assert.deepEqual(JSON.parse(JSON.stringify(requests[0])), { method: 'getUserOptions', params: { apps: true, departments: false } })
 await callback([true, 'partial'])
 assert.equal(requests.length, 1)
 ctx.options.value = {}
 ctx.call = async () => { throw new Error('加载失败') }
 await callback([true, 'partial'])
 assert.equal(ctx.appsError.value, '加载失败')
 assert.equal(ctx.appsLoading.value, false)
})

test('布局和选择弹窗只在未提供自定义页脚插槽时显示默认分页', async () => {
 const Vue = require('vue'), { renderToString } = require('@vue/server-renderer')
 const dom = require('@vue/compiler-dom')
 for (const [name, slots] of [['layout', ['footer', 'footer-right']], ['picker-dialog', ['summary']]]) {
  const file = path.resolve(root, `../../../components/ucs-admin-${name}/ucs-admin-${name}.vue`)
  const source = fs.readFileSync(file, 'utf8')
  const footer = name === 'layout'
   ? source.match(/<div class="layout-footer">([\s\S]*?<\/template>)/)[1]
   : source.match(/<template #footer>([\s\S]*?)<\/template>/)[1]
  assert.doesNotMatch(footer, /el-scrollbar/)
  const render = new Function('Vue', dom.compile(footer, { prefixIdentifiers: true, mode: 'function' }).code)(Vue)
  const page = { render, setup: () => ({ hasPagination: () => true, paginationProps: {}, pageSize: 20, saving: false, loading: false, confirmDisabled: false }) }
  const output = custom => renderToString(Vue.createSSRApp({ render: () => Vue.h(page, null, custom) })
   .component('el-pagination', () => Vue.h('span', '默认分页')).component('el-button', () => Vue.h('button')))
  assert.match(await output({}), /默认分页/)
  for (const slot of slots) {
   assert.doesNotMatch(await output({ [slot]: () => Vue.createCommentVNode('v-if') }), /默认分页/)
   const html = await output({ [slot]: () => '自定义内容' })
   assert.match(html, /自定义内容/)
   assert.doesNotMatch(html, /默认分页/)
  }
 }
})

test('公共栏使用统一最小高度，八处原生分页复用公共配置', () => {
 const read = file => fs.readFileSync(path.resolve(root, '../../../', file), 'utf8')
 assert.match(read('common/styles/variables.css'), /--admin-bar-height:\s*56px/)
 for (const file of ['components/ucs-admin-layout/ucs-admin-layout.vue', 'common/styles/dialog.css', 'pages/profile/panel.css']) {
  const css = read(file)
  assert.match(css, /min-height:\s*var\(--admin-bar-height\)/)
  assert.match(css, /flex-wrap:\s*wrap/)
 }
 const components = ['layout', 'picker-dialog', 'recycle-bin', 'member-dialog']
 const files = components.map(name => `components/ucs-admin-${name}/ucs-admin-${name}.vue`)
 files.push('pages/profile/login-record.vue', 'pages/platform/dictionary/dictionary.vue',
  'pages/system/app/version-panel.vue', 'pages/system/user/user-manager.vue')
 for (const file of files) {
  const source = read(file)
  assert.match(source, /<el-pagination\b[^>]*v-bind="paginationProps"/, file)
  assert.match(source, /import .*usePaginationProps.*pagination\.js/, file)
  if (file.endsWith('ucs-admin-layout.vue')) assert.doesNotMatch(source, /layout: PAGINATION_LAYOUT/)
  else if (/login-record|user-manager/.test(file)) assert.match(source, /layout: PAGINATION_LAYOUT\.SIMPLE/)
  else assert.match(source, /layout: PAGINATION_LAYOUT\.DEFAULT/)
 }
 for (const file of ['components/ucs-admin-layout/ucs-admin-layout.vue', 'common/styles/dialog.css', 'pages/profile/panel.css']) {
  assert.match(read(file), /padding: 11px var\(--admin-bar-inset\)/)
 }
 assert.deepEqual([...read('common/styles/variables.css').matchAll(/--admin-bar-inset: (\d+)px/g)].map(m => m[1]), ['16', '12', '8'])
})

test('公共分页合并页码校正，忽略重复、加载中和卸载后的事件', async () => {
 const { nextTick } = require('vue')
 const file = path.resolve(root, '../../../common/pagination.js')
 const props = require('vue').reactive({ current: 5, size: 20, count: 99 })
 const events = []
 let dispose
 const { usePaginationProps, PAGINATION_LAYOUT } = vm.runInNewContext(
  fs.readFileSync(file, 'utf8').replace(/^import .*$/gm, '').replace(/^export /gm, '') + '\n;({ usePaginationProps, PAGINATION_LAYOUT })',
  { ...require('vue'), onBeforeUnmount: fn => { dispose = fn } })
 const bindings = usePaginationProps(() => props, page => events.push(['change', page.current, page.size, page.count]))
 const { 'onUpdate:currentPage': changeCurrent, 'onUpdate:pageSize': changeSize } = bindings.value
 assert.equal(bindings.value.layout, 'total, sizes, prev, pager, next, jumper')
 assert.equal(PAGINATION_LAYOUT.DEFAULT, 'total, sizes, prev, pager, next')
 assert.equal(PAGINATION_LAYOUT.SIMPLE, 'total, prev, pager, next')
 assert.equal(bindings.value.total, 99)
 props.layout = PAGINATION_LAYOUT.SIMPLE
 assert.equal(bindings.value.layout, PAGINATION_LAYOUT.SIMPLE)
 for (const first of [true, false]) {
  if (first) changeSize(40)
  changeCurrent(3)
  if (!first) changeSize(40)
  await nextTick()
  assert.deepEqual(events.splice(0), [['change', 1, 40, 99]])
 }
 changeCurrent(2)
 changeCurrent(2)
 await nextTick()
 assert.deepEqual(events.splice(0), [['change', 2, 20, 99]])
 changeCurrent(5)
 changeSize(20)
 await nextTick()
 props.loading = true
 changeSize(60)
 await nextTick()
 props.loading = false
 changeCurrent(4)
 dispose()
 await nextTick()
 assert.equal(events.length, 0)
})

test('默认布局仅渲染默认插槽，保留内部滚动、鉴权和代管提示', async () => {
 const Vue = require('vue'), { renderToString } = require('@vue/server-renderer')
 const compiler = require('vue/compiler-sfc'), dom = require('@vue/compiler-dom')
 const filename = path.resolve(root, '../../../components/ucs-admin-layout/ucs-admin-layout.vue')
 const { descriptor } = compiler.parse(fs.readFileSync(filename, 'utf8'), { filename })
 const render = new Function('Vue', dom.compile(descriptor.template.content, { mode: 'function' }).code)(Vue)
 const scrollbar = { setup(_, { slots }) { return () => Vue.h('article', { 'data-scroll': 'yes' }, slots.default?.()) } }
 const marker = { setup() { return () => Vue.h('span', '代管提示') } }
 async function output(extra = {}) {
  const state = {
   mode: '', title: '忽略标题', scrollable: true, accessLoading: false, pageAllowed: true,
   store: { delegation: true, topWindowVisible: false }, ElScrollbar: scrollbar,
   usesScrollbar() { return this.scrollable },
   hasHeader() { throw new Error('默认模式不应读取Header配置') },
   hasFooter() { throw new Error('默认模式不应读取Footer配置') },
   pagination: { current: 1, count: 100 }, ...extra
  }
  const page = { render, setup: () => state }
  return renderToString(Vue.createSSRApp({ render: () => Vue.h(page, null, {
   default: () => Vue.h('p', '默认内容'), header: () => '不应显示Header',
   footer: () => '不应显示Footer', aside: () => '不应显示aside'
  }) }).component('AdminDelegation', marker).component('el-pagination', marker).component('el-scrollbar', scrollbar).component('el-skeleton', { render: () => Vue.h('span', '加载中') }))
 }
 const content = await output()
 for (const mode of ['card', 'table', 'split']) {
  for (const [topWindowVisible, leftWindowVisible] of [[true, true], [true, false], [false, true], [false, false]]) {
   const html = await output({
    mode, padding: true, store: { delegation: true, topWindowVisible, leftWindowVisible },
    hasHeader: () => true, hasFooter: () => false
   })
   assert.equal(html.includes('admin-viewport--spaced'), topWindowVisible || leftWindowVisible)
   assert.equal(html.includes('代管提示'), !topWindowVisible)
  }
 }
 assert.ok(!(await output({ store: { topWindowVisible: true, leftWindowVisible: true } })).includes('admin-viewport--spaced'))
 assert.ok(content.includes('默认内容'))
 assert.ok(content.includes('代管提示'))
 for (const topWindowVisible of [true, false]) {
  for (const delegation of [true, false]) {
   const html = await output({ store: { delegation, topWindowVisible } })
   assert.equal((html.match(/代管提示/g) || []).length, delegation && !topWindowVisible ? 1 : 0)
   assert.ok(html.includes('默认内容'))
  }
 }
 assert.ok(content.includes('data-scroll'))
 for (const value of ['忽略标题', '不应显示', 'layout-header', 'layout-footer', 'admin-viewport--spaced']) assert.equal(content.includes(value), false)
 const ownScroll = await output({ scrollable: false })
 assert.ok(ownScroll.includes('默认内容'))
 assert.equal(ownScroll.includes('data-scroll'), false)
 const loading = await output({ accessLoading: true })
 assert.equal(loading.includes('默认内容'), false)
 assert.ok(loading.includes('加载中'))
})

test('v-loading 在普通 Vue 中保留原指令，在 Vapor 中跟踪状态并释放遮罩', async () => {
 const Vue = require('vue')
 const filename = path.resolve(root, '../../../common/directives/loading.js')
 const source = fs.readFileSync(filename, 'utf8').replace(/^import .*$/gm, '').replace('export const', 'const')
 const calls = []
 const elementLoading = {
  mounted(el, binding) { calls.push(['mount', binding.value, binding.modifiers.lock]) },
  updated(el, binding) { calls.push(['update', binding.value]) },
  unmounted() { calls.push(['cleanup']) }
 }
 const load = runtime => vm.runInNewContext(source + '\nvLoading', { Vue: runtime, elementLoading })
 assert.equal(load({}), elementLoading)
 const loading = Vue.ref(true)
 const directive = load({ watchEffect: Vue.watchEffect, vaporInteropPlugin: {} })
 const dispose = directive({}, () => loading.value, undefined, { lock: true })
 await Vue.nextTick()
 loading.value = false
 await Vue.nextTick()
 dispose()
 loading.value = true
 await Vue.nextTick()
 assert.deepEqual(calls, [['mount', true, true], ['update', false], ['cleanup']])
})

test('Vapor 互操作仅清理 Element Plus 的作用域标记，保留动态属性及组件实例', () => {
 const file = path.resolve(root, '../../../common/vapor.js')
 const source = fs.readFileSync(file, 'utf8').replace(/^import .*$/gm, '').replace('export function', 'function')
 const attrs = { class: '^^admin-form-dialog ^admin-table-dialog plain', title: '^原值' }
 const instance = { attrs }
 const install = vm.runInNewContext(source + '\ninstallElementInterop', { getCurrentInstance: () => instance })
 const mount = component => component
 const vdom = { mount }
 install({ _context: {} })
 install({ _context: { vdom } })
 const component = { name: 'ElDialog', setup: () => instance.attrs }
 const patched = vdom.mount
 install({ _context: { vdom } })
 assert.equal(vdom.mount, patched)
 const adapted = vdom.mount(component, null, { class: 'dialog' })
 assert.equal(adapted, vdom.mount(component, null, { $: [] }))
 assert.equal(adapted.setup().class, 'admin-form-dialog admin-table-dialog plain')
 assert.equal(instance.attrs.title, '^原值')
 attrs.class = '^changed'
 assert.equal(instance.attrs.class, 'changed')
 const local = { name: 'AdminPanel', setup() {} }
 assert.equal(vdom.mount(local, null, attrs), local)
 assert.equal(vdom.mount(component, null, {}), component)
})

test('成员列表和人员选择器直接渲染相同的六个信息列', () => {
 const dir = path.resolve(root, '../../../components')
 const source = fs.readFileSync(path.join(dir, 'ucs-admin-member-dialog/member-columns.js'), 'utf8')
 const columns = vm.runInNewContext(source.replace('export const', 'const') + '\nmemberColumns')
 assert.deepEqual(Array.from(columns, item => item.label), ['姓名','所属部门','性别','手机号','角色','状态'])
 for (const name of ['ucs-admin-member-dialog', 'ucs-admin-user-picker']) {
  const template = fs.readFileSync(path.join(dir, name, name + '.vue'), 'utf8')
  assert.match(template, /<el-table-column v-for="column in memberColumns"/)
  assert.match(template, /<MemberCell :field="column.key" :row="row"/)
 }
})

test('上级菜单树支持筛选，保留顶级空值并禁选自身、下级及页面', () => {
 const dir = path.resolve(root, '../../..')
 const menu = fs.readFileSync(path.join(dir, 'common/menu.js'), 'utf8').replace(/^export /gm, '')
 const page = fs.readFileSync(path.join(dir, 'pages/platform/menu/menu.vue'), 'utf8')
 const options = page.slice(page.indexOf('const parentTree ='), page.indexOf('const rules ='))
 const child = { menu_id: 'child', parent_id: 'self', menu_type: 0, children: [] }
 const tree = [
  { menu_id: 'self', menu_type: 0, children: [child] },
  { menu_id: 'other', name: 'Admin', menu_type: 0, children: [] },
  { menu_id: 'page', menu_type: 1, children: [] }
 ]
 const { parentOptions, matchesParent } = vm.runInNewContext(
  menu + '\n' + options + '\n;({parentOptions, matchesParent})',
  { ref: () => ({}), computed: fn => fn(), isDirectory: row => row.menu_type === 0,
   tree: { value: tree }, rows: { value: [...tree, child] }, editing: { value: true }, form: { menu_id: 'self' } }
 )
 const [top] = parentOptions
 assert.equal(top.menu_id, '')
 assert.equal(top.children[0].disabled, true)
 assert.equal(top.children[0].children[0].disabled, true)
 assert.equal(top.children[1].disabled, false)
 assert.equal(top.children[2].disabled, true)
 assert.equal(matchesParent('ad', top.children[1]), true)
 assert.equal(matchesParent('no match', top.children[1]), false)
})

test('员工代管复用同租户品牌，刷新按租户预热颜色，跨租户忽略旧响应', async () => {
  const source = fs.readFileSync(path.resolve(root, '../../../windows/top-window.vue'), 'utf8')
  const store = { isLogin: true, tenantBrandVersion: 0 }
  const brandTenant = { value: null }
  const cache = new Map()
  const pending = []
  let offline = false
  let update, theme, previous, cleanup
  vm.runInNewContext(source.slice(source.indexOf('const colorKey'), source.indexOf('const account = ref')), {
    store, brandTenant, getLoginTenantNo: () => '00000',
    normalizeTenantThemeColor: color => color,
    sessionStorage: { getItem: k => cache.get(k), setItem: (k, v) => cache.set(k, v) },
    importTenantAdmin: () => ({ getTenantContext: () => offline ? Promise.reject(new Error('offline')) : new Promise(resolve => pending.push(resolve)) }),
    useTenantTheme(fn) { theme = fn },
    watch(keys, fn) {
      update = () => {
        const next = keys.map(key => key())
        if (previous && next.every((v, i) => v === previous[i])) return
        cleanup?.()
        const old = previous
        previous = next
        return fn(next, old, cb => { cleanup = cb })
      }
    }
  })
  const tenant = { tenant_no: '00001', theme_color: '#F7BA1E', system_name: '成钢系统', system_logo: 'logo' }
  const parent = { tenant: { tenant_no: '00001' } }
  store.delegation = parent
  const first = update()
  pending.shift()({ tenant })
  await first
  store.delegation = { parent, tenant: parent.tenant, userDelegationToken: 'staff' }
  update()
  store.delegation = parent
  update()
  assert.equal(pending.length, 0)
  assert.equal(brandTenant.value, tenant)
  offline = true
  store.tenantBrandVersion++
  await update()
  assert.equal(brandTenant.value, tenant)
  offline = false
  brandTenant.value = null
  assert.equal(theme(), tenant.theme_color)
  store.tenantBrandVersion++
  const stale = update()
  store.delegation = null
  const current = update()
  assert.equal(theme(), undefined)
  const platform = { tenant_no: '00000' }
  pending.pop()({ tenant: platform })
  pending.pop()({ tenant })
  await Promise.all([stale, current])
  assert.equal(brandTenant.value, platform)
  store.delegation = { tenant: platform, userDelegationToken: 'direct' }
  update()
  store.delegation = null
  update()
  assert.equal(pending.length, 0)
  assert.equal(brandTenant.value, platform)
})

test('员工代管允许读取租户上下文，租户管理操作仍受限', () => {
  const source = fs.readFileSync(path.join(root, 'index.obj.js'), 'utf8')
  const methods = vm.runInNewContext(source.match(/const scopedMethods = (.*)/)[1], { adminMethods: {} })
  assert.deepEqual([...methods], ['getTenantContext'])
  assert.match(source, /userCredential && \(!scopedMethods.has\(method\) \|\| platformOnlyMethods.has\(method\)\)/)
})
test('人员、最后登录和回收站双行文本统一行高并保留头像尺寸', () => {
  const read = file => fs.readFileSync(path.resolve(root, '../../..', file), 'utf8')
  const css = read('common/styles/table.css')
  for (const [name, height] of [['primary', 20], ['secondary', 16]]) {
    const rule = css.split('.admin-cell-' + name + ' {')[1].split('}')[0]
    assert.ok(rule.includes('line-height: ' + height + 'px'))
    assert.doesNotMatch(rule, /margin|padding|gap/)
  }
  const users = read('pages/system/user/user-manager.vue')
  const member = read('components/ucs-admin-member-dialog/member-cell.vue')
  const recycle = read('components/ucs-admin-recycle-bin/ucs-admin-recycle-bin.vue')
  for (const [source, count] of [[users, 2], [member, 2], [recycle, 3]]) {
    const template = source.split('<script')[0]
    assert.equal(template.match(/admin-cell-primary/g)?.length, count)
    assert.equal(template.match(/<div[^>]*admin-cell-secondary|<text[^>]*admin-cell-secondary/g)?.length, count)
    assert.doesNotMatch(source, /\.user-account\s*\{[^}]*margin-top/)
  }
  for (const source of [users, member]) {
    assert.match(source, /class="admin-cell-person">\s*<el-avatar :size="34"/)
  }
})

test('只读标识使用原生默认尺寸 info 标签并保留权限条件', () => {
  const compiler = require('vue/compiler-sfc')
  for (const [file, label, condition] of [
    ['pages/system/role/role.vue', '系统内置', "row.role_id === 'admin'"],
    ['pages/platform/tenant/tenant.vue', '系统平台', "row.type === 'platform'"],
    ['pages/platform/tenant/tenant.vue', '当前租户', 'row._id === currentTenantId'],
    ['components/ucs-admin-permission-tree/ucs-admin-permission-tree.vue', '内置功能', 'data.builtin'],
    ['pages/platform/menu/menu.vue', '只读', '!auth.create && !auth.update && !auth.delete'],
    ['pages/platform/menu/permission-panel.vue', '只读', '!auth.update && !auth.delete'],
    ['pages/system/app/version-panel.vue', '只读', '!row.stable_publish && !auth.update && !auth.delete']
  ]) {
    const filename = path.resolve(root, '../../..', file)
    const { descriptor } = compiler.parse(fs.readFileSync(filename, 'utf8'), { filename })
    const script = compiler.compileScript(descriptor, { id: 'readonly', inlineTemplate: true })
    assert.equal(script.imports.ElTag.source, 'element-plus')
    const template = descriptor.template.content
    const tag = template.match(new RegExp('<el-tag\\b[^>]*>' + label + '</el-tag>'))?.[0]
    assert.ok(tag, file)
    assert.match(tag, / type="info"/)
    assert.doesNotMatch(tag, / size=/)
    assert.ok((label === '系统平台' ? template : tag).includes(condition), file)
  }
})
