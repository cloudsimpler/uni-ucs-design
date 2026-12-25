# UCS Design Admin

面向 Web 的多租户管理后台，基于 uni-app、Vue 3、Element Plus 和 uniCloud，由 [uni-admin](https://ext.dcloud.net.cn/plugin?id=3268) 改造而来。当前仓库使用支付宝云空间目录 `uniCloud-alipay/`。框架提供后台身份、菜单与授权、租户管理和通用页面组件。项目业务可在根目录独立开发和部署。

| 要做的事 | 阅读入口 |
|---|---|
| 第一次运行项目 | [安装与部署](#安装与部署) |
| 开通租户、分配功能或排查权限 | [多租户](#多租户) · [权限体系](#权限体系) |
| 新增业务页面和云对象 | [二次开发](#二次开发) · [标准业务模板](templates/business/README.md) |
| 查询服务端方法和数据范围 | [ucs-admin-common API](uniCloud/cloudfunctions/common/ucs-admin-common/README.md) |
| 修改框架或审查代码 | [开发规范与验收要求](Skill.md) |

## 功能与目录

| 区域 | 功能 |
|---|---|
| 登录与个人中心 | 账号密码、手机验证码、找回密码、个人资料、账号安全、登录记录 |
| 系统管理 | 系统用户、社区用户、部门、角色、应用及版本、素材与分组 |
| 系统运维 | 租户、产品包、菜单和操作权限、系统字典及字典项 |
| 工作台 | 顶栏、侧栏、主题切换、全屏、桌面应用安装入口 |

下文的项目根目录指包含 [main.js](../../main.js) 和 [pages.json](../../pages.json) 的目录。模块目录为 `uni_modules/ucs-design-admin/`。

| 位置 | 职责 |
|---|---|
| 项目根目录的 `pages/`、`uniCloud-alipay/` | 项目页面、独立业务云对象及业务表定义 |
| 模块的 [index.js](index.js)、`windows/` | Web 初始化、顶部窗口和左侧导航 |
| 模块的 `pages/`、`components/`、`common/` | 内置页面、公共组件、会话和样式工具 |
| 模块的 [uniCloud/cloudfunctions](uniCloud/cloudfunctions) | 内置对象 `uni-id-co`、`uni-captcha-co` 和云端公共模块 |
| 模块的 [uniCloud/database](uniCloud/database) | 框架集合 Schema、索引和初始化数据 |
| 模块的 [templates/business](templates/business/README.md) | 可复制的商品管理示例，不自动注册路由或部署 |

## 安装与部署

以下步骤适用于本仓库完整项目。仅复制模块时，还需对照根项目配置入口、窗口、路由、依赖和云空间。

1. **准备项目。** 用 HBuilderX 打开项目根目录，准备 Node.js 和 npm。在根目录执行 `npm install`，安装 [package.json](../../package.json) 中的 Element Plus、图标和 dayjs。保留同级模块 `uni-config-center` 和 `uni-id-common`。根项目没有 npm 启动脚本。
2. **关联服务空间。** 在 HBuilderX 将项目关联到目标支付宝云空间，核对 [manifest.json](../../manifest.json) 的应用标识和名称。区分开发和生产空间，确认前端调用、数据库和云对象指向同一环境。
3. **配置认证。** 检查 `uni_modules/uni-config-center/uniCloud/cloudfunctions/common/uni-config-center/uni-id/config.json`。新环境使用独立的 `passwordSecret` 和 `tokenSecret`，核对令牌有效期、续期阈值和密码重试限制。已有环境保留原有密钥，避免影响密码校验或已签发令牌。使用手机验证码前配置短信服务和模板。不要把真实密钥写入示例或前端。
4. **初始化数据库。** 在新空间上传模块数据库目录中的 Schema 和索引，再导入菜单、操作权限和角色的 `*.init_data.json`。应用列表初始化文件为空，按实际应用配置。管理员账号需单独注册。已有空间先备份并对比差异，避免重复导入或覆盖授权数据。
5. **部署云端代码。** 上传配置中心、身份模块及框架 `common/` 下所需公共模块，核对 [uni-id-co 依赖](uniCloud/cloudfunctions/uni-id-co/package.json)，再上传 `uni-id-co` 和 `uni-captcha-co` 及依赖。更新公共模块或配置后同步部署使用它们的云对象。
6. **运行 Web。** 在 HBuilderX 运行到浏览器，使用实际输出的地址。根入口已通过 `app.use(UcsDesignAdmin)` 安装插件。[入口模块](index.js) 在 Web 端加载基础样式与暗色变量，创建应用前解析租户短链，安装时设置 Element Plus 中文语言包。登录页关闭顶部和左侧窗口。
7. **注册平台管理员。** 首次部署先限制外部访问。打开默认入口或 `/?tenant_no=00000`，在账号登录区点击「注册管理员」。[注册状态接口](uniCloud/cloudfunctions/uni-id-co/module/register/get-admin-registration-status.js) 检查平台是否已有具备 admin 角色的系统账号。已有管理员时入口隐藏，勿通过删除账号重新初始化。
8. **验证和发布。** 登录后检查菜单、角色和租户管理，验证退出后回到登录页。用普通租户测试菜单范围和数据隔离。通过 HBuilderX 发行 Web，将生成的静态资源部署到目标站点，复测短链、登录、刷新和图片访问。发布前端不会同步云对象、数据库或索引。

## 多租户

平台租户号为 `00000`。租户号是五位字符串，保留前导零。业务数据的 `tenant_id` 取租户文档主键，不能用地址栏中的租户号代替。

| 入口示例 | 用途 |
|---|---|
| `https://example.com/` | 普通入口，未指定目标租户 |
| `https://example.com/?tenant_no=00000` | 平台入口 |
| `https://example.com/?tenant_no=00001` | 指定已开通的租户 |

- **开通与授权。** 在租户产品包中配置可用页面，在租户管理中开通租户、设置有效期并分配产品包。再在租户内为角色分配菜单和操作权限，将角色授予系统用户。
- **进入与切换。** 复制登录地址和[桌面应用](common/pwa.js)共用[租户短链](common/login-tenant.js)。未登录时进入目标登录页。已有其他租户会话时，登录页先检查目标可用性，再由用户确认退出并切换。取消或校验失败保留原会话。
- **品牌与主题。** [系统名称和 Logo](common/tenant-brand.js) 缺省时使用应用名称和内置图标。[主题色](common/tenant-theme.js) 清空后，普通租户跟随平台，平台回到系统默认色。显式选择默认蓝会保存固定色值。
- **代管。** 租户代管或用户代管时，数据范围按有效身份确定，审计记录实际登录人。只允许本人执行的操作应在云端显式拒绝代管。

## 权限体系

排查“能打开页面但不能操作”时，按以下顺序核对。

1. **路由和菜单。** 在根 `pages.json` 注册页面，检查 `uniIdRouter.needLogin` 是否覆盖新路径。菜单 URL 使用带前导斜杠的页面路径。核对客户端、目录层级和页面功能归属。[菜单实现](uniCloud/cloudfunctions/uni-id-co/module/admin/menu-admin.js) 区分目录和页面，空目录不显示。
2. **功能范围。** `feature_scope` 的 `platform` 表示平台功能，`product` 表示产品包功能，`builtin` 表示内置页面。普通租户先检查产品包是否包含目标产品页面。内置页面跳过普通角色菜单筛选，接口仍须鉴权。
3. **角色和操作。** 用户的 `role` 对应 `role_id`，角色的 `menu_ids` 对应 `menu_id`，操作授权按 `permission_id` 匹配。检查权限所属菜单及角色授权。授权变更后使用新登录会话验证，已有权限快照可能尚未更新。
4. **云端和数据范围。** 前端按接口返回的 `auth` 控制按钮。独立业务方法调用 `checkPermission()`，平台专属功能另加 `checkPlatform()`。通过 `this.admin.db` 访问声明的业务表。部门、本人、父记录等限制由业务方法补充，列表、写入、回收和恢复都要覆盖。

## 数据库设计

| 领域 | 主要集合 |
|---|---|
| 租户与产品包 | `ucsdb-tenants`、`ucsdb-product-packages` |
| 用户与授权 | `uni-id-users`、`uni-id-roles`、`uni-id-permissions`、`ucsdb-admin-menus`、`ucsdb-department` |
| 登录与设备 | `uni-id-log`、`uni-id-device`、`ucsdb-device`、`ucsdb-verify-codes` |
| 应用与素材 | `ucsdb-app-list`、`ucsdb-app-versions`、`ucsdb-assets`、`ucsdb-asset-groups` |
| 系统字典 | `ucsdb-dict-types`、`ucsdb-dict-items` |

新租户业务表按以下规则设计。现有系统表和共享表以各自 Schema 为准。

| 字段组 | 字段与写入方式 |
|---|---|
| 主键、归属 | 数据库生成 `_id`，服务端写入 `tenant_id` |
| 创建、更新 | `create_id`、`create_name`、`create_date` 和 `update_id`、`update_name`、`update_date`，新增时初始化两组，修改时刷新更新信息 |
| 可选回收站 | `is_deleted` 默认 false，删除时记录 `delete_id`、`delete_name`、`delete_date`，恢复保留删除痕迹 |

- 普通关联使用文档主键，如 `department_id`、`group_id`。业务编码如 `department_code`、`group_code` 用于识别和检索。菜单、角色、权限及 `appid` 沿用各自标识。
- 依据实际查询建立索引。租户内唯一编码可参考[商品唯一索引](templates/business/database/product.index.json)，由数据库约束并发写入。示例中已回收的编码仍占用。
- 启用回收站需同时配置[公共字段](templates/business/config/common-fields.example.json)和服务端 `softDelete` 表清单。**未启用软删除的业务表调用 remove() 将物理删除。** 完整字段类型、必填项和恢复行为见[模板说明](templates/business/README.md)。

## 公共能力

| 场景 | 复用入口 |
|---|---|
| 页面布局 | [ucs-admin-layout](components/ucs-admin-layout/ucs-admin-layout.vue) 提供 Header、Footer 左右分区、自定义插槽和默认分页 |
| 列表与弹窗 | [分页工具](common/pagination.js)、[选择弹窗](components/ucs-admin-picker-dialog/ucs-admin-picker-dialog.vue)、[回收站](components/ucs-admin-recycle-bin/ucs-admin-recycle-bin.vue) |
| 状态与异常 | [表格空状态](components/ucs-admin-table-empty/ucs-admin-table-empty.vue)、[整页异常](components/ucs-admin-exception/ucs-admin-exception.vue)、[会话错误处理](common/session-errors.js) |
| 图片与字典 | [图片上传](components/ucs-admin-image-upload/ucs-admin-image-upload.vue)、[文件地址解析](common/storage.js)、[字典工具](common/dictionary.js) |
| 云端业务 | [ucs-admin-common](uniCloud/cloudfunctions/common/ucs-admin-common/README.md) 提供身份上下文、租户范围、审计、分页、唯一校验和回收恢复 |

## 二次开发

以新增商品管理为例，先阅读[业务模板接入步骤与接口约定](templates/business/README.md)。

1. 复制列表和共用表单到项目 `pages/product/`，将表结构和索引放到 `uniCloud-alipay/database/`，将独立对象放到 `uniCloud-alipay/cloudfunctions/product-co/`。按实际领域统一替换名称、字段和权限码。
2. 在对象的 `_before` 使用 `createContext` 声明集合和回收范围。页面通过 `importTenantAdmin('product-co')` 调用，回收站使用同一对象。框架内置认证和管理接口继续由 `uni-id-co` 提供。
3. 合并[路由](templates/business/config/pages.example.json)，按[菜单](templates/business/config/menu.example.json)和[操作权限](templates/business/config/permissions.example.json)配置授权。核对页面、产品包、角色、云端方法和响应字段。
4. 在项目根目录执行 `npm test`。模板测试使用内存数据库和模拟界面，新业务另补接口契约、权限和隔离测试。部署到测试空间后验证搜索分页、新增编辑、回收恢复及越权拒绝。

[Skill.md](Skill.md) 维护代码约定、参考实现和验收清单。模板文档维护复制步骤和接口契约。云端公共模块文档维护方法参数与限制。版本变更记录在 [changelog.md](changelog.md)。
