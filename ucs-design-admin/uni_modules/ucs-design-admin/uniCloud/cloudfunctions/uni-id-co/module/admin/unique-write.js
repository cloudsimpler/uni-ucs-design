const { adminAccess: { fail }, tenantScope: { tenantWhere }, platformTenant: { PLATFORM_TENANT_ID } } = require('ucs-admin-common')

// Keep these keys aligned with the database unique indexes. Only the lookup
// includes deleted records. Writes still go through the authorized collection.
const rules = {
  'ucsdb-department': ['department_code', '部门', '编码', 'DELETE_UCSDB_DEPARTMENT', 'DEPARTMENT_CODE', 'tenant'],
  'uni-id-roles': ['role_id', '角色', '标识', 'DELETE_UNI_ID_ROLES', 'ROLE_ID', 'tenant'],
  'ucsdb-asset-groups': ['name', '素材分组', '名称', 'UPDATE_UCSDB_ASSETS', 'GROUP_NAME', 'tenant'],
  'ucsdb-app-list': ['appid', '应用', 'AppID', 'DELETE_UCSDB_APP_LIST', 'APP_ID', 'global'],
  'ucsdb-admin-menus': ['menu_id', '菜单', '标识', 'DELETE_UCSDB_ADMIN_MENUS', 'MENU_ID'],
  'uni-id-permissions': ['permission_id', '权限', '标识', 'DELETE_UNI_ID_PERMISSIONS', 'PERMISSION_ID'],
  'ucsdb-dict-types': ['dict_code', '字典', '编码', 'DELETE_UCSDB_DICT', 'DICT_CODE'],
  'ucsdb-dict-items': ['value', '字典项', '存储值', 'DELETE_UCSDB_DICT', 'DICT_VALUE'],
  'ucsdb-tenants': ['tenant_no', '租户', '号', 'DELETE_UCSDB_TENANTS', 'TENANT_NO'],
  'ucsdb-product-packages': ['package_code', '产品包', '编号', 'DELETE_UCSDB_PRODUCT_PACKAGES', 'PACKAGE_CODE']
}

function isDuplicate(error) {
  return /duplicate|E?11000|document (?:is )?already exists|唯一索引|键值重复/i
    .test([error?.code, error?.errCode, error?.message, error?.errMsg].join(' '))
}

function guardUniqueWrites(db, source, actor) {
  async function writeUnique(table, data, ownId, write) {
    const checkField = async ([key, entity, field, right, prefix, scope]) => {
      const value = data[key]
      const label = key === 'appid' ? field : entity + field
      const replacement = key === 'tenant_no' ? label : field
      const filter = { [key]: value }
      if (table === 'ucsdb-dict-items') filter.dict_id = data.dict_id
      const where = scope === 'tenant'
        ? source.command.and([tenantWhere(source, actor.tenantId), filter]) : filter
      const { data: [row] } = await source.collection(table).where(where)
        .field({ _id: true, is_deleted: true, tenant_id: true }).limit(1).get()
      if (!row || (ownId && row._id === ownId)) return
      const local = scope !== 'global' || (row.tenant_id ?? PLATFORM_TENANT_ID) === actor.tenantId
      const delegatedApp = scope === 'global' && (actor.sessionId || actor.userDelegationId)
      const title = label + '「' + value + '」'
      if (row.is_deleted && local && !delegatedApp && (actor.isAdmin || actor.permissions?.includes(right))) {
        fail(title + '已被回收站中的' + entity + '占用，请恢复原' + entity + '或更换' + replacement + '。', prefix + '_RECYCLED')
      }
      const code = ['tenant_no', 'package_code'].includes(key) ? 'TENANT_INVALID' : prefix + '_EXISTS'
      fail(title + '已存在，请更换' + replacement + '。', code)
    }
    const check = async () => {
      await checkField(rules[table])
      if (table === 'ucsdb-asset-groups' && data.group_code) {
        await checkField(['group_code', '素材分组', '编号', 'UPDATE_UCSDB_ASSETS', 'GROUP_CODE', 'tenant'])
      }
    }
    await check()
    try {
      return await write()
    } catch (error) {
      if (!isDuplicate(error)) throw error
      await check()
      fail(entity + '数据已存在，请刷新后重试。')
    }
  }

  return {
    ...db,
    writeUnique,
    collection(table) {
      const collection = db.collection(table)
      if (!Object.hasOwn(rules, table)) return collection
      const [key, , , , , scope] = rules[table]
      if (!scope && actor.tenantId !== PLATFORM_TENANT_ID) return collection
      return {
        ...collection,
        add(data) {
          // Preserve immediate tenant validation and legacy writes without an identifier.
          if (data[key] === undefined ||
              (scope && Object.hasOwn(data, 'tenant_id') && data.tenant_id !== actor.tenantId)) {
            return collection.add(data)
          }
          return writeUnique(table, data, null, () => collection.add(data))
        }
      }
    }
  }
}

module.exports = { guardUniqueWrites }
