---
name: ucs-design-admin
description: 在 uni-app 或 uni-app X Web 项目中新增、修改或审查 UCS Design Admin 页面、组件、业务云对象及相关权限和租户数据时使用。与后台无关的页面或云函数可跳过。
---

# UCS Design Admin 开发规范

## 1. 适用范围与工作流程

先确定任务属于框架维护还是独立业务开发，再明确数据归属（平台、租户或共享只读）、所属菜单、操作权限和可访问记录。按需从下表进入源码，沿调用链核对页面、接口、数据表和测试。

- 分析任务说明现状、影响和建议。实施任务保留工作区已有修改，仅调整相关文件。
- 修改公共契约时检查全部调用方和业务模板，同步迁移并清理失效的导入、样式和逻辑。
- 本地修改、数据迁移与线上部署分别确认任务范围。安装、部署与功能说明见 [README](README.md)。

## 2. 架构与兼容性

[应用入口](../../main.js) 安装 [Admin 插件](index.js)。Web 公共能力在插件层初始化，页面使用 Vue 3 `script setup` 和 Element Plus。涉及 Web 专属依赖时保留条件编译边界。

- 同时考虑 uni-app Vue 3 与 uni-app X 的 Vapor、VDOM。渲染差异集中在 [Vapor 适配层](common/vapor.js) 或兼容组件，业务页面避免直接依赖 Vue 内部接口。
- 插件统一同步首次匹配和后续成功导航。首页取 [pages.json](../../pages.json) 首项，菜单高亮和面包屑由当前路由与已授权菜单推导。页面不重复注册监听，不手动选中菜单。
- 路由同步与页面鉴权分开处理。未使用公共布局的页面也能同步菜单，但不会执行布局内的权限检查。新增受保护页面优先使用公共布局，独立页面须核对访问控制。

## 3. 公共能力索引与命名

以下路径相对本模块。先查看对应入口的参数、事件和调用示例，再决定是否扩展公共能力。

| 开发场景 | 入口 |
| --- | --- |
| 导航与窗口 | [路由和菜单](common/navigation.js) · [侧栏](windows/left-window.vue) · [顶栏](windows/top-window.vue) |
| 布局和弹窗 | [页面布局](components/ucs-admin-layout/ucs-admin-layout.vue) · [公共弹窗](components/ucs-admin-dialog/ucs-admin-dialog.vue) · [选择弹窗](components/ucs-admin-picker-dialog/ucs-admin-picker-dialog.vue) |
| 跨渲染模式 | [加载指令](common/directives/loading.js) · [页签](components/ucs-admin-el-tabs/ucs-admin-el-tabs.js) · [描述列表](components/ucs-admin-el-descriptions/ucs-admin-el-descriptions.js) |
| 视觉与主题 | [全局样式](common/styles/index.css) · [变量](common/styles/variables.css) · [表格](common/styles/table.css) · [弹窗](common/styles/dialog.css) · [租户主题](common/tenant-theme.js) |
| 列表与反馈 | [分页](common/pagination.js) · [日期时间](common/format.js) · [操作错误](common/operation-error.js) · [异常展示](components/ucs-admin-exception/ucs-admin-exception.vue) |
| 表单与资料 | [字典](common/dictionary.js) · [业务编码](common/business-code.js) · [图片上传](components/ucs-admin-image-upload/ucs-admin-image-upload.vue) · [密码策略](common/password-policy.js) |
| 人员与组织 | [人员选择](components/ucs-admin-user-picker/ucs-admin-user-picker.vue) · [部门选择](components/ucs-admin-department-picker/ucs-admin-department-picker.vue) · [角色选择](components/ucs-admin-role-picker/ucs-admin-role-picker.vue) · [成员管理](components/ucs-admin-member-dialog/ucs-admin-member-dialog.vue) |
| 授权与回收 | [权限树](components/ucs-admin-permission-tree/ucs-admin-permission-tree.vue) · [授权联动](common/authorization-tree.js) · [回收站](components/ucs-admin-recycle-bin/ucs-admin-recycle-bin.vue) |
| 请求与身份 | [公共请求和会话](common/session-errors.js) · [租户入口](common/login-tenant.js) · [代管上下文](common/tenant-session.js) · [租户品牌](common/tenant-brand.js) |
| 云端 | [公共接口说明](uniCloud/cloudfunctions/common/ucs-admin-common/README.md) · [上下文入口](uniCloud/cloudfunctions/common/ucs-admin-common/index.js) · [租户范围](uniCloud/cloudfunctions/common/ucs-admin-common/lib/tenant-scope.js) |

新增文件采用 kebab-case。公共组件目录与主文件同名，使用 `ucs-admin-*`，Element Plus 兼容组件使用 `ucs-admin-el-*`。显式导入用 `AdminXxx` 或 `AdminElXxx`，easycom 标签沿用注册名。局部组件随业务模块维护。

## 4. 前端开发规范

- 标准列表用 `mode="table"`，树表或内容页用 `card`，左右分区用 `split`。省略模式时只渲染默认插槽。每个区域保留一个纵向滚动容器。
- 普通列表接入布局分页，独立分页复用公共配置和事件处理。服务端完成筛选、计数与分页，树形数据保留完整层级。查询、翻页和修改页容量各触发一次有效请求。
- 表单优先复用已有记录，仅补查缺失数据。提交期间防止重复操作，切换记录、关闭弹窗或卸载页面后丢弃过期响应。区分加载、空数据与请求失败，失败时提供适当的重试入口。
- 优先使用原生组件和公共样式。状态按语义使用 ElTag，只读标识用 `type="info"`。颜色跟随主题变量，兼顾深色模式和窄屏。业务页避免复制公共组件的尺寸和布局规则。
- 日期使用 `formatDate` 或 `formatDateTime`，业务时区和到期边界单独计算。普通空值留白，保留有效的 0、false 和有业务含义的状态。

## 5. 登录、租户与代管

- 框架接口使用 `importTenantAdmin()`，独立业务传入云对象名。公共层统一处理接口错误和会话失效，页面负责业务反馈，避免重复提示和跳转。
- 租户号按五位字符串处理，保留前导零。切换租户前校验目标，失败或取消时保留原会话。品牌和数据跟随当前有效租户，登录重定向保留原登录租户号及目标页面。
- 登录成功或复用有效登录时调用 `beginAdminSession()`，主动退出使用 `logoutAdmin()`。同一会话并发失效只提示、清理和跳转一次，旧请求不得影响新会话。
- 登录失效优先清除所有代管状态。仅代管凭证失效时恢复上级身份。员工代管取双方权限交集，不能回退到原平台身份。仅租户代管下明确允许的平台维护操作可使用原平台身份。
- 代管期间禁止管理应用及版本，禁止删除、禁用当前账号或原登录账号，也不得为两者重置密码。业务数据按有效身份访问。

## 6. 权限与数据安全

### 操作权限与身份保护

以所属页面的 `menu_id` 确定权限归属。主表、子表、弹窗、批量操作及复用接口均按实际业务动作映射 READ、CREATE、UPDATE、DELETE。辅助接口跟随所属操作，例如添加候选查询使用新增权限，回收站查看与恢复使用删除权限。需要独立授权的操作（如代管）使用明确配置的特殊权限。

每个普通业务页面配置一项以 `READ_` 开头的基础查询权限。列表、详情、日志与统计复用该权限。框架[按菜单识别查询依赖](uniCloud/cloudfunctions/uni-id-co/module/admin/access-admin.js)，同一菜单不能配置多项基础查询权限。独立授权的特殊操作使用其他前缀。

前端按接口返回的 `auth` 控制入口。每个云端方法独立校验操作权限、有效身份、租户、记录范围和关联关系。拥有操作权限不解除以下保护。

- 平台全权通过 `isPlatformAdmin` 判断。企业 `admin` 必须匹配本租户有效角色，动态取得产品包权限。系统管理员角色定义受保护，禁止手动创建、编辑、授权、删除或恢复。
- 分配成员角色与修改角色权限分别鉴权。具有系统用户修改权限时可分配本租户有效角色，包括为本人分配 admin。编辑角色授权仍须校验操作者可授予范围。
- `is_root` 由服务端设置。人员管理按[公共身份过滤](uniCloud/cloudfunctions/uni-id-co/module/admin/admin-database.js)排除初始管理员，覆盖搜索、统计、分页、详情与日志。禁止通过用户管理修改、重置密码、删除、恢复或代管该账号，保留本人自助维护入口。不要按 admin 角色整体排除。
- 新密码按 uni-id 的 `passwordStrength` 在前后端校验，客户端只获取必要策略。登录和旧密码验证沿用已有凭据，不套用新密码规则。

### 有效权限与原始授权

| 场景 | 必须保持的约束 |
| --- | --- |
| 内置功能 | 所有后台用户自动获得启用且未删除的内置页面及其全部有效操作，包括后续新增和特殊权限。仅将适合全员开放的能力设为内置。内置项不参与分配、联动、计数或提交。 |
| 产品包与角色 | 产品包只分配产品页面，动态覆盖关联操作。企业普通用户另取角色与有效产品包的交集，企业管理员和租户代管另取产品包全部权限。平台按平台授权合并。 |
| 登录与签发 | 未分配产品包的有效企业租户可使用内置功能，已配置但失效的产品包仍阻止登录。按当前有效范围签发权限快照，不回写角色授权或审计字段，不改写已签发快照。 |
| 授权变更 | 新增角色或产品包不接受授权字段。后续配置使用修改权限，服务端校验归属、可授予范围和查询依赖。授予操作时须具备所属页面的查询权限，撤销查询时同步撤销该页操作。按可编辑范围合并，主动取消即撤销，范围外只保留仍存在的原授权，禁止越权新增。依赖冲突时拒绝保存。 |
| 回收恢复 | 保留原始授权并检查全部关联完整性。企业角色仅对当前有效产品范围、平台角色对非内置授权复核操作者权限和查询依赖。不得先按操作者可见范围过滤。产品包保留已改为内置或平台功能的原页面关联。 |

## 7. 云端与数据库开发

新业务按领域创建或扩展独立云对象。仅维护框架内置接口时修改 [uni-id-co](uniCloud/cloudfunctions/uni-id-co/)，沿用框架的系统表、共享表和平台访问边界。

- 独立云对象在 `_before` 中通过 `createContext(this, { collections, softDelete })` 建立 `this.admin`。服务端声明业务表白名单和可回收子集，不接受客户端指定系统表或任意集合。客户端调用业务方法时，第一个参数传业务数据，第二个参数留给代管凭证。
- 方法入口调用 `this.admin.checkPermission(id)`，平台专属操作另加 `checkPlatform()`。通过 `this.admin.db` 在服务端限定数据范围，查询、计数、写入和恢复使用一致的租户边界。写入仅提取允许的业务字段。
- 使用 `listPage` 做服务端分页，限定查询列、条件、返回字段和排序，使用唯一字段保证排序稳定。业务编码复用 `businessCode` 和 `writeUnique`，配套租户内唯一索引防止并发冲突。
- 按实际查询维护 Schema、访问权限及索引。未配置软删除的表调用 `remove()` 会物理删除。普通查询排除已删除记录，恢复前复核父记录、唯一约束和业务权限。

### 数据库公共字段

租户业务表按[公共字段模板](templates/business/config/common-fields.example.json)合并对应分组的 `properties` 和 `required`。字段类型、必填项和默认值以模板为准。系统表和共享表沿用各自的 Schema。

- 基础字段（`base`）包括 `_id`、`tenant_id`、`create_id`、`create_name`、`create_date`、`update_id`、`update_name`、`update_date`。
- 启用回收站时，在云对象的 `softDelete` 中声明该表，并增加 `is_deleted`、`delete_id`、`delete_name`、`delete_date`。
- `_id` 由数据库生成。服务端按有效租户写入 `tenant_id`，按实际操作者维护[审计字段](uniCloud/cloudfunctions/common/ucs-admin-common/lib/record-metadata.js)（代管时记录发起代管的账号）。禁止客户端指定租户、删除状态或审计信息。
- 新增时同时初始化创建和更新信息。修改、软删除和恢复均刷新更新信息，保留创建信息。软删除时记录删除人和时间，恢复时重置删除状态并保留最近一次删除信息。

## 8. 新增业务模块

- 参照[标准业务模板](templates/business/README.md)接入独立业务。列表、表单和回收站使用同一业务云对象。确认路由受登录保护，菜单路径与注册页面一致。
- 通过菜单管理或业务初始化数据登记菜单和操作权限，核对云对象权限标识、产品包和角色授权。独立业务无需修改框架[内置权限目录](uniCloud/cloudfunctions/uni-id-co/module/admin/permission-catalog.js)或向 `uni-id-co` 注册业务接口。变更框架内置权限时才同步核对该目录及[框架权限种子](uniCloud/database/uni-id-permissions.init_data.json)。

## 9. 验证、交付与文档维护

- 按影响范围运行[相关测试](../../tests/)，公共契约变更在项目根目录运行 `npm test`。前端检查适用的 Web 渲染模式、交互和异常路径，编译通过与浏览器实测分别记录。
- 权限或数据变更覆盖允许和拒绝路径、跨租户访问、身份保护及适用的代管场景。涉及授权生命周期时验证保存、恢复和重新签发。交付说明实际改动、验证结果、未验证项及必要的部署或迁移步骤。
- 仅在架构边界、公共契约、安全约束或开发流程变化时更新本文件。先查找原章节，合并或替换旧规则，每项约束只维护一处。新增可复用能力优先补充索引和有效链接。
- 页面文案、尺寸和内部实现留在源码，具体边界与历史回归场景写入测试，功能说明归入 README，版本变更归入[更新记录](changelog.md)。未实施的提议不写入规范。
