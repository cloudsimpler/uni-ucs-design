async function checkLoginToken(context, token) {
  const payload = await context.uniIdCommon.checkToken(token, { autoRefresh: false })
  if (payload.errCode) throw payload
  if (Object.hasOwn(payload, 'ucsDelegation')) throw { errCode: 'uni-id-check-token-failed' }
  return payload
}

module.exports = { checkLoginToken }
