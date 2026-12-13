# ucs-admin-common

供同一服务空间的后台业务云对象使用。依赖 uni-id-common 和 uni-config-center，使用与 uni-id-co 相同的 uni-id 配置。业务对象在 package.json 的 dependencies 中加入以下依赖并上传公共模块及依赖它的云对象。

```json
{
  "ucs-admin-common": "file:../common/ucs-admin-common"
}
```

## 接入示例

```js
const { createContext } = require('ucs-admin-common')

module.exports = {
  async _before() {
    this.admin = await createContext(this, { collections: ['orders'] })
  },

  async getOrders() {
    this.admin.checkPermission('ORDER_READ')
    return this.admin.db.collection('orders').where({}).limit(20).get()
  },

  async addOrder({ name } = {}) {
    this.admin.checkPermission('ORDER_CREATE')
    if (typeof name !== 'string' || !name.trim()) throw new Error('请输入订单名称')
    return this.admin.db.collection('orders').add({ name: name.trim() })
  }
}
```

示例集合和权限码需在业务中自行定义。公共入口仅校验后台身份，业务方法需显式检查操作权限、数据归属细则和输入字段。checkPlatform() 只检查租户范围，不能替代 checkPermission()。

## 身份和代管

- uid、tenantId、tenantNo、roles、permissions、isAdmin、isPlatform 对应当前有效身份。hasPermission(id) 返回布尔值，checkPermission(id) 无权限时抛错。
- actor 保存实际登录人的 uid 和 name。isDelegated 表示租户代管或用户代管。需要本人操作的方法应显式拒绝代管。
- 第一个参数用于业务数据，第二个参数保留给代管凭证。普通请求省略第二个参数。租户代管传令牌字符串，用户代管传 { userDelegationToken, tenantDelegationToken }，未嵌套时省略 tenantDelegationToken。用户代管按云对象方法名记录调用。
- 业务对象读取已签名的后台权限快照并检查应用及有效期。权限和租户状态变更遵循现有快照更新时机，不保证即时生效。登录和续期由 uni-id-co 处理，业务调用不会主动续期。

## 数据范围

- collections 必须由服务端固定配置，默认空列表。只声明业务表，不要传入客户端指定的表名或系统表。仅通过上下文 db 访问的操作受租户过滤约束。
- 业务表须有 tenant_id 和 create_id、create_name、create_date、update_id、update_name、update_date 字段。新增与更新时自动写入租户和实际操作人信息，禁止客户端指定审计字段。没有 tenant_id 的记录对业务对象不可见。
- 使用 collection(name).where({}) 查询当前租户，或 doc(id) 按主键操作。事务通过 db.startTransaction() 创建，并由调用方提交或回滚。后台共享表、应用目录等特殊访问规则仅存在于 uni-id-co。
