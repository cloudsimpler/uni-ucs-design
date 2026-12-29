const isPageScope = value => ['product', 'platform', 'builtin'].includes(value)

const isGrantPage = row => row.menu_type === 1 && isPageScope(row.feature_scope)
const isEffectiveProductPage = (row, selected) => row.menu_type === 1 && row.feature_scope === 'product' &&
  row.enable !== false && selected.has(row.menu_id)

const isBuiltinPage = row => row.menu_type === 1 && row.feature_scope === 'builtin'

function withDirectories(rows, includePage) {
  const directories = new Map(rows.filter(row => row.menu_type === 0).map(row => [row.menu_id, row]))
  const visible = new Set()
  for (const page of rows) {
    if (page.menu_type !== 1 || !includePage(page)) continue
    visible.add(page.menu_id)
    let parent = directories.get(page.parent_id)
    while (parent && !visible.has(parent.menu_id)) {
      visible.add(parent.menu_id)
      parent = directories.get(parent.parent_id)
    }
  }
  return visible
}

// 展示范围包含内置页面及其目录，不改变可分配页面集合。
function authorizationMenus(rows, pageIds) {
  const visible = withDirectories(rows, page => isBuiltinPage(page) || pageIds.has(page.menu_id))
  return rows.filter(row => visible.has(row.menu_id))
}

function classifyPages(rows) {
  const product = new Set(rows.filter(row => row.menu_type === 1 && row.feature_scope === 'product').map(row => row.menu_id))
  return { product, productMenus: withDirectories(rows, page => product.has(page.menu_id)) }
}

async function readMenuCatalog(db) {
  const rows = []
  for (let offset = 0; offset < 5000; offset += 100) {
    const { data } = await db.collection('ucsdb-admin-menus').where({ is_deleted: false })
      .orderBy('_id', 'asc').skip(offset).limit(100).get()
    rows.push(...data)
    if (data.length < 100) return rows
  }
  throw { errCode: 'TENANT_INVALID', errMsg: '菜单超过 5000 条，请联系管理员整理' }
}

module.exports = { isGrantPage, isEffectiveProductPage, authorizationMenus, isBuiltinPage, classifyPages, isPageScope, readMenuCatalog }
