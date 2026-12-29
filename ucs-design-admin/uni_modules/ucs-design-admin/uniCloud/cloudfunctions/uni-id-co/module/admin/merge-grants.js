// 可编辑项以提交为准。不可编辑项只从数据库原值保留，不接受客户端补授。
function mergeGrants(previous, submitted, editable, existing, onUnavailable) {
  const next = new Set()
  for (const id of submitted) {
    if (editable.has(id)) next.add(id)
    else onUnavailable(id, previous.has(id))
  }
  for (const id of previous) {
    if (!editable.has(id) && existing.has(id)) next.add(id)
  }
  return next
}

module.exports = { mergeGrants }
