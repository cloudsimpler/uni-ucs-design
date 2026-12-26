---
name: ucs-design-admin
description: 在使用 uni_modules/ucs-design-admin 的 uni-app 项目中新增独立业务云对象、修改或审查后台模块时使用。按现有 Vue 3、Element Plus 和 uniCloud 约定处理页面布局、表格弹窗、服务端分页、上传、登录、权限和租户隔离。仅涉及其他前端或无关云函数时跳过。
---

# UCS Design Admin 开发规范

本文件供后续框架维护和业务开发使用，规定实现方式、公共契约及验证要求。安装部署与功能说明见 [README.md](README.md)，可复制的前后端示例见 [业务模板说明](templates/business/README.md)。具体行为以当前代码为依据，分析建议不自动视为已实施功能。

下文路径以本模块为基准。项目入口 main.js、路由 pages.json 和 tests/ 位于项目根目录。

## 工作流程与修改范围

1. 区分分析和实施。分析先核对现状、说明影响，实施沿页面、组件、接口、数据表和测试完成修改。
2. 先明确数据属于平台维护、租户业务还是共享只读，确认页面菜单、读写权限和实际数据范围。
3. 查找公共能力及全部调用方，优先扩展现有组件。契约改变后迁移调用方，删除失效组件、样式、事件和导入。
4. 保留工作区已有改动，避免顺带重构。区分本地代码修改、历史数据处理和线上部署，按任务授权执行。
5. 文档引用当前文件和接口。功能名、角色名或数据模型仅在明确实施时统一调整，不将讨论中的提议写成既成规范。

## 参考实现

| 任务 | 参考入口 |
|---|---|
| 独立业务列表与共用表单 | [标准列表](templates/business/pages/product/product.vue)、[编辑表单](templates/business/pages/product/components/product-editor.vue) |
| 子表与管理型表格弹窗 | [系统字典](pages/platform/dictionary/dictionary.vue) |
| 树形表格 | [部门管理](pages/system/department/department.vue)、[树表样式](common/styles/tree-table.css) |
| 左右分区与卡片列表 | [素材管理](pages/system/asset/asset.vue) |
| 人员单选、多选 | [人员选择](components/ucs-admin-user-picker/ucs-admin-user-picker.vue) |
| 通用选择容器 | [选择弹窗](components/ucs-admin-picker-dialog/ucs-admin-picker-dialog.vue) |
| 角色和部门选择 | [角色选择](components/ucs-admin-role-picker/ucs-admin-role-picker.vue)、[部门选择](components/ucs-admin-department-picker/ucs-admin-department-picker.vue) |
| 人员信息与成员维护 | [人员列](components/ucs-admin-member-dialog/member-columns.vue)、[成员弹窗](components/ucs-admin-member-dialog/ucs-admin-member-dialog.vue) |
| 租户配置与开通 | [租户管理](pages/platform/tenant/tenant.vue) |
| 数据范围和公共业务能力 | [ucs-admin-common](uniCloud/cloudfunctions/common/ucs-admin-common/README.md) |

## 初始化与页面布局

- 页面保持 Vue 3 script setup 写法，显式引入使用的 Element Plus 组件、指令和样式，避免运行时无法解析组件。
- 登录组件位于 loginPages/login/，路由和跳转统一引用 common/login-tenant.js 的 loginPath，与项目 pages.json 中登录页注册及 uniIdRouter.loginPage 保持一致。
- 根入口通过 app.use() 安装 [框架插件](index.js)。Element Plus 中文配置、基础和深色样式、租户短链解析仅在 WEB 条件编译区加载，不在各页面重复初始化。
- 使用 [公共布局](components/ucs-admin-layout/ucs-admin-layout.vue)，复用公共样式 [variables.css](common/styles/variables.css)、[dialog.css](common/styles/dialog.css) 和表格样式，避免页面复制布局内部实现。

| 布局契约 | 用途 |
|---|---|
| mode="table" | 标准列表，默认提供底部右侧分页 |
| mode="card" | 树表、内容页，按需提供底部统计 |
| mode="split" 与 #aside | 左侧分类或导航贯穿内容区，右侧独立承载工具栏、内容和底部 |
| #header-left | 查询控件或当前区域标题 |
| #header-right | 新增、上传、回收站、刷新 |
| #footer-left | 统计、筛选、勾选及批量操作 |
| #footer-right | 自定义替换默认分页 |
| #header、#footer | 需要完全自定义整个区域时使用 |

- 默认未传 mode 时仅渲染默认插槽，忽略 title、Header、Footer、aside 和分页配置，不添加外层顶部、左侧留白；鉴权、异常与代管提示保持生效。card、table、split 使用 admin-viewport--spaced 保留统一外层间距。所有模式均保留高度约束和内部滚动；padding 属性仅控制卡片内容内边距，不控制外层间距。
- 显式设置 mode 时，Header 仅在 title 非空或提供 header、header-left、header-right 插槽时显示，不从菜单名称回退标题。无标题和 Header 插槽时隐藏整个 Header，底部分页与内容布局保持独立。
- split 模式传入含 count 的 pagination 时提供默认分页，未传入则保持无分页导航布局。保持左右区域独立滚动，不让右侧分页跨到分类下方。
- 所有公共布局统一启用 admin-viewport，在页面可用高度内显示。Header 和 Footer 不收缩，卡片和普通内容使用内部滚动；内容容器保持 min-height=0，外层隐藏溢出。带 Footer 的卡片仅内容区滚动，表格及素材列表继续由各自内部区域负责滚动，避免双滚动条。高度和页面外边距集中在 viewport.css 维护。内容和侧栏滚动使用 Element Plus ElScrollbar，Header、Footer 放在滚动区域外。表格模式保留 ElTable 内置滚动；card 或 split 中已有表格、素材列表等独立滚动区域时传 scrollable=false，由内容组件负责唯一的滚动容器。禁止为已迁移区域添加原生滚动条覆盖样式。
- 标准列表传 pagination、loading，监听 change。表格 height="100%"，内容区设置可收缩高度。
- 树形表格保留完整父子关系。部门和菜单使用 card、padding=false；使用 admin-tree-table、indent=20，展开箭头、选择框、图标与文字垂直居中，展开热区无悬停底色。
- 管理型表格弹窗使用 admin-form-dialog、admin-table-dialog 和 body-class="admin-table-dialog-body"；嵌套时 append-to-body，工具栏使用 admin-table-toolbar 与 admin-table-toolbar-actions。表格填满剩余空间，分页放 footer。说明使用 admin-table-dialog-note。
- 选择容器复用 ucs-admin-picker-dialog，无搜索需求传 searchable=false。保存期间禁止重复确认和关闭。

## 分页、加载与异常

- 列表使用 [useListPagination](common/pagination.js)。search() 回第一页，刷新保留已提交条件；listParams() 输出 keyword/page/pageSize，syncPage() 接收 page/pageSize/total。使用公共页容量常量。字段不同的接口由边界适配。
- 页面、选择弹窗、回收站均使用服务端搜索、计数和分页，删除末页数据后修正页码。树形查询按业务保留层级，避免用切片制造分页。
- 查询期间禁用查询、刷新、分页和易重复提交的操作。表格、分组、权限树、验证码使用无文字局部 Loading，空态和错误与 Loading 互斥。查询及刷新按钮不再额外转圈，保存使用独立提交状态。
- 保留登录、退出及上传所需的文字反馈。退出通过公共机制使用主题适配、延迟显示的 Element Plus 全屏 Loading。
- 表格失败使用 [tableLoadError](common/session-errors.js) 和 ucs-admin-table-empty 提示刷新。整页阻断使用公共异常组件，登录页按对应流程提供“返回登录”。同一异常不重复显示警告条和空态。
- 公共接口使用 importTenantAdmin()，独立业务使用 importTenantAdmin(云对象名)。会话统一由 session-errors 处理，主动退出使用 logoutAdmin()。登录错误使用 describeLoginError，后台操作使用 describeRequestError 和 [showOperationError](common/operation-error.js)。
- 只对明确错误码和信息定义规则，不根据模糊网络错误推断费用、余额或资源耗尽。
- 异步请求使用序号或取消机制。关闭或卸载时使旧请求失效，只有最新请求能够更新数据、错误和加载状态。

## 人员展示、选择与成员管理

- 统一使用 ucs-admin-user-picker。部门负责人单选，部门和角色添加人员多选。组件负责搜索、分页、跨页选择、禁选及数量限制，不负责直接写入成员关系。
- fetchUsers 接收 keyword/current/size，返回 errCode/data/total/current。其他分页接口由调用方转换，保留服务端纠正后的页码。
- 共用 member-columns 展示头像和姓名、灰色账号、部门名称和灰色编码、性别、脱敏手机号、角色标签、状态。使用公共头像解析和角色标签组件，姓名用常规字号及字重。
- 选择弹窗仅包含选择列与人员信息列，不提供操作列。成员管理弹窗包含序号、人员信息列及按权限显示的移除操作。
- 表单选择确认后回填。成员添加传 saving、closeOnConfirm=false，由调用方执行转入确认、添加和关闭；取消确认或提交失败保留选择。
- 候选和成员列表通过 [member-list.js](uniCloud/cloudfunctions/uni-id-co/module/admin/member-list.js) 的 presentMembers 批量补全部门及角色名称，不逐人查询。仅返回展示所需字段。

| 成员操作 | 部门 | 角色 |
|---|---|---|
| 查看、搜索、人数统计 | READ_UCSDB_DEPARTMENT | READ_UNI_ID_ROLES |
| 添加及添加候选查询 | CREATE_UCSDB_DEPARTMENT | CREATE_UNI_ID_ROLES |
| 移除 | DELETE_UCSDB_DEPARTMENT | DELETE_UNI_ID_ROLES |

- [成员维护](uniCloud/cloudfunctions/uni-id-co/module/admin/member-management.js) 共用鉴权、人员校验和事务。无需额外授予系统用户查询、修改权限。
- 部门包含下级筛选放弹窗左下角。添加始终进入当前部门，已有所属部门时确认转入；移除核对实际部门和当前树范围，负责人需先调整。
- 角色添加追加当前角色，移除仅解除当前角色，保留其他角色，允许本人操作。变更后清空相关用户 token，使后续请求重新校验会话。
- 部门和角色添加人员不设置固定提交人数上限；公共人员选择组件保留可选 limit，按具体业务需要传入。批量提交验证租户、系统用户身份、初始管理员和关联变化，事务失败回滚。完成后刷新名单和人数。
- 人数列显示“人数”，值带“人”，0人保持灰色并可点击。角色人数按角色和用户去重，各角色人数之和不代表用户总数。

## 空字段、图片与素材

- 普通可选字段、备注、日期为空时留白，移除横杠、冗余 fallback 和空占位元素。保留“未配置”“未分配”“未分组”等业务状态及 0、0人、false 等有效值。日期显式判断空值，合法时间戳 0 正常格式化。
- 素材使用 split 布局。左侧分组贯穿内容区；右侧工具栏、卡片和公共分页独立排列。footer-left 放全选当前页、已选数量及批量删除，不再设置顶部选择栏和“取消选择”。
- 空列表禁用全选，部分选中显示半选，加载和删除期间禁用相关操作。选中卡片仅保留主题边框，不加阴影。
- 素材预览区域使用普通容器处理鼠标点击。卡片标题完整换行，长文件名允许断行；卡片同排等高，操作区靠左、靠底部。复用现有间距，不额外分割按钮区域。
- 分组信息的复制操作使用 group_code，显示“复制分组编码”，不要复制文档 ID 冒充编码。
- 业务图片复用 ucs-admin-image-upload，按用途指定目录。保存永久文件标识，通过 [storage.js](common/storage.js) 批量解析预览地址，上传期间禁止表单提交。
- 字典图标使用 dict-icons，不提供素材库选择，不自动登记素材或维护引用关系。素材模块保留分组、回收站和租户隔离，删除时不扫描无关业务表。
- 公共回收站复用 [ucs-admin-recycle-bin](components/ucs-admin-recycle-bin/ucs-admin-recycle-bin.vue)。删除审计当前使用 delete_id/delete_name/delete_date，不把尚未实施的用户名快照视为已有字段。

## 编码、主题与租户入口

- 新业务编码使用实体_code，例如 package_code、department_code、dict_code、group_code，复用 [business-code.js](common/business-code.js) 和公共 businessCode()。普通关联使用文档 _id，保留角色、菜单、权限、appid 和 tenant_no 的既有标识语义。
- 租户号为五位字符串，保留前导零。复制登录地址、桌面启动使用 [租户短链](common/login-tenant.js)，不附加 desktop=1。切换前校验目标可用性，在登录页面内确认，失败或取消保留原会话。
- 租户字段统一显示“租户名称”“系统图标”，平台初始化名称为“系统平台”。菜单与页面标题统一为“租户产品”，具体功能组合继续称为“产品包”。
- 颜色使用原生 Element Plus 交互的 ucs-admin-color-picker，统一 [主题预设](common/tenant-theme.js)，第一位是系统默认色。空值表示继承或未设置，平台清空恢复默认，租户清空跟随平台，字典清空不设置颜色。选择默认蓝保存实际颜色，不把继承展示值自动写回。

## 页面权限与身份保护

### 页面菜单的增删查改

以页面菜单 menu_id 为权限归属单位。该菜单下所有对应操作统一使用该菜单的增删查改权限，覆盖主表、子表、弹窗、成员管理、批量操作及辅助接口。公共组件和接口复用不改变权限归属，按调用方所属页面菜单校验。

| 页面菜单权限 | 覆盖范围 |
|---|---|
| 查询权限 READ | 该页面菜单下的所有查询操作 |
| 新增权限 CREATE | 该页面菜单下的所有新增、添加操作 |
| 修改权限 UPDATE | 该页面菜单下的所有修改、更新操作 |
| 删除权限 DELETE | 该页面菜单下的所有删除、移除操作 |

- 根据操作的业务含义确定权限，不按数据库语句、接口数量或组件划分权限。辅助接口随所属操作鉴权，例如添加人员的候选查询使用新增权限；成员名单和统计使用查询权限；回收站查看与恢复属于删除管理，使用删除权限。
- 每个云端方法校验对应权限，前端入口和后端接口使用同一映射。组件按接口返回的 auth 显示操作，隐藏按钮不能替代后端鉴权。
- 勾选页面或操作补齐基础查询，取消查询或页面清除该页授权。增删改及特殊权限由角色明确授予，不因选中页面而自动获得。
- 角色和产品包新增不接受授权字段，后续菜单及权限配置使用修改权限。角色授权保存及恢复复核授予范围、页面归属和查询依赖。菜单和权限定义由初始化种子或菜单管理维护。

### 开发者定义的特殊权限

- 需要独立授权的特殊操作，由开发者根据业务需求定义特殊权限，说明操作含义、所属页面菜单和校验规则，并配置角色授权入口及前后端鉴权。
- 普通操作按所属菜单增删查改统一覆盖，特殊操作使用明确配置的独立权限，避免同一操作出现不一致或重复的权限判断。
- 用户代管 ENTER_USER_DELEGATION 与租户代管 ENTER_UCSDB_TENANT_MANAGEMENT 是当前框架的特殊权限实例，后续业务可以定义其他特殊权限。当前内置 41 项权限仅描述已有实现，不限制扩展数量。
- 权限变更同步 [权限目录](uniCloud/cloudfunctions/uni-id-co/module/admin/permission-catalog.js)、[初始化数据](uniCloud/database/uni-id-permissions.init_data.json)、Schema、页面、授权配置和测试。

### 独立生效的身份和数据保护

操作权限决定是否允许执行该类操作。身份和数据保护决定具体身份及记录是否允许访问或变更，两者分别校验。具备页面增删查改或特殊权限后，租户隔离、初始管理员保护、代管约束、关联有效性和数据完整性规则仍独立生效，不通过新增同义操作权限代替这些校验。

- 平台和企业租户角色统一为 admin（系统管理员）。平台通过种子初始化；开通企业租户时同事务创建角色，不创建用户。角色定义禁止手动创建、编辑、授权、删除和恢复，普通成员仍可增减。
- 平台全权复用 isPlatformAdmin；企业 admin 必须匹配本租户有效角色，由 tenantScope 动态计算产品包权限，禁止跨租户提权或复制全部权限到角色记录。
- 系统用户修改权限可分配本租户有效角色，包括为本人授予 admin；只校验角色有效性与租户，不额外比较操作员权限子集。编辑角色授权本身仍校验授予范围。
- 平台首次注册账号默认姓名为“初始管理员”。is_root 由服务端设置，用户管理不得修改、重置密码、删除、恢复或代管该账号；本人经个人中心维护资料和密码。
- 人员管理使用 [excludeRoot 和 memberFilter](uniCloud/cloudfunctions/uni-id-co/module/admin/admin-database.js)，在搜索、计数和分页前排除初始管理员，按 ID 查询资料和日志同样过滤。认证、个人中心和写入保护仍可读取该账号。不能按 admin 角色整体排除人员。
- 代管数据使用当前有效身份，审计记录实际操作者。平台专属维护仅租户代管可使用原平台身份，用户代管不能回退。代管期间禁止管理应用及版本，禁止删除或禁用当前账号、原登录账号或为两者重置密码。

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

## 验证与交付

- 按改动范围核对调用方、未使用导入、遗留组件及接口字段。文档改动检查事实和相对链接；Vue 改动验证组件及样式编译，公共组件检查不同调用场景。
- 逻辑或接口改动运行相关测试，必要时运行项目根目录 node --test tests。使用 git diff --check 检查本次变更，不覆盖其他已有工作。
- 分页检查查询重置、页容量、末页修正和请求竞态；有可用运行环境时检查加载、空数据、失败、正常数据及窄窗口。未进行浏览器实测时如实说明。
- 权限与数据改动验证允许和拒绝路径、跨租户访问、初始管理员、代管、关联变化及事务回滚。使用隔离测试数据。
- 交付说明实际修改、验证结果和未验证项；涉及云端时区分需要同步的云对象、公共模块、Schema、索引与历史数据处理，不能将本地改动说成已部署。

表单及详情弹窗使用 ucs-admin-dialog，统一转发 ElDialog 属性、事件和命名插槽，正文由 ElScrollbar 滚动，标题和底部独立固定。管理型表格和回收站通过 admin-table-dialog 或 admin-table-dialog-body 声明，直接渲染表格，不再包正文滚动条。人员选择容器、分页溢出及登录面板使用 ElScrollbar，禁止恢复原生滚动条伪元素样式；权限树随表单正文滚动，避免双层纵向滚动。

新增和编辑弹窗优先使用默认值与列表记录回填，避免为打开表单重复查询详情。菜单新增不查询操作权限，编辑通过 listMenus 的 permission_menu_id 仅查询当前菜单关联权限。系统用户部门选项按表单需要加载，应用选项仅进入部分应用模式时加载并复用缓存，详情按展示需要加载；异步失败不得清空已有授权。角色普通资料编辑不初始化授权树，菜单权限模式单独查询并同步勾选。应用及版本编辑只生成一次默认表单对象。所有写入仍由服务端校验当前权限、关联和业务约束。
