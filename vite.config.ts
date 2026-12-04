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
    utools({
      configFile: './plugin.json'
    })
  ]
});
