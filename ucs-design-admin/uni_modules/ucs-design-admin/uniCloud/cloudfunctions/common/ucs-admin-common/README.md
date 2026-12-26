# ucs-admin-common

[框架使用指南](../../../../README.md) · [开发规范](../../../../Skill.md) · [业务模板](../../../../templates/business/README.md)

供同一服务空间的后台业务云对象使用。依赖 uni-id-common 和 uni-config-center，使用与 uni-id-co 相同的 uni-id 配置。项目根目录 `uniCloud-alipay/cloudfunctions/<domain>-co/` 下的对象在 package.json 的 dependencies 中加入以下依赖并上传公共模块及依赖它的云对象。

```json
{
  "ucs-admin-common": "file:../../../uni_modules/ucs-design-admin/uniCloud/cloudfunctions/common/ucs-admin-common"
}
```

同一 uniCloud 模块内与 common 同级的对象沿用 `file:../common/ucs-admin-common`。完整示例见[独立业务模板](../../../../templates/business/README.md)。

## 接入示例

```js
const { createContext, listPage } = require('ucs-admin-common')

module.exports = {
  async _before() {
    this.admin = await createContext(this, { collections: ['orders'] })
  },

  async getOrders(params = {}) {
    this.admin.checkPermission('READ_ORDER')
    return { errCode: 0, ...await listPage(this.admin.db, 'orders', params, ['name'], [['_id', 'asc']]) }
  },

  async addOrder({ name } = {}) {
    this.admin.checkPermission('CREATE_ORDER')
    if (typeof name !== 'string' || !name.trim()) throw new Error('请输入订单名称')
    const { id } = await this.admin.db.collection('orders').add({ name: name.trim() })
    return { errCode: 0, id }
  }
}
```

示例只演示查询和新增。请在业务中定义集合，并在同一页面菜单下登记 `READ_ORDER` 和 `CREATE_ORDER`。完整的按钮授权和异常处理见[商品云对象](../../../../templates/business/cloudfunctions/product-co/index.obj.js)。公共入口仅校验后台身份，业务方法需显式检查操作权限、数据归属细则和输入字段。checkPlatform() 只检查租户范围，不能替代 checkPermission()。

## 身份和代管

- uid、tenantId、tenantNo、roles、permissions、isAdmin、isPlatform 对应当前有效身份。hasPermission(id) 返回布尔值，checkPermission(id) 无权限时抛错。
- actor 保存实际登录人的 uid 和 name。isDelegated 表示租户代管或用户代管。需要本人操作的方法应显式拒绝代管。
- 第一个参数用于业务数据，第二个参数保留给代管凭证。普通请求省略第二个参数。租户代管传令牌字符串，用户代管传 { userDelegationToken, tenantDelegationToken }，未嵌套时省略 tenantDelegationToken。用户代管按云对象方法名记录调用。
- 业务对象读取已签名的后台权限快照并检查应用及有效期。权限和租户状态变更遵循现有快照更新时机，不保证即时生效。登录和续期由 uni-id-co 处理，业务调用不会主动续期。

## 数据范围

- collections 必须由服务端固定配置，默认空列表。只声明业务表，不要传入客户端指定的表名或系统表。仅通过上下文 db 访问的操作受租户过滤约束。
- 业务表须有 tenant_id 和 create_id、create_name、create_date、update_id、update_name、update_date 字段。新增与更新时自动写入租户和实际操作人信息，禁止客户端指定审计字段。没有 tenant_id 的记录对业务对象不可见。
- 使用 collection(name).where({}) 查询当前租户，或 doc(id) 按主键操作。事务通过 db.startTransaction() 创建，并由调用方提交或回滚。后台共享表、应用目录等特殊访问规则仅存在于 uni-id-co。

## 业务数据工具

- `businessCode(value, label)` 去除首尾空格后校验 1～32 位编码，首字符为英文字母，其余允许字母、数字、下划线和短横线，返回大写。
- `admin.writeUnique(table, keys, ownId, write, label)` 在当前租户内按服务端构造的唯一字段组合检查。新增传 null，编辑传自身 ID。回调使用 admin.db 写入。重复时返回 BUSINESS_DUPLICATE，回收占用返回 BUSINESS_RECYCLED。为同一组合建立包含 tenant_id 的唯一索引以防并发冲突。

## 分页与回收站

| 场景 | 请求字段 | 返回分页字段 |
|---|---|---|
| [主列表](lib/list-page.js) | `keyword`、`page`、`pageSize` | `page`、`pageSize`、`total` |
| [回收站](lib/business-data.js) | `current`、`size` | `pagination.current`、`pagination.size`、`pagination.count` |

两者均返回 `data`，默认第 1 页、每页 20 条。每页可取 1～100 条，越界时返回修正后的页码。页容量与成员批量提交人数相互独立。

- `listPage(db, table, params, fields, order, { where, projection } = {})` 由服务端指定搜索列、排序、附加条件和返回字段。排序末项使用唯一字段，确保跨页顺序稳定。
- 回收列表和恢复使用所属页面的删除权限。方法先执行 `checkPermission`，再调用下列工具，业务数据范围与主列表保持一致。
- `createContext(this, { collections: ['orders'], softDelete: ['orders'] })` 为指定表启用软删除。新增自动设置 is_deleted 为 false。查询和事务按有效状态过滤，remove 返回更新结果，删除审计使用真实操作人。未启用的表仍物理删除。已有表缺失 false 标记的行不会出现在有效列表中。
- `admin.listDeleted(table, { current, size }, { title: 'name', code: 'order_code', where })` 仅返回本租户已删除记录的展示字段和 pagination。业务接口另行返回 auth.restore。
- `admin.restore(table, id, { where, validate } = {})` 仅恢复指定范围内仍已删除的记录，保留删除痕迹。可在异步 validate(row) 中拒绝不满足条件的恢复。涉及跨表强一致性的业务需单独设计事务。
- 权限检查由云对象方法执行。表名、字段名、过滤条件及校验回调只能来自服务端，不能透传客户端输入。回收列表和恢复也需执行相同的业务数据范围检查。
