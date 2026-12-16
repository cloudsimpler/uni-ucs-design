# UCS Design UI 双端审查

## 优化后复测

- page 保留 direction 并显式开启 scroll-y。status-bar 对无效高度回退 0。swipe-action 无活动手势且目标已关闭时跳过重复关闭。
- picker、datetime-picker 和 cascader 共同使用 internal/picker-layout.js，统一行高、窗口高度和指示器主题色。
- component-types.d.ts 提供 24 个组件的公开类型，tests/types.cjs 对照源码宏与插槽检查接口名，使用方式见 [组件类型](readme.md#组件类型)。
- imports 检查实际色阶入口与生产依赖。仓库提供生成器时额外检查其目标位置，本次工作区未包含该生成器。
- 使用临时安装的 Node 22.24.0 逐项执行 node --experimental-vm-modules tests/文件名.cjs，32/32 通过。尚未进行 HBuilderX 原生编译和真机测试，下方逐组件验收条件仍需实测。

## 优化前发现

1. **高 · 普通 Vue3 纵向滚动风险**。[page 第 5 行](components/ucs-page/ucs-page.vue#L5) 仅传 direction="vertical"。普通 [uni-app scroll-view 文档](https://uniapp.dcloud.net.cn/component/scroll-view.html) 中 scroll-y 默认 false。只识别 scroll-y 的端可能无法滚动，连带影响触底和刷新。建议普通端显式开启 scroll-y，X 保留 direction。用三屏内容分别验证拖动、触底和 scrollIntoView。现有 page 测试通过仍不足以排除该问题。
2. **中 · 类型与运行时接口覆盖不同**。[入口声明](index.d.ts) 覆盖配置、请求、组合函数，未提供 24 个组件的显式 Props、事件参数、插槽参数及 ref 实例类型。典型例子是 picker 的 options 只声明 Array，实际 open 会拒绝重复值及非有限数字。建议先导出选择器、表单和页面的类型，并对照下表补齐其他组件。保留自动导入和 JS 运行时校验。
3. **中 · 重复关闭会改写动画状态**。[swipe-action 第 86–98 行](components/ucs-swipe-action/ucs-swipe-action.vue#L86) 的 close 无条件调用 settle(null)，先重写 motion、清空 gesture 才判断目标是否变化。关闭过渡中再次 close 返回 false，却重置时间估算起点。没有元素测量能力时立即反向拖动可出现位移偏差。建议在无手势且目标已关闭时提前返回，另测拖动中主动收起。
4. **中 · 测试依赖仓库外文件**。[imports 第 28 行](tests/imports.cjs#L28) 强制读取根目录 scripts/vendor-color-esm.cjs，当前缺失。建议将生成器校验放到包含生成器的构建工程，插件保留产物路径和生产导入检查。
5. **低 · 状态栏缺少兜底**。[status-bar 第 29 行](components/ucs-status-bar/ucs-status-bar.vue#L29) 直接拼接高度。模拟返回空对象会得到 undefinedpx。建议仅接受非负有限值，否则取 0，并明确窗口变化是否要求刷新。

## 基础能力与统一规则

- 配置由 core/config.js 创建共享 store。initialize 从默认值重建，update 基于当前值，reset 恢复默认值。getConfig 返回副本，useConfig 返回冻结的响应式视图。若使用 SSR，模块级共享实例有跨请求串用配置风险，需按请求隔离并让组件读取同一实例。
- 主题由 core/theme.js 解析，secondary 缺省沿用 primary。组件先处理空字符串默认值，非空值统一送入 getThemeColor。JSDoc 的 string[] 比实际允许的 1–2 项宽，且没有表达第二项 null；公开类型复用 ThemeColorValue，补测空数组、三项和暗色缺省。
- 字号由 getFontSize 按 px 加偏移，最低 1px。文本行高同比缩放，字体图标与 spinner 加偏移，图片图标仅传 baseFontSize 时按比例缩放。保留固定尺寸反馈图形的 scaleWithFont=false。三个选择器的行高及五行窗口计算重复，可提取为内部函数，验证大字号下选中行与指示器对齐。
- 国际化由 core/language.js 分开查组件与业务语言包，按当前语言及回退语言匹配。保留显式文案优先，切换简中、繁中、英语时同时检查已打开的弹层和缺键回退。
- 浮层统一走 internal/overlay.js，loading 阻断交互，toast 不争抢交互栈顶。选择器共享打开、取消、确认流程，保留各自值校验。确认顺序应为 close → update:modelValue → confirm，程序关闭不提交。
- 接口名按 JS camelCase、模板 kebab-case 维护，保留原生事件名称和 update:modelValue。tap 与 click 同次派发，调用方只绑定一种。open 表示接受指令，重复打开不重复派发；close 无目标返回 false。show/hide 与表单校验方法保留各自语义。

## 逐组件兼容性检查

下列为源码观察与双端验收条件，未标为缺陷的项目需在目标设备复核。

| 组件 | 实现与验证重点 |
|---|---|
| action-sheet | 原生按钮绝对覆盖，Web/小程序重置伪元素。检查长列表、大字号、禁用行及取消按钮是否可达。 |
| button | 原生按钮显式转发属性和触摸，默认插槽位于按钮外。检查 loading 禁用、长按和点击次数。 |
| cascader | 联动列与动态行高。父列切换后立即确认，核对子列值与显示一致。 |
| collapse | 异步、同步、选择器三种测量路径。快速反转及卸载后应忽略过期结果。 |
| datetime-picker | 日期会话与滚动列。测试闰日、月末和上下限切换。 |
| dialog | 原生按钮覆盖与 beforeClose。测试异步拒绝、重复确认、长文案换行。 |
| empty | 默认图片与 image 插槽。检查图片解码、替换以及切换语言后的描述。 |
| form | provide 与异步校验。提交期间重置，核对过期错误不会回写。 |
| form-field | inject、同步深度监听和作用域插槽。核对 onBlur、onChange、clearValidate 及动态字段卸载。 |
| icon | 字体和图片分支不同，普通端有专用样式。检查自定义字体加载及尺寸。 |
| image | key 切换图片实例。快速更换 src 后触发旧 error，检查备用图不会覆盖新图。 |
| load-more | 绝对定位图层，文字模式联动字号。核对纯图标模式和状态切换。 |
| loading | fixed 遮罩与层级管理。后开的 popup 不应穿透遮罩。 |
| page | 见首项。支付宝分支移除自定义刷新节点，另验刷新反馈是否可见。 |
| picker | 选项浅快照、滚动锁与五行窗口。检查重复值、空数组和滚动中确认。 |
| popup | fixed、关键帧和定时收尾。连续开关后检查残留遮罩及点击目标。 |
| progress | 圆环使用 SVG 图片，只有圆环显示默认插槽。检查 0、100 和切换主题。 |
| safe-area | X 使用 uni 安全区变量，普通端使用 constant/env。验证横竖屏与无底部安全区。 |
| skeleton | 透明度关键帧。百分比宽高参照可能不同，圆形使用确定长度复测。 |
| spinner | SVG 图片旋转。验证动画关闭、主题更新以及小尺寸清晰度。 |
| status-bar | X 使用 CSS 变量，普通端计算样式时读窗口信息，见第 5 项。 |
| swipe-action | Web 手势样式与原生测量回退，见第 3 项。另验纵向滚动冲突。 |
| text | Vapor App 依赖 max-lines，普通 Web 多行使用 WebKit 截断。测试不限行、单行、双行和长英文。 |
| toast | 函数 ref、分层透明度与定时隐藏。连续 show 后旧定时器不得关闭新提示。 |

## 优化前验证记录

Node 20.13.1、Vue 3.4.21，依赖安装在临时目录。逐个执行 node --experimental-vm-modules tests/文件名.cjs，32 项中 31 项通过，仅 imports 失败。安装的 @dcloudio/uni-cli-shared 要求 Node ≥22.12，当前环境有版本警告。建议在受支持的 Node 环境复跑。

按 APP + UNI-APP-X + VUE3-VAPOR 和 WEB + H5 两组标记模拟筛选当前组件条件分支，再用 Vue compiler-sfc 解析及编译脚本、模板和样式，各 24/24 无语法错误。该检查不能验证原生 CSS 支持、Vapor 字节码生成或真实交互。未进行 HBuilderX 打包或真机验收。

## 公开接口清单

按源码宏及模板提取，名称已与 JSDoc 标记初步核对。仅列组件声明，不含原生属性透传。插槽按模板名称列出。

| 组件 | Props | 事件 | 插槽 | ref 方法 |
|---|---|---|---|---|
| [ucs-action-sheet](components/ucs-action-sheet/ucs-action-sheet.vue) | title, actions, showCancel, cancelText, closeOnClickMask | open, close, select, cancel | — | open, close |
| [ucs-button](components/ucs-button/ucs-button.vue) | text, type, size, block, disabled, loading, color | tap, click, longpress | loading, default | — |
| [ucs-cascader](components/ucs-cascader/ucs-cascader.vue) | modelValue, options, title, confirmText, closeOnClickMask | open, close, update:modelValue, confirm, cancel, error | — | open, close |
| [ucs-collapse](components/ucs-collapse/ucs-collapse.vue) | defaultOpen, duration | change, afterChange | default | open, close, toggle |
| [ucs-datetime-picker](components/ucs-datetime-picker/ucs-datetime-picker.vue) | modelValue, mode, min, max, title, confirmText, closeOnClickMask | open, close, update:modelValue, confirm, cancel, error | — | open, close |
| [ucs-dialog](components/ucs-dialog/ucs-dialog.vue) | title, message, confirmText, cancelText, confirmType, showCancel, vertical, closeOnClickMask, beforeClose | open, close, confirm, cancel, error | default | open, close |
| [ucs-empty](components/ucs-empty/ucs-empty.vue) | type, description, descriptionColor, imageWidth | — | image, default | — |
| [ucs-form](components/ucs-form/ucs-form.vue) | model, rules | submit, invalid | default | validate, validateField, resetFields, clearValidate, submit |
| [ucs-form-field](components/ucs-form-field/ucs-form-field.vue) | name, rules | — | default | validate, clearValidate |
| [ucs-icon](components/ucs-icon/ucs-icon.vue) | name, size, scaleWithFont, baseFontSize, color | tap, click, longpress | — | — |
| [ucs-image](components/ucs-image/ucs-image.vue) | src, errorSrc, mode, width, height, radius, placeholderColor, showMenuByLongpress | load, error, tap, click, longpress | — | — |
| [ucs-load-more](components/ucs-load-more/ucs-load-more.vue) | status, showText, color | — | — | — |
| [ucs-loading](components/ucs-loading/ucs-loading.vue) | — | — | — | show, hide |
| [ucs-page](components/ucs-page/ucs-page.vue) | backgroundColor, scrollEnabled, upperThreshold, lowerThreshold, scrollTop, scrollIntoView, scrollWithAnimation, enableBackToTop, refresherEnabled, refresherThreshold | scroll, scrolltoupper, scrolltolower, refresherpulling, refresherrefresh, refresherrestore, refresherabort | header, default, scroll-footer, overlay, footer | startPullDownRefresh, stopPullDownRefresh, showLoading, hideLoading, showToast, hideToast, showMaskLoading, hideMaskLoading |
| [ucs-picker](components/ucs-picker/ucs-picker.vue) | modelValue, options, title, confirmText, closeOnClickMask | open, close, update:modelValue, confirm, cancel, error | — | open, close |
| [ucs-popup](components/ucs-popup/ucs-popup.vue) | placement, closeOnClickMask, safeAreaInsetBottom, backgroundColor, radius | open, close, clickMask | default | open, close |
| [ucs-progress](components/ucs-progress/ucs-progress.vue) | percent, type, size, strokeWidth, color, trackColor | — | default | — |
| [ucs-safe-area](components/ucs-safe-area/ucs-safe-area.vue) | backgroundColor | — | — | — |
| [ucs-skeleton](components/ucs-skeleton/ucs-skeleton.vue) | shape, width, height, radius, color, animated | — | — | — |
| [ucs-spinner](components/ucs-spinner/ucs-spinner.vue) | size, scaleWithFont, color, animated | — | — | — |
| [ucs-status-bar](components/ucs-status-bar/ucs-status-bar.vue) | backgroundColor | — | — | — |
| [ucs-swipe-action](components/ucs-swipe-action/ucs-swipe-action.vue) | leftWidth, rightWidth, threshold, duration, disabled | change, contentClick | left, right, default | open, close |
| [ucs-text](components/ucs-text/ucs-text.vue) | text, size, color, align, decoration, letterSpacing, lineHeight, maxLines, weight, wrap, width, fontFamily, fontStyle, selectable | tap, click, longpress | default | — |
| [ucs-toast](components/ucs-toast/ucs-toast.vue) | — | — | — | show, hide |
