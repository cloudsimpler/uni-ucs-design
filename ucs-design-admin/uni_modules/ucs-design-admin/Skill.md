---
name: ucs-design-admin
description: 在使用 uni_modules/ucs-design-admin 的 uni-app 项目中新增独立业务云对象、修改或审查后台模块时使用。按现有 Vue 3、Element Plus 和 uniCloud 约定处理页面布局、表格弹窗、服务端分页、上传、登录、权限和租户隔离。仅涉及其他前端或无关云函数时跳过。
---

# UCS Design Admin 开发规范

本文件供后续框架维护和业务开发使用，规定实现方式、公共契约及验证要求。安装部署与功能说明见 [README.md](README.md)，可复制的前后端示例见 [业务模板说明](templates/business/README.md)。具体行为以当前代码为依据，分析建议不自动视为已实施功能。

下文路径以本模块为基准。[项目入口](../../main.js)、[路由](../../pages.json) 和 [测试](../../tests/) 位于项目根目录。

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
| 人员信息与成员维护 | [人员列](components/ucs-admin-member-dialog/member-columns.js)、[人员单元格](components/ucs-admin-member-dialog/member-cell.vue)、[成员弹窗](components/ucs-admin-member-dialog/ucs-admin-member-dialog.vue) |
| 租户配置与开通 | [租户管理](pages/platform/tenant/tenant.vue) |
| 数据范围和公共业务能力 | [ucs-admin-common](uniCloud/cloudfunctions/common/ucs-admin-common/README.md) |

## 初始化与页面布局

- Web 插件通过 [syncMenuRoute](common/navigation.js) 同步首次已匹配的路由和后续成功导航到 store.currentMenuRoute，取消或失败的导航保留原路由。首页按 pages.json 首项解析。侧栏结合已授权菜单计算激活项、父级及面包屑，菜单挂载后再展开父级。未匹配时不默认选中首项。未使用 ucs-admin-layout 的页面也能同步菜单，但不会执行该布局内的页面权限校验。登录和业务页面无需手动设置高亮项。

- 页面保持 Vue 3 script setup 写法，按需引入 Element Plus 组件。使用 [vLoading](common/directives/loading.js) 适配 Vapor 和 VDOM，保留模板中的 `v-loading` 写法。
- 菜单路由由插件调用 [syncMenuRoute](common/navigation.js) 统一同步。兼容 app.router 和 app.config.globalProperties.$router，路由延迟注入时每 50ms 检查一次，最多检查 40 次。每个应用只注册一次，跳过未匹配的初始路由及失败导航，卸载时取消等待和订阅。页面及布局不重复注册。
- 公共组件文件采用 kebab-case，显式导入 ucs-admin-* 时使用 Admin 开头的 PascalCase 名称，自动注册的 easycom 标签保留原名。回收站工具使用 [AdminRecycleTools](components/ucs-admin-recycle-bin/recycle-tools.vue)。
- importTenantAdmin 已通过公共会话层抛出接口错误。页面直接调用并处理业务结果和异常，保留方法映射、请求参数补充和外部回调边界校验。
- 表单辅助文字使用 admin-field-help，字号 12px、行高 18px、上间距 6px。已有容器间距的说明使用 admin-hint。密码规则追加 admin-field-help--password，校验报错时避免重复提示。
- Web 端在注册 Vapor 互操作插件后，通过[公共适配层](common/vapor.js)清理传给 Element Plus 的 class 前缀。VDOM 保持原生传递。该适配依赖 uni-app x 5.41 的内部互操作接口，升级后复核动态类名、弹窗、侧栏与表单尺寸。
- 仅用于适配 Element Plus 的组件统一命名为 `ucs-admin-el-*`，目录与文件主名一致，组件名使用 `UcsAdminEl*`，页面引用使用 `AdminEl*`。承担布局或业务职责的组件沿用 `ucs-admin-*`。
- 详情描述列表使用 [ucs-admin-el-descriptions](components/ucs-admin-el-descriptions/ucs-admin-el-descriptions.js)，通过 items 传入 label、value 和原生条目属性。需要自定义内容时指定唯一 name 并提供同名插槽，未指定 name 时以 label 为键。由页面计算条件字段，标签宽度默认 110px，可使用 label-width 覆盖。公共组件透传 column、border 等属性。
- 登录方式、用户详情和应用版本等页签统一使用 [ucs-admin-el-tabs](components/ucs-admin-el-tabs/ucs-admin-el-tabs.js)。通过 v-model 绑定选中项，items 提供唯一 name 和 label，面板内容使用同名插槽。disabled 控制整体禁用，type、stretch 和 tab-change 等透传给 ElTabs。让 ElTabs 和 ElTabPane 在同一 VDOM 渲染函数中创建，确保 Vapor 下能正确收集面板。
- 上级菜单使用 ElSelect、ElTree、ElOption 组合，保留目录层级、搜索、顶级空值和禁选规则。回归时检查节点文字、筛选和选中回显。
- [登录页面](loginPages/login/login.vue)位于 `loginPages/login/`，跳转使用 [loginPath](common/login-tenant.js)，与项目 pages.json 中登录页注册及 uniIdRouter.loginPage 保持一致。
- 根入口通过 app.use() 安装 [框架插件](index.js)。Web 端统一注册可用的 Vapor 互操作插件、配置中文语言包并解析租户短链。插件通过[全局样式入口](common/styles/index.css) 加载 Element Plus、暗色主题和 Admin 变量。页面仅引入业务样式，避免重复加载组件库样式。
- 使用 [公共布局](components/ucs-admin-layout/ucs-admin-layout.vue)，复用公共样式 [variables.css](common/styles/variables.css)、[dialog.css](common/styles/dialog.css) 和表格样式，避免页面复制布局内部实现。

| 布局契约 | 用途 |
|---|---|
| 省略 `mode` | 只渲染默认插槽，忽略 `title`、所有命名插槽及分页配置，无顶部和左侧留白 |
| mode="table" | 标准列表，默认提供底部右侧分页 |
| mode="card" | 树表、内容页，按需提供底部统计 |
| mode="split" 与 #aside | 左侧分类或导航贯穿内容区，右侧独立承载工具栏、内容和底部。传入含 `count` 的 `pagination` 时提供默认分页 |
| #header-left | 查询控件或当前区域标题 |
| #header-right | 新增、上传、回收站、刷新 |
| #footer-left | 统计、筛选、勾选及批量操作 |
| #footer-right | 替换默认分页，即使插槽内容为空也不回退到分页 |
| #header、#footer | 需要完全自定义整个区域时使用 |

- 代管状态和退出入口由顶部导航统一展示。仅在代管中且顶部导航不可见时，公共布局才渲染 ucs-admin-delegation。通过 store.topWindowVisible 判断，保留异常页的退出操作。
- 所有模式保留鉴权、异常和可用高度约束。[viewport.css](common/styles/viewport.css) 统一维护高度和外层间距。仅当顶部或侧边导航可见时，`card`、`table`、`split` 保留顶部和左侧 12px 留白及面板外框。两处导航均隐藏时内容贴边，保留内部间距、滚动和分隔线。代管栏与下方内容之间只保留一条分隔线。`padding` 仅控制卡片滚动内容的内边距。
- 显式指定模式后，传入非空 `title` 或任一头部插槽才显示 Header，不自动读取菜单名称。Header 和 Footer 固定在滚动区外。
- 每个区域只保留一个纵向滚动容器。正文和侧栏默认使用 ElScrollbar，表格模式由 ElTable 滚动。内容自行滚动时传 `:scrollable="false"`，可收缩容器设置 `min-height: 0`。无需原生滚动条覆盖样式。
- 标准列表传 pagination、loading，监听 change。表格 height="100%"，内容区设置可收缩高度。
- 树形表格保留完整父子关系。部门和菜单使用 `mode="card"`、`:padding="false"` 和 `:scrollable="false"`；使用 admin-tree-table、indent=20，展开箭头、选择框、图标与文字垂直居中，展开热区无悬停底色。

## 弹窗与表单

- 使用[公共弹窗](components/ucs-admin-dialog/ucs-admin-dialog.vue)转发 ElDialog 属性、事件和命名插槽。表单和详情正文通过 ElScrollbar 滚动，标题和底部固定，权限树随正文滚动。
- 表格弹窗和回收站通过 `admin-table-dialog` 或 `body-class="admin-table-dialog-body"` 让公共弹窗跳过正文滚动层。
- 管理型表格弹窗配合 `admin-form-dialog`，嵌套时 append-to-body，工具栏使用 admin-table-toolbar 与 admin-table-toolbar-actions。表格填满剩余空间，分页放 footer。说明使用 admin-table-dialog-note。
- 选择容器复用 ucs-admin-picker-dialog，无搜索需求传 searchable=false。保存期间禁止重复确认和关闭。

### 打开表单时的查询

优先使用默认值和列表记录副本，仅补查缺少的数据。异步失败时保留已有授权，写入时由服务端复核权限、关联和业务约束。

| 场景 | 初始化规则 |
|---|---|
| [菜单](pages/platform/menu/menu.vue) | 新增排序默认 0，无需查询权限。编辑通过 `listMenus` 的 `permission_menu_id` 查询当前菜单的关联权限 |
| [系统用户](pages/system/user/user-manager.vue) | 按需加载部门。登录权限放在角色前，进入「部分应用」才加载并缓存应用选项，详情按展示需要加载 |
| 角色 | 普通编辑只回填资料，进入菜单授权时再加载权限树并同步勾选 |
| 应用及版本 | 每次打开只创建一次默认表单对象，再合并编辑数据 |

## 分页、加载与异常

- 表格双行信息复用 [公共表格样式](common/styles/table.css) 的 admin-cell-primary（20px 行高）和 admin-cell-secondary（16px 行高），两行之间不加垂直间距。人员头像与文本使用 admin-cell-person，头像保持 34px。
- 页面、弹窗和回收站的 Header、Footer 及表格工具栏统一使用 --admin-bar-height（56px）作为最小高度，内容垂直居中，换行时自动增高。左右内边距使用 --admin-bar-inset，默认 16px，宽度 ≤1100px 时 12px，≤600px 时 8px。弹窗正文独立使用 --admin-dialog-inset，关闭按钮单独预留空间。
- 布局的 `#footer`、`#footer-right` 和选择弹窗的 `#summary` 按插槽是否提供决定是否替换默认内容，空插槽也不显示默认分页。页脚不自动包裹滚动容器，有需要时由插槽内容自行处理。
- 普通列表使用公共布局内置分页。独立分页直接使用原生 `<el-pagination v-bind="paginationProps" />`，通过 [common/pagination.js](common/pagination.js) 的 `usePaginationProps(getOptions, onChange)` 提供 current、size、count、loading 和可选 pageSizes、layout。默认使用 PAGINATION_LAYOUT.FULL，表格弹窗、选择器及回收站使用 DEFAULT，固定每页条数的登录记录使用 SIMPLE。分页不按宽度切换布局。公共函数合并页码校正事件，切换每页条数时回到第一页。业务层只在 onChange 中按 current、size 查询，保留服务端页码校正。

- 列表使用 [useListPagination](common/pagination.js)。search() 回第一页，刷新保留已提交条件；listParams() 输出 keyword/page/pageSize，syncPage() 接收 page/pageSize/total。使用公共页容量常量。字段不同的接口由边界适配。
- 页面、选择弹窗、回收站均使用服务端搜索、计数和分页，删除末页数据后修正页码。树形查询按业务保留层级，避免用切片制造分页。
- 查询期间禁用查询、刷新、分页和易重复提交的操作。表格、分组、权限树、验证码使用无文字局部 Loading，空态和错误与 Loading 互斥。查询及刷新按钮不再额外转圈，保存使用独立提交状态。
- 保留登录、退出及上传所需的文字反馈。退出通过公共机制使用主题适配、延迟显示的 Element Plus 全屏 Loading。
- 表格失败使用 [tableLoadError](common/session-errors.js) 和 ucs-admin-table-empty 提示刷新。整页阻断使用公共异常组件，登录页按对应流程提供“返回登录”。同一异常不重复显示警告条和空态。
- 顶栏通过 getTenantContext 读取有效租户品牌。员工代管沿用所属租户的名称、图标和主题色，进出员工代管不重复请求。刷新时用当前代管凭证鉴权，切换租户清空旧品牌，同租户重试失败保留已有品牌。只读上下文按有效身份授权，不放开租户管理接口。
- 公共接口使用 importTenantAdmin()，独立业务使用 importTenantAdmin(云对象名)。会话统一由 session-errors 处理，主动退出使用 logoutAdmin()。登录成功或复用有效登录时调用 beginAdminSession()。Web 插件通过 uniCloud.onNeedLogin 将 SDK 登录通知交给公共会话处理，避免默认跳转覆盖原登录租户号及回跳地址。代管到期或凭证无效时先检查登录会话。登录同时失效由 handleNeedLogin 在路由变更前保留原页面和登录租户号，清空所有代管层级。仅代管失效时才恢复上级身份并跳转。代管期间沿用登录租户号，未登录首次访问保留目标路径。同一会话并发失效只提示、清理和跳转一次，旧请求和超时回调不能影响新会话。登录页避免重复清理，手动重试仅重试跳转。登录错误使用 describeLoginError，后台操作使用 describeRequestError 和 [showOperationError](common/operation-error.js)。
- 只对明确错误码和信息定义规则，不根据模糊网络错误推断费用、余额或资源耗尽。
- 异步请求使用序号或取消机制。关闭或卸载时使旧请求失效，只有最新请求能够更新数据、错误和加载状态。

## 人员展示、选择与成员管理

- 统一使用 ucs-admin-user-picker。部门负责人单选，部门和角色添加人员多选。组件负责搜索、分页、跨页选择、禁选及数量限制，不负责直接写入成员关系。
- fetchUsers 接收 keyword/current/size，返回 errCode/data/total/current。其他分页接口由调用方转换，保留服务端纠正后的页码。
- 在 ElTable 下直接循环 memberColumns 渲染 ElTableColumn，避免跨 Vapor 组件丢失表格父级。共用 MemberCell 展示头像和姓名、灰色账号、部门名称和灰色编码、性别、脱敏手机号、角色标签、状态。使用公共头像解析和角色标签组件，姓名用常规字号及字重。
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

## 状态标签

- 页面、弹窗和回收站的主要业务状态使用 ElTag 默认尺寸，省略 size，不覆盖高度、字号和内边距。列表与详情共用状态判断、文案和颜色，保留可操作的开关。
- 操作列的“系统内置”“系统平台”“当前租户”“只读”和权限树的“内置功能”统一使用默认尺寸的原生 <el-tag type="info">，由 Element Plus 主题控制明暗色。保留原有显示条件、禁用状态和相邻操作，不替换表单选项或说明文字。
- 本人、角色、菜单类型、所属分组已删除等辅助标识使用 size="small"。版本静默更新的“不适用”属于主要状态。

## 空字段、图片与素材

- 普通可选字段、备注、日期为空时留白，移除横杠、冗余 fallback 和空占位元素。保留“未配置”“未分配”“未分组”等业务状态及 0、0人、false 等有效值。日期和日期时间统一使用 [formatDate、formatDateTime](common/format.js)，按本地时间显示 YYYY-MM-DD 和 YYYY-MM-DD HH:mm:ss，合法时间戳 0 正常格式化。租户到期日等业务时区计算保持独立。
- 素材使用 split 布局。左侧分组贯穿内容区；右侧工具栏、卡片和公共分页独立排列。footer-left 放全选当前页、已选数量及批量删除，不再设置顶部选择栏和“取消选择”。
- 空列表禁用全选，部分选中显示半选，加载和删除期间禁用相关操作。选中卡片仅保留主题边框，不加阴影。
- 素材预览区域使用普通容器处理鼠标点击。卡片标题完整换行，长文件名允许断行；卡片同排等高，操作区靠左、靠底部。复用现有间距，不额外分割按钮区域。
- 分组信息的复制操作使用 group_code，显示“复制分组编码”，不要复制文档 ID 冒充编码。
- 表单单图使用 [ucs-admin-image-upload](components/ucs-admin-image-upload/ucs-admin-image-upload.vue)。由 [storage.js](common/storage.js) 上传并解析预览地址，v-model 只保存永久 fileID。上传期间禁止提交，按原业务配置大小上限、移除权限和提示。
- 应用图标（app-icons）、菜单 App 端图标（menu-icons）和系统用户头像（user-avatar）随表单保存。菜单在临时地址不可用时允许本地预览。社区用户头像同用 user-avatar，编辑时通过 beforeCommit 接收 { fileID, previewUrl }，校验权限并立即保存，失败时抛错保留旧值。公共组件不调用用户接口。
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
- 角色和租户产品的菜单权限弹窗统一使用 760px 公共弹窗及[权限树组件](components/ucs-admin-permission-tree/ucs-admin-permission-tree.vue)。节点高 36px，权限编码用 12px 次要文字。正文由弹窗滚动，不额外添加边框、内间距或常规说明。保留不可用授权提示、空态和加载失败重试。
- 内置页面（feature_scope 为 builtin）在角色和租户产品授权树中按原层级、排序展示，固定勾选并禁用，使用小尺寸“内置功能”标识。只读节点不参与父子联动、半选计算、授权计数或前端提交，不展示关联操作。选择内置功能时在表单内说明全员授权范围，保存时不再二次确认。只有适合所有后台账号的公共能力才应设为内置，用户管理、角色授权和代管等敏感操作应避免挂在内置页面下。
- 角色和租户产品复用[授权树](common/authorization-tree.js)。勾选目录或页面全选可授权子项，包含代管等特殊权限，部分选中显示半选，取消父节点清除可操作子项。角色单选操作补齐页面及查询，取消查询清除该页授权。回显已有授权不自动全选。租户产品只保存页面 menu_ids，动态包含页面当前和后续新增的权限，员工实际权限仍由角色决定。
- 角色和产品包新增不接受授权字段，后续菜单及权限配置使用修改权限。角色授权保存复核授予范围、页面归属和查询依赖。菜单和权限定义由初始化种子或菜单管理维护。

- 角色和产品包保存菜单权限时，后端按当前可编辑范围合并。范围内以提交结果为准，取消勾选即撤销。范围外仅保留库中仍存在的原授权，例如产品包缩减、操作者权限不足或页面改为内置、平台功能后不可编辑的授权。内置节点的默认勾选不产生新授权。产品包只接受产品页面，企业角色还要复核当前产品包范围，禁止越权新增。保留的操作仍须满足可编辑页面的依赖，冲突时拒绝保存。
- 回收站恢复角色和产品包不改写原始授权。所有关联菜单必须仍是有效页面，角色权限必须存在且归属匹配。产品包保留改为内置或平台功能的页面。企业角色仅对当前产品包内启用的产品页面及其操作检查操作者授权和查询依赖，不能按操作者可见范围预先过滤。平台角色复核非内置授权。内置授权不依赖历史勾选，恢复时仍检查关联完整性。保留回收站操作权限及租户隔离。
- 登录和签发令牌只读取角色授权，不清理或回写角色的 menu_ids、permission 和审计字段。平台和企业后台用户均自动获得已启用、未删除的内置页面及其全部未删除操作，包括后续新增和特殊权限。企业普通用户另取角色与当前有效产品包的交集，租户管理员和租户代管另取产品包全部权限。平台按原平台授权合并。去重后写入 ucsAdmin 快照。用户代管继续取双方权限交集，租户隔离、账号、应用、有效期及业务校验不变。未分配产品包的有效企业租户可登录并获得内置功能，已配置但失效的产品包仍阻止登录。产品包缩减或页面停用时，超范围授权不进入新快照。范围恢复后，仍保留的角色授权在重新签发时参与计算，已签发的快照不被改写。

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
- 新设密码统一使用 uni-id 的 passwordStrength（默认 medium）。[密码规则](common/password-policy.js) 通过 getPasswordPolicy 获取强度、提示、匹配规则和随机长度，禁止返回完整配置。新增用户、初始化管理员、修改和找回密码均在提交前校验，后端再次验证。管理员随机重置生成 8 位，含大小写字母、数字及特殊字符。登录和修改时的旧密码只核验已有凭据。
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
