async function checkLoginToken(context, token) {
  const payload = await context.uniIdCommon.checkToken(token, { autoRefresh: false })
  if (payload.errCode) throw payload
  if (Object.hasOwn(payload, 'ucsDelegation')) throw { errCode: 'uni-id-check-token-failed' }
  return payload
}

function revoked(user, payload) {
  return !user || user.is_deleted || (user.valid_token_date && (!payload.iat || payload.iat * 1000 < Number(user.valid_token_date)))
}

async function sessionRevoked(uid, payload) {
  const { data } = await uniCloud.database().collection('uni-id-users').where({ _id: uid })
    .field({ is_deleted: true, valid_token_date: true }).limit(1).get()
  return revoked(data[0], payload)
}

module.exports = { checkLoginToken, revoked, sessionRevoked }
