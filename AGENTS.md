# utools-plugin-tinypng

uTools 插件：tinypng 压缩/转格式。Vue 3 + Vite + element-plus 渲染层，Node 侧 preload 负责文件扫描与落盘。

## 压缩链路与交互

- 压缩三步链在**渲染层** `src/apis/tinypng.ts`（axios）：`store（UA 由 webview 自带）→ process（key + convert?）→ GET 结果落盘`；XHR 字节级进度，原生 AbortController 取消
- 直连 tinypng 依赖 uTools webview 关闭 webSecurity：tinypng 无 CORS 头（预检 404 已实测），被拦时回退 preload 版（git 历史里有）
- 格式全表在 `src/formats.ts`（`FORMATS`，渲染层与 preload 共用）：输入正则 `imageReg`、后缀与 mime 互查（`EXT_MIME`/`MIME_EXT`/`mimeOf`）、格式 radio 选项、拖入提示文案都由它派生；plugin.json 里 6 个 files matcher 是同一清单的手写版，新增格式要一并改。JXL 缩略图 webview 解不了（Chromium 已移除），item 用扩展名占位块降级
- 入口驱动（plugin.json 静态 6 features；动态 `setFeature` 要插件先运行过才生效，故不用）：主入口 `tinypng` + 5 个转换入口 `tinypng-to<后缀>`，均配 文件+目录+窗口 matcher；转换入口另有「压缩为 XX」关键词，关键词进入时（无文件）preload 也推一个空批次，渲染层 `addBatch` 给占位批次预设格式；preload 按 code 反查格式表得到 `convert`
- 主入口必须有自己的关键词指令（`tinypng`/`压缩图片`，实测踩过）：主入口无关键词时，搜索会默认匹配到第二个 feature（转换入口），第一个 feature 反而进不去
- 交互「拖入即压」：转换入口进来固定格式直接压；任意时刻至少保留一个批次（空批次占位内含拖放提示与格式 radio，在 compress-list 里渲染），拖入内容原位替换触发压缩；空批次 icon 可点击 `utools.showOpenDialog` 上传（macOS 上选文件与选目录无法同时，退化为只能选文件）；拖放、点击上传都由 App.vue `ingest` 交 `preload.collect(paths)` 扫描成批次，再经 `addBatch` 放进窗口（空路径如截图被 collect 忽略）；粘贴不自建通道，主窗口内 Ctrl+V 由 uTools 核心的 onPluginEnter(files) 推批次，分离窗口内粘贴无效果（见已知坑）；tab 加号新建占位、空 tab 可关闭（删到 0 自动补占位）；非空会话往窗口拖入继承当前 tab 格式；并发 3（utils Queue），>20 张弹确认（接口限流）。批次列表 `:key` 用 date，占位被替换时强制重建组件触发自动压缩
- 状态模型：批次对象由 App 创建，以 `list` prop 原样传给 compress-list，后者直接改条目字段驱动视图（不走 v-model 克隆）；压缩在 compress-list 挂载时启动，已分配过产物路径或已判冲突的条目不再处理，组件重建不会重复压缩
- 产物命名不做自动避让（`utils.resolveTargets` 只做检测）：同名输入将产出同名产物（如 `1.jpg`、`1.jxl` 都转 webp）时，冲突条目拒绝压缩（`compress.conflict` 记原因，覆盖层展示、不可重试），弹窗列出冲突，其余条目正常压缩；冲突不占进度分母、计入失败数。比较不区分大小写；目标后缀与原后缀只差大小写（`IMG.JPG` 转 jpeg）时保留原名
- 「覆盖原图」语义 = 删原写新：单条与批量共用 compress-list `replaceImages`，落盘在 preload `replaceFiles`（产物以自己的文件名放进原图目录，扩展名变化时 unlink 原文件，已删过则跳过）；覆盖成功置 `compress.replaced`，按钮据此禁用，确认弹窗只统计未覆盖的条目。转换改名的产物若与目标目录已有文件同名（preload `existingTargets` 检测），先弹窗让用户选 覆盖/跳过（批量统一选择，关闭=取消整个操作，跳过的条目保持可再覆盖）

## 命令

- `pnpm start`：开发。uTools 开发者工具指向 `dist/plugin.json`（dev server 地址由插件自动注入 `development.main`）
- `pnpm build`：`vue-tsc --noEmit` 类型检查 + vite 构建（产出 `dist/`，已不打 upx）

## 结构与工具链

- `plugin.json`（仓库根）是源清单：`preload` 字段直接指向 `src/preload/index.ts`，`logo` 指向 `public/logo.png`；`dist/plugin.json` 由 `@ver5/vite-plugin-utools` 生成，手改源文件即可
- `src/preload/`：Node 侧代码，构建为 CJS `dist/preload.js`，命名导出挂到 `window.preload`（渲染层经 `window.preload!` 调用）。`onPluginEnter` 扫描后经 `window` 事件 `BATCH_EVENT` 把批次推给渲染层；`collect`/`replaceFiles`/`existingTargets`/`readFile`/`writeFile`/`readDir` 供渲染层直接调用
- `src/components/`、`src/App.vue`：渲染层。样式与图标走 unocss（`uno.config.ts`：presetWind3 + presetIcons，`@unocss/reset/tailwind.css` 做 reset）：图标用 `i-mdi-*` 类（@iconify/json 全集合本地加载、构建期内联 data-URI，改图标名要核对集合里存在，`warn: true` 会提示）；`theme.colors` 映射 el css 变量 → `text-main`（主文字色）/`primary`（品牌蓝，和 main 别混用）/`success`/`danger`/`regular`/`secondary`；原子类表达不了的仍留组件 scoped style（`::before` 进度条、nth-child 斑马纹、scrollbar 隐藏）。element-plus 组件（`<el-*>`）由 `unplugin-vue-components` + `ElementPlusResolver` 自动引入；`ElMessage`/`ElMessageBox`/`ElNotification` 的样式在 `src/main.ts` 手动 import
- 打包/编译由 `@ver5/vite-plugin-utools` 承担（2026-12 起，替代自研的 `vite-plugin-utools-helper`，后者已停更）
- 发布：uTools 已废弃 upx，只认加密签名的 `.upxs`，仅官方开发者工具能打包；push `v*` tag 触发 `.github/workflows/build.yaml` 只做构建校验，不产发布物

## 版本联动

- `package.json` 与 `plugin.json` 的 `version` 需同步改（打 upxs、商店信息取自 plugin.json）
- 依赖升级用 `npx npm-check-updates -u`

## 已知坑

- `utools-api-types` v8：`onPluginEnter` 无 `'drop'` 类型，文件入口统一 `type: 'files'` + `MatchFile[]`（含 `isFile/isDirectory/name/path`、必填 `from`）。Ctrl+V 粘贴文件（日志实测）：分离独立窗口只触发页面 DOM paste；留在主窗口时页面 DOM paste 与 onPluginEnter(files) 都发，自建 paste 通道会出两个批次 → 页面不挂 paste 监听，主窗口内粘贴走核心入口通道，分离窗口内粘贴无效果
- macOS/Windows 文件系统默认不区分大小写，`1.JPG` 与 `1.jpg` 是同一个文件：「先写产物再删原图」遇到只差大小写的改名，会把刚写的产物一起删掉（实测目录被清空）。所以产物命名在这种情况保留原名（见 `utils.resolveTargets`），同名检测也要按小写比较
- 拖入文件的路径直接用 DOM `File.path`（uTools 的 Electron 仍保留该属性，已实测）；`electron.webUtils` 在 uTools preload 中拿不到（undefined），`src/types.d.ts` 里给 `File` 声明了 `path` 字段
- `typescript` 装别名 `"typescript": "npm:typescript-native-bridge@latest"`（tsgo 桥接的 drop-in TS fork，保留 `lib/tsc`，vue-tsc@3 可用）；直接装 `typescript@7` 没有 `./lib/tsc` 导出，vue-tsc 启动即 `ERR_PACKAGE_PATH_NOT_EXPORTED`。ncu 升级时注意保留别名写法
- `package.json` 保持默认 CommonJS（不设 `"type": "module"`）：`dist/preload.js` 是 `.js` 扩展名的 CJS 产物，设 module 后 uTools/Electron 会按 ESM 加载直接报错（官方模板即无 type 字段）；vite 启动时的 `configLoader: 'native'` warning 提示加 `"type": "module"`，照做会弄坏 preload，忽略即可
- pnpm 12 的构建脚本审批在 `pnpm-workspace.yaml` 的 `allowBuilds` 键（`package.json` 的 `pnpm` 字段已不被读取，`onlyBuiltDependencies` 旧语法也不生效）；用 `pnpm approve-builds <pkg>` 生成
- 打 upxs 时选整个 `dist/` 目录：`dist/node_modules/` 是 preload.js 的运行时分块，必须随包带上
