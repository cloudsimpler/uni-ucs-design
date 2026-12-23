// Legacy records without a flag are active.
const tables = new Set([
  "ucsdb-department",
  "uni-id-roles",
  "ucsdb-app-list",
  "ucsdb-app-versions",
  "ucsdb-assets",
  "ucsdb-asset-groups",
  "ucsdb-tenants",
  "ucsdb-product-packages",
  "ucsdb-admin-menus",
  "uni-id-permissions",
  "ucsdb-dict-types",
  "ucsdb-dict-items"
])
function activeWhere(db, where = {}) {
  return db.command.and([where, { is_deleted: db.command.neq(true) }])
}
function activeDatabase(db) {
  return {
    command: db.command,
    RegExp: db.RegExp?.bind(db),
    startTransaction: db.startTransaction?.bind(db),
    collection(name) {
      const raw = db.collection(name)
      if (!tables.has(name)) return raw
      const where = filter => raw.where(activeWhere(db, filter))
      return {
        where,
        doc: id => where({ _id: id }),
        add: data => raw.add({ ...data, is_deleted: false })
      }
    }
  }
}
module.exports = { activeWhere, activeDatabase }
