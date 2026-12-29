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
| 系统运维 | 租户管理、租户产品、菜单和操作权限、系统字典及字典项 |
| 工作台 | 顶栏、侧栏、主题切换、全屏、桌面应用安装入口 |

下文的项目根目录指包含 [main.js](../../main.js) 和 [pages.json](../../pages.json) 的目录。模块目录为 `uni_modules/ucs-design-admin/`。

| 位置 | 职责 |
|---|---|
| 项目根目录的 `pages/`、`uniCloud-alipay/` | 项目页面、独立业务云对象及业务表定义 |
| 模块的 [index.js](index.js)、`windows/` | Web 初始化、顶部窗口和左侧导航 |
| 模块的 [登录页面](loginPages/login/)、`pages/`、`components/`、`common/` | 内置页面、公共组件、会话和样式工具 |
| 模块的 [uniCloud/cloudfunctions](uniCloud/cloudfunctions) | 内置对象 `uni-id-co`、`uni-captcha-co` 和云端公共模块 |
| 模块的 [uniCloud/database](uniCloud/database) | 框架集合 Schema、索引和初始化数据 |
| 模块的 [templates/business](templates/business/README.md) | 可复制的商品管理示例，不自动注册路由或部署 |

## 安装与部署

以下步骤适用于本仓库完整项目。仅复制模块时，还需对照根项目配置入口、窗口、路由、依赖和云空间。

1. **准备项目。** 用 HBuilderX 打开项目根目录，准备 Node.js 和 npm。在根目录执行 `npm install`，安装 [package.json](../../package.json) 中的 Element Plus、图标和 dayjs。保留同级模块 `uni-config-center` 和 `uni-id-common`。根项目没有 npm 启动脚本。
2. **关联服务空间。** 在 HBuilderX 将项目关联到目标支付宝云空间，核对 [manifest.json](../../manifest.json) 的应用标识和名称。区分开发和生产空间，确认前端调用、数据库和云对象指向同一环境。
3. **配置认证。** 检查 `uni_modules/uni-config-center/uniCloud/cloudfunctions/common/uni-config-center/uni-id/config.json`。新环境使用独立的 `passwordSecret` 和 `tokenSecret`，核对令牌有效期、续期阈值和密码重试限制。已有环境保留原有密钥，避免影响密码校验或已签发令牌。使用手机验证码前配置短信服务和模板。不要把真实密钥写入示例或前端。
4. **初始化数据库。** 在新空间上传模块数据库目录中的 Schema 和索引，再导入菜单、操作权限和角色的 `*.init_data.json`。应用列表没有独立种子文件，按实际应用配置。管理员账号需单独注册。已有空间先备份并对比差异，避免重复导入或覆盖授权数据。
5. **部署云端代码。** 上传配置中心、身份模块及框架 `common/` 下所需公共模块，核对 [uni-id-co 依赖](uniCloud/cloudfunctions/uni-id-co/package.json)，再上传 `uni-id-co` 和 `uni-captcha-co` 及依赖。更新公共模块或配置后同步部署使用它们的云对象。
6. **运行 Web。** 在 HBuilderX 运行到浏览器，使用实际输出的地址。根入口已通过 `app.use(UcsDesignAdmin)` 安装插件。Web 端由框架插件统一引入 [Admin 样式](common/styles/index.css)，无需在 App.uvue 重复引入。[入口模块](index.js) 在创建应用前解析租户短链，安装时按运行时能力注册 Vapor 互操作插件并设置 Element Plus 中文语言包。[登录页](loginPages/login/login.vue)关闭顶部和左侧窗口。路由注册、`uniIdRouter.loginPage` 和 [loginPath](common/login-tenant.js) 应指向同一页面。
7. **注册平台管理员。** 首次部署先限制外部访问。打开默认入口或 `/?tenant_no=00000`，在账号登录区点击「注册管理员」。[注册状态接口](uniCloud/cloudfunctions/uni-id-co/module/register/get-admin-registration-status.js) 检查平台是否已有具备 admin 角色的系统账号。已有管理员时入口隐藏，勿通过删除账号重新初始化。
8. **验证和发布。** 登录后检查菜单、角色和租户管理，验证退出后回到登录页。用普通租户测试菜单范围和数据隔离。通过 HBuilderX 发行 Web，将生成的静态资源部署到目标站点，复测短链、登录、刷新和图片访问。发布前端不会同步云对象、数据库或索引。

## 多租户

「系统平台」的租户号为 `00000`。租户号是五位字符串，保留前导零。业务数据的 `tenant_id` 取租户文档主键，不能用地址栏中的租户号代替。

| 入口示例 | 用途 |
|---|---|
| `https://example.com/` | 普通入口，未指定目标租户 |
| `https://example.com/?tenant_no=00000` | 平台入口 |
| `https://example.com/?tenant_no=00001` | 指定已开通的租户 |

- **开通与授权。** 在租户产品中配置可用页面，在租户管理中开通租户、设置有效期并分配产品包。开通时在同一事务内创建租户和「系统管理员」角色（`admin`），任一写入失败都会回滚。开通不会创建用户账号。分配产品包后，可通过租户代管创建系统用户并授予该角色。
- **内置角色。** 平台通过初始化数据创建「系统管理员」，拥有平台全部权限。企业租户的同名角色仅获得当前产品包允许的权限，随产品包变化，无需复制授权。两端均可分配角色和查看成员，禁止手动创建、编辑、授权、删除或恢复该角色。首次注册的平台账号默认姓名为「初始管理员」，其特殊保护由 is_root 决定。
- **已有空间升级。** 先备份并按租户核对 uni-id-roles 中的 admin 记录。旧名称统一改为「系统管理员」。缺失或已删除时，先审查该租户仍持有 admin 的账号，确认授权后再补齐或恢复记录，避免意外启用管理权限。可参考平台角色种子，将 tenant_id 设为租户记录的 _id，permission 和 menu_ids 保持为空数组。升级不会自动修改已有用户姓名。
- **进入与切换。** 复制登录地址和[桌面应用](common/pwa.js)共用[租户短链](common/login-tenant.js)。未登录时进入目标登录页。已有其他租户会话时，登录页先检查目标可用性，再由用户确认退出并切换。取消或校验失败保留原会话。
- **品牌与主题。** [系统名称和系统图标](common/tenant-brand.js) 缺省时使用应用名称和内置图标。[主题色](common/tenant-theme.js) 清空后，普通租户跟随平台，平台回到系统默认色。显式选择默认蓝会保存固定色值。
- **代管。** 租户代管或用户代管时，数据范围按有效身份确定，审计记录实际登录人。只允许本人执行的操作应在云端显式拒绝代管。

## 权限体系

排查“能打开页面但不能操作”时，按以下顺序核对。

1. **路由和菜单。** 在根 `pages.json` 注册页面，检查 `uniIdRouter.needLogin` 是否覆盖新路径。菜单 URL 使用带前导斜杠的页面路径。核对客户端、目录层级和页面功能归属。[菜单实现](uniCloud/cloudfunctions/uni-id-co/module/admin/menu-admin.js) 区分目录和页面，空目录不显示。
2. **功能范围。** `feature_scope` 的 `platform` 表示平台功能，`product` 表示产品包功能，`builtin` 表示内置页面。普通租户先检查产品包是否包含目标产品页面。启用的内置页面及其全部关联操作（含后续新增）在签发令牌时自动授予所有后台用户，无需分配产品包或角色。接口仍须鉴权并限制数据范围。
3. **角色和操作。** 用户的 `role` 对应 `role_id`，角色的 `menu_ids` 对应 `menu_id`，操作授权按 `permission_id` 匹配。检查权限所属菜单及角色授权。授权变更后使用新登录会话验证，已有权限快照可能尚未更新。
4. **云端和数据范围。** 前端按接口返回的 `auth` 控制按钮。独立业务方法调用 `checkPermission()`，平台专属功能另加 `checkPlatform()`。通过 `this.admin.db` 访问声明的业务表。部门、本人、父记录等限制由业务方法补充，列表、写入、回收和恢复都要覆盖。

### 页面权限如何分配

预置的 10 个管理页面共 41 项权限。39 项为页面增删查改，社区用户通过客户端注册，无后台新增权限。当前内置的特殊权限为用户代管和租户代管。开发者可为需要独立授权的操作[定义特殊权限](Skill.md#开发者定义的特殊权限)。勾选页面或操作会自动勾选基础查询，取消查询或页面会清除该页全部操作。对于可分配页面，勾选父节点会全选可授权的操作，包括代管。

| 权限 | 同一页面内覆盖的功能 |
|---|---|
| 查询 | 列表、详情、登录日志、统计和关联信息，例如部门和角色的人数及脱敏成员名单 |
| 新增 | 主记录和子记录，例如新增应用版本、素材分组，以及添加成员和查询添加候选人 |
| 编辑 | 修改、启停、重置系统用户密码、分配角色、版本发布和下线、排序、移动及变更关联 |
| 删除 | 单条或批量删除、移除成员、查看回收站、恢复 |

应用及版本、菜单及操作定义分别共用所属页面权限。用户代管使用 ENTER_USER_DELEGATION，租户代管使用 ENTER_UCSDB_TENANT_MANAGEMENT。两者都不会随编辑权限自动授予。

### 部门与角色成员

在部门管理或角色管理点击人数（包括「0人」），即可查看成员名单，支持按账号、姓名或手机号搜索及服务端分页。部门可切换是否包含下级，角色按当前租户的角色标识匹配。正常和禁用的系统用户均计入，初始管理员、社区用户、已删除账号不计入。一个用户拥有多个角色时，每个角色内只计一次，因此各角色人数相加不代表用户总数。

两处共用 [成员弹窗](components/ucs-admin-member-dialog/ucs-admin-member-dialog.vue) 和 [成员查询](uniCloud/cloudfunctions/uni-id-co/module/admin/member-list.js)。分别复用部门查询和角色查询权限，无需额外授予系统用户查询权限。

| 入口 | 操作与范围 |
|---|---|
| 部门负责人 | [人员选择器](components/ucs-admin-user-picker/ucs-admin-user-picker.vue)单选，确认后回填表单 |
| 添加人员 | 右上角打开多选，支持服务端搜索、分页和跨页勾选，无固定提交人数上限。候选查询和提交均使用所属页面的新增权限 |
| 移除 | 表格行操作使用所属页面的删除权限，只解除对应关系，保留用户账号 |

部门弹窗左下角的「包含下级部门」只影响名单范围。添加人员始终加入当前部门，已有部门时确认转入。移除时核对实际所属部门，负责人需先调整。角色增减只影响当前角色。

[成员维护接口](uniCloud/cloudfunctions/uni-id-co/module/admin/member-management.js)在事务中更新关系并清空相关用户的令牌。成功后刷新名单和人数。

### 账号保护与代管

**系统用户修改权限只应授予可信人员。** 持有者可在本租户为自己或他人分配已有的 admin 角色，也可重置其他非初始管理员的密码。分配已有角色时校验租户和角色有效性，不再对比操作员的个人权限子集。编辑角色本身的授权仍校验可授予范围，租户实际权限受产品包限制。初始管理员（is_root 为 true）仅作为系统维护账号，不出现在系统用户列表、搜索、回收站、部门成员、人数统计和负责人选择中。通过用户管理按 ID 查询其资料或登录日志也会返回用户不存在。其他 admin 角色账号照常展示。

初始管理员可正常登录并在个人中心维护资料、修改密码和查看本人登录记录。后台仍禁止修改、删除、恢复或代管该账号。

角色和产品包新增时只保存基础资料，创建后使用修改权限配置菜单。角色保存和恢复都校验页面查询权限。新环境从数据库种子文件导入权限，日常增删改通过菜单管理的操作权限面板完成。

租户代管时，平台专属管理及其回收站使用原登录人的平台权限，业务数据使用当前租户范围。用户代管不继承原登录人的平台管理能力。两类代管均不可管理应用和版本。用户代管时，原登录人和被代管人均不可被当前会话删除、禁用或重置密码。

### 已有环境升级

升级前先核对[权限目录](uniCloud/database/uni-id-permissions.init_data.json)与现有角色，尤其复核用户查询、用户修改和应用修改权限的扩大范围。移除失效权限及角色引用，更新公共模块、云对象和前端，重新登录验证。初始化文件不会自动迁移现有授权。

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
| 页面布局 | [ucs-admin-layout](components/ucs-admin-layout/ucs-admin-layout.vue) 按模式提供内容区、工具栏、侧栏和分页 |
| 表单与详情 | [公共弹窗](components/ucs-admin-dialog/ucs-admin-dialog.vue) 固定标题和底部，正文使用 ElScrollbar |
| 列表与弹窗 | [分页工具](common/pagination.js)、[选择弹窗](components/ucs-admin-picker-dialog/ucs-admin-picker-dialog.vue)、[回收站](components/ucs-admin-recycle-bin/ucs-admin-recycle-bin.vue) |
| 状态与异常 | [表格空状态](components/ucs-admin-table-empty/ucs-admin-table-empty.vue)、[整页异常](components/ucs-admin-exception/ucs-admin-exception.vue)、[会话错误处理](common/session-errors.js) |
| 图片与字典 | [图片上传](components/ucs-admin-image-upload/ucs-admin-image-upload.vue)、[文件地址解析](common/storage.js)、[字典工具](common/dictionary.js) |
| 云端业务 | [ucs-admin-common](uniCloud/cloudfunctions/common/ucs-admin-common/README.md) 提供身份上下文、租户范围、审计、分页、唯一校验和回收恢复 |

### 如何选择布局

| 场景 | mode | 内容与分页 |
|---|---|---|
| 自定义工作台 | 省略 | 仅显示默认插槽，忽略标题、命名插槽和分页配置，无顶部和左侧留白 |
| 内容页或树表 | `card` | 可设置内容内边距，底部按需放统计信息 |
| 标准列表 | `table` | 表格内部滚动，默认右下角分页 |
| 分类与列表 | `split` | 左侧分类贯穿内容区，右侧传入含 `count` 的 `pagination` 时显示默认分页 |

所有模式保留页面鉴权、代管提示和可用高度约束。显式指定模式后，传入标题或头部插槽才显示头部。表格弹窗和回收站由表格自行滚动。具体插槽和滚动配置见[页面布局规范](Skill.md#初始化与页面布局)。

## 二次开发

以新增商品管理为例，先阅读[业务模板接入步骤与接口约定](templates/business/README.md)。

1. 复制列表和共用表单到项目 `pages/product/`，将表结构和索引放到 `uniCloud-alipay/database/`，将独立对象放到 `uniCloud-alipay/cloudfunctions/product-co/`。按实际领域统一替换名称、字段和权限码。
2. 在对象的 `_before` 使用 `createContext` 声明集合和回收范围。页面通过 `importTenantAdmin('product-co')` 调用，回收站使用同一对象。框架内置认证和管理接口继续由 `uni-id-co` 提供。
3. 合并[路由](templates/business/config/pages.example.json)，按[菜单](templates/business/config/menu.example.json)和[操作权限](templates/business/config/permissions.example.json)配置授权。核对页面、产品包、角色、云端方法和响应字段。
4. 在项目根目录执行 `npm test`。模板测试使用内存数据库和模拟界面，新业务另补接口契约、权限和隔离测试。部署到测试空间后验证搜索分页、新增编辑、回收恢复及越权拒绝。

[Skill.md](Skill.md) 维护代码约定、参考实现和验收清单。模板文档维护复制步骤和接口契约。云端公共模块文档维护方法参数与限制。版本变更记录在 [changelog.md](changelog.md)。
