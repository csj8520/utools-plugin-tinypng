<template>
  <div class="relative h-full w-full flex flex-col overflow-hidden" @dragenter="draged = true" @dragleave="draged = false" @dragover.prevent="draged = true" @drop.prevent="handleDrop">
    <tab :list="configs.list" v-model="active" @add="createPlaceholder" @close="handleClose" />
    <!-- :key 用批次 date：空批次被拖入内容原位替换时强制重建，触发自动压缩；v-show 保证压缩中切 tab 不丢状态 -->
    <compress-list v-for="(it, idx) in configs.list" :key="it.date" :list="it" v-show="idx === active" @upload="ingest" />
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

import { FORMATS } from './formats';
import Tab from './components/tab.vue';
import CompressList from './components/compress-list.vue';

useDark();

/** 批次对象在这里创建后原样传给 compress-list，条目状态由 compress-list 就地修改 */
const configs = ref<TinypngConfig>({ list: [] });
const active = ref<number>(0);
const draged = ref<boolean>(false);

/** 新建空批次占位并切过去（内含拖放提示与格式选择，在 compress-list 里渲染），拖入内容后原位替换 */
function createPlaceholder(convert = '') {
  configs.value.list.push({ date: Date.now(), images: [], tempdir: '', convert });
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

/** 当前批次的目标格式名，拖入提示里展示 */
const convertLabel = computed(() => FORMATS.find(f => f.mime === configs.value.list[active.value]?.convert)?.label ?? '');

/** 把 preload 组装好的批次放进窗口：入口预设的目标格式优先，否则沿用占位或当前批次上的选择 */
async function addBatch(batch: TinypngConfig.List) {
  if (batch.images.length > 20) {
    const result: Action = await ElMessageBox.confirm('当前文件超过20个可能会压缩失败！', {
      cancelButtonText: '放弃',
      confirmButtonText: '继续'
    }).catch(t => t);
    if (result !== 'confirm') return;
  }

  if (!batch.images.length) {
    // 关键词进入转换入口（没有文件）：给空批次占位预设目标格式
    const idx = configs.value.list.findIndex(it => !it.images.length);
    if (idx < 0) createPlaceholder(batch.convert);
    else {
      configs.value.list[idx].convert = batch.convert;
      active.value = idx;
    }
    return;
  }

  const activeList = configs.value.list[active.value];
  batch.convert ??= activeList.convert ?? '';
  if (!activeList.images.length) configs.value.list.splice(active.value, 1, batch);
  else {
    // 非空批次上拖入：新开一个批次
    configs.value.list.push(batch);
    active.value = configs.value.list.length - 1;
  }
}

/** 插件入口（关键词、文件、目录、窗口）由 preload 扫描好后推送过来 */
function handleBatch(e: Event) {
  addBatch((e as CustomEvent<TinypngConfig.List>).detail);
}

/** 拖放、粘贴、点击上传共用：交 preload 扫描成批次，再放进当前窗口 */
async function ingest(paths: string[]) {
  const batch = await window.preload!.collect(paths);
  if (batch.images.length) await addBatch(batch);
}

function handleDrop(e: DragEvent) {
  draged.value = false;
  ingest(Array.from(e.dataTransfer?.files || [], file => file.path));
}

/** 资源管理器里复制的文件 Ctrl+V 直接进批次；截图等没有真实路径的剪贴板内容照常处理 */
function handlePaste(e: ClipboardEvent) {
  const paths = Array.from(e.clipboardData?.files || [], file => file.path).filter(Boolean);
  if (!paths.length) return;
  e.preventDefault();
  ingest(paths);
}

onMounted(() => {
  window.addEventListener(window.preload!.BATCH_EVENT, handleBatch);
  window.addEventListener('paste', handlePaste);
  // 至少保留一个批次占位
  if (!configs.value.list.length) createPlaceholder();
});

onUnmounted(() => {
  window.removeEventListener(window.preload!.BATCH_EVENT, handleBatch);
  window.removeEventListener('paste', handlePaste);
});
</script>
