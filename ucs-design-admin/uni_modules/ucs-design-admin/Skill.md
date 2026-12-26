---
name: ucs-design-admin
description: 在使用 uni_modules/ucs-design-admin 的 uni-app 项目中新增独立业务云对象、修改或审查后台模块时使用。按现有 Vue 3、Element Plus 和 uniCloud 约定处理页面布局、表格弹窗、服务端分页、上传、登录、权限和租户隔离。仅涉及其他前端或无关云函数时跳过。
---

# UCS Design Admin 开发规范

安装、部署和功能概览见[框架使用指南](README.md)。本文维护开发约定、参考实现和验收要求。

把 `uni_modules/ucs-design-admin/` 作为下文的路径基准。项目入口 `main.js`、路由 `pages.json` 和 `tests/` 位于项目根目录。

## 接到任务后

1. 区分分析和实施。只要求分析时，核对代码并说明现状、影响和建议。要求实施时，沿调用链修改并验证，保留工作区已有改动。
2. 先确定模块属于平台维护、租户业务还是共享只读，列出实际需要的读写权限。检查同类页面、公共组件、接口返回值及表结构，仅阅读本次涉及的分支。
3. 优先复用现有组件和工具。修改公共契约前查找全部调用方，迁移后移除失效引用、样式和事件。避免顺带重构其他业务。数据库重置、历史迁移和线上部署需依据当前任务单独判断。

## 选择参考实现

| 任务 | 先读文件 | 重点 |
|---|---|---|
| 新建单表业务 | [标准列表](templates/business/pages/product/product.vue)、[共用表单](templates/business/pages/product/components/product-editor.vue) | 先按模板配套独立云对象，再增加业务差异 |
| 框架列表、子表管理 | [系统字典](pages/platform/dictionary/dictionary.vue) | 布局、独立分页、表单和权限 |
| 树形管理 | [部门管理](pages/system/department/department.vue) | 层级、底部统计和展开操作 |
| 选择弹窗 | [角色选择](components/ucs-admin-role-picker/ucs-admin-role-picker.vue)、[部门选择](components/ucs-admin-department-picker/ucs-admin-department-picker.vue) | 分页多选、树形单选和回显 |
| 多区域列表 | [素材管理](pages/system/asset/asset.vue) | 分组、卡片、上传和独立加载状态 |
| 租户配置 | [租户管理](pages/platform/tenant/tenant.vue) | 系统品牌、主题继承与平台限制 |

## 页面、表格和弹窗

- 保持 Vue 3 `<script setup>` 写法，按需引入 Element Plus 组件、指令及对应样式。框架插件由根入口 `app.use()` 安装。集中在 [index.js](index.js) 的 WEB 条件编译区处理 Element Plus 全局配置和租户短链解析，避免在页面重复初始化。
- 使用 [ucs-admin-layout](components/ucs-admin-layout/ucs-admin-layout.vue)。查询放 `#header-left`，新增、回收站、刷新放 `#header-right`。底部提示或批量操作放 `#footer-left`。表格模式默认右侧分页，提供 `#footer-right` 会替换它。完全自定义时才使用 `#header` 或 `#footer`。
- 分页列表参考以下模板片段。列定义和查询控件按业务填入，保持表格自身滚动。

```vue
<ucs-admin-layout mode="table" :pagination="pagination" :loading="loading" @change="changePage">
  <el-table v-loading="loading" :data="rows" row-key="_id" height="100%">
    <template #empty>
      <ucs-admin-table-empty :loading="loading" :error="error" description="暂无符合条件的数据" />
    </template>
  </el-table>
</ucs-admin-layout>
```

- 新列表用 [useListPagination](common/pagination.js) 绑定查询及翻页。查询调用 `search()` 回到第一页，刷新保留已提交条件。用 `listParams()` 发送 `keyword/page/pageSize`，用 `syncPage(result)` 同步 `page/pageSize/total`。已有接口字段不同时在边界适配。使用公共分页常量，禁止全量加载后切片分页。弹窗和回收站同样由服务端分页。
- 完整层级树保留父子结构。部门、菜单用 `mode="card"`、`:padding="false"` 和底部统计。树表引入 [tree-table.css](common/styles/tree-table.css)，使用 `admin-tree-table` 和 `:indent="20"`。展开箭头、单选框、图标和文字垂直居中，保持独立展开热区，无悬停底色。
- 复用 [dialog.css](common/styles/dialog.css) 和 [variables.css](common/styles/variables.css)。表单弹窗使用 `admin-form-dialog`。管理型表格弹窗追加 `admin-table-dialog` 和 `body-class="admin-table-dialog-body"`，居中显示，嵌套时使用 `append-to-body`。工具栏使用 `admin-table-toolbar` 和 `admin-table-toolbar-actions`。表格直接放入内容区并填满剩余高度。分页放 `#footer`，说明使用 `admin-table-dialog-note`。无底部内容时省略。
- 选择器复用 `ucs-admin-picker-dialog`，按需加载选项。无搜索需求时传 `:searchable="false"`。多选按稳定标识跨页保留，取消不提交。部门选择只允许有效启用项，保留历史停用项回显。

## 状态和错误处理

- 列表、分组、权限树、验证码采用无文字的局部 `v-loading`。加载时隐藏空态、错误和旧计数占位，禁用分页、查询、刷新及可能重复提交的操作。查询和刷新按钮不重复转圈。保留登录、退出的全屏文字反馈及上传进度。保存按钮使用独立提交状态。
- 表格失败用 [tableLoadError](common/session-errors.js) 和 `ucs-admin-table-empty` 提示刷新，不增加重试按钮或重复警告条。整页阻断异常使用 `ucs-admin-exception`。请求竞态用序号或取消机制处理，只有最新请求能更新数据、错误和加载状态。
- 框架内置接口使用 `importTenantAdmin()`，独立业务接口使用 `importTenantAdmin(云对象名)`，其他请求按需使用 `withSessionHandling`。登录认证错误走 `describeLoginError`，后台操作错误用 `describeRequestError` 和 `showOperationError`。不直接展示底层异常，不根据模糊网络错误推断欠费。登录失效交给统一会话处理，主动退出使用 `logoutAdmin()`。
- 租户号为五位字符串，保留前导零。复制地址和桌面启动复用 [login-tenant.js](common/login-tenant.js) 的租户短链，不附加 `desktop=1`。切换前校验目标可用性，在登录页内确认，取消或校验失败时保留原会话。

## 字段、图片和主题

- 新业务编码优先使用 `实体_code`，如 `package_code`、`department_code`、`dict_code`、`group_code`。沿用 [business-code.js](common/business-code.js) 和公共模块的 `businessCode()`。普通关联使用文档 `_id`。保留 `tenant_no`、`appid`、角色、菜单及权限标识的既有语义。
- 业务图片优先复用 `ucs-admin-image-upload`，按用途指定独立目录。保存永久文件标识，列表通过 [storage.js](common/storage.js) 批量解析预览地址。上传期间禁止提交。字典图标使用 `dict-icons`，不接入素材选择、登记或引用表。跨租户只返回授权业务所需图片，管理备注不随字典选项下发。
- 颜色使用 `ucs-admin-color-picker` 和 [tenant-theme.js](common/tenant-theme.js) 的统一预设。首位为系统默认色。清空保存空字符串，平台回到系统默认，租户跟随平台，字典项无颜色。显式选择默认蓝时保存实际色值，不能把继承展示值回写表单。

## 权限设计

以可访问的页面菜单 `menu_id` 为授权单位。先列出页面实际操作，再按下表复用权限。主表、子表、弹窗、批量操作和回收站共享页面权限。仅配置已实现的能力，不因增加接口、表或组件再建一套权限。

| 页面权限 | 适用操作 |
|---|---|
| `READ_<资源>` | 列表、搜索、分页、详情、统计、关联名单和只读弹窗 |
| `CREATE_<资源>` | 新增、添加子项、添加成员、普通导入、上传新素材 |
| `UPDATE_<资源>` | 修改、排序、移动、普通业务启停和维护已有记录的关联关系 |
| `DELETE_<资源>` | 删除、移除成员、批量删除、查看普通回收站和恢复 |

- 业务页面按需定义 READ、CREATE、UPDATE、DELETE，使用同一资源名和唯一的基础查询。仅用户代管（ENTER_USER_DELEGATION）与租户代管（ENTER_UCSDB_TENANT_MANAGEMENT）独立授权。登录日志归查询，重置密码、账号启停、角色分配、版本发布及下线归修改。禁止为子操作另建权限。
- 例如部门人数和成员名单沿用部门查询，字典项复用字典权限，应用版本增删改查复用应用权限。业务图片上传随所属表单鉴权，不额外要求素材库授权。
- 勾选目录只联动可授权子页面及查询。勾选操作补选所属页面和查询。取消页面或查询清除关联操作，不自动授予写入或代管。服务端保存角色时复核授权范围、页面归属和查询依赖。
- 平台和企业租户统一使用内置角色 `admin`（系统管理员）。平台通过种子初始化，企业开通时与租户同事务创建角色，不创建账号。禁止通过角色管理新增、修改、授权、删除或恢复内置角色。按标识保护，禁止依赖姓名或角色名称鉴权。平台全权使用 isPlatformAdmin 判断，企业必须匹配本租户有效角色并通过 tenantScope 动态计算产品包权限，禁止复制权限或跨租户提权。初始管理员是平台首次注册账号的默认姓名，is_root 由服务端设置。
- 系统用户修改权限可授予本租户已有的 admin 角色，包括给本人授权，需视为高权限。分配已有角色只检查角色有效性和所属租户，平台内置 admin 无需角色记录。编辑角色授权仍校验授予范围。禁止通过用户管理修改、重置密码、删除、恢复或代管 is_root 账号，禁止客户端设置此标记。本人从个人中心维护资料和密码。
- 人员管理查询复用 admin-database.js 的 excludeRoot(db)，在服务端计数、搜索和分页之前排除 is_root 为 true 的账号。按 ID 查详情和日志也要过滤。部门和角色人数聚合及名单共用 memberFilter，直接聚合必须显式限定当前租户。不得按 admin 角色过滤，不向管理列表返回 is_root，不在全局数据库层、认证、个人中心或写入校验中隐藏初始管理员。
- 角色和产品包新增时不接受授权字段，单独配置菜单和权限使用修改权限。角色恢复与授权保存共用查询依赖校验。内置权限从数据库种子导入，业务权限用菜单管理手动维护。
- 部门和角色复用 ucs-admin-member-dialog 与 member-list.js，分别校验 READ_UCSDB_DEPARTMENT 和 READ_UNI_ID_ROLES。按所属租户校验部门或角色后，再由服务端构建筛选条件。角色按当前页 role_id 批量聚合，按角色和用户去重。仅部门支持包含下级。成员搜索和分页在服务端完成，手机号脱敏，禁止返回原始用户记录。
- 代管时业务数据使用当前有效身份。平台专属管理与回收站统一取平台原登录身份，仅租户代管允许该规则，用户代管禁止回退。任何代管都禁止管理应用和版本。禁止删除或禁用当前账号和原登录账号，也禁止为两者重置密码。
- 每个方法都在云端鉴权。查询显式校验查询权限，不以任一写权限替代。前端使用接口返回的 `auth` 控制入口。复用查询权限仍要限制租户、数据范围和返回字段，关联名单只返回必要信息并脱敏。
- 修改权限时同步[云端目录](uniCloud/cloudfunctions/uni-id-co/module/admin/permission-catalog.js)、[初始化数据](uniCloud/database/uni-id-permissions.init_data.json)、Schema、前端和测试。验证只读、单项写入、代管拒绝、初始管理员保护、不完整授权及跨租户拒绝。

## 云端开发先区分业务与框架

### 新业务使用独立云对象

1. 先查项目业务目录。按业务领域创建或扩展独立的 `<domain>-co`，关联子表归同一领域。不要把项目业务写进 `uni-id-co`，也不要从其他云对象内部相对导入代码。框架内置身份、菜单、租户等仍归框架维护。
2. 参照[可复制的业务模板](templates/business/README.md)和[商品云对象](templates/business/cloudfunctions/product-co/index.obj.js)。本项目业务页面放根目录 `pages/`，云对象和表定义分别放 `uniCloud-alipay/cloudfunctions/`、`uniCloud-alipay/database/`。按实际业务替换对象、接口、表、字段、索引和权限标识。核对项目路由、菜单、产品包及角色授权。
3. 云对象依赖 [ucs-admin-common](uniCloud/cloudfunctions/common/ucs-admin-common/README.md)。在 `_before` 里调用 `this.admin = await createContext(this, { collections, softDelete })`。两个数组都由服务端声明，后者只包含需要回收的业务表。不要传系统表。第一个参数用于业务数据，第二个留给代管凭证。
4. 每个方法执行 `this.admin.checkPermission(id)`。平台专属操作另加 `checkPlatform()`，本人操作按需求拒绝代管。使用 `this.admin.db` 和服务端数据范围，验证关联记录与行级授权。只提取允许的业务字段，租户及审计字段由上下文写入。区分有效身份和实际操作者。
5. 通过公共 `listPage` 实现搜索和服务端分页。查询列、排序、附加条件、返回字段由服务端指定，排序以唯一字段收尾。用 `businessCode` 规范编码，`this.admin.writeUnique` 包裹实际写入，配套租户内唯一索引。数据库索引承担并发防重。
6. 启用回收的表需定义 `is_deleted` 和删除审计字段。普通查询只读有效记录，`remove()` 写入删除状态。未配置的表调用 `remove()` 会物理删除。恢复时校验父记录和业务约束。用 `listDeletedRecords` 和 `restoreRecord` 对接公共回收站，传入 `object-name` 和 `kind`，云端固定表名。
7. 页面用 `importTenantAdmin('product-co')` 这样的显式对象名。测试两个租户、普通用户、无权用户及适用的代管场景，覆盖唯一冲突、回收和恢复。仅在目标业务目录放实例，不把模板本身作为线上对象发布。

### 新业务表的公共字段

- 以[公共字段片段](templates/business/config/common-fields.example.json)为准，合并 properties 和 required。对照[商品 Schema](templates/business/database/product.schema.json)检查类型、默认值、字段说明和客户端访问权限。不要将示例片段当作独立集合部署。
- 租户表基础 8 个字段为 `_id`、`tenant_id`、`create_id`、`create_name`、`create_date`、`update_id`、`update_name`、`update_date`。除数据库生成的主键外均必填。由上下文写入有效租户和真实操作人，新增同时初始化更新信息。
- 启用回收站另加 `is_deleted`（必填，默认 false）、`delete_id`、`delete_name`、`delete_date`。删除和恢复均刷新更新信息，恢复保留最近删除痕迹。覆盖代管、伪造字段、删除与恢复测试。
- 业务状态、排序、备注和编码按实际需求定义。不要批量修改已有平台共享表、系统表或第三方表。

### 配套页面、菜单和权限

- 复制整个业务页面目录。由列表持有对象名、请求实例、分页和权限。新增与编辑共用表单，只编辑副本，关闭后销毁。新增提交业务字段，编辑仅提交主键和可修改字段。取消不提交，保存成功后通知列表刷新。删除前确认，恢复后同步刷新。
- 对照[路由](templates/business/config/pages.example.json)、[菜单](templates/business/config/menu.example.json)、[权限](templates/business/config/permissions.example.json)逐项核对。菜单 url 对应加前导斜杠的页面 path，操作权限的 menu_id 对应页面 menu_id。确认产品包和角色范围。仅生成模板时不要修改项目真实路由或初始化数据。
- 同步验证列表、表单和回收站使用同一个对象。检查请求字段、分页返回值、列表 auth 与各接口权限码。模板改动运行 `node --test --test-name-pattern="标准业务模板|独立商品云对象" tests/tenant.test.js`。新增业务需针对实际页面和对象编写契约测试，不能仅靠模板测试判定接入成功。

### 维护框架内置功能

仅在修改框架职责内的接口时，核对 `uniCloud/cloudfunctions/uni-id-co/` 下的 `module/admin/index.js`、`index.obj.js`、`config/permission.js` 与 `this.adminDb`。遵循既有的系统表、共享表、平台访问和内置回收规则。修改公共能力时同时验证框架调用方及独立业务模板。

两类代码都应同步维护 Schema 和索引。按真实查询优先采用单字段索引，保留必要的唯一组合索引。素材删除保留分组保护和回收站，不扫描无关业务表。

## 验收与交付

- 按改动范围检查调用方、遗留字段和未使用导入。在项目根目录运行 `git diff --check`、`node --test tests`，并对改动的 Vue 文件进行编译或项目构建验证。
- 页面变更在可用的本地环境验证加载、空数据、失败、正常数据及窄窗口。分页验证查询重置、末页删除、切换页容量和快速请求。公共组件至少检查两个不同调用场景。
- 权限或数据改动补充允许与拒绝用例，覆盖越租户访问、无权限操作、重复值和回收恢复等相关边界。使用隔离数据，避免污染真实业务。
- 交付时说明改动、测试结果、跳过原因和未验证项。明确哪些云对象、公共模块、Schema 或索引需要同步，区分本地修改与实际部署。

- 部门和角色成员维护共用 member-management.js 与成员弹窗。添加及人员候选查询使用所属页面 CREATE 权限，移除使用 DELETE 权限，不额外要求系统用户查询或修改权限。仅候选查询作为新增流程辅助接口按新增鉴权。部门包含下级放底部左侧，新增始终加入当前部门，转入需确认原部门，移除核对实际部门及当前树范围。角色添加追加，移除仅移除当前角色，允许本人操作。所有写入校验租户、初始管理员和关系变化，批量事务提交，角色变化清空 token。内置角色保护仅限制角色定义，普通成员可增减。

- 空字段展示统一留白，普通可选字段、日期和备注不使用横杠占位，避免空内容的冗余 fallback 或空元素。保留未配置、未分配、未分组等业务状态，以及 0、0人、false 等有效值。日期用显式空值判断，合法时间戳 0 仍按日期格式化。页面、详情、选择弹窗及回收站保持一致。

人员选择统一复用 ucs-admin-user-picker，负责人用单选、添加成员用多选。两者共用 member-columns、头像解析、服务端搜索分页和跨页选择；候选 fetchUsers 保持 keyword/current/size 契约，适配其他分页字段由调用方处理。添加成员传入 saving 和 closeOnConfirm=false，由调用方完成确认、提交和关闭，取消或失败保留选择。后端使用 presentMembers 批量补全部门编码、角色名称和脱敏信息，保留各自鉴权和候选条件。
