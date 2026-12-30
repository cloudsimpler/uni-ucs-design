const { test } = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const vm = require('node:vm')

function browser(overrides = {}) {
  const storage = new Map([
    ['uni_id_token', 'old'], ['uni_id_token_expired', Date.now() + 60000],
    ['ucs-admin-login-tenant-no', '00001'], ['ucs-admin-login-account', 'admin']
  ])
  const store = { isLogin: true, breadcrumbMenu: ['首页'], menuVersion: 0, userInfoVersion: 0 }
  const redirects = []
  const api = {
    getTenantContext: async () => ({ tenant: { tenant_no: '00001' } }),
    getCurrentMenus: async () => ({ data: [] })
  }
  let route = 'home'
  const context = {
    URL,
    store, clearTimeout, setTimeout, sessionStorage: new Map(),
    uniCloud: { importObject: () => api, getCurrentUserInfo: () => ({ uid: 'admin' }) },
    uni: {
      getStorageSync: key => storage.get(key), removeStorageSync: key => storage.delete(key),
      redirectTo: ({ url }) => redirects.push(url),
      reLaunch({ url, success }) {
        redirects.push(url)
        route = url.split('?')[0].slice(1)
        success()
      }
    },
    ref: value => ({ value }), computed: fn => fn, onLoad() {}, onBeforeUnmount() {},
    useTenantBrand: () => ({}), useTenantTheme() {}, ElMessage: { warning() {} },
    pagesJson: { pages: [{ path: 'home' }] }, getCurrentPages: () => [{ route }]
  }
  Object.assign(context, overrides)
  context.sessionStorage.getItem = key => context.sessionStorage.get(key)
  context.sessionStorage.setItem = (k, v) => context.sessionStorage.set(k, v)
  context.sessionStorage.removeItem = key => context.sessionStorage.delete(key)
  function load(file, names) {
    let source = fs.readFileSync(path.join(__dirname, '../uni_modules/ucs-design-admin', file), 'utf8')
    if (file.endsWith('.vue')) source = source.split('<script setup>')[1].split('</script>')[0]
    source = source.replace(/^import .*$/gm, '').replace(/^export /gm, '')
    Object.assign(context, vm.runInNewContext('(() => {\n' + source + '\nreturn {' + names + '} })()', context))
  }
  load('common/login-tenant.js', 'loginPath, getLoginRedirectUrl, isTenantNo, getLoginTenantNo')
  load('common/tenant-session.js', 'clearLocalSession, createTenantAdmin, setDelegationLoginGuard, setDelegation')
  load('common/session-errors.js', 'importTenantAdmin, requestResult, describeRequestError, describeLoginError, loginTenantMessages, showLoginError, tableLoadError, withSessionHandling, beginAdminSession, handleNeedLogin, retryLogin, leaveAdmin, logoutAdmin')
  load('common/navigation.js', 'loginEntryRoute, loadNavigation, normalizeMenuRoute, indexMenuPages, syncMenuRoute')
  load('loginPages/login/login.vue', 'entryError, routeOptions, resolveEntry, returnToLogin, options, switchInfo, checkTarget, returnToCurrent, verifiedTenant')
  context.options.tenant_no = '00001'
  return { context, storage, store, api, redirects }
}

test('侧栏在菜单先返回或登录先跳转时均能激活首页，并同步父级、面包屑和权限变化', async () => {
  const { reactive, computed, ref, watch, nextTick } = require('vue')
  for (const menusFirst of [true, false]) {
    const store = reactive({ isLogin: true, isCollapsed: false })
    const { context } = browser({ store })
    let after, dispose
    const router = {
      currentRoute: ref({ path: '/login', matched: menusFirst ? [{}] : [] }),
      afterEach(fn) { after = fn; return () => { after = null } }
    }
    context.syncMenuRoute({
      ...(menusFirst ? { router } : { config: { globalProperties: { $router: router } } }),
      onUnmount(fn) { dispose = fn }
    })
    assert.equal(store.currentMenuRoute, menusFirst ? '/login' : undefined)
    const show = path => after({ path })
    const source = fs.readFileSync(path.join(__dirname, '../uni_modules/ucs-design-admin/windows/left-window.vue'), 'utf8')
    const script = source.slice(source.indexOf('const menus ='), source.indexOf('const getCurrentMenus ='))
    const { menus, menuRef, activeKey, menuIndex } = vm.runInNewContext(script +
      '\n;({ menus, menuRef, activeKey, menuIndex })', {
        ...context, store, computed, ref, watch, nextTick, PROFILE_ROUTE: '/profile'
      })
    const tree = [
      { _id: 'index', name: '工作台', menu_type: 1, url: '/' },
      { _id: 'sys', name: '系统', children: [{ _id: 'users', name: '用户', menu_type: 1, url: 'users?id=2' }] }
    ]
    if (menusFirst) menus.value = tree
    else show('/')
    await nextTick()
    assert.equal(activeKey.value, '')
    menus.value = tree
    show('/')
    await nextTick()
    assert.equal(activeKey.value, 'index')
    assert.equal(store.breadcrumbMenu.join('/'), '工作台')
    assert.equal(menuIndex.value.get('index').url, '/home')
    assert.equal(menuIndex.value.get('users').url, '/users?id=2')
    show('/users?id=1')
    await nextTick()
    const opened = []
    menuRef.value = { open: key => opened.push(key) }
    await new Promise(resolve => setImmediate(resolve))
    assert.deepEqual(opened, ['sys'])
    assert.equal(store.breadcrumbMenu.join('/'), '系统/用户')
    after({ path: '/' }, null, { type: 4 })
    await nextTick()
    assert.equal(activeKey.value, 'users')
    assert.equal(store.breadcrumbMenu.join('/'), '系统/用户')
    menus.value = tree.slice(0, 1)
    await nextTick()
    assert.equal(activeKey.value, '')
    assert.equal(store.breadcrumbMenu.length, 0)
    dispose()
    assert.equal(after, null)
  }
})

test('登录错误按入口提示，后台权限和网络错误不受影响', () => {
  const { context: c } = browser()
  const denied = { errCode: 'uni-id-permission-denied' }
  assert.equal(c.describeRequestError(denied).message, '您没有执行此操作的权限')
  assert.equal(c.describeLoginError(denied).message, '当前账号无法登录，请联系管理员')
  for (const errCode of ['uni-id-password-error', 'uni-id-account-not-exists', 'uni-id-account-not-exists-in-current-app']) {
    assert.equal(c.describeLoginError({ errCode, errMsg: '账号属于其他租户' }).message, '账号、密码或租户号错误，请检查后重试')
  }
  assert.equal(c.describeLoginError({ code: 'ETIMEDOUT' }).kind, 'timeout')
  const messages = []
  c.ElMessage.warning = message => messages.push(['warning', message])
  c.ElMessage.error = message => messages.push(['error', message])
  c.showLoginError({ errCode: 'TENANT_DISABLED' })
  c.showLoginError({ errCode: 'TENANT_EXPIRED' }, 'sms')
  c.showLoginError({ errCode: 'ACCOUNT_NOT_AVAILABLE' }, 'sms')
  assert.deepEqual(messages, [
    ['warning', '当前租户已停用，请联系平台管理员'],
    ['warning', '当前租户已到期，请联系平台管理员'],
    ['error', '请检查手机号和租户号后重试']
  ])
})

test('请求分类隐藏技术细节，保留业务冲突和回收站提示', () => {
  const { context } = browser()
  const describe = context.describeRequestError
  for (const [error, kind] of [
    [new Error('Client network socket disconnected before secure TLS connection was established'), 'service'],
    [{ statusCode: 503 }, 'service'],
    [{ errMsg: '服务空间已欠费' }, 'service'],
    [{ code: 'ETIMEDOUT' }, 'timeout'],
    [{ statusCode: 429 }, 'rateLimit'],
    [{ errMsg: 'request:fail net::ERR_INTERNET_DISCONNECTED' }, 'network'],
    [{ errCode: 'MENU_ADMIN_FORBIDDEN', errMsg: '无权操作' }, 'permission'],
    [{ errCode: 'USER_ADMIN_FORBIDDEN', errMsg: '当前账号已停用或无权登录此应用' }, 'account']
  ]) {
    assert.equal(describe(error).kind, kind)
    assert.doesNotMatch(describe(error).message, /TLS|socket|欠费|request:fail/)
  }
  for (const errMsg of ['document is already exists', '调用云函数失败：Error: 500', '查询失败\n at handler']) {
    assert.equal(describe({ errMsg }, '操作失败').message, '操作失败')
  }
  const errMsg = '部门编码「YJKJ」对应的部门已删除，请前往回收站恢复'
  assert.equal(describe({ errMsg }).message, errMsg)
})

test('表格仅提示刷新，权限不足保留原因，全局异常仍提供恢复操作', () => {
  const { context } = browser()
  assert.equal(context.tableLoadError(new Error('ECONNRESET')), '数据加载失败，请刷新重试')
  assert.match(context.tableLoadError({ errCode: 'uni-id-permission-denied' }), /权限/)
  assert.equal(context.requestResult('service').retry, true)
})

test('侧栏与页面共享菜单请求，服务异常保留会话，重新加载后恢复', async () => {
  const { context, api, storage, store, redirects } = browser()
  let calls = 0
  api.getCurrentMenus = async () => {
    if (++calls === 1) throw new Error('ECONNRESET')
    return { data: [{ menu_type: 1, url: 'home' }] }
  }
  const first = context.loadNavigation()
  assert.equal(first, context.loadNavigation())
  await assert.rejects(first)
  assert.equal(storage.get('uni_id_token'), 'old')
  assert.deepEqual(redirects, [])
  store.menuVersion++
  const retry = context.loadNavigation()
  assert.equal(retry, context.loadNavigation())
  assert.equal((await retry).data[0].url, 'home')
  assert.equal(calls, 2)
})

test('业务请求遇到权限不足保留会话，登录失效自动返回租户登录页', async () => {
  const { context, api, storage, redirects } = browser()
  const client = context.importTenantAdmin()
  api.listUsers = async () => ({ errCode: 'USER_ADMIN_FORBIDDEN', errMsg: '权限不足' })
  await assert.rejects(client.listUsers())
  assert.equal(storage.get('uni_id_token'), 'old')
  api.listUsers = async () => ({ errCode: 'uni-id-token-expired' })
  await assert.rejects(client.listUsers())
  assert.equal(storage.has('uni_id_token'), false)
  assert.equal(redirects.length, 1)
  assert.match(redirects[0], /tenant_no=00001/)
})

test('旧请求不能清除新登录，失效会话清除代管及缓存并保留租户和账号', () => {
  const { context, storage, store, redirects } = browser()
  context.leaveAdmin('stale', 'session')
  assert.equal(storage.get('uni_id_token'), 'old')
  store.delegation = { sessionId: 'test' }
  context.sessionStorage.set('ucs-admin-delegation', 'test')
  context.leaveAdmin('old', 'session')
  assert.equal(store.delegation, null)
  assert.equal(context.sessionStorage.size, 0)
  assert.equal(store.isLogin, false)
  assert.equal(store.breadcrumbMenu.length, 0)
  assert.equal(store.menuVersion, 1)
  assert.equal(store.userInfoVersion, 1)
  assert.deepEqual([...storage.keys()], ['ucs-admin-login-tenant-no', 'ucs-admin-login-account'])
  assert.match(redirects[0], /tenant_no=00001/)
})

test('跨租户访问先检查目标，确认时重新校验，成功后仅退出一次', async () => {
  const { context: c, storage, api } = browser()
  c.options.tenant_no = '00002'
  let status = 'available', checked = 0, loggedOut = 0
  api.getLoginTenant = async ({ tenant_no }) => {
    checked++
    return { errCode: 0, tenant_no, name: '乙', login_status: status }
  }
  api.logout = async () => { loggedOut++; return { errCode: 0 } }
  await c.resolveEntry()
  assert.equal(c.switchInfo.value.target.name, '乙')
  assert.equal(loggedOut, 0)
  status = 'expired'
  await c.checkTarget(true)
  assert.match(c.switchInfo.value.error, /到期/)
  assert.equal(storage.get('uni_id_token'), 'old')
  assert.equal(loggedOut, 0)
  status = 'available'
  await c.checkTarget()
  await Promise.all([c.checkTarget(true), c.checkTarget(true)])
  assert.equal(checked, 4)
  assert.equal(loggedOut, 1)
  assert.equal(storage.has('uni_id_token'), false)
  assert.equal(c.switchInfo.value, null)
  assert.equal(c.routeOptions.value.tenant_no, '00002')
  assert.equal(c.verifiedTenant.value.name, '乙')
})

test('目标租户缺失、停用、产品包异常或网络失败时保留会话并可返回当前系统', async () => {
  for (const result of [{ errCode: 'TENANT_NOT_FOUND' }, 'disabled', 'unavailable', 'offline']) {
    const { context: c, storage, api, redirects } = browser()
    c.options.tenant_no = '00002'
    api.getLoginTenant = async () => {
      if (result === 'offline') throw new Error('offline')
      return result.errCode ? result : { errCode: 0, tenant_no: '00002', login_status: result }
    }
    await c.resolveEntry()
    assert.ok(c.switchInfo.value.error)
    assert.equal(c.switchInfo.value.available, false)
    await c.checkTarget(true)
    await c.returnToCurrent()
    assert.equal(storage.get('uni_id_token'), 'old')
    assert.deepEqual(redirects, ['/home'])
  }
})

test('入口异常返回登录清理本地会话，保留短链接目标租户和回跳路径', async () => {
  const { context, storage, api, redirects } = browser()
  context.options.tenant_no = '00002'
  context.options.uniIdRedirectUrl = '/home'
  api.getTenantContext = async () => { throw new Error('ECONNRESET') }
  await context.resolveEntry()
  assert.equal(context.entryError.value.title, '服务暂不可用')
  assert.equal(context.entryError.value.icon, 'error')
  assert.equal(storage.get('uni_id_token'), 'old')
  context.returnToLogin()
  assert.equal(context.entryError.value, null)
  assert.equal(storage.has('uni_id_token'), false)
  assert.equal(storage.has('uni_id_token_expired'), false)
  assert.equal(context.routeOptions.value.tenant_no, '00002')
  assert.equal(context.routeOptions.value.uniIdRedirectUrl, '/home')
  assert.deepEqual(redirects, [])
})

for (const method of ['getTenantContext', 'getCurrentMenus']) {
  test(method + ' 网络异常保留凭据，重试成功才进入后台', async () => {
    const { context, storage, api, redirects } = browser()
    const original = api[method]
    api[method] = async () => { throw new Error('offline') }
    await context.resolveEntry()
    assert.equal(context.entryError.value.title, '网络连接异常')
    assert.match(context.entryError.value.description, /重试/)
    assert.equal(storage.get('uni_id_token'), 'old')
    assert.deepEqual(redirects, [])
    api[method] = original
    await context.resolveEntry()
    assert.equal(context.entryError.value, null)
    assert.deepEqual(redirects, ['/home'])
  })
}

test('请求返回前凭据已被清除仍跳转，重复失效只跳转一次', async () => {
  const { context, storage, redirects } = browser()
  await assert.rejects(context.withSessionHandling(async () => {
    storage.delete('uni_id_token')
    throw { errCode: 'uni-id-check-token-failed' }
  }))
  context.leaveAdmin('old', 'session')
  assert.equal(redirects.length, 1)
  assert.equal(redirects[0], context.loginPath + '?tenant_no=00001&uniIdRedirectUrl=%2Fhome')
})

test('并发失效在跳转回调早于路由更新时只处理一次，旧请求和兜底不影响再次登录', async () => {
  const messages = []
  const { context, store, storage, redirects } = browser({ ElMessage: { warning: text => messages.push(text) } })
  const timers = []
  context.setTimeout = fn => timers.push(fn)
  context.uni.reLaunch = ({ url, success }) => { redirects.push(url); success() }
  const expired = { errCode: 'uni-id-token-expired' }
  const request = () => context.withSessionHandling(async () => expired)
  let resolveOld
  const old = context.withSessionHandling(() => new Promise(resolve => { resolveOld = resolve }))
  const results = await Promise.allSettled(Array.from({ length: 4 }, request))
  assert.ok(results.every(r => r.reason === expired))
  context.clearLocalSession()
  assert.deepEqual(messages, ['登录已失效，请重新登录'])
  assert.equal(store.menuVersion, 1)
  assert.equal(store.userInfoVersion, 1)
  assert.equal(redirects.length, 1)
  storage.set('uni_id_token', 'old')
  context.beginAdminSession()
  storage.delete('uni_id_token')
  timers[0]()
  resolveOld(expired)
  await assert.rejects(old)
  assert.equal(store.isLogin, true)
  assert.equal(redirects.length, 1)
  storage.set('uni_id_token', 'new')
  await assert.rejects(request())
  assert.equal(messages.length, 2)
  assert.equal(redirects.length, 2)
})

for (const sdkFirst of [true, false]) {
  test('SDK 登录通知与请求失效共用原租户和回跳地址，SDK 先到 ' + sdkFirst, async () => {
    const warnings = []
    const { context, storage, store, redirects } = browser({ ElMessage: { warning: msg => warnings.push(msg) } })
    storage.set('ucs-admin-login-tenant-no', '00000')
    storage.set('uni_id_token_expired', Date.now() - 1)
    store.delegation = { tenant_no: '00002' }
    const notify = () => context.handleNeedLogin({ uniIdRedirectUrl: '/home' })
    const pending = context.withSessionHandling(async () => ({ errCode: 'uni-id-token-expired' }))
    if (sdkFirst) notify()
    await assert.rejects(pending)
    notify()
    assert.deepEqual(redirects, [context.loginPath + '?tenant_no=00000&uniIdRedirectUrl=%2Fhome'])
    assert.equal(store.delegation, null)
    assert.equal(store.menuVersion, 1)
    assert.equal(warnings.length, 1)
  })
}

test('有效会话忽略迟到的 SDK 通知，未登录首次访问保留目标路径', () => {
  const { context, storage, redirects } = browser()
  const notify = () => context.handleNeedLogin({ uniIdRedirectUrl: '/users?id=2' })
  notify()
  assert.equal(redirects.length, 0)
  assert.equal(storage.get('uni_id_token'), 'old')
  storage.clear()
  notify()
  assert.deepEqual(redirects, [context.loginPath + '?uniIdRedirectUrl=%2Fusers%3Fid%3D2'])
})

for (const mode of ['fail', 'timeout']) {
  test('登录跳转异常使用浏览器备用路径 ' + mode, () => {
    const { context, redirects } = browser()
    let timeout
    context.setTimeout = fn => { timeout = fn }
    context.window = { location: { href: 'https://example.org/admin/?tenant_no=00002#/home', replace: url => redirects.push(url) } }
    context.uni.reLaunch = options => { if (mode === 'fail') options.fail() }
    context.leaveAdmin('old', 'account')
    timeout()
    assert.deepEqual(redirects, ['https://example.org/admin/#' + context.loginPath])
  })
}

test('快速退出取消遮罩，慢请求只显示一次全屏 Loading，失败后关闭', async () => {
  for (const slow of [false, true]) {
    const timers = new Map()
    let requests = 0, shown = 0, closed = 0, finish
    const { context, api, redirects } = browser({
      setTimeout(fn, delay) { timers.set(delay, fn); return delay },
      clearTimeout(delay) { timers.delete(delay) },
      ElLoading: { service(options) {
        assert.equal(options.fullscreen, true)
        assert.equal(options.lock, true)
        assert.equal(options.background, 'var(--el-mask-color)')
        shown++
        return { close() { closed++ } }
      } }
    })
    api.logout = () => new Promise(resolve => { requests++; finish = resolve })
    const pending = context.logoutAdmin()
    const repeated = context.logoutAdmin()
    assert.equal(requests, 1)
    assert.equal(shown, 0)
    if (slow) timers.get(200)()
    finish({ errCode: slow ? 'ECONNRESET' : 0 })
    await Promise.all([pending, repeated])
    assert.equal(shown, slow ? 1 : 0)
    assert.equal(closed, shown)
    assert.equal(timers.size, 0)
    assert.equal(redirects.length, 1)
  }
})

test('网络异常仍可退出本机，保留登录租户', async () => {
  const { context, storage, redirects, api } = browser()
  api.logout = async () => { throw new Error('offline') }
  await context.logoutAdmin()
  assert.equal(storage.has('uni_id_token'), false)
  assert.deepEqual(redirects, [context.loginPath + '?tenant_no=00001'])
})

test('确认凭据失效后停留在租户登录页', async () => {
  const { context, storage, api, redirects } = browser()
  api.getTenantContext = async () => ({ errCode: 'uni-id-token-expired' })
  await context.resolveEntry()
  assert.equal(context.routeOptions.value.tenant_no, '00001')
  assert.equal(storage.has('uni_id_token'), false)
  assert.deepEqual(redirects, [])
})

test('登录和代管同时过期时保留原页面，只清理一次并跳转登录', async () => {
  for (const staff of [false, true]) for (const trigger of ['timer', 'request', 'response']) {
    const warnings = []
    let timer
    const { context, storage, store, api, redirects } = browser({
      Date: class extends Date { static now() { return 10000 } },
      setTimeout(fn) { timer = fn }, clearTimeout() {},
      ElMessage: { warning: text => warnings.push(text) }
    })
    const tokenExpired = trigger === 'response' ? 70000 : 10000
    const parent = { delegationToken: 'tenant', tokenExpired }
    context.setDelegation(staff ? { userDelegationToken: 'staff', parent, tokenExpired } : parent)
    storage.set('uni_id_token_expired', 10999)
    const stale = timer
    api.getCurrentMenus = async () => ({ errCode: 'TENANT_SESSION_INVALID' })
    if (trigger === 'timer') timer()
    else await assert.rejects(context.importTenantAdmin().getCurrentMenus(), { errCode: 'uni-id-token-expired' })
    stale()
    context.handleNeedLogin({ uniIdRedirectUrl: '/wrong' })
    assert.deepEqual(redirects, [context.loginPath + '?tenant_no=00001&uniIdRedirectUrl=%2Fhome'])
    assert.equal(store.userInfoVersion, 1)
    assert.equal(store.delegation, null)
    assert.equal(context.sessionStorage.size, 0)
    assert.equal(warnings.length, 1)
  }
})

test('路由延后注入时只订阅一次，忽略失败导航并在卸载时停止等待', () => {
  const { context, store } = browser()
  let pending, dispose, navigate, subscriptions = 0
  context.setTimeout = fn => { pending = fn; return 1 }
  context.clearTimeout = () => { pending = undefined }
  const app = { router: {}, config: { globalProperties: {} }, onUnmount(fn) { dispose = fn } }
  context.syncMenuRoute(app)
  context.syncMenuRoute(app)
  assert.equal(typeof pending, 'function')
  app.config.globalProperties.$router = {
    currentRoute: { path: '/users?foo=1' },
    afterEach(fn) { navigate = fn; subscriptions++; return () => subscriptions-- }
  }
  pending()
  context.syncMenuRoute(app)
  assert.equal(subscriptions, 1)
  assert.equal(store.currentMenuRoute, '/users')
  navigate({ path: '/blocked' }, {}, new Error('cancelled'))
  assert.equal(store.currentMenuRoute, '/users')
  dispose()
  assert.equal(subscriptions, 0)
  delete app.config.globalProperties.$router
  context.syncMenuRoute(app)
  dispose()
  assert.equal(pending, undefined)
})
