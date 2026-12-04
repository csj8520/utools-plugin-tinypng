import { defineConfig, presetIcons, presetWind3 } from 'unocss';

export default defineConfig({
  presets: [
    presetWind3(),
    // 图标走本地 @iconify/json 全集合（构建期内联 data-URI，运行时不发请求）；scale 1 保持与原 1em 图标同尺寸
    presetIcons({ scale: 1, warn: true, extraProperties: { display: 'inline-block', 'vertical-align': 'middle' } })
  ],
  // 常用色直接映射 element-plus css 变量，暗色主题自动跟随；main 是主文字色（primary 是品牌蓝，别混用）
  theme: {
    colors: {
      main: 'var(--el-text-color-primary)',
      primary: 'var(--el-color-primary)',
      success: 'var(--el-color-success)',
      danger: 'var(--el-color-danger)',
      regular: 'var(--el-text-color-regular)',
      secondary: 'var(--el-text-color-secondary)'
    }
  }
});
