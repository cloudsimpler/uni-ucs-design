const { PLATFORM_TENANT_ID, TENANTS } = require('ucs-admin-common').platformTenant
const { tenantWhere, fail, readDoc, packageSelection } = require('ucs-admin-common').tenantScope
const { tenantDatabase } = require('ucs-admin-common').database

const tenantTables = new Set([
  'uni-id-users', 'uni-id-roles', 'uni-id-log',
  'ucsdb-department',
  'ucsdb-assets', 'ucsdb-asset-groups', 'ucsdb-app-list'
])
const sharedTables = new Set(['ucsdb-admin-menus', 'uni-id-permissions', 'ucsdb-dict-types', 'ucsdb-dict-items'])

function scopedDatabase(sourceDb, scope) {
  const db = require('ucs-admin-common').softDelete.activeDatabase(sourceDb)
  const condition = tenantWhere(db, scope.tenantId)
  const result = tenantDatabase(db, scope, {
    tables: tenantTables, condition,
    shared(source, name) {
      if (!sharedTables.has(name)) fail('此集合未配置管理访问范围')
      const raw = source.collection(name)
      if (scope.tenantId === PLATFORM_TENANT_ID) return raw
      const ensureRead = query => new Proxy(query, {
        get(target, key) {
          if (['get', 'count'].includes(key)) return target[key].bind(target)
          if (['where', 'field', 'doc', 'orderBy', 'skip', 'limit'].includes(key))
            return (...args) => ensureRead(target[key](...args))
          return () => fail('此功能由平台维护')
        }
      })
      return ensureRead(raw)
    }
  })
  return {
    ...require('./unique-write').guardUniqueWrites(result, sourceDb, scope),
    // 只读取当前租户的配置，不向角色接口开放租户表或产品包表。
    async currentPackageSelection() {
      const tenant = await readDoc(sourceDb, TENANTS, scope.tenantId)
      if (!tenant) fail('租户不存在')
      return packageSelection(sourceDb, tenant)
    },
    // 聚合不经过普通查询包装器，显式约束当前租户和有效记录。
    async roleMemberCounts(ids) {
      const counts = new Map()
      const sum = sourceDb.command.aggregate.sum(1)
      for (let i = 0; i < ids.length; i += 100) {
        const role = sourceDb.command.in(ids.slice(i, i + 100))
        const { data } = await sourceDb.collection('uni-id-users').aggregate()
          .match({ ...condition, ...memberFilter(sourceDb), role })
          .unwind('$role')
          .match({ role })
          .group({ _id: { role: '$role', user: '$_id' } })
          .group({ _id: '$_id.role', count: sum })
          .limit(100).end()
        for (const row of data) counts.set(row._id, row.count)
      }
      return counts
    },
    async departmentMemberCounts(ids) {
      const counts = new Map()
      for (let i = 0; i < ids.length; i += 100) {
        const { data } = await sourceDb.collection('uni-id-users').aggregate()
          .match({ ...condition, ...memberFilter(sourceDb), department_id: sourceDb.command.in(ids.slice(i, i + 100)) })
          .group({ _id: '$department_id', count: sourceDb.command.aggregate.sum(1) })
          .limit(100).end()
        for (const row of data) counts.set(row._id, row.count)
      }
      return counts
    },
    // Platform menus and permissions can be referenced by roles in any tenant.
    async authorizationInUse(field, id) {
      if (scope.tenantId !== PLATFORM_TENANT_ID || !['menu_ids', 'permission'].includes(field))
        fail('此功能由平台维护')
      const tables = field === 'menu_ids' ? ['uni-id-roles', 'ucsdb-product-packages'] : ['uni-id-roles']
      for (const table of tables) {
        const { data } = await db.collection(table).where({ [field]: db.command.in([id]) }).field({ _id: true }).limit(1).get()
        if (data.length) return true
      }
      return false
    },
    appCatalog: where => db.collection('ucsdb-app-list').where(db.command.and([
      where, db.command.or([condition, tenantWhere(db, PLATFORM_TENANT_ID)])
    ]))
  }
}

// 仅用于人员管理读取。认证、个人中心和写入保护仍需读取初始管理员。
function excludeRoot(db) {
  return { is_root: db.command.neq(true) }
}

function memberFilter(db) {
  return { ...excludeRoot(db), account_type: 0, is_deleted: false, status: db.command.in([0, 1]) }
}

module.exports = { scopedDatabase, memberFilter, excludeRoot }
