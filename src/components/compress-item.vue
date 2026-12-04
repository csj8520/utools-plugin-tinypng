<template>
  <div class="compress-item even:bg-[var(--el-fill-color-dark)] relative flex h-[56px] items-center px-[20px] text-[var(--el-text-color-primary)]">
    <img v-if="!previewFailed" :src="fileUrl" :alt="data.name" @error="previewFailed = true" class="h-[30px] w-[30px] object-contain" />
    <span v-else class="inline-flex h-[30px] w-[30px] items-center justify-center rounded-[4px] bg-[var(--el-fill-color)] text-[10px] text-secondary">{{ ext }}</span>
    <p class="flex-1 pl-[20px]">{{ data.name }}<template v-if="targetName && targetName !== baseName"> → {{ targetName }}</template></p>
    <span class="w-[90px] text-center">{{ bytes(data.size) }}</span>
    <span class="w-[90px] text-center">{{ data.compress?.size ? bytes(data.compress.size) : '-' }}</span>
    <span v-if="sizeDelta" class="w-[90px] text-center" :class="sizeDelta.startsWith('+') ? 'text-danger' : 'text-success'">{{ sizeDelta }}</span>
    <span v-else class="w-[90px] text-center">-</span>
    <button
      class="mx-1 p-[5px] text-[22px]"
      :disabled="data.compress.progress === 1 || data.compress.canceled || data.compress.error"
      @click="$emit('cancel')"
    >
      <i class="i-mdi-close-circle-outline" />
    </button>
    <button class="mx-1 p-[5px] text-[22px]" :disabled="data.compress.progress < 1" @click="handleCopy">
      <i class="i-mdi-content-copy" />
    </button>
    <button class="mx-1 p-[5px] text-[22px]" :disabled="data.compress.progress < 1 || data.compress.replaced" @click="handleReplace">
      <i class="i-mdi-image-sync-outline" />
    </button>

    <div
      v-if="data.compress.error || data.compress.canceled"
      class="absolute inset-0 z-2 flex flex-col items-center justify-center bg-black/70 text-#ccc [&>button]:text-[22px] [&>button]:text-#ccc [&>p]:leading-[1.5]"
    >
      <p>{{ data.compress.canceled ? '已取消' : data.compress.msg }}</p>
      <button @click="$emit('refresh')">
        <i class="i-mdi-sync" />
      </button>
    </div>
  </div>
</template>

<style scoped>
/* 单条目进度条 */
.compress-item::before {
  content: '';
  position: absolute;
  left: 0;
  bottom: 0;
  width: v-bind(progress);
  height: 4px;
  border-radius: 2px;
  background: linear-gradient(to right, #4ae3e7 33.3vw, #29a9ef 33.4vw, #29a9ef 66.3vw, #0b73f7 66.4vw);
  transition: width 0.5s;
}
</style>

<script lang="ts" setup>
import { computed, PropType, ref } from 'vue';
import { Action, ElMessage, ElMessageBox } from 'element-plus';

import { bytes } from '../utils';

const props = defineProps({
  data: { type: Object as PropType<TinypngConfig.List.Image>, required: true }
});

const emit = defineEmits(['cancel', 'refresh', 'replaced']);

const progress = computed(() => (props.data.compress?.progress ?? 0) * 100 + '%');

/** 转换格式时产物扩展名变化，提示实际落盘文件名；按 basename 对比，目录前缀不计 */
const baseName = computed(() => props.data.name.split(/[\\/]/).pop());
const targetName = computed(() => props.data.compress.path?.split(/[\\/]/).pop());

/** JXL 等格式 webview 解不了，缩略图降级为扩展名占位块 */
const previewFailed = ref(false);
const ext = computed(() => (props.data.name.match(/\.([^.]+)$/)?.[1] ?? '').toUpperCase());

/** 产物与原图的体积变化；转大格式（如 jpg 转 png）为正，标红提示 */
const sizeDelta = computed(() => {
  if (!props.data.compress?.size) return '';
  const ratio = ((props.data.compress.size - props.data.size) / props.data.size) * 100;
  return `${ratio >= 0 ? '+' : '-'}${Math.abs(ratio).toFixed(2)}%`;
});

/** dev 页面是 http 协议，本地路径需显式 file:// 才能显示；Windows 盘符路径需转 / 并补第三个斜杠 */
const fileUrl = computed(() => {
  const p = props.data.path.replace(/\\/g, '/').replace(/#/g, '%23');
  return new URL(`file://${p.startsWith('/') ? '' : '/'}${p}`).href;
});

function handleCopy() {
  utools.copyFile(props.data.compress.path!) ? ElMessage.success('复制成功！') : ElMessage.error('复制失败！');
}

async function handleReplace() {
  const result: Action = await ElMessageBox.confirm('您确定要覆盖此文件吗？此操作不可还原！', {
    confirmButtonText: '确认',
    cancelButtonText: '取消'
  }).catch(t => t);
  if (result !== 'confirm') return;

  await window
    .preload!.replaceFiles([[props.data.compress.path!, props.data.path]])
    .then(() => {
      emit('replaced');
      ElMessage.success('覆盖成功！');
    })
    .catch(error => ElMessage.error(error?.message ?? String(error)));
}
</script>
