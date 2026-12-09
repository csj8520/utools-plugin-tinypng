# utools-plugin-tinypng

uTools 插件：tinypng 压缩/转格式。Vue 3 + Vite + element-plus 渲染层，Node 侧 preload 负责文件扫描与落盘。

## 压缩链路与交互

- 压缩三步链全走 fetch（axios 已从项目移除）：store/process 在**渲染层** `src/apis/tinypng.ts`（直连 tinypng 靠 webview 关闭 webSecurity + 自带浏览器 UA，非浏览器 UA 实测 403；tinypng 无 CORS 头，实测预检 404，被拦时回退 preload 版，git 历史里有），GET 落盘走 preload `downloadTo`（fetch 读流，下载无 UA 校验）。fetch 无上传进度事件，上传段进度只有起止两点。上传第三方是审核敏感点：首次压缩前弹隐私同意框（tinypng.com 隐私政策、结果仅存本地），同意标记 dbStorage `tinypng-upload-consent`，拒绝则整批标记取消
- 格式全表在 `src/formats.ts`，渲染层与 preload 共用；plugin.json 的 6 个 files matcher 是它的手写版，新增格式要一并改。JXL 缩略图 webview 解不了，item 用扩展名占位降级
- 入口用 plugin.json 静态 6 features（动态 setFeature 要插件先运行过才生效，故不用）：主入口 `tinypng` + 5 个转换入口；转换入口带「压缩为 XX」关键词，关键词进入由 preload 推空批次、渲染层给占位批次预设格式。主入口必须有自己的关键词（实测踩过）：否则搜索默认匹配到第二个 feature，主入口反而进不去。window matcher 官方只定义 `app`/`title`（`class` 是文档外字段，已删）
- 交互「拖入即压」：任意时刻保留一个空批次占位（拖放提示与格式 radio 在 compress-list 渲染），拖入内容原位替换触发压缩，非空批次拖入则新开批次并继承当前格式；空批次 icon 可上传（macOS 选文件与选目录无法同时，只能选文件）；tab 加号新建、空 tab 可关（删到 0 自动补占位）；批次列表 `:key` 用 date，占位被替换时强制重建触发自动压缩。单批次上限 `SCAN_LIMIT`=100（误拖根目录/大批文件的止损）：拖入文件数、目录展开后总数超限直接拒绝，单个目录条目超限跳过该目录并提示；>20 张弹确认（接口限流），并发 3
- 状态模型：批次对象由 App 创建、以 prop 原样传给 compress-list 就地改字段驱动视图；压缩在挂载时启动，已分配产物路径或已判冲突的条目不再处理（组件重建不重复压缩）
- 产物命名不自动避让（`resolveTargets` 只检测）：同批同名产物冲突时条目拒绝压缩并弹窗列出，其余照常；大小写相关细节见已知坑
- 「覆盖原图」= 删原写新（单条与批量共用 `replaceImages`，扩展名变化时 unlink 原文件）；转换改名的产物与目标目录已有文件同名时，先弹窗选 覆盖/跳过（批量统一选择，关闭=取消整个操作）

## 命令

- `pnpm start`：开发，uTools 开发者工具指向 `dist/plugin.json`
- `pnpm build`：vue-tsc 类型检查 + vite 构建

## 结构与工具链

- 根目录 `plugin.json` 是源清单，`dist/plugin.json` 由 `@ver5/vite-plugin-utools` 生成（该插件也承担打包，2026-12 起替代停更的自研 helper），手改源文件即可
- `src/preload/` 构建为 CJS `dist/preload.js` 挂到 `window.preload`；`onPluginEnter` 扫描后经 `BATCH_EVENT` 窗口事件推批次。路径授权只在 preload 内部产生（2.1.0 审核两轮收敛的结果）：允许根只由 `collect` 写入且 `collect` 不导出，调用源仅可信输入——onPluginEnter payload、preload 监听的受信任 drop 事件（`isTrusted` 校验，合成事件恒 false，渲染层伪造不了）、preload 自调的 `showOpenDialog`（导出为 `pickImages`）；渲染层拖拽只经 `collectDropped` 领批次，传不进任何路径。登记只收扫出图片的目录（非图片、超限跳过不登记）。fs 接口收口：`readFile` 限允许根∪临时目录、`downloadTo`（另限 https + tinypng.com 及子域）/`readDir` 限临时目录（写文件原语不对渲染层公开）、覆盖接口先整批断言（from∈临时目录、to 与 targetOf 落点∈允许范围）再动 fs，越界抛错
- 渲染层样式走 unocss：图标 `i-mdi-*`（@iconify/json 本地全集，改图标名要核对集合里存在）；`theme.colors` 把 el 变量映成 `text-main`/`primary`（品牌蓝，别和 main 混用）/`success`/`danger`/`secondary`；原子类表达不了的留组件 scoped style；`ElMessage` 系列样式在 `src/main.ts` 手动 import
- 发布：uTools 只认加密签名的 `.upxs`，仅官方开发者工具能打包（选整个 `dist/`，`dist/node_modules/` 是 preload 运行时分块必须带上）；push `v*` tag 只触发 CI 构建校验

## 版本联动

- `package.json` 与 `plugin.json` 的 `version` 同步改（商店信息取自 plugin.json）；依赖升级用 `npx npm-check-updates -u`

## 已知坑

- `utools.getPluginTempPath`：文档/类型有声明但运行时不可用（7.x 无此 API `not a function`；8.x 目录已存在时 mkdir 实测抛 EEXIST，与文档「自动创建」不符）→ 弃用，统一 `getPath('temp')` + 自建子目录 + `onPluginOut(exit)` 手动清理；新 API 用前先在目标运行时验证
- `utools-api-types` v8：`onPluginEnter` 无 `'drop'` 类型，文件入口统一 `type: 'files'` + `MatchFile[]`。Ctrl+V 粘贴文件（日志实测）：分离独立窗口只触发页面 DOM paste，主窗口内 DOM paste 与 onPluginEnter(files) 都发 → 页面不挂 paste 监听（自建通道会出两个批次），主窗口内粘贴走核心入口通道，分离窗口内粘贴无效果
- 文件系统不区分大小写：`IMG.JPG` 转 jpeg 这类只差大小写的改名，「先写产物再删原图」会把刚写的产物删掉（实测目录被清空）→ 此情况保留原名（`resolveTargets`），同名检测按小写比较
- 拖入路径靠 DOM `File.path`（uTools 的 Electron 仍保留，已实测），但只在 preload 的 drop 监听里读（白名单要求，见上）；`electron.webUtils` 在 preload 中拿不到，`types.d.ts` 给 `File` 声明了 `path`
- `typescript` 装别名 `"typescript": "npm:typescript-native-bridge@latest"`（tsgo 桥接 fork，保留 `lib/tsc`，vue-tsc@3 可用）；直接装 typescript@7 无该导出，vue-tsc 启动即报错。ncu 升级时保留别名写法
- `package.json` 保持默认 CommonJS：`dist/preload.js` 是 `.js` 扩展名的 CJS 产物，设 `"type": "module"` 会弄坏 preload（vite 的 configLoader warning 提示加，忽略即可）
- pnpm 12 构建脚本审批在 `pnpm-workspace.yaml` 的 `allowBuilds`（`package.json` 的 `pnpm` 字段与 `onlyBuiltDependencies` 旧语法均失效），用 `pnpm approve-builds <pkg>` 生成
