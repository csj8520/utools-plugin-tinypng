# utools-plugin-tinypng

uTools 插件：tinypng 压缩图片。Vue 3 + Vite + element-plus 渲染层，Node 侧 preload 负责文件扫描/读写/压缩调度。

## 命令

- `pnpm start`：开发。uTools 开发者工具指向 `dist/plugin.json`（dev server 地址由插件自动注入 `development.main`）
- `pnpm build`：`vue-tsc --noEmit` 类型检查 + vite 构建（产出 `dist/`，已不打 upx）
- `pnpm icon`：更新 iconfont（`src/assets/iconfont.js`）

## 结构与工具链

- `plugin.json`（仓库根）是源清单：`preload` 字段直接指向 `src/preload/index.ts`，`logo` 指向 `public/logo.png`；`dist/plugin.json` 由 `@ver5/vite-plugin-utools` 生成，手改源文件即可
- `src/preload/`：Node 侧代码，构建为 CJS `dist/preload.js`，命名导出挂到 `window.preload`（渲染层经 `window.preload!` 调用）
- `src/components/`、`src/App.vue`：渲染层。element-plus 组件（`<el-*>`）由 `unplugin-vue-components` + `ElementPlusResolver` 自动引入；`ElMessage`/`ElMessageBox`/`ElNotification` 的样式在 `src/main.ts` 手动 import
- 打包/编译由 `@ver5/vite-plugin-utools` 承担（2026-12 起，替代自研的 `vite-plugin-utools-helper`，后者已停更）
- 发布：uTools 已废弃 upx，只认加密签名的 `.upxs`，仅官方开发者工具能打包；push `v*` tag 触发 `.github/workflows/build.yaml` 只做构建校验，不产发布物

## 版本联动

- `package.json` 与 `plugin.json` 的 `version` 需同步改（打 upxs、商店信息取自 plugin.json）
- 依赖升级用 `npx npm-check-updates -u`

## 已知坑

- `utools-api-types` v8：`onPluginEnter` 无 `'drop'` 类型，页面内拖放也走 `type: 'files'` + `MatchFile[]`（含 `isFile/isDirectory/name/path`、必填 `from`），见 `src/App.vue` 的 handleDrop
- 拖入文件的路径直接用 DOM `File.path`（uTools 的 Electron 仍保留该属性，已实测）；`electron.webUtils` 在 uTools preload 中拿不到（undefined），`src/types.d.ts` 里给 `File` 声明了 `path` 字段
- `typescript` 固定 `~5.9`：`vue-tsc@3` 不支持 TS 7（native），ncu 升级时注意保持
- `package.json` 保持默认 CommonJS（不设 `"type": "module"`）：`dist/preload.js` 是 `.js` 扩展名的 CJS 产物，设 module 后 uTools/Electron 会按 ESM 加载直接报错（官方模板即无 type 字段）；vite 启动时的 `configLoader: 'native'` warning 提示加 `"type": "module"`，照做会弄坏 preload，忽略即可
- pnpm 12 的构建脚本审批在 `pnpm-workspace.yaml` 的 `allowBuilds` 键（`package.json` 的 `pnpm` 字段已不被读取，`onlyBuiltDependencies` 旧语法也不生效）；用 `pnpm approve-builds <pkg>` 生成
- 打 upxs 时选整个 `dist/` 目录：`dist/node_modules/` 是 preload.js 的运行时分块，必须随包带上
