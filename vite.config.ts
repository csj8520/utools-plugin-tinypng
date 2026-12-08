import { defineConfig } from 'vite';
import vue from '@vitejs/plugin-vue';
import utools from '@ver5/vite-plugin-utools';
import UnoCSS from 'unocss/vite';
import Components from 'unplugin-vue-components/vite';
import { ElementPlusResolver } from 'unplugin-vue-components/resolvers';

export default defineConfig({
  base: './',
  server: {
    port: 3100
  },
  plugins: [
    UnoCSS(),
    vue(),
    Components({
      resolvers: [ElementPlusResolver()]
    }),
    // 实际开发都在 uTools 里（uTools 开发者工具指向 dist/plugin.json），浏览器 mock 用不上，
    // 且 mock 的 resolveId 会劫持所有以 index.ts 结尾的导入，留着是隐患
    utools({
      configFile: './plugin.json',
      mock: { enabled: false },
      // vite.build 默认会重读 vite.config.ts，渲染层插件（vue/UnoCSS/Components）会被
      // 带进 preload 构建图，这里掐断继承，保证 preload.js 只含自身依赖
      viteConfig: {
        configFile: false,
      },
    }),
  ]
});
