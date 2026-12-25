const { first, fail } = require('./tenant-scope')
const { createFields, updateFields, deleteFields } = require('./record-metadata')

function tenantDatabase(db, scope, { tables, condition = { tenant_id: scope.tenantId }, shared, actor, softDelete = new Set() }) {
  const write = (data, adding = false) => {
    if (Object.hasOwn(data, 'tenant_id') && data.tenant_id !== scope.tenantId) fail('租户归属不可修改')
    if (actor) {
      for (const key of Object.keys(data)) {
        if (key.startsWith('tenant_id.') || key.startsWith('$') || /^(create|update)_(id|name|date)(\.|$)/.test(key))
          fail('不可写入系统字段')
      }
      data = { ...data, ...(adding ? createFields(actor) : updateFields(actor)) }
    }
    return { ...data, tenant_id: scope.tenantId }
  }
  function collection(source, name, transactional) {
    if (!tables.has(name)) {
      if (shared) return shared(source, name)
      fail('此集合未配置业务访问范围')
    }
    const raw = source.collection(name)
    const recycle = softDelete.has(name)
    const constrained = where => db.command.and(recycle ? [where, condition, { is_deleted: false }] : [where, condition])
    const prepare = (data, adding = false) => {
      if (recycle && Object.keys(data).some(key => /^(is_deleted|delete_id|delete_name|delete_date)(\.|$)/.test(key)))
        fail('不可直接写入删除状态')
      const fields = write(data, adding)
      if (recycle && adding) fields.is_deleted = false
      return fields
    }
    const remove = query => recycle ? query.update(deleteFields(actor)) : query.remove()
    const guardedQuery = query => ({
      field: fields => guardedQuery(query.field(fields)),
      orderBy: (...args) => guardedQuery(query.orderBy(...args)),
      skip: amount => guardedQuery(query.skip(amount)),
      limit: amount => guardedQuery(query.limit(amount)),
      get: () => query.get(),
      count: () => query.count(),
      update: data => query.update(prepare(data)),
      remove: () => remove(query)
    })
    return {
      where: where => guardedQuery(raw.where(constrained(where))),
      add: data => raw.add(prepare(data, true)),
      doc(id) {
        if (!transactional) return guardedQuery(raw.where(constrained({ _id: id })))
        const ref = raw.doc(id)
        const within = async () => {
          const result = await ref.get()
          const row = first(result)
          return row && row.tenant_id === scope.tenantId && (!recycle || row.is_deleted === false) ? result : { data: [] }
        }
        return {
          get: within,
          async update(data) {
            if (!first(await within())) fail('记录不存在或不在当前租户范围')
            return ref.update(prepare(data))
          },
          async remove() {
            if (!first(await within())) fail('记录不存在或不在当前租户范围')
            return remove(ref)
          }
        }
      }
    }
  }
  return {
    tenantActor: scope,
    command: db.command,
    RegExp: db.RegExp?.bind(db),
    collection: name => collection(db, name, false),
    async startTransaction() {
      const transaction = await db.startTransaction()
      return {
        collection: name => collection(transaction, name, true),
        commit: () => transaction.commit(),
        rollback: () => transaction.rollback()
      }
    }
  }
}

module.exports = { tenantDatabase }
