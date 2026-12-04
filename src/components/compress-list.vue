<template>
  <div class="flex flex-1 flex-col overflow-hidden">
    <div v-if="!modelValue.images.length" class="flex flex-1 flex-col items-center justify-center gap-4 text-regular">
      <div
        title="点击选择图片或文件夹"
        class="group cursor-pointer rounded-[8px] border border-dashed border-[var(--el-border-color)] p-[16px] transition-colors duration-300 hover:border-primary"
        @click="handleUpload"
      >
        <i class="i-mdi-cloud-upload-outline text-[60px] transition-colors duration-300 group-hover:text-primary" />
      </div>
      <p>拖放图片或文件夹至此，或点击上传</p>
      <el-radio-group v-model="convertModel">
        <el-radio-button value="">原格式</el-radio-button>
        <el-radio-button value="image/webp">WebP</el-radio-button>
        <el-radio-button value="image/jpeg">JPEG</el-radio-button>
        <el-radio-button value="image/png">PNG</el-radio-button>
        <el-radio-button value="image/avif">AVIF</el-radio-button>
        <el-radio-button value="image/jxl">JXL</el-radio-button>
      </el-radio-group>
    </div>
    <template v-else>
      <div class="compress-list__scroll flex-1 overflow-y-auto pb-[10px]">
        <compress-item v-for="(it, idx) in modelValue.images" :data="it" :key="idx" @cancel="handleCancel(idx)" @refresh="handleRefresh(idx)" @replaced="handleReplaced(idx)" />
      </div>
      <div class="compress-list__total relative flex h-[50px] items-center px-[10px] text-[var(--el-text-color-primary)] [&>*]:shrink-0">
        <p class="min-w-0 flex-1 overflow-hidden whitespace-nowrap">
          <span class="px-2">完成 {{ (total.progress * 100).toFixed(2) }}%</span>
          <span class="px-2">成功 {{ total.success }}</span>
          <span class="px-2" :class="{ 'text-danger': total.error > 0 }">失败 {{ total.error }}</span>
        </p>
        <div>
          <p class="whitespace-nowrap">
            <span class="inline-block w-[4em] px-2">原始</span>
            <span class="px-2 text-primary">{{ bytes(total.totalSize) }}</span>
          </p>
          <p class="whitespace-nowrap">
            <span class="inline-block w-[4em] px-2">压缩后</span>
            <span class="px-2 text-primary">{{ bytes(total.totalSurplus) }}</span>
          </p>
        </div>
        <p class="whitespace-nowrap">
          <span class="px-2">{{ total.reduce >= 0 ? '共减少' : '共增大' }}</span>
          <span class="px-2" :class="total.reduce >= 0 ? 'text-primary' : 'text-danger'">{{ bytes(Math.abs(total.reduce)) }}</span>
          <span class="px-2" :class="total.reduce >= 0 ? 'text-success' : 'text-danger'">
            {{ (total.reduce >= 0 ? '-' : '+') + (Math.abs(total.ratio) * 100).toFixed(2) + '%' }}
          </span>
        </p>
        <el-button v-if="total.error > 0" type="warning" @click="handleRetryFailed">重试失败</el-button>
        <el-button type="primary" @click="handleReplaceAll" :disabled="!total.complete || !total.replaceable">覆盖原图</el-button>
        <el-button type="primary" @click="handleCopyAll" :disabled="!total.complete">复制所有</el-button>
      </div>
    </template>
  </div>
</template>

<style scoped>
.compress-list__scroll::-webkit-scrollbar {
  display: none;
}
/* 顶部总进度条 */
.compress-list__total::before {
  content: '';
  position: absolute;
  left: 0;
  top: 0;
  width: v-bind(progress);
  height: 5px;
  border-radius: 2px;
  background: #90caf9;
  transition: width 0.5s;
}
</style>

<script lang="ts" setup>
import { computed, nextTick, onMounted, PropType } from 'vue';
import { Action, ElMessage, ElMessageBox } from 'element-plus';

import compressItem from './compress-item.vue';
import { compressImage } from '../apis/tinypng';
import { bytes, Queue, resolveTargets } from '../utils';

const props = defineProps({
  modelValue: { type: Object as PropType<TinypngConfig.List>, required: true },
});
const emit = defineEmits(['update:modelValue']);

const aborts: AbortController[] = [];

/** 空批次上的格式选择，写入批次自身 */
const convertModel = computed({
  get: () => props.modelValue.convert ?? '',
  set: convert => emit('update:modelValue', { ...props.modelValue, convert })
});

const total = computed(() => {
  const progress = props.modelValue.images.reduce((a, b) => a + (b.compress?.progress ?? 0), 0);
  const totalSize = props.modelValue.images.reduce((a, b) => a + b.size, 0);
  const totalSurplus = props.modelValue.images.reduce((a, b) => a + (b.compress?.size ?? b.size), 0);
  const reduce = totalSize - totalSurplus;
  const success = props.modelValue.images.filter(it => it.compress?.progress === 1).length;
  const error = props.modelValue.images.filter(it => it.compress?.error).length;
  const canceled = props.modelValue.images.filter(it => it.compress?.canceled).length;
  const totalCount = props.modelValue.images.length;
  const replaceable = props.modelValue.images.filter(it => it.compress?.progress === 1 && !it.compress?.replaced).length;
  return {
    progress: progress && progress / totalCount,
    success,
    error,
    reduce,
    ratio: reduce && reduce / totalSize,
    totalSize,
    totalSurplus,
    complete: success + error + canceled === totalCount && success > 0,
    replaceable,
  };
});

const progress = computed(() => total.value.progress * 100 + '%');

async function updateItem(idx: number, value: DeepPartial<TinypngConfig.List.Image>) {
  const { images } = props.modelValue;
  emit('update:modelValue', {
    ...props.modelValue,
    images: [
      ...images.slice(0, idx),
      { ...images[idx], ...value, compress: { ...images[idx].compress, ...value.compress } },
      ...images.slice(idx + 1),
    ],
  } as TinypngConfig.List);
  await nextTick();
}

async function compressOne(idx: number) {
  const it = props.modelValue.images[idx];
  if (!window.preload || !it.compress.path || it.compress.canceled) return;
  const ac = new AbortController();
  aborts[idx] = ac;
  try {
    await updateItem(idx, { compress: { progress: 0.02, canceled: false, error: false, msg: '' } });
    const outcome = await compressImage({
      input: it.path,
      output: it.compress.path,
      convert: props.modelValue.convert || undefined,
      signal: ac.signal,
      onProgress: p => updateItem(idx, { compress: { progress: Math.min(p, 0.99) } }),
    });
    await updateItem(idx, { compress: { size: outcome.size, type: outcome.type, progress: 1 } });
  } catch (e: any) {
    console.error('error: ', e);
    if (ac.signal.aborted) {
      await updateItem(idx, { compress: { canceled: true } });
      return;
    }
    await updateItem(idx, { compress: { error: true, msg: e?.message ?? String(e) } });
  }
}

/** 拖入即压：批次挂载即分配产物路径（按目标格式避让重名）并进队列；空批次占位不启动 */
onMounted(async () => {
  if (!window.preload || !props.modelValue.images.length) return;
  const convert = props.modelValue.convert || undefined;
  const targets = resolveTargets(props.modelValue.images.map(it => it.name), convert);
  for (let i = 0; i < targets.length; i++) {
    await updateItem(i, { compress: { path: `${props.modelValue.tempdir}/${targets[i]}` } });
  }
  const queue = new Queue(3);
  for (let i = 0; i < targets.length; i++) {
    await queue.push(compressOne(i));
  }
  await queue.finish();
});

/** 空批次点击上传：showOpenDialog 选文件/文件夹，复用 preload 扫描分发链路（macOS 上选文件与选目录无法同时） */
function handleUpload() {
  const files = utools.showOpenDialog({ properties: ['openFile', 'openDirectory', 'multiSelections'] });
  if (!files?.length) return;
  window.preload!.handlePluginEnter({
    code: 'upload',
    type: 'files',
    from: 'main',
    payload: files.map(p => ({ isFile: true, isDirectory: false, name: p.split(/[\\/]/).pop()!, path: p }))
  });
}

async function handleRetryFailed() {
  const queue = new Queue(3);
  for (let i = 0; i < props.modelValue.images.length; i++) {
    if (!props.modelValue.images[i].compress.error) continue;
    await updateItem(i, { compress: { canceled: false, error: false, msg: '' } });
    await queue.push(compressOne(i));
  }
  await queue.finish();
}

async function handleCancel(idx: number) {
  aborts[idx]?.abort();
  await updateItem(idx, { compress: { canceled: true } });
}

async function handleRefresh(idx: number) {
  await updateItem(idx, { compress: { canceled: false, error: false, msg: '' } });
  await compressOne(idx);
}

async function handleCopyAll() {
  const files = await window.preload!.readDir(props.modelValue.tempdir);
  utools.copyFile(files) ? ElMessage.success('复制成功！') : ElMessage.error('复制失败！');
}

/** 单条目覆盖成功后标记，禁止重复覆盖（原文件已处理） */
async function handleReplaced(idx: number) {
  await updateItem(idx, { compress: { replaced: true } });
}

async function handleReplaceAll() {
  const doneIdx = props.modelValue.images
    .map((it, idx) => (it.compress.progress === 1 && !it.compress.replaced ? idx : -1))
    .filter(idx => idx >= 0);
  if (!doneIdx.length) return;
  const done = doneIdx.map(idx => props.modelValue.images[idx]);
  const converted = done.filter(it => {
    const outExt = (it.compress.path?.match(/\.([^.]+)$/) || [])[1]?.toLowerCase();
    const srcExt = (it.name.match(/\.([^.]+)$/) || [])[1]?.toLowerCase();
    return outExt !== srcExt;
  });
  const message = converted.length
    ? `将覆盖 ${done.length} 个文件，其中 ${converted.length} 个已转换格式，原文件将被删除，不可还原！`
    : `将覆盖 ${done.length} 个文件，原文件将被替换，不可还原！`;
  const result: Action = await ElMessageBox.confirm(message, {
    confirmButtonText: '确认',
    cancelButtonText: '取消',
  }).catch(t => t);
  if (result !== 'confirm') return;
  await window
    .preload!.replaceFiles(done.map(it => [it.compress.path!, it.path]))
    .then(async () => {
      for (const idx of doneIdx) await updateItem(idx, { compress: { replaced: true } });
      ElMessage.success('覆盖成功！');
    })
    .catch(error => ElMessage.error(error?.message ?? String(error)));
}
</script>
