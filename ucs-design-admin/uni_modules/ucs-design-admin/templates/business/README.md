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

[公共字段片段](config/common-fields.example.json) 用于生成新表。将 base 的 properties 与业务字段合并，required 取并集。启用回收站时同样合并 softDelete 部分，并在 createContext 的 softDelete 数组中声明表名。片段不单独上传，商品 Schema 已包含两组字段。

| 适用范围 | 字段 | BSON 类型 | 写入规则 |
|---|---|---|---|
| 基础 | `_id` | string | 数据库生成，不列入 required |
| 基础 | `tenant_id` | string | 服务端取当前有效租户的文档 ID，不使用租户号 |
| 基础 | `create_id`、`create_name`、`create_date` | string、string、timestamp | 新增时写入实际操作人 ID、姓名快照和创建时间，后续保留 |
| 基础 | `update_id`、`update_name`、`update_date` | string、string、timestamp | 新增时与创建信息相同，修改、删除、恢复时刷新 |
| 回收站 | `is_deleted` | bool | 必填，新增为 false，软删除为 true，恢复为 false |
| 回收站 | `delete_id`、`delete_name`、`delete_date` | string、string、timestamp | 首次删除时写入，恢复时保留，再次删除时覆盖，不列入 required |

代管时租户取有效业务范围，审计人取真实登录人。通过 `this.admin.db` 写入，前端只提交业务字段，云对象按白名单取值。导入或初始化数据也要补齐必填字段。商品的名称和编码、其他业务的排序、启用状态、备注等由各表按需定义。平台共享表沿用各自的访问规则。

## 按领域接入

1. 将商品替换为实际领域，同时修改目录、文件、包名、云对象名、表名、编码、字段、接口、菜单及权限标识。页面的 `objectName` 同时传给 `importTenantAdmin` 和 `RecycleTools`。组件使用 `@/uni_modules/ucs-design-admin/` 引用公共能力，保持 `components/product-editor.vue` 与列表的相对位置。
2. 在项目根目录注册页面。路由 path 不带前导斜杠，菜单 url 为同一路径加前导斜杠。示例为 PC 端顶级页面，若挂在已有目录下，parent_id 填上级的 menu_id。配置文件用于对照字段，管理表单中由服务端生成的状态和审计字段无需手工填写。
3. 先建菜单，再配置属于该 menu_id 的四项权限。示例使用 product 功能范围，需将页面加入产品包、分配给目标租户，并给角色授予页面及对应操作权限。所有访问者需要查看权限。变更后用新的登录会话验证，避免旧权限快照干扰。
4. 核对复制后的 package.json 中 file: 依赖能定位到 [ucs-admin-common](../../uniCloud/cloudfunctions/common/ucs-admin-common/README.md)。在目标服务空间部署公共模块及依赖、表结构和索引，再部署业务云对象。无需向 uni-id-co 注册商品接口。
5. 商品编码在租户内唯一，回收后保留占用。已有表接入前检查租户归属、删除标记和重复值。示例允许授权用户管理本租户全部商品，如业务有部门、本人或父记录限制，在列表、修改、删除、回收和恢复时都要按服务器上下文校验。

## 前后端接口约定

| 页面行为 | 方法与业务参数 | 权限 | 成功响应要点 |
|---|---|---|---|
| 查询、刷新、换页 | `listProducts({ keyword, page, pageSize })` | PRODUCT_READ | data、page、pageSize、total、auth |
| 新增 | `createProduct({ name, product_code })` | PRODUCT_CREATE | id |
| 编辑 | `updateProduct({ _id, name })` | PRODUCT_UPDATE | errCode 为 0，编码只读 |
| 确认删除 | `deleteProduct({ _id })` | PRODUCT_DELETE | 逻辑删除，刷新当前页 |
| 回收站 | `listDeletedRecords({ current, size })` | PRODUCT_DELETE | data、pagination、auth.restore |
| 恢复 | `restoreRecord({ _id })` | PRODUCT_DELETE | 刷新回收站和主列表 |

列表的 auth 提供 read、create、update、delete。主列表使用公共服务端分页，查询回到第一页，刷新沿用已提交的条件。表单仅编辑副本，保存成功后重查列表。公共回收站会附加 kind 和可选 parent，云对象只操作服务端指定的表。第二个请求参数保留给框架代管凭证。

## 验收

在项目根目录执行 `node --test --test-name-pattern="标准业务模板|独立商品云对象" tests/tenant.test.js`，完整回归执行 `node --test tests`。测试编译 Vue 组件，执行页面 setup 和真实云对象方法，使用内存数据库及模拟弹窗。复制到新业务后按新目录、权限与字段补充相同测试，原模板测试不会自动覆盖新模块。

上线前在测试环境检查只读账号、增删改权限、搜索清空、末页删除、取消编辑、重复提交、回收恢复和跨租户拒绝。另行验证实际路由、云端依赖、索引、窄窗口和暗黑主题。更多规范见 [Skill.md](../../Skill.md)。
