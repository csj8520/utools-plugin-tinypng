<template>
  <div class="relative h-full w-full flex flex-col overflow-hidden" @dragenter="draged = true" @dragleave="draged = false" @dragover.prevent="draged = true" @drop.prevent="handleDrop">
    <tab :list="configs.list" v-model="active" @add="createPlaceholder" @close="handleClose" />
    <!-- :key 用批次 date：空批次被拖入内容原位替换时强制重建，触发自动压缩；v-show 保证压缩中切 tab 不丢状态 -->
    <compress-list v-for="(it, idx) in configs.list" :key="it.date" v-model="configs.list[idx]" v-show="idx === active" />
    <div v-if="draged" class="pointer-events-none absolute inset-0 z-3 flex flex-col items-center justify-center gap-4 bg-[var(--el-mask-color)] text-[var(--el-text-color-primary)]">
      <i class="i-mdi-cloud-upload-outline text-[60px]" />
      <p>松手压缩此图片{{ convertLabel ? `，将转换为 ${convertLabel}` : '' }}</p>
    </div>
  </div>
</template>

<script setup lang="ts">
import { useDark } from '@vueuse/core';
import { computed, onMounted, onUnmounted, ref } from 'vue';
import { Action, ElMessageBox } from 'element-plus';

import Tab from './components/tab.vue';
import CompressList from './components/compress-list.vue';

useDark();

const configs = ref<TinypngConfig>({ list: [] });
const active = ref<number>(0);
const draged = ref<boolean>(false);

/** 空批次占位：内含拖放提示与格式选择（compress-list 渲染），拖入内容后原位替换 */
function createPlaceholder() {
  configs.value.list.push({ date: Date.now(), images: [], tempdir: '', convert: '' });
  active.value = configs.value.list.length - 1;
}

/** 关闭空批次；删到 0 时补一个占位，保证至少存在一个 compress-list */
function handleClose(idx: number) {
  configs.value.list.splice(idx, 1);
  if (!configs.value.list.length) {
    createPlaceholder();
    return;
  }
  if (idx < active.value) active.value -= 1;
  if (active.value > configs.value.list.length - 1) active.value = configs.value.list.length - 1;
}

/** 拖入提示里的目标格式（继承当前会话时可见） */
const FORMAT_LABELS: Record<string, string> = {
  'image/webp': 'WebP',
  'image/jpeg': 'JPEG',
  'image/png': 'PNG',
  'image/avif': 'AVIF',
  'image/jxl': 'JXL'
};
const convertLabel = computed(() => {
  const convert = configs.value.list[active.value]?.convert;
  return convert ? FORMAT_LABELS[convert] ?? '' : '';
});

async function handleTinypingCompression(e: Event) {
  const { detail } = e as CustomEvent<TinypngConfig.List>;
  if (detail.images.length > 20) {
    const result: Action = await ElMessageBox.confirm('当前文件超过20个可能会压缩失败！', {
      cancelButtonText: '放弃',
      confirmButtonText: '继续'
    }).catch(t => t);
    if (result !== 'confirm') return;
  }

  const activeList = configs.value.list[active.value];
  if (!detail.images.length) {
    // 关键词进入转换入口（无文件）：给空批次占位预设目标格式
    const idx = configs.value.list.findIndex(it => !it.images.length);
    if (idx >= 0) configs.value.list.splice(idx, 1, { ...configs.value.list[idx], convert: detail.convert });
    else configs.value.list.push({ date: Date.now(), images: [], tempdir: '', convert: detail.convert });
    active.value = idx >= 0 ? idx : configs.value.list.length - 1;
    return;
  }
  if (activeList && !activeList.images.length) {
    // 填充空批次占位：原位替换，格式沿用占位上的选择（转换入口则用入口预设）
    detail.convert = detail.convert ?? activeList.convert ?? '';
    configs.value.list.splice(active.value, 1, detail);
    return;
  }
  // 非空会话拖入：继承当前 tab 的格式（转换入口则用入口预设）
  detail.convert = detail.convert ?? activeList?.convert ?? '';
  configs.value.list.push(detail);
  active.value = configs.value.list.length - 1;
}

function handleDrop(e: DragEvent) {
  draged.value = false;
  sendFiles('drop', Array.from(e.dataTransfer?.files || []));
}

/** 资源管理器复制文件后 Ctrl+V 直接进批次；截图等无真实路径的剪贴板内容由 preload 按 path 过滤掉 */
function handlePaste(e: ClipboardEvent) {
  const files = Array.from(e.clipboardData?.files || []);
  if (!files.length) return;
  e.preventDefault();
  sendFiles('paste', files);
}

/** drop/paste/upload 共用：DOM File 携带 path（uTools Electron 保留），交 preload 扫描分发 */
function sendFiles(code: string, files: File[]) {
  window.preload!.handlePluginEnter({
    code,
    type: 'files',
    from: 'main',
    payload: files.map(file => ({
      isFile: true,
      isDirectory: false,
      name: file.name,
      path: file.path
    }))
  });
}
onMounted(() => {
  window.addEventListener('tinyping-compression', handleTinypingCompression);
  window.addEventListener('paste', handlePaste);
  // 至少保留一个批次占位
  if (!configs.value.list.length) createPlaceholder();
});

onUnmounted(() => {
  window.removeEventListener('tinyping-compression', handleTinypingCompression);
  window.removeEventListener('paste', handlePaste);
});
</script>
