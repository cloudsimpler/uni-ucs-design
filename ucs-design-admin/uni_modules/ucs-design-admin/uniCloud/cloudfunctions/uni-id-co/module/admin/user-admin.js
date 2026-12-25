const { readByIds } = require('ucs-admin-common').tenantScope
const { ACCOUNT_TYPE, accountTypeOf, hasManagementIdentity, hasAccountType } = require('ucs-admin-common').accountTypes
const { rejectRootInput, assertRootChange } = require('./root-admin')
const { canEnter } = require('ucs-admin-common').userDelegation
const { PLATFORM_TENANT_ID } = require('ucs-admin-common').platformTenant
const fail = (errMsg, errCode = 'USER_ADMIN_INVALID') => {
  throw { errCode, errMsg }
}
const validatePagination = (current, size) => {
  if (!Number.isInteger(current) || current < 1 || current > 100000 ||
      !Number.isInteger(size) || size < 1 || size > 100) fail('分页参数不正确')
}
async function queryLoginLogs(db, targetId, paginated, pagination) {
  const { current, size } = pagination
  const cmd = db.command
  const query = db.collection('uni-id-log').where({ user_id: targetId, type: cmd.neq('user-delegation') })
  if (paginated) {
    pagination.count = (await query.count()).total
    pagination.current = Math.min(current, Math.max(1, Math.ceil(pagination.count / size)))
  }
  const result = await query
    .field({ _id: true, create_date: true, type: true, ip: true, state: true, appid: true })
    .orderBy('create_date', 'desc').orderBy('_id', 'desc')
    .skip(paginated ? (pagination.current - 1) * size : 0).limit(paginated ? size : 20).get()
  const ids = [...new Set(result.data.map(log => log.appid).filter(Boolean))]
  if (ids.length) {
    const where = { appid: cmd.in(ids) }
    const apps = db.appCatalog ? db.appCatalog(where) : db.collection('ucsdb-app-list').where(where)
    const { data } = await apps.field({ appid: true, name: true }).limit(ids.length).get()
    const names = new Map(data.map(app => [app.appid, app.name]))
    for (const log of result.data) log.app_name = names.get(log.appid) || ''
  }
  return result
}
const equalSet = (a = [], b = []) => JSON.stringify([...a].sort()) === JSON.stringify([...b].sort())
// 未限制应用与禁止全部应用（空数组）含义不同。
const equalApps = (a, b) => (Array.isArray(a) && Array.isArray(b) ? equalSet(a, b) : a === b)
const allowsApp = (apps, appId) => apps == null || (Array.isArray(apps) && (apps.includes('*') || apps.includes(appId)))
const { actorName, deleteFields, restoreFields } = require('ucs-admin-common').recordMetadata

const fields = Object.fromEntries(
  [
    '_id',
    'is_root',
    'account_type',
    'username',
    'nickname',
    'avatar',
    'gender',
    'department_id',
    'mobile',
    'email',
    'role',
    'status',
    'dcloud_appid',
    'register_date',
    'last_login_date',
    'last_login_ip'
  ].map((key) => [key, true])
)

function createUserAdmin({ db, uid, appId, accountType = ACCOUNT_TYPE.SYSTEM }) {
  if (![ACCOUNT_TYPE.SYSTEM, ACCOUNT_TYPE.COMMUNITY].includes(accountType)) fail('账号管理类型不正确')
  const customer = accountType === ACCOUNT_TYPE.COMMUNITY
  const suffix = customer ? 'UNI_ID_CUSTOMERS' : 'UNI_ID_USERS'
  const assertAccountType = (user) => {
    if (user && !hasAccountType(user, accountType)) fail('该账号不属于当前管理范围', 'USER_ADMIN_FORBIDDEN')
  }
  const cmd = db.command
  const users = db.collection('uni-id-users')
  const getUser = async (id) => {
    const { data } = await users.doc(id).get()
    const row = Array.isArray(data) ? data[0] : data
    return row?.is_deleted === false ? row : null
  }
  const all = async (name, where = {}, projection) => {
    const result = []
    for (let offset = 0; offset < 5000; offset += 100) {
      const source = name === 'ucsdb-app-list' && db.appCatalog ? db.appCatalog(where) : db.collection(name).where(where)
      let query = source.orderBy('_id', 'asc').skip(offset).limit(100)
      if (projection) query = query.field(projection)
      const { data } = await query.get()
      result.push(...data)
      if (data.length < 100) return result
    }
    fail('选项超过 5000 条，请联系管理员整理数据')
  }
  const authorize = async (write = false) => {
    if (!uid) fail('请先登录', 'USER_ADMIN_UNAUTHORIZED')
    const scope = db.tenantActor
    const user = scope?.user || await getUser(uid)
    const tenantId = scope?.tenantId ?? user?.tenant_id
    if (!tenantId || !user || user.is_deleted || !hasManagementIdentity(user) || (user.status || 0) !== 0 || !allowsApp(user.dcloud_appid, appId))
      fail('当前账号已停用或无权登录此应用', 'USER_ADMIN_FORBIDDEN')
    const isPlatform = tenantId === PLATFORM_TENANT_ID
    const isAdmin = scope ? scope.isAdmin : isPlatform && (user.role || []).includes('admin')
    const roles = !scope && !isAdmin && user.role?.length ? await all('uni-id-roles', { is_deleted: false, tenant_id: tenantId, role_id: cmd.in(user.role) }) : []
    const permissions = scope?.permissions || [...new Set(roles.flatMap(role => role.permission || []))]
    const auth = { uid, name: scope?.name ?? actorName(user), isAdmin, isPlatform, permissions,
      canManageAdmin: isAdmin || (!isPlatform && scope?.packageAdministrator === true),
      apps: scope ? scope.apps : user.dcloud_appid, menuIds: scope?.menuIds || [...new Set(roles.flatMap(role => role.menu_ids || []))],
      create: isAdmin || permissions.includes(`CREATE_${suffix}`),
      update: isAdmin || permissions.includes(`UPDATE_${suffix}`),
      delete: isAdmin || permissions.includes(`DELETE_${suffix}`),
      recycle: isAdmin || permissions.includes('READ_' + suffix + '_RECYCLE'),
      restore: isAdmin || permissions.includes('RESTORE_' + suffix),
      readLogs: isAdmin || permissions.includes(customer ? 'READ_CUSTOMER_LOG' : 'READ_UNI_ID_USERS') }
    auth.resetPassword = !customer && auth.update
    if (customer) {
      auth.create = false
      auth.status = isAdmin || permissions.includes('UPDATE_CUSTOMER_STATUS')
    }
    auth.delegate = !customer && Boolean(canEnter(scope))
    const action = write === true ? 'update' : write
    if (action ? !auth[action] : !isAdmin && !permissions.includes(`READ_${suffix}`))
      fail('没有此项用户管理权限', 'USER_ADMIN_FORBIDDEN')
    return auth
  }
  const roleOption = (role, auth) => ({
    role_id: role.role_id, role_name: role.role_name,
    assignable: role.role_id !== 'admin' || auth.canManageAdmin
  })
  const builtin = { role_id: 'admin', role_name: '超级管理员', assignable: true }
  const validateChange = async (params, old, authorized, { statusAction = false } = {}) => {
    rejectRootInput(params)
    if (Object.prototype.hasOwnProperty.call(params, 'id_card')) fail('已移除身份证号字段，不支持录入')
    if (params.account_type !== undefined) fail('账号类型由管理入口指定，不允许修改')
    if (customer) {
      if (!params.uid) fail('客户账号请通过客户端注册')
      const allowed = ['uid', 'avatar', 'nickname', 'gender', 'mobile', 'email', 'status']
      if (Object.keys(params).some(key => !allowed.includes(key))) fail('客户管理仅支持修改基础资料和账号状态')
    }
    const resetOnly = params.password !== undefined && Object.keys(params).every(key => ['uid', 'password'].includes(key))
    const auth = authorized || await authorize(params.uid ? (resetOnly ? 'resetPassword' : 'update') : 'create')
    if ((old?.role?.includes('admin') || Array.isArray(params.role) && params.role.includes('admin')) && !auth.canManageAdmin)
      fail('没有维护管理员账号或授予管理员角色的权限', 'USER_ADMIN_FORBIDDEN')
    if (params.uid && params.password !== undefined && !auth.resetPassword) fail('没有重置密码权限', 'USER_ADMIN_FORBIDDEN')
    if (params.uid && (!old || old.is_deleted)) fail('用户不存在或已被删除', 'USER_ADMIN_NOT_FOUND')
    assertAccountType(old)
    if (old) assertRootChange(old, { role: params.role, status: params.status, dcloud_appid: params.authorizedApp, mobile: params.mobile, email: params.email })
    if (params.status !== undefined) {
      if (!statusAction) fail('请通过账号状态操作禁用或恢复账号')
      if (old?.is_root || old?._id === uid) fail('不能禁用或恢复初始管理员或当前登录账号', 'USER_ADMIN_FORBIDDEN')
      if (![0, 1].includes(params.status) || ![0, 1].includes(old?.status || 0)) fail('此账号状态不支持禁用或恢复')
    }
    for (const [key, max] of Object.entries({ username: 80, nickname: 100, mobile: 20, email: 100, password: 64 })) {
      if (params[key] !== undefined && (typeof params[key] !== 'string' || params[key].length > max))
        fail('账号资料或密码长度不正确')
    }
    if ((!params.uid || params.nickname !== undefined) && !params.nickname?.trim())
      fail(customer ? '请输入昵称' : '请输入姓名')
    if (!customer && params.mobile !== undefined && !params.mobile.trim()) fail('请输入手机号')
    if (!params.uid || accountType === ACCOUNT_TYPE.SYSTEM) {
      // Partial actions (avatar upload, password reset, status changes) omit profile fields.
      if ((!params.uid || params.gender !== undefined) && !(old?.is_root && params.gender === 0) && ![1, 2].includes(params.gender)) fail('请选择男或女')
    }
    if (params.mobile && !/^1\d{10}$/.test(params.mobile)) fail('请输入有效的 11 位手机号')
    if (params.gender !== undefined && ![0, 1, 2].includes(params.gender)) fail('性别不正确')
    if (params.avatar !== undefined && (typeof params.avatar !== 'string' || params.avatar.length > 2048 ||
      (params.avatar !== '' && !/^(https?:\/\/|cloud:\/\/)[^\s]+$/i.test(params.avatar)))) fail('头像文件地址无效，请重新上传图片')
    for (const key of ['role', 'authorizedApp']) {
      const value = params[key]
      if (
        value !== undefined &&
        (!Array.isArray(value) ||
          value.length > 100 ||
          value.some((x) => typeof x !== 'string' || !x.trim() || x.length > 100))
      )
        fail('角色或应用授权格式不正确')
    }
    if (params.role !== undefined && !equalSet(params.role, old?.role)) {
      if (!auth.update) fail('绑定角色需要编辑系统用户权限', 'USER_ADMIN_FORBIDDEN')
      const roleIds = [...new Set(params.role.filter(id => !auth.isPlatform || id !== 'admin'))]
      if (roleIds.length && (await all('uni-id-roles', { role_id: cmd.in(roleIds) }, { role_id: true })).length !== roleIds.length)
        fail('所选角色已不存在，请刷新后重新选择')
    }
    const departmentId = params.department_id
    if (departmentId !== undefined) {
      if (typeof departmentId !== 'string' || departmentId.length > 100 || departmentId.trim() !== departmentId)
        fail('所属部门格式不正确')
      if (departmentId) {
        const departments = await all('ucsdb-department')
        if (!departments.some(row => row._id === departmentId)) fail('所选部门已不存在，请刷新后重新选择')
        if (old?.department_id !== departmentId && !require('./department-admin').effectiveEnabled(departments, departmentId))
          fail('所选部门或上级部门已停用')
      }
    }
    if (params.authorizedApp !== undefined) {
      const ids = [...new Set(params.authorizedApp.filter(id => id !== '*' && id !== appId && !(old?.dcloud_appid || []).includes(id)))];
      if (ids.length && (await all('ucsdb-app-list', { appid: cmd.in(ids) })).length !== ids.length)
        fail('所选应用已不存在，请刷新后重新选择');
    }
    if (!auth.isAdmin) {
      if (params.authorizedApp !== undefined && !equalApps(params.authorizedApp, old?.dcloud_appid)) {
        if (auth.apps != null && !auth.apps.includes('*') && params.authorizedApp.some(id => !auth.apps.includes(id)))
          fail('不能授予本人未获授权的应用', 'USER_ADMIN_FORBIDDEN')
      }
    }
    if (!old) return
    if (old._id === uid && params.password !== undefined)
      fail('请通过个人账号的修改密码功能修改自己的密码')
    assertRootChange(old, { role: params.role, status: params.status, dcloud_appid: params.authorizedApp })
  }
  const sessionChanged = (params, old) =>
    Boolean(params.password) ||
    (params.status !== undefined && params.status !== (old.status || 0)) ||
    (params.role !== undefined && !equalSet(params.role, old.role)) ||
    (params.authorizedApp !== undefined && !equalApps(params.authorizedApp, old.dcloud_appid))

  async function recycle({ uid: targetId } = {}, restore = false) {
    if (typeof targetId !== 'string' || !targetId || targetId.length > 100) fail('用户 ID 不正确')
    const auth = await authorize(restore ? 'restore' : 'delete')
    if (targetId === uid) fail('不能删除当前登录的账号', 'USER_ADMIN_FORBIDDEN')
    if (!restore && !customer && (await all('ucsdb-department', { manager_uid: targetId })).length)
      fail('该用户是部门负责人，请先更换负责人')
    const transaction = await db.startTransaction()
    try {
      const target = transaction.collection('uni-id-users').doc(targetId)
      const { data } = await target.get()
      const user = Array.isArray(data) ? data[0] : data
      if (!user || user.is_deleted !== restore) fail('账号不存在或状态已变更', 'USER_ADMIN_NOT_FOUND')
      assertAccountType(user)
      if (user.is_root) fail('初始超级管理员不可删除', 'USER_ADMIN_FORBIDDEN')
      if (restore && !customer) {
        const roles = (user.role || []).filter(id => !auth.isPlatform || id !== 'admin')
        if (user.role?.includes('admin') && !auth.canManageAdmin) fail('没有恢复管理员的权限', 'USER_ADMIN_FORBIDDEN')
        if (roles.length && (await all('uni-id-roles', { role_id: cmd.in(roles) })).length !== roles.length)
          fail('原角色已失效，无法恢复')
        if (user.department_id && !(await all('ucsdb-department', { _id: user.department_id })).length)
          fail('原部门已失效，无法恢复')
      }
      await target.update({
        ...(restore ? restoreFields(auth) : deleteFields(auth)),
        token: [], valid_token_date: Date.now()
      })
      await transaction.commit()
      return { errCode: 0, deleted: !restore }
    } catch (error) {
      await transaction.rollback().catch(() => {})
      throw error
    }
  }
  return {
    authorize,
    getUser,
    validateChange,
    sessionChanged,
    removeAccount: params => recycle(params),
    restoreAccount: params => recycle(params, true),
    async detail({ uid: targetId, view, current = 1, size = 20 } = {}) {
      const auth = await authorize()
      if (typeof targetId !== 'string' || !targetId || targetId.length > 100) fail('用户 ID 不正确')
      const user = await getUser(targetId)
      if (!user) fail('用户不存在或已被删除', 'USER_ADMIN_NOT_FOUND')
      assertAccountType(user)
      const paginated = view === 'logs'
      if (paginated) validatePagination(current, size)
      const readLogs = async () => {
        const logsAllowed = auth.readLogs
        let logs = [], logsError = ''
        const pagination = { current, size, count: 0 }
        if (logsAllowed) {
          try {
            const result = await queryLoginLogs(db, targetId, paginated, pagination)
            logs = result.data
          } catch { logsError = '登录日志加载失败，请重试' }
        }
        return paginated ? { logsAllowed, logs, logsError, pagination } : { logsAllowed, logs, logsError }
      }
      if (paginated) return { errCode: 0, ...await readLogs() }
      const allowed = [...Object.keys(fields), 'avatar', 'gender', 'comment', 'register_ip', 'mobile_confirmed', 'email_confirmed', 'my_invite_code', 'inviter_uid', 'invite_time']
      const data = Object.fromEntries(allowed.filter(key => user[key] !== undefined).map(key => [key, user[key]]))
      data.account_type = accountTypeOf(user)
      data.realname = {
        status: user.realname_auth?.auth_status ?? 0,
        type: user.realname_auth?.type,
        date: user.realname_auth?.auth_date
      }
      const bound = value => typeof value === 'string' ? Boolean(value.trim()) : Boolean(value && Object.values(value).some(Boolean))
      data.bindings = [
        { name: '微信', bound: bound(user.wx_openid) || bound(user.wx_unionid) },
        { name: '支付宝', bound: bound(user.ali_openid) },
        { name: 'Apple', bound: bound(user.apple_openid) },
        { name: 'QQ', bound: bound(user.qq_openid) || bound(user.qq_unionid) }
      ]
      if (view === 'profile') return { errCode: 0, data, auth }
      const roleIds = customer ? [] : (user.role || []).filter(id => !auth.isPlatform || id !== 'admin')
      const roles = roleIds.length ? await all('uni-id-roles', { role_id: cmd.in(roleIds) }, { role_id: true, role_name: true, permission: true }) : []
      data.roleDetails = (customer ? [] : user.role || []).map(id => {
        if (id === 'admin' && auth.isPlatform) return { role_id: id, role_name: '超级管理员', permission: [], allPermissions: true }
        const role = roles.find(item => item.role_id === id)
        return role ? { ...role, packagePermissions: id === 'admin' }
          : { role_id: id, role_name: id, permission: [], missing: true }
      })
      return { errCode: 0, data, auth, ...await readLogs() }
    },
    async list({ current = 1, size = 20, keyword = '', status = '' } = {}, deleted = false) {
      const auth = await authorize(deleted ? 'recycle' : false)
      validatePagination(current, size)
      if (typeof keyword !== 'string' || keyword.length > 80)
        fail('筛选条件不正确')
      const filters = [{ account_type: accountType, is_deleted: deleted }]
      if (keyword.trim()) {
        const regex = new RegExp(keyword.trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i')
        filters.push(customer && !deleted ? { mobile: regex } : cmd.or([
          { username: new RegExp(regex.source) }, { nickname: regex }, { mobile: regex }
        ]))
      }
      if (status !== '') {
        if (!Number.isInteger(status) || status < 0 || status > 4) fail('用户状态不正确')
        filters.push(status === 0 ? cmd.or([{ status: 0 }, { status: cmd.exists(false) }]) : { status })
      }
      const where = cmd.and(filters)
      const count = (await users.where(where).count()).total
      const page = Math.min(current, Math.max(1, Math.ceil(count / size)))
      const { data } = await users
        .where(where)
        .field(deleted ? { _id: true, username: true, nickname: true, mobile: true, department_id: true, register_date: true, delete_name: true, delete_date: true } : fields)
        .orderBy(deleted ? 'delete_date' : 'register_date', 'desc')
        .orderBy('_id', 'asc')
        .skip((page - 1) * size)
        .limit(size)
        .get()
      const roles = []
      if (!customer && !deleted) {
        const ids = data.flatMap(user => user.role || []).filter(id => !auth.isPlatform || id !== 'admin')
        const matched = await readByIds(db, 'uni-id-roles', 'role_id', ids)
        for (const role of matched) roles.push(roleOption(role, auth))
        if (auth.isPlatform && auth.isAdmin && data.some(user => user.role?.includes('admin'))) roles.push(builtin)
      }
      return { errCode: 0, roles, data: data.map(user => ({ ...user, account_type: accountTypeOf(user) })), pagination: { current: page, size, count }, auth }
    },
    async roleOptions({ current = 1, size = 20, keyword = '' } = {}) {
      const auth = await authorize()
      if (customer) fail('没有此项用户管理权限', 'USER_ADMIN_FORBIDDEN')
      validatePagination(current, size)
      if (typeof keyword !== 'string' || keyword.length > 100) fail('筛选条件不正确')
      const pattern = keyword.trim() && new RegExp(keyword.trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i')
      const filters = [{ is_deleted: false }]
      if (pattern) filters.push(cmd.or([{ role_name: pattern }, { role_id: pattern }]))
      // 平台内置角色占首位，后续页的数据库偏移量需扣除这一项。
      if (auth.isPlatform) filters.push({ role_id: cmd.neq('admin') })
      const pinned = auth.isPlatform && auth.isAdmin && (!pattern || pattern.test(builtin.role_name) || pattern.test(builtin.role_id)) ? 1 : 0
      const query = () => db.collection('uni-id-roles').where(cmd.and(filters))
      const count = (await query().count()).total + pinned
      current = Math.min(current, Math.max(1, Math.ceil(count / size)))
      const data = pinned && current === 1 ? [builtin] : []
      if (size > data.length) {
        const result = await query().field({ role_id: true, role_name: true }).orderBy('role_id', 'asc')
          .skip(Math.max(0, (current - 1) * size - pinned)).limit(size - data.length).get()
        for (const role of result.data) data.push(roleOption(role, auth))
      }
      return { errCode: 0, data, pagination: { current, size, count } }
    },
    async options({ apps: includeApps = true, departments: includeDepartments = true } = {}) {
      const auth = await authorize()
      const [apps, departments] = await Promise.all([
        includeApps ? all('ucsdb-app-list', {}, { appid: true, name: true }) : [],
        customer || !includeDepartments ? [] : all('ucsdb-department', {}, { _id: true, name: true, department_code: true, parent_id: true, sort: true, enabled: true })
      ])
      return { errCode: 0, auth, apps, departments }
    }
  }
}
module.exports = { createUserAdmin, queryLoginLogs, validatePagination }
