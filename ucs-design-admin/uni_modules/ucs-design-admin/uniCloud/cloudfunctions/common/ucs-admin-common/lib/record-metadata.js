function actorName(user) {
  return [user.nickname, user.username].find(value =>
    typeof value === 'string' && value.trim()
  )?.trim() || ''
}

function updateFields({ uid = '', name = '' } = {}, now = Date.now()) {
  return { update_id: uid, update_name: name, update_date: now }
}

function createFields({ uid = '', name = '' } = {}, now = Date.now()) {
  return {
    create_id: uid,
    create_name: name,
    create_date: now,
    ...updateFields({ uid, name }, now)
  }
}

function deleteFields({ uid, name }, now = Date.now()) {
  return { is_deleted: true, delete_id: uid, delete_name: name, delete_date: now }
}

function restoreFields(db) {
  return { is_deleted: false, delete_id: db.command.remove(), delete_name: db.command.remove(), delete_date: db.command.remove() }
}

module.exports = { actorName, createFields, updateFields, deleteFields, restoreFields }
