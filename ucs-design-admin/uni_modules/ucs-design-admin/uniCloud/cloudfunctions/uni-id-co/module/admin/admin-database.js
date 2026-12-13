const { PLATFORM_TENANT_ID } = require('ucs-admin-common').platformTenant
const { tenantWhere, fail } = require('ucs-admin-common').tenantScope
const { tenantDatabase } = require('ucs-admin-common').database

const tenantTables = new Set([
  'uni-id-users', 'uni-id-roles', 'uni-id-tag', 'uni-id-log',
  'ucsdb-department',
  'ucsdb-assets', 'ucsdb-asset-groups', 'ucsdb-asset-references', 'ucsdb-app-list'
])
const sharedTables = new Set(['ucsdb-admin-menus', 'uni-id-permissions', 'ucsdb-dict-types', 'ucsdb-dict-items'])

function scopedDatabase(db, scope) {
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
    ...result,
    appCatalog: where => db.collection('ucsdb-app-list').where(db.command.and([
      where, db.command.or([condition, tenantWhere(db, PLATFORM_TENANT_ID)])
    ]))
  }
}

module.exports = { scopedDatabase }
