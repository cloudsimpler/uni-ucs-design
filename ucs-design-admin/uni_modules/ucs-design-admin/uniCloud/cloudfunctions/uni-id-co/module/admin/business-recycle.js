const { adminRole } = require('./admin-role')
const { isDelegating, platformActor } = require('./management-scope')
const { platformTenant: { PLATFORM_TENANT_ID }, tenantScope: { fail, tenantWhere, first, readByIds },
  menuScope: { isGrantPage, isBuiltinPage, isEffectiveProductPage }, recordMetadata: { restoreFields } } = require('ucs-admin-common')

// Only these descriptors may select a collection or fields returned to the client.
const kinds = {
  department: ['ucsdb-department', 'UCSDB_DEPARTMENT', 'name', 'department_code'],
  role: ['uni-id-roles', 'UNI_ID_ROLES', 'role_name', 'role_id'],
  app: ['ucsdb-app-list', 'UCSDB_APP_LIST', 'name', 'appid'],
  version: ['ucsdb-app-versions', 'UCSDB_APP_LIST', 'title', 'version', 'appid'],
  asset: ['ucsdb-assets', 'UCSDB_ASSETS', 'name', 'type'],
  group: ['ucsdb-asset-groups', 'UCSDB_ASSETS', 'name', 'group_code'],
  tenant: ['ucsdb-tenants', 'UCSDB_TENANTS', 'name', 'tenant_no'],
  product: ['ucsdb-product-packages', 'UCSDB_PRODUCT_PACKAGES', 'name', 'package_code'],
  menu: ['ucsdb-admin-menus', 'UCSDB_ADMIN_MENUS', 'name', 'menu_id'],
  permission: ['uni-id-permissions', 'UCSDB_ADMIN_MENUS', 'permission_name', 'permission_id', 'menu_id'],
  dictionary: ['ucsdb-dict-types', 'UCSDB_DICT', 'name', 'dict_code'],
  item: ['ucsdb-dict-items', 'UCSDB_DICT', 'label', 'value', 'dict_id']
}
const platformOnly = new Set(['tenant', 'product', 'dictionary', 'item', 'menu', 'permission'])

async function scope(context, kind, parent) {
  if (typeof kind !== 'string' || !Object.hasOwn(kinds, kind)) fail('回收站类型无效')
  const [table, suffix, name, code, parentField] = kinds[kind]
  const platform = platformOnly.has(kind)
  const actor = platform ? platformActor(context) : context.adminScope
  if (['app', 'version'].includes(kind) && isDelegating(actor)) fail('请退出代管后操作应用管理')
  const right = 'DELETE_' + suffix
  if (!actor.isAdmin && !actor.permissions.includes(right)) fail('没有回收站操作权限')
  const db = uniCloud.database()
  const active = platform ? require('ucs-admin-common').softDelete.activeDatabase(db) : context.adminDb
  const conditions = [{ is_deleted: true }]
  if (!platform && kind !== 'version') conditions.push(tenantWhere(db, actor.tenantId))
  if (parentField) {
    if (typeof parent !== 'string' || !parent || parent.length > 100) fail('缺少所属记录')
    const [source, key] = { version: ['ucsdb-app-list', 'appid'], item: ['ucsdb-dict-types', '_id'],
      permission: ['ucsdb-admin-menus', 'menu_id'] }[kind]
    const owner = first(await active.collection(source).where({ [key]: parent }).limit(1).get())
    if (!owner || (kind === 'permission' && owner.menu_type !== 1)) fail('所属记录不存在或类型已变更')
    conditions.push({ [parentField]: parent })
  }
  const query = extra => db.collection(table).where(db.command.and([...conditions, extra]))
  return { db, active, actor, query, name, code }
}

async function validate({ active, actor, db }, kind, row) {
  const find = async (table, where) => first(await active.collection(table).where(where).limit(1).get())
  const requireAll = async (table, key, ids = []) => {
    const rows = await readByIds(db, table, key, ids)
    if (rows.length !== new Set(ids).size) fail('关联记录已失效，请先恢复关联数据')
    return rows
  }
  const patch = {}
  if (kind === 'department') {
    const parent = row.parent_id && await find('ucsdb-department', { _id: row.parent_id })
    if (row.parent_id && (!parent || parent.enabled === false)) fail('请先恢复或启用上级部门')
    if (await find('ucsdb-department', { parent_id: row.parent_id || '', name: row.name })) fail('同级部门名称已存在')
    if (row.department_code && await find('ucsdb-department', { department_code: row.department_code })) fail('部门编码已存在')
    if (row.manager_uid) {
      const user = await find('uni-id-users', { _id: row.manager_uid })
      if (!user || user.is_root || user.is_deleted || user.status || !require('ucs-admin-common').accountTypes.hasManagementIdentity(user))
        fail('部门负责人不可用')
    }
    patch.level = parent ? parent.level + 1 : 1
  }
  if (kind === 'asset') {
    if (row.group_id && !await find('ucsdb-asset-groups', { _id: row.group_id })) fail('请先恢复素材分组')
    if (!row.file_id || row.state !== 'ready') fail('素材文件无效')
    const fileList = [row.file_id, row.cover_file_id].filter(id => id && id.startsWith('cloud://'))
    if (fileList.length) {
      const result = await uniCloud.getTempFileURL({ fileList })
      if (result.fileList?.length !== fileList.length || result.fileList.some(file => !file.tempFileURL)) fail('素材文件不可用')
    }
  }
  if (kind === 'group' && await find('ucsdb-asset-groups', { name: row.name })) fail('分组名称已存在')
  if (kind === 'menu' && row.parent_id && !await find('ucsdb-admin-menus', { menu_id: row.parent_id, menu_type: 0 }))
    fail('请先恢复上级目录')
  if (kind === 'tenant') {
    if (row.type !== 'enterprise' || row._id === PLATFORM_TENANT_ID) fail('只允许恢复企业租户')
    await requireAll('ucsdb-product-packages', 'package_code', row.product_package_codes)
  }
  if (kind === 'role' && row.role_id === adminRole.role_id) fail('系统管理员为内置角色，不可恢复')
  if (kind === 'role' || kind === 'product') {
    const menus = await requireAll('ucsdb-admin-menus', 'menu_id', row.menu_ids)
    if (!menus.every(isGrantPage))
      fail('关联菜单已不适用')
    if (kind === 'role') {
      const permissions = await requireAll('uni-id-permissions', 'permission_id', row.permission)
      if (permissions.some(p => p.menu_id && !row.menu_ids?.includes(p.menu_id))) fail('操作权限归属已改变')
      // 内置授权由签发时自动计算，恢复只复核角色实际授予的部分。
      const platform = actor.tenantId === PLATFORM_TENANT_ID
      const selected = platform ? null : await active.currentPackageSelection()
      const effective = new Set(menus.filter(menu => platform ? !isBuiltinPage(menu) : isEffectiveProductPage(menu, selected)).map(menu => menu.menu_id))
      const rights = permissions.filter(p => (platform && !p.menu_id) || effective.has(p.menu_id))
      const ids = [...effective]
      if (!actor.isAdmin && (ids.some(id => !actor.menuIds.includes(id)) ||
        rights.some(p => !actor.permissions.includes(p.permission_id)))) fail('角色授权超出当前权限范围')
      if (ids.length) {
        const { all } = require('ucs-admin-common').adminAccess.accessContext({ db: active })
        const definitions = []
        for (let i = 0; i < ids.length; i += 100) {
          definitions.push(...await all('uni-id-permissions', { menu_id: db.command.in(ids.slice(i, i + 100)) }))
        }
        require('./access-admin').checkPageReads(ids, new Set(rights.map(p => p.permission_id)), definitions)
      }
    }
  }
  return patch
}

module.exports = {
  async listDeletedRecords({ kind, parent, current = 1, size = 20 } = {}) {
    const { db, actor, query, name, code } = await scope(this, kind, parent)
    if (!Number.isSafeInteger(current) || current < 1 || !Number.isInteger(size) || size < 1 || size > 100) fail('分页参数无效')
    const { total: count } = await query({}).count()
    current = Math.min(current, Math.max(1, Math.ceil(count / size)))
    const fields = { _id: true, [name]: true, delete_date: true, delete_name: true }
    if (kind === 'asset') fields.group_id = true
    if (code) fields[code] = true
    const result = await query({}).field(fields).orderBy('delete_date', 'desc').orderBy('_id', 'desc')
      .skip((current - 1) * size).limit(size).get()
    const data = result.data.map(row => ({ _id: row._id, name: row[name], code: code ? row[code] : '',
      delete_date: row.delete_date, delete_name: row.delete_name }))
    if (kind === 'asset') {
      const ids = [...new Set(result.data.map(row => row.group_id).filter(Boolean))]
      const groups = new Map()
      if (ids.length) {
        const { data: rows } = await db.collection('ucsdb-asset-groups').where(db.command.and([
          tenantWhere(db, actor.tenantId), { _id: db.command.in(ids) }
        ])).field({ _id: true, name: true, group_code: true, is_deleted: true }).limit(ids.length).get()
        for (const group of rows) groups.set(group._id, group)
      }
      data.forEach((item, index) => {
        const id = result.data[index].group_id
        const group = groups.get(id)
        item.group_name = group?.name || ''
        item.group_code = group?.group_code || ''
        item.group_state = !id ? 'none' : !group ? 'missing' : group.is_deleted ? 'deleted' : 'active'
      })
    }
    return { errCode: 0, data, pagination: { current, size, count }, auth: { restore: true } }
  },
  async restoreRecord({ kind, parent, _id } = {}) {
    if (typeof _id !== 'string' || !_id || _id.length > 100) fail('记录 ID 无效')
    const access = await scope(this, kind, parent)
    const { actor, query } = access
    const row = first(await query({ _id }).get())
    if (!row) fail('记录不存在或已恢复')
    const patch = await validate(access, kind, row)
    const { updated } = await query({ _id, delete_date: row.delete_date }).update({
      ...patch, ...restoreFields(actor)
    })
    if (!updated) fail('记录状态已变更，请刷新后重试')
    return { errCode: 0 }
  }
}
