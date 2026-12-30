# 标准业务模块模板

[框架使用指南](../../README.md) · [开发规范](../../Skill.md) · [云端 API](../../uniCloud/cloudfunctions/common/ucs-admin-common/README.md)

以商品管理演示一个可独立复制的单表模块。模板不参与项目路由、菜单初始化或云端部署。新业务先检查现有领域对象，再把所需文件复制到项目目录。不要直接覆盖已有配置。

## 文件与接入位置

| 来源 | 目标或用途 |
|---|---|
| [商品列表](pages/product/product.vue) 与[新增、编辑表单](pages/product/components/product-editor.vue) | 将整个 `pages/product/` 复制到项目根目录的 `pages/product/` |
| [商品云对象](cloudfunctions/product-co/index.obj.js) 与[依赖配置](cloudfunctions/product-co/package.json) | `uniCloud-alipay/cloudfunctions/product-co/` |
| [Schema](database/product.schema.json) 与[唯一索引](database/product.index.json) | `uniCloud-alipay/database/` |
| [路由](config/pages.example.json) | 仅将示例的页面条目合并到根目录 `pages.json` 的 `pages` 数组 |
| [菜单](config/menu.example.json) | 对应 `ucsdb-admin-menus`，可通过菜单管理创建 |
| [操作权限](config/permissions.example.json) | 对应 `uni-id-permissions`，在该菜单的操作权限中配置 |

## 数据库表公共字段

[商品 Schema](database/product.schema.json) 已包含基础字段和回收站字段。新建其他表时，按[数据库公共字段规范](../../Skill.md#数据库公共字段)合并[字段片段](config/common-fields.example.json)，片段本身不单独上传。

1. 将 `base.properties` 与业务字段合并，`required` 取并集。导入历史数据时补齐必填字段。
2. 启用回收站时同样合并 `softDelete` 分组，并在云对象 `createContext` 的 `softDelete` 数组中声明表名。仅添加字段不能启用软删除。
3. 客户端只提交业务字段，云对象按白名单取值并通过 `this.admin.db` 写入。平台共享表沿用自身规则。

## 按领域接入

1. 将商品替换为实际领域，同时修改目录、文件、包名、云对象名、表名、编码、字段、接口、菜单及权限标识。页面的 `objectName` 同时传给 `importTenantAdmin` 和 `AdminRecycleTools`。组件使用 `@/uni_modules/ucs-design-admin/` 引用公共能力，保持 `components/product-editor.vue` 与列表的相对位置。
2. 在项目根目录注册页面。确认 `uniIdRouter.needLogin` 覆盖新路径。路由 path 不带前导斜杠，菜单 url 为同一路径加前导斜杠。示例为 PC 端顶级页面，若挂在已有目录下，parent_id 填上级的 menu_id。配置文件用于对照字段，管理表单中由服务端生成的状态和审计字段无需手工填写。
3. 先建菜单，再配置该 `menu_id` 的四项操作权限。示例属于 `product`，企业租户需通过有效产品包获得页面，企业普通员工还需角色授权。企业管理员和租户代管直接使用产品包范围，平台账号和员工代管按[有效权限计算](../../README.md#有效权限计算)执行。授权变更后用新登录会话验证。
4. 核对复制后的 package.json 中 file: 依赖能定位到 [ucs-admin-common](../../uniCloud/cloudfunctions/common/ucs-admin-common/README.md)。在目标服务空间部署公共模块及依赖、表结构和索引，再部署业务云对象。无需修改框架内置权限目录或向 `uni-id-co` 注册商品接口。
5. 商品编码在租户内唯一，回收后保留占用。已有表接入前检查租户归属、删除标记和重复值。示例允许授权用户管理本租户全部商品，如业务有部门、本人或父记录限制，在列表、修改、删除、回收和恢复时都要按服务器上下文校验。

## 页面与弹窗

- 列表使用 `mode="table"`，绑定 `pagination`、`loading` 和 `@change`，表格负责内部滚动。省略模式时只有默认插槽生效，其他模式见[页面布局](../../README.md#页面布局)。
- 新增与编辑共用 [商品表单](pages/product/components/product-editor.vue)，通过 AdminDialog 滚动正文。编辑时使用列表记录副本，取消不修改原行，保存成功后重查列表。
- 主列表使用 [useListPagination](../../common/pagination.js) 转换分页字段，搜索回到第一页，刷新沿用已提交的条件。回收站单独维护页码，详见[云端分页约定](../../uniCloud/cloudfunctions/common/ucs-admin-common/README.md#分页与回收站)。

## 页面权限

商品页面以 `business_products` 为唯一菜单，采用 `READ_PRODUCT`、`CREATE_PRODUCT`、`UPDATE_PRODUCT`、`DELETE_PRODUCT`。`READ_PRODUCT` 是该菜单唯一的 `READ_` 基础查询权限，详情和日志也复用它。子表和弹窗复用同一组标识。查询是其他操作的授权前提，角色勾选操作会补选页面和查询。回收站及恢复统一校验删除权限。

新增业务操作继续复用页面权限。以商品发布和下线为例，前端用 auth.update 控制按钮，云端调用 admin.checkPermission(permissions.update)，普通编辑的字段白名单应排除发布状态。列表和日志使用查询权限。模板覆盖四项基础权限。需要独立授权时，按[操作权限与身份保护](../../Skill.md#操作权限与身份保护)定义特殊权限，使用区别于 `READ_` 的标识，登记权限、配置角色并校验接口。

新增接口只接受业务基本字段，授权或状态变更应由修改接口处理。前端按钮和事件使用相同的 auth 字段，云端逐方法检查。独立租户业务在代管期间按有效身份鉴权，通过 `this.admin.db` 访问当前租户数据。`this.admin.actor` 记录实际登录人，仅用于审计，不得回退到原登录人的平台权限。回收和恢复与主列表使用相同身份。恢复时重新核对业务依赖。

## 前后端接口约定

| 页面行为 | 方法与业务参数 | 权限 | 成功响应要点 |
|---|---|---|---|
| 查询、刷新、换页 | `listProducts({ keyword, page, pageSize })` | READ_PRODUCT | data、page、pageSize、total、auth |
| 新增 | `createProduct({ name, product_code })` | CREATE_PRODUCT | id |
| 编辑 | `updateProduct({ _id, name })` | UPDATE_PRODUCT | errCode 为 0，编码只读 |
| 确认删除 | `deleteProduct({ _id })` | DELETE_PRODUCT | 逻辑删除，刷新当前页 |
| 回收站 | `listDeletedRecords({ current, size })` | DELETE_PRODUCT | data、pagination、auth.restore |
| 恢复 | `restoreRecord({ _id })` | DELETE_PRODUCT | 刷新回收站和主列表 |

列表的 auth 提供 read、create、update、delete。公共回收站会附加 kind 和可选 parent，云对象只操作服务端指定的表。第二个请求参数保留给框架代管凭证。

## 验收

在项目根目录执行 `node --test --test-name-pattern="标准业务模板|独立商品云对象" tests/tenant.test.js`，完整回归执行 `node --test tests`。测试编译 Vue 组件，执行页面 setup 和真实云对象方法，使用内存数据库及模拟弹窗。复制到新业务后按新目录、权限与字段补充相同测试，原模板测试不会自动覆盖新模块。

上线前在测试环境检查只读账号、增删改权限、搜索清空、末页删除、取消编辑、重复提交、回收恢复和跨租户拒绝。另行验证实际路由、云端依赖、索引、窄窗口和暗黑主题。更多规范见 [Skill.md](../../Skill.md)。
