# ucs-admin-common

供同一 uniCloud 服务空间内的后台业务云对象使用。模块负责解析登录与代管身份，提供按租户隔离的数据库入口，以及分页、编码防重和回收站工具。业务方法负责操作鉴权、输入校验和租户内的数据范围。

| 任务 | 入口 |
| --- | --- |
| 创建请求上下文 | [createContext](#创建业务上下文) |
| 判断当前身份、授权和代管状态 | [身份与权限](#身份与权限) |
| 读写业务表、维护审计信息、使用事务 | [数据库访问](#数据库访问) |
| 规范编码并处理唯一冲突 | [businessCode 与 writeUnique](#编码与唯一性) |
| 查询主列表、查看回收站、恢复记录 | [listPage、listDeleted 与 restore](#分页与回收站) |
| 处理调用失败 | [异常处理](#异常处理) |

## 安装与接入

模块依赖 [uni-id-common 和 uni-config-center](package.json)，与 `uni-id-co` 共用 uni-id 配置。按调用方所在目录，在云对象的 `package.json` 中配置 `dependencies`。以下示例适用于项目根目录下的 `uniCloud-alipay/cloudfunctions/product-co/`。

```json
{
  "dependencies": {
    "ucs-admin-common": "file:../../../uni_modules/ucs-design-admin/uniCloud/cloudfunctions/common/ucs-admin-common"
  }
}
```

若云对象位于本模块的 `uniCloud/cloudfunctions/` 下，与 `common/` 同级，依赖路径改为 `file:../common/ucs-admin-common`。先部署公共模块及其依赖，再部署引用它的云对象。修改公共模块后同步更新调用方。

## 商品查询示例

以下示例仅实现商品列表。假定业务表为 `product`，菜单为 `business_products`，已配置基础查询权限 `READ_PRODUCT` 和对应操作权限。启用回收站前请先核对[商品 Schema](../../../../templates/business/database/product.schema.json)及已有记录的删除标记。

```js
const { createContext, listPage } = require('ucs-admin-common')

const TABLE = 'product'
const permissions = {
  read: 'READ_PRODUCT',
  create: 'CREATE_PRODUCT',
  update: 'UPDATE_PRODUCT',
  delete: 'DELETE_PRODUCT'
}

module.exports = {
  async _before() {
    this.admin = await createContext(this, {
      collections: [TABLE],
      softDelete: [TABLE]
    })
  },

  async listProducts(params = {}) {
    const admin = this.admin
    admin.checkPermission(permissions.read)
    const result = await listPage(
      admin.db, TABLE, params, ['name', 'product_code'],
      [['create_date', 'desc'], ['_id', 'asc']],
      { projection: { _id: true, name: true, product_code: true, create_date: true } }
    )
    const auth = Object.fromEntries(
      Object.entries(permissions).map(([key, id]) => [key, admin.hasPermission(id)])
    )
    return { errCode: 0, ...result, auth }
  }
}
```

示例允许有查询权限的用户查看本租户全部商品。若只允许查看本人或部门数据，还需给 `listPage` 传入服务端构造的 `where`，并在详情、写入、回收和恢复时执行相同的范围限制。完整实现见[商品云对象](../../../../templates/business/cloudfunctions/product-co/index.obj.js)。

## 创建业务上下文

在云对象的 `_before` 中执行 `this.admin = await createContext(this, options)`。第一个参数是当前云对象实例。每次请求独立创建上下文，不跨请求缓存身份。下文用 `admin` 表示返回的上下文。

| 选项 | 默认值 | 约束 |
| --- | --- | --- |
| `collections` | `[]` | 允许访问的业务集合名数组。为空时不能访问任何业务表 |
| `softDelete` | `[]` | 启用软删除的集合名数组，必须是 `collections` 的子集 |

两项均由服务端固定声明，元素必须是非空字符串。只列出当前业务需要的表，排除系统表和共享表。模块校验集合是否在声明范围内，不能替开发者判断某个集合是否适合开放。

[上下文入口](index.js)要求请求携带登录令牌、应用标识和平台信息。前端使用 [importTenantAdmin('product-co')](../../../../common/session-errors.js) 调用，业务参数放在第一个位置，第二个位置保留给[代管凭证](../../../../common/tenant-session.js)。

| 请求身份 | 第二个参数 |
| --- | --- |
| 普通登录 | 省略 |
| 租户代管 | 租户代管令牌字符串 |
| 员工代管 | `{ userDelegationToken }`，嵌套租户代管时同时传入 `tenantDelegationToken` |

## 身份与权限

### 上下文属性

| 属性 | 含义 |
| --- | --- |
| `uid` | 当前有效用户 ID，员工代管时为目标用户 ID |
| `tenantId`、`tenantNo` | 有效租户的文档主键和五位租户号。业务表用前者作为 `tenant_id` |
| `roles`、`permissions` | 当前身份携带的角色和权限标识。租户代管时角色数组可能为空 |
| `isAdmin` | 当前有效身份是否具备平台全权。企业管理员为 `false` |
| `isPlatform` | 当前有效租户是否为系统平台。普通平台账号也可为 `true` |
| `isDelegated` | 当前是否处于租户代管或员工代管 |
| `actor` | 实际登录人的 `{ uid, name }`，用于审计 |
| `db` | 受集合白名单、租户范围和软删除配置约束的数据库入口 |

### 操作鉴权

| 方法 | 何时使用 |
| --- | --- |
| `admin.hasPermission(id)` | 返回布尔值，用于生成页面的 `auth` 等能力信息 |
| `admin.checkPermission(id)` | 每个业务方法在读写前调用，缺少权限时抛出 `ADMIN_ACCESS_FORBIDDEN` |
| `admin.checkPlatform()` | 平台专属操作额外调用，检查有效租户是否为平台，不授予操作权限 |

[权限判断](lib/admin-access.js)会考虑平台全权，直接检查 `permissions.includes(id)` 可能遗漏该情形。角色名称也不能代表当前有效权限。企业管理员受产品包范围约束，员工代管按双方权限交集执行。具体规则见[有效权限计算](../../../../README.md#有效权限计算)。

独立业务始终按有效身份鉴权，不得回退到 `actor` 的平台权限。仅允许本人执行的方法应显式拒绝 `admin.isDelegated` 为真的请求。

### 请求校验与权限快照

[请求认证](lib/request.js)校验登录会话、应用范围和适用的代管凭证，检查企业租户记录是否存在且未删除。租户到期时间按有效身份快照检查。角色和产品包权限取自已签发的快照，配置变化后需重新签发才能反映到新快照中。登录令牌的签发和续期由 `uni-id-co` 处理，独立业务调用不主动续期。

## 数据库访问

通过 `admin.db.collection('product')` 取得[受限集合](lib/database.js)。公共模块只约束经过该入口的操作。直接调用原生 `uniCloud.database()` 不会继承这些限制。

| 入口 | 支持的操作 |
| --- | --- |
| `admin.db` | `collection(name)`、`command`、底层支持时的 `RegExp`、`startTransaction()` |
| 集合 | `add(data)`、`where(condition)`、`doc(id)` |
| `where(...)` 和非事务 `doc(id)` | `field`、`orderBy`、`skip`、`limit`、`get`、`count`、`update`、`remove` |
| 事务对象 | `collection(name)`、`commit()`、`rollback()` |
| 事务内的 `doc(id)` | `get()`、`update(data)`、`remove()` |

查询当前租户全部可见记录时从 `collection.where({})` 开始，再按需排序和分页。集合未直接提供 `get()`、`aggregate()` 或 `doc(id).set()`。按 ID 操作仍受租户边界限制，额外的行级范围要由业务方法验证。

### 写入与事务

- 新增和更新只提交允许修改的业务字段。上下文写入有效租户及实际操作人信息。软删除表的删除状态和删除审计也由模块维护。建表要求见[数据库公共字段](../../../../Skill.md#数据库公共字段)。
- 使用 `const tx = await admin.db.startTransaction()` 开启事务。事务内的读写通过 `tx.collection(...)` 执行，调用方负责成功时 `await tx.commit()`，失败时 `await tx.rollback()`。继续调用 `admin.db` 上的方法不会自动加入该事务。
- 非事务 `doc(id)` 通过条件查询限定范围，写入后检查影响行数。事务内按 ID 更新或删除前会检查记录是否可见，不可见时抛出异常。

## 编码与唯一性

[`businessCode(value, label)`](lib/business-code.js) 去除首尾空格，校验编码后返回大写字符串。长度为 1～32 个字符，首字符为英文字母，其余可使用英文字母、数字、下划线和短横线。

[`admin.writeUnique(table, keys, ownId, write, label)`](lib/business-data.js) 在当前租户内检查唯一字段组合，成功时返回 `write()` 的执行结果。`keys` 由服务端构造，新增时 `ownId` 传 `null`，编辑时传当前记录主键。`label` 默认为「编码」。

以下片段用于商品新增方法，沿用上例的 `TABLE` 和 `permissions`。将函数作为云对象方法导出。

```js
const { businessCode } = require('ucs-admin-common')
async function createProduct(params = {}) {
  const admin = this.admin
  admin.checkPermission(permissions.create)
  const name = typeof params.name === 'string' ? params.name.trim() : ''
  if (!name || name.length > 100) {
    throw { errCode: 'ADMIN_ACCESS_INVALID', errMsg: '请输入 1～100 字的商品名称' }
  }
  const product_code = businessCode(params.product_code, '商品编码')
  const { id } = await admin.writeUnique(
    TABLE, { product_code }, null,
    () => admin.db.collection(TABLE).add({ name, product_code }),
    '商品编码'
  )
  return { errCode: 0, id }
}
```

检查包含已回收记录。并发防重依赖数据库中相同字段组合的唯一索引，例如[商品索引](../../../../templates/business/database/product.index.json)使用 `tenant_id` 和 `product_code`。工具不会把预检查和写入自动合并为事务。

## 分页与回收站

| 用途 | 请求字段 | 返回值 |
| --- | --- | --- |
| 主列表 | `keyword`、`page`、`pageSize` | `{ data, page, pageSize, total }` |
| 回收列表 | `current`、`size` | `{ data, pagination: { current, size, count } }` |

两者默认第 1 页、每页 20 条。页码须为正安全整数，页容量须为 1～100 的整数。非法参数抛出异常。请求页超过末页时返回末页，空列表返回第 1 页。页面应采用响应中的实际页码。

### 主列表

[`listPage(db, table, params, fields, order, { where, projection } = {})`](lib/list-page.js) 使用传入的数据库入口执行计数和查询。商品示例传入 `admin.db`。

- `params.keyword` 默认为空字符串，最多 100 个字符。去除首尾空格后按字面值匹配，忽略大小写。非空关键词要求 `fields` 至少包含一个搜索字段，任一字段匹配即可。
- `where` 附加业务范围，与搜索条件同时生效。`projection` 限定返回字段，省略时工具不裁剪字段。`order` 为排序字段与方向的有序组合，建议以唯一字段收尾。
- 业务方法固定表名、搜索字段、范围、返回字段和排序。不能直接透传客户端提供的数据库条件。`errCode` 和按钮权限 `auth` 由业务方法补充。

### 删除与恢复

**未列入 `softDelete` 的业务表调用 `remove()` 会物理删除。** 启用前先为历史有效记录补齐 `is_deleted: false`，缺少该标记的记录不会出现在普通查询中。

启用后，新增记录自动标记为未删除。普通查询和事务只访问未删除记录，`remove()` 更新删除状态和审计信息，返回更新结果。商品删除方法据此检查 `result.updated`。

[回收工具](lib/business-data.js)只接受已启用软删除的集合。商品云对象的 `listDeletedRecords` 和 `restoreRecord` 均须先校验 `DELETE_PRODUCT`。两者使用相同的业务范围，不能只限制回收列表而放开按 ID 恢复。

| 调用 | 行为 |
| --- | --- |
| `admin.listDeleted(TABLE, { current, size }, { title: 'name', code: 'product_code', where })` | 按删除时间倒序分页。`title` 指定名称来源，`code` 可省略。每行返回 `_id`、`name`、`code`、`delete_name`、`delete_date`。业务接口另行返回 `auth.restore` |
| `admin.restore(TABLE, id, { where, validate } = {})` | 仅恢复范围内仍已删除的记录。可用异步 `validate(row)` 检查关联或业务条件，校验失败时抛出异常。成功返回更新结果，保留最近删除痕迹 |

`where` 默认是空条件。恢复时读记录、校验和更新分步执行，涉及跨表一致性的操作需另行设计事务。

## 异常处理

公共校验失败时抛出含 `errCode` 和 `errMsg` 的异常。使用 `await` 时按异常路径处理，不要把失败当作正常返回值。业务方法如需补充上下文，保留原错误码，让前端公共会话层识别登录或代管失效。

| 常见错误码 | 含义 |
| --- | --- |
| `ADMIN_ACCESS_FORBIDDEN` | 缺少方法要求的操作权限 |
| `ADMIN_ACCESS_INVALID` | 业务工具参数或校验失败，例如分页参数不合法 |
| `BUSINESS_DUPLICATE` | 唯一字段已占用或写入发生唯一冲突 |
| `BUSINESS_RECYCLED` | 唯一字段被回收站中的记录占用 |
| `TENANT_EXPIRED` | 企业租户已到期 |

`writeUnique` 会在识别到重复写入异常后再次检查占用情况。其他底层异常继续抛出，不保证都具有上表中的错误码。

## 相关文档

- [框架使用指南](../../../../README.md) 介绍安装部署、多租户与权限计算。
- [开发规范](../../../../Skill.md) 说明架构边界、公共字段与验收要求。
- [标准业务模板](../../../../templates/business/README.md) 提供可复制的前后端文件、菜单配置及完整接口契约。
