# UCS Design Admin

UCS Design Admin 是面向 Web 的多租户管理后台，基于 [uni-admin](https://ext.dcloud.net.cn/plugin?id=3268) 改造。平台管理租户和可用功能，企业在授权范围内管理账号、部门与角色。项目可在框架模块之外扩展业务页面、云对象和数据表。

[安装与部署](#安装与部署) · [多租户](#多租户) · [权限体系](#权限体系) · [数据库设计](#数据库设计) · [公共能力](#公共能力) · [二次开发](#二次开发)

## 技术栈与兼容性

| 环境 | 说明 |
| --- | --- |
| uni-app | Vue 3 Web |
| uni-app X | Web，适配 Vapor 和 VDOM。当前项目使用 `App.uvue`，渲染配置见 [manifest.json](../../manifest.json) |
| 界面 | Element Plus，支持租户主题色和深色模式 |
| 服务端 | uniCloud、uni-id。本仓库使用支付宝云空间目录 `uniCloud-alipay/` |

以上范围仅指 Web 管理端。使用原生 App 或小程序时需单独评估页面、组件和浏览器 API 的兼容性。

## 功能与目录

| 功能 | 用途 |
| --- | --- |
| 工作台与个人中心 | 菜单导航、主题切换、账号安全、个人资料和登录记录 |
| 系统管理 | 管理系统用户、社区用户、部门、角色、应用版本和素材 |
| 系统运维 | 管理租户、产品包、菜单、操作权限和系统字典 |

项目根目录包含 [main.js](../../main.js) 和 [pages.json](../../pages.json)。本指南位于 `uni_modules/ucs-design-admin/`，下表区分项目业务和框架文件。

| 位置 | 职责 |
| --- | --- |
| 项目 `pages/`、`uniCloud-alipay/` | 工作台、独立业务页面、业务云对象和数据表 |
| 模块 [index.js](index.js)、[windows](windows/) | Web 插件、顶栏与侧栏 |
| 模块 [loginPages](loginPages/login/)、[pages](pages/)、[components](components/)、[common](common/) | 认证、内置业务、公共组件和前端工具 |
| 模块 [uniCloud/cloudfunctions](uniCloud/cloudfunctions/)、[uniCloud/database](uniCloud/database/) | 内置云对象、服务端公共模块、Schema、索引和初始数据 |

## 安装与部署

以下步骤适用于完整仓库。仅引入模块时，还要对照根项目接入依赖、插件、路由和窗口配置，保留宿主项目自己的应用入口。

### 首次运行

1. **准备环境。** 用 HBuilderX 打开项目根目录，安装 Node.js 和 npm，在根目录执行 `npm install`。依赖见 [package.json](../../package.json)。本项目通过 HBuilderX 运行 Web。
2. **关联云空间。** 确认应用标识和名称，关联目标支付宝云空间。开发与生产环境分开，确保前端、云对象及数据库使用同一目标环境。
3. **配置认证。** 检查 `uni_modules/uni-config-center/uniCloud/cloudfunctions/common/uni-config-center/uni-id/config.json`。新环境分别设置独立的 `passwordSecret` 和 `tokenSecret`，核对密码强度、令牌有效期、续期阈值及重试限制。使用手机验证码时配置短信服务和模板。不要把真实密钥放入前端或示例。
4. **初始化新数据库。** 上传模块数据库目录中的 Schema 和索引，再导入[菜单](uniCloud/database/ucsdb-admin-menus.init_data.json)、[权限](uniCloud/database/uni-id-permissions.init_data.json)和[角色](uniCloud/database/uni-id-roles.init_data.json)。应用资料按实际项目配置，管理员账号需单独注册。
5. **部署云端。** 上传配置中心、身份模块及框架公共模块，核对 [uni-id-co 依赖](uniCloud/cloudfunctions/uni-id-co/package.json)，再上传 `uni-id-co` 和 `uni-captcha-co` 及依赖。配置或公共模块更新后重新部署引用它们的云对象。
6. **运行 Web。** 在 HBuilderX 运行到浏览器，使用实际输出的地址。已有项目应确认入口安装 `UcsDesignAdmin` 插件，登录路由、`uniIdRouter.loginPage` 与 [loginPath](common/login-tenant.js) 一致。
7. **注册平台管理员。** 首次注册前限制站点的外部访问。打开 `/?tenant_no=00000`，在账号登录区选择「注册管理员」。平台已有具备 admin 角色的系统账号时，[注册入口](uniCloud/cloudfunctions/uni-id-co/module/register/get-admin-registration-status.js)会隐藏。请核对环境与已有账号，勿删除账号重新初始化。

### 发布与升级

- 发布前分别用平台和企业账号检查登录、菜单、操作权限、跨租户隔离及退出。通过 HBuilderX 发行 Web，部署静态资源后复测租户短链、刷新和图片访问。前端发布不会同步云对象、数据及索引。
- 已有环境先备份并对比 Schema、索引、菜单与授权差异，按需迁移，避免整批覆盖初始数据。保留已有认证密钥，避免影响旧密码校验和已签发令牌。
- 按租户核对 `uni-id-roles` 的 `admin` 记录。若缺失或已删除，先审查仍持有该角色的账号，再决定如何修复，避免意外恢复管理权限。企业管理员的产品权限动态计算，无需复制到角色记录。

## 多租户

### 租户入口与品牌

租户号是保留前导零的五位字符串。`00000` 代表系统平台。业务表的 `tenant_id` 使用租户文档主键，不能直接写入登录地址中的租户号。

| 入口示例 | 用途 |
| --- | --- |
| `https://example.com/` | 未指定目标租户 |
| `https://example.com/?tenant_no=00000` | 登录系统平台 |
| `https://example.com/?tenant_no=00001` | 登录指定企业租户 |

已有其他租户会话时，登录页先校验目标，再请求确认切换。取消或校验失败保留原会话。系统名称、图标和主题色跟随当前有效租户。企业未设置主题色时沿用平台配置，平台未设置时使用系统默认色。

### 开通企业租户

1. 在「租户产品」中配置产品包，选择企业可用的产品页面。
2. 在「租户管理」中开通租户、设置有效期并分配产品包。开通时一起创建「系统管理员」角色，不会自动创建登录账号。
3. 通过租户代管创建首个企业系统用户，分配本租户的系统管理员角色。用企业入口登录后，再配置部门、普通角色和成员。

### 租户代管与员工代管

租户代管用于平台协助企业管理业务。员工代管用于在员工可用范围内操作。两者都按有效身份访问业务数据，审计记录实际登录人。进入或退出同一租户的员工代管时，租户品牌不变。

仅租户代管下明确允许的平台维护操作可沿用原平台权限。员工代管不继承原登录人的平台管理能力。代管期间不得管理应用或版本，也不得删除、禁用当前账号或原登录账号，或为两者重置密码。

仅代管凭证失效时恢复上级身份。登录同时失效时清除全部代管状态，返回原登录租户，并保留失效前页面的回跳地址。

## 权限体系

### 功能归属

菜单的 `feature_scope` 决定页面可以授予谁。角色和产品包配置解决不同问题，产品包限定企业可用的产品页面，角色决定员工在范围内可以执行哪些操作。

| 归属 | 标识 | 授权方式 |
| --- | --- | --- |
| 产品功能 | `product` | 企业通过产品包获得页面范围，再向普通员工分配角色 |
| 平台功能 | `platform` | 仅在平台权限范围内分配 |
| 内置功能 | `builtin` | 所有后台用户自动获得，无需产品包或角色分配 |

**内置页面开放全部有效操作，包括以后新增的操作和特殊权限。** 只将适合全员使用的能力设为内置。授权树中的内置项固定勾选、不可编辑，不计入分配数量，也不作为新增授权保存。

### 页面与操作权限

同一页面的主表、子表、弹窗和辅助接口按所属菜单及业务动作鉴权。查询覆盖列表、详情和统计，新增包含添加成员及添加候选查询，修改包含编辑和启停，删除包含移除关联、查看回收站和恢复。移除成员只解除相应关联，保留账号。

租户代管 `ENTER_UCSDB_TENANT_MANAGEMENT` 和用户代管 `ENTER_USER_DELEGATION` 是独立权限，仅授予修改权限不会自动获得代管能力。选择父节点会选中范围内全部可授权子项，包括特殊权限。角色勾选操作时补齐页面查询权限，取消查询会清除该页操作。

### 有效权限计算

| 当前身份 | 有效权限范围 |
| --- | --- |
| 平台管理员 | 平台全部可用权限 |
| 平台普通用户 | 内置权限与平台角色授权的并集 |
| 企业管理员 | 内置权限与有效产品包权限的并集 |
| 企业普通用户 | 内置权限，加上角色授权与有效产品包权限的交集 |
| 租户代管 | 目标租户的内置权限和有效产品包权限 |
| 员工代管 | 代管双方有效权限的交集 |

产品包保存页面标识，覆盖该页面当前和后续新增的有效操作。有效企业租户未分配产品包时仍可登录使用内置功能。已配置但失效的产品包仍会阻止登录。以上权限均受账号状态、租户有效期、应用范围和具体数据保护约束。

### 授权保存与权限快照

- **原始授权**记录为角色或产品包明确配置的范围。保存时仅替换当前可编辑范围内的授权，主动取消即撤销。因产品包缩减、操作者范围变化或菜单改为内置、平台功能而暂不可编辑的已有授权，保留仍存在的原授权关联，不能越权新增。
- **恢复记录**时保留原始授权，检查关联完整性，并按当前有效授权校验操作者范围和查询依赖。
- **登录与令牌签发**按当前范围计算权限快照，不清理原始授权。范围恢复后，保留的授权可在重新签发时生效。已有令牌的快照不会随配置直接改写，排查权限变化时使用新登录会话。

### 身份与数据保护

`admin` 是系统管理员角色，`is_root` 标识受保护的初始管理员账号。系统管理员角色不可手动创建、编辑、授权、删除或恢复，成员可以调整。初始管理员不参与普通人员管理和成员统计，通过个人中心维护本人资料与密码。

**仅向可信人员授予系统用户修改权限。** 持有者可以为自己或他人分配本租户已有的有效管理员角色，也可在账号保护规则允许时重置其他用户密码。修改角色本身的权限仍须校验可授予范围。

遇到菜单缺失或操作被拒绝时，依次核对页面路由和菜单 URL、客户端与上级目录、功能归属与产品包、角色和查询依赖、当前会话与代管身份，最后检查云端的记录范围。前端 `auth` 控制可见操作，服务端仍须独立鉴权。

## 数据库设计

### 主要集合

| 领域 | 主要集合 |
|---|---|
| 租户与产品包 | `ucsdb-tenants`、`ucsdb-product-packages` |
| 用户与授权 | `uni-id-users`、`uni-id-roles`、`uni-id-permissions`、`ucsdb-admin-menus`、`ucsdb-department` |
| 登录与设备 | `uni-id-log`、`uni-id-device`、`ucsdb-device`、`ucsdb-verify-codes` |
| 应用与素材 | `ucsdb-app-list`、`ucsdb-app-versions`、`ucsdb-assets`、`ucsdb-asset-groups` |
| 系统字典 | `ucsdb-dict-types`、`ucsdb-dict-items` |

### 租户业务表公共字段

| 字段组 | 字段 |
| --- | --- |
| 主键与归属 | `_id`、`tenant_id` |
| 创建与更新 | `create_id`、`create_name`、`create_date`、`update_id`、`update_name`、`update_date` |
| 可选回收站 | `is_deleted`、`delete_id`、`delete_name`、`delete_date` |

主键由数据库生成，服务端写入有效租户和审计信息。新增时同时初始化创建和更新字段，软删除和恢复均刷新更新信息，恢复保留最近一次删除记录。字段类型、必填项和默认值见[公共字段模板](templates/business/config/common-fields.example.json)。系统表和共享表沿用各自的 Schema。

### 数据隔离与回收站

业务关联使用文档主键。列表、计数、详情、写入和恢复都要限定租户及业务数据范围。按实际查询建立索引，租户内编码防重可参考[商品唯一索引](templates/business/database/product.index.json)，该示例中的已回收记录仍占用编码。

**未启用软删除的表调用 `remove()` 会物理删除。** 启用回收站时同时补充扩展字段并将表加入服务端 `softDelete` 清单。恢复前检查父记录、唯一约束和操作权限。

## 公共能力

### 页面布局

[ucs-admin-layout](components/ucs-admin-layout/ucs-admin-layout.vue) 提供页面鉴权、异常展示、代管提示和内容区域管理。可由页面直接使用，也可由共用业务组件承载。

| 场景 | `mode` | 行为 |
| --- | --- | --- |
| 工作台或自定义页面 | 省略 | 仅渲染默认插槽，忽略标题、命名插槽和分页配置 |
| 内容页或树表 | `card` | 按需提供标题、工具栏和底部统计 |
| 标准列表 | `table` | 表格内部滚动，默认提供分页 |
| 分类与列表 | `split` | 左侧分类，右侧独立内容区，传入含 `count` 的 `pagination` 时提供默认分页 |

[菜单高亮和面包屑](common/navigation.js)由框架统一同步，不依赖页面布局。独立页面不用公共布局时，不会执行布局内的页面鉴权，需自行核对访问控制。

### 公共组件与工具

- 列表与表单可复用[分页工具](common/pagination.js)、[公共弹窗](components/ucs-admin-dialog/ucs-admin-dialog.vue)、[回收站](components/ucs-admin-recycle-bin/ucs-admin-recycle-bin.vue)和[日期格式化](common/format.js)。
- 请求通过[公共会话层](common/session-errors.js)处理登录失效及异常，服务端通过 [ucs-admin-common](uniCloud/cloudfunctions/common/ucs-admin-common/README.md) 建立身份和数据上下文。

## 二次开发

新增独立业务时，在项目目录创建页面、云对象和数据表。使用 [ucs-admin-common](uniCloud/cloudfunctions/common/ucs-admin-common/README.md) 接入租户上下文、权限校验、分页和回收站。框架内置接口与项目业务分别维护。

注册路由和菜单，配置操作权限，再按[功能归属](#功能归属)分配产品包与角色。文件位置、配置示例、接口参数和验收步骤见[标准业务模板](templates/business/README.md)。

## 相关文档

本指南维护框架使用、部署和业务机制。其他内容按下表查阅，避免在多处维护同一份接口或实现说明。

| 文档 | 维护内容 |
| --- | --- |
| [Skill.md](Skill.md) | 开发规范、架构约束、公共能力索引和验收要求 |
| [业务模板](templates/business/README.md) | 文件复制位置、接入步骤和示例契约 |
| [云端公共 API](uniCloud/cloudfunctions/common/ucs-admin-common/README.md) | 服务端方法、参数及数据范围 |
| [更新记录](changelog.md) | 版本变更与修复记录 |
