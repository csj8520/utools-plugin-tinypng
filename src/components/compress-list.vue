<template>
  <div class="compress-list">
    <div v-if="!modelValue.images.length" class="compress-list__empty">
      <icon name="upload" size="60px" />
      <p>请将图片或文件夹拖放到此处</p>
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
      <div class="compress-list__list">
        <compress-item v-for="(it, idx) in modelValue.images" :data="it" :key="idx" @cancel="handleCancel(idx)" @refresh="handleRefresh(idx)" />
      </div>
      <div class="compress-list__total">
        <p class="compress-list__total__progress">
          <span>完成 {{ (total.progress * 100).toFixed(2) }}%</span>
          <span>成功 {{ total.success }}</span>
          <span :class="{ red: total.error > 0 }">失败 {{ total.error }}</span>
        </p>
        <div>
          <p>
            <span>原始</span>
            <span class="blue">{{ bytes(total.totalSize) }}</span>
          </p>
          <p>
            <span>压缩后</span>
            <span class="blue">{{ bytes(total.totalSurplus) }}</span>
          </p>
        </div>
      <p>
        <span>{{ total.reduce >= 0 ? '共减少' : '共增大' }}</span>
        <span :class="total.reduce >= 0 ? 'blue' : 'red'">{{ bytes(Math.abs(total.reduce)) }}</span>
        <span :class="total.reduce >= 0 ? 'green' : 'red'">
          {{ (total.reduce >= 0 ? '-' : '+') + (Math.abs(total.ratio) * 100).toFixed(2) + '%' }}
        </span>
      </p>
        <el-button v-if="total.error > 0" type="warning" @click="handleRetryFailed">重试失败</el-button>
        <el-button type="primary" @click="handleReplaceAll" :disabled="!total.complete">覆盖原图</el-button>
        <el-button type="primary" @click="handleCopyAll" :disabled="!total.complete">复制所有</el-button>
      </div>
    </template>
  </div>
</template>

<style lang="scss" scoped>
.compress-list {
  flex: 1;
  display: flex;
  flex-direction: column;
  overflow: hidden;

  &__empty {
    flex: 1;
    display: flex;
    flex-direction: column;
    justify-content: center;
    align-items: center;
    gap: 16px;
    color: var(--el-text-color-regular);
  }

  &__list {
    flex: 1;
    overflow-y: auto;
    padding-bottom: 10px;

    &::-webkit-scrollbar {
      display: none;
    }
  }

  &__total {
    position: relative;
    height: 50px;
    display: flex;
    align-items: center;
    padding: 0 10px;
    color: var(--el-text-color-primary);

    // 统计块不被挤压换行，弹性空间全部给进度行
    > * {
      flex-shrink: 0;
    }

    &:before {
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

    &__progress {
      flex: 1 1 0;
      min-width: 0;
      overflow: hidden;
    }
    div p span:first-child {
      display: inline-block;
      width: 4em;
    }

    p {
      white-space: nowrap;

      span {
        padding: 0 8px;

        &.blue {
          color: var(--el-color-primary);
        }

        &.green {
          color: var(--el-color-success);
        }

        &.red {
          color: var(--el-color-danger);
        }
      }
    }
  }
}
</style>

<script lang="ts" setup>
import { computed, nextTick, onMounted, PropType } from 'vue';
import { Action, ElMessage, ElMessageBox } from 'element-plus';

import compressItem from './compress-item.vue';
import Icon from './icon.vue';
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
  return {
    progress: progress && progress / totalCount,
    success,
    error,
    reduce,
    ratio: reduce && reduce / totalSize,
    totalSize,
    totalSurplus,
    complete: success + error + canceled === totalCount && success > 0,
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

async function handleReplaceAll() {
  const done = props.modelValue.images.filter(it => it.compress.progress === 1);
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
    .then(() => ElMessage.success('覆盖成功！'))
    .catch(error => ElMessage.success(error));
}
</script>
