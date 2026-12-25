const { tenantDatabase } = require('./database')
const { fail } = require('./admin-access')
const { restoreFields } = require('./record-metadata')
const listPage = require('./list-page')

function isDuplicate(error) {
  return /duplicate|E?11000|document (?:is )?already exists|唯一索引|键值重复/i
    .test([error?.code, error?.errCode, error?.message, error?.errMsg].join(' '))
}

function businessData(source, scope, actor, collections, deletedTables) {
  if (![collections, deletedTables].every(names => Array.isArray(names) &&
      names.every(name => typeof name === 'string' && name.trim()))) fail('请配置有效的业务集合列表')
  const tables = new Set(collections)
  const softDelete = new Set(deletedTables)
  for (const name of softDelete) {
    if (!tables.has(name)) fail('回收站集合未配置业务访问范围')
  }
  // Only these helpers can see deleted rows. They still use the same tenant boundary.
  const all = tenantDatabase(source, scope, { tables })
  const db = tenantDatabase(source, scope, { tables, actor, softDelete })

  async function writeUnique(name, keys, ownId, write, label = '编码') {
    if (!keys || !Object.keys(keys).length) fail('缺少唯一字段')
    const check = async () => {
      const { data: [row] } = await all.collection(name).where(keys)
        .field({ _id: true, is_deleted: true }).limit(1).get()
      if (!row || row._id === ownId) return
      if (softDelete.has(name) && row.is_deleted) fail(label + '已被回收站中的记录占用', 'BUSINESS_RECYCLED')
      fail(label + '已存在', 'BUSINESS_DUPLICATE')
    }
    await check()
    try {
      return await write()
    } catch (error) {
      if (!isDuplicate(error)) throw error
      await check()
      fail('数据已存在，请刷新后重试', 'BUSINESS_DUPLICATE')
    }
  }

  function requireRecycle(name) {
    if (!softDelete.has(name)) fail('该业务表未启用回收站')
  }

  async function listDeleted(name, { current = 1, size = 20 } = {}, { title, code, where = {} }) {
    requireRecycle(name)
    const projection = { _id: true, [title]: true, delete_name: true, delete_date: true }
    if (code) projection[code] = true
    const result = await listPage(all, name, { page: current, pageSize: size }, [],
      [['delete_date', 'desc'], ['_id', 'asc']], { where: { ...where, is_deleted: true }, projection })
    return {
      data: result.data.map(row => ({
        _id: row._id, name: row[title], code: code ? row[code] : '',
        delete_name: row.delete_name, delete_date: row.delete_date
      })),
      pagination: { current: result.page, size: result.pageSize, count: result.total }
    }
  }

  async function restore(name, id, { where = {}, validate } = {}) {
    requireRecycle(name)
    if (typeof id !== 'string' || !id.trim()) fail('无效的记录 ID')
    const query = () => all.collection(name).where({ ...where, _id: id, is_deleted: true })
    const { data: [row] } = await query().limit(1).get()
    if (!row) fail('记录不存在或已恢复')
    if (validate) await validate(row)
    const result = await query().update(restoreFields(actor))
    if (!result.updated) fail('记录不存在或已恢复')
    return result
  }

  return { db, writeUnique, listDeleted, restore }
}

module.exports = { businessData, isDuplicate }
