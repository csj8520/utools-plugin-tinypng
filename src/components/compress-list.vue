<template>
  <div class="flex flex-1 flex-col overflow-hidden">
    <div v-if="!list.images.length" class="flex flex-1 flex-col items-center justify-center gap-4 text-regular">
      <div
        title="点击选择图片或文件夹"
        class="group cursor-pointer rounded-[8px] border border-dashed border-[var(--el-border-color)] p-[16px] transition-colors duration-300 hover:border-primary"
        @click="handleUpload"
      >
        <i class="i-mdi-cloud-upload-outline text-[60px] transition-colors duration-300 group-hover:text-primary" />
      </div>
      <p>拖放图片或文件夹至此，或点击上传</p>
      <div class="flex items-center gap-2">
        <button
          v-for="opt in options"
          :key="opt.value"
          class="h-[30px] cursor-pointer rounded-full border-none px-[16px] text-sm transition-colors duration-300"
          :class="convertModel === opt.value ? 'bg-primary text-white' : 'bg-[var(--el-fill-color-dark)] text-secondary hover:text-primary'"
          @click="convertModel = opt.value"
        >
          {{ opt.label }}
        </button>
      </div>
    </div>
    <template v-else>
      <div class="compress-list__scroll flex-1 overflow-y-auto pb-[10px]">
        <compress-item
          v-for="(it, idx) in list.images"
          :data="it"
          :key="idx"
          @cancel="handleCancel(idx)"
          @refresh="compressOne(idx)"
          @replace="handleReplace(idx)"
        />
      </div>
      <div class="compress-list__total relative flex h-[50px] items-center px-[10px] text-sm text-secondary">
        <!-- 空间不足时的让位顺序：先「完成 X%」（进度条已经表达了它），再体积，成功/失败数始终保留 -->
        <span class="min-w-0 shrink-[999] truncate">完成 <span class="text-main">{{ Math.floor(total.progress * 100) }}%</span></span>
        <span class="ml-4 shrink-0">成功 <span class="text-main">{{ total.success }}</span></span>
        <span class="ml-4 shrink-0" :class="{ 'text-danger': total.failed > 0 }">
          失败 <span :class="total.failed > 0 ? '' : 'text-main'">{{ total.failed }}</span>
        </span>
        <span class="min-w-0 flex-1" />
        <p class="ml-6 min-w-0 truncate text-main">{{ bytes(total.totalSize) }} <span class="text-secondary">→</span> {{ bytes(total.totalSurplus) }}</p>
        <span class="ml-6 shrink-0 whitespace-nowrap" :class="total.reduce > 0 ? 'text-success' : total.reduce < 0 ? 'text-danger' : 'text-main'">
          {{ (total.reduce > 0 ? '-' : total.reduce < 0 ? '+' : '') + (Math.abs(total.ratio) * 100).toFixed(2) }}%
        </span>
        <div class="ml-6 flex shrink-0 items-center">
          <el-button v-if="total.error > 0" type="warning" @click="handleRetryFailed">重试失败</el-button>
          <el-button type="primary" @click="handleReplaceAll" :disabled="!total.complete || !total.replaceable">覆盖原图</el-button>
          <el-button type="primary" @click="handleCopyAll" :disabled="!total.complete">复制所有</el-button>
        </div>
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
import { computed, h, onMounted, PropType } from 'vue';
import { Action, ElMessage, ElMessageBox } from 'element-plus';

import compressItem from './compress-item.vue';
import { compressImage } from '../apis/tinypng';
import { FORMATS, mimeOf } from '../formats';
import { bytes, Queue, resolveTargets } from '../utils';

/** 批次对象由 App 创建并原样传入，压缩状态直接改在条目上 */
const props = defineProps({
  list: { type: Object as PropType<TinypngConfig.List>, required: true },
});
const emit = defineEmits(['upload']);

const aborts: AbortController[] = [];

/** 空批次上的格式选择，写在批次自身 */
const convertModel = computed({
  get: () => props.list.convert ?? '',
  set: convert => (props.list.convert = convert),
});

/** 空批次的格式选项：原格式 + 全部目标格式 */
const options = [{ label: '原格式', value: '' }, ...FORMATS.map(f => ({ label: f.label, value: f.mime }))];

const total = computed(() => {
  const images = props.list.images;
  const conflict = images.filter(it => it.compress.conflict).length;
  // 已定局的条目（成功、失败、取消）都算走完，进行中的按自身进度计
  const progressSum = images.reduce(
    (a, it) => a + (it.compress.progress === 1 || it.compress.error || it.compress.canceled ? 1 : it.compress.progress),
    0
  );
  const totalSize = images.reduce((a, b) => a + b.size, 0);
  const totalSurplus = images.reduce((a, b) => a + (b.compress.size ?? b.size), 0);
  const reduce = totalSize - totalSurplus;
  const success = images.filter(it => it.compress.progress === 1).length;
  const error = images.filter(it => it.compress.error).length;
  const canceled = images.filter(it => it.compress.canceled).length;
  const replaceable = images.filter(it => it.compress.progress === 1 && !it.compress.replaced).length;
  // 冲突的条目不参与压缩，不计入进度分母
  const compressing = images.length - conflict;
  return {
    progress: compressing ? progressSum / compressing : 0,
    success,
    error,
    failed: error + conflict,
    reduce,
    ratio: reduce && reduce / totalSize,
    totalSize,
    totalSurplus,
    replaceable,
    // 全部定局且至少成功一个，才允许复制/覆盖
    complete: success + error + canceled + conflict === images.length && success > 0,
  };
});

const progress = computed(() => total.value.progress * 100 + '%');

async function compressOne(idx: number) {
  const it = props.list.images[idx];
  if (!window.preload || !it.compress.path) return;
  const ac = new AbortController();
  aborts[idx] = ac;
  try {
    Object.assign(it.compress, { progress: 0.02, canceled: false, error: false, msg: '' });
    const { size } = await compressImage({
      input: it.path,
      output: it.compress.path,
      convert: props.list.convert || undefined,
      signal: ac.signal,
      onProgress: p => (it.compress.progress = Math.min(p, 0.99)),
    });
    Object.assign(it.compress, { size, progress: 1 });
  } catch (e: any) {
    console.error('error: ', e);
    if (ac.signal.aborted) it.compress.canceled = true;
    else Object.assign(it.compress, { error: true, msg: e?.message ?? String(e) });
  }
}

/** 首次压缩前告知：原图会上传至 tinypng.com 处理、结果仅存本地（商店审核要求）；同意后记标记，本机不再弹 */
async function uploadConsent() {
  if (utools.dbStorage.getItem('tinypng-upload-consent')) return true;
  try {
    await ElMessageBox.confirm(
      h('div', { class: 'leading-6' }, [
        h('span', null, '压缩需将原图上传至 tinypng.com 由其服务器处理（'),
        h('a', { class: 'cursor-pointer text-primary', onClick: () => utools.shellOpenExternal('https://tinypng.com/privacy') }, '隐私政策'),
        h('span', null, '）。压缩结果仅保存在你的电脑本地，是否继续？'),
      ]),
      '隐私提示',
      { confirmButtonText: '同意并压缩', cancelButtonText: '取消' }
    );
    utools.dbStorage.setItem('tinypng-upload-consent', Date.now());
    return true;
  } catch {
    return false;
  }
}

/**
 * 批次挂载即开始压缩（App 用批次 date 作 key，空占位被拖入内容原位替换时由此触发）。
 * 已分配过产物路径或已判定冲突的条目不再处理，组件重建也不会重复压缩
 */
onMounted(async () => {
  const { images, tempdir, convert } = props.list;
  if (images.every(it => it.compress.path || it.compress.conflict)) return;
  // 拒绝隐私提示：整批标记取消，不发生上传也不留半压缩状态
  if (!(await uploadConsent())) {
    images.forEach(it => (it.compress.canceled = true));
    return;
  }
  const { targets, conflicts } = resolveTargets(images.map(it => it.name), convert);
  if (conflicts.size) {
    ElMessageBox.alert(h('div', null, [...conflicts.values()].map(msg => h('p', { class: 'leading-6' }, msg))), '文件名冲突', {
      confirmButtonText: '知道了'
    }).catch(() => {});
  }
  const queue = new Queue(3);
  for (let i = 0; i < images.length; i++) {
    const { compress } = images[i];
    if (compress.path || compress.conflict) continue;
    if (conflicts.has(i)) compress.conflict = conflicts.get(i)!;
    else {
      compress.path = `${tempdir}/${targets[i]}`;
      await queue.push(compressOne(i));
    }
  }
  await queue.finish();
});

/** 空批次点击上传：选中的路径交给 App 走统一入口（preload 扫描后回填到这个占位）；macOS 的对话框不能同时选文件和目录 */
function handleUpload() {
  const files = utools.showOpenDialog({ properties: ['openFile', 'openDirectory', 'multiSelections'] });
  if (files?.length) emit('upload', files);
}

async function handleRetryFailed() {
  const { images } = props.list;
  const queue = new Queue(3);
  for (let i = 0; i < images.length; i++) {
    if (images[i].compress.error) await queue.push(compressOne(i));
  }
  await queue.finish();
}

function handleCancel(idx: number) {
  aborts[idx]?.abort();
  props.list.images[idx].compress.canceled = true;
}

async function handleCopyAll() {
  const files = await window.preload!.readDir(props.list.tempdir);
  utools.copyFile(files) ? ElMessage.success('复制成功！') : ElMessage.error('复制失败！');
}

function handleReplace(idx: number) {
  replaceImages([props.list.images[idx]]);
}

function handleReplaceAll() {
  replaceImages(props.list.images.filter(it => it.compress.progress === 1 && !it.compress.replaced));
}

/**
 * 覆盖原图（单条与批量共用）。转换改名的产物可能与目标目录里已有的文件同名：先让用户决定覆盖还是跳过，再走不可还原确认。
 * 关闭对话框即放弃整个操作；被跳过的条目保持未覆盖，之后还能再试
 */
async function replaceImages(items: TinypngConfig.List.Image[]) {
  const toFiles = (list: TinypngConfig.List.Image[]) => list.map(it => [it.compress.path!, it.path] as [string, string]);
  const existing = await window.preload!.existingTargets(toFiles(items));
  let skipped = 0;
  if (Object.keys(existing).length) {
    const single = items.length === 1;
    const decision: Action = await ElMessageBox.confirm(
      single
        ? `目标文件夹已存在 ${Object.values(existing)[0]}，覆盖将替换它并删除原图，跳过则不做修改。`
        : `有 ${Object.keys(existing).length} 个产物与目标目录里已有的文件同名：${Object.values(existing).join('、')}。全部覆盖将替换这些文件，全部跳过则保留原样。`,
      { distinguishCancelAndClose: true, confirmButtonText: single ? '覆盖' : '全部覆盖', cancelButtonText: single ? '跳过' : '全部跳过' }
    ).catch(t => t);
    if (decision === 'close') return;
    if (decision !== 'confirm') {
      items = items.filter((_, i) => !(i in existing));
      skipped = Object.keys(existing).length;
      if (!items.length) {
        ElMessage.info('已跳过');
        return;
      }
    }
  }

  const converted = items.filter(it => mimeOf(it.compress.path!) !== mimeOf(it.path)).length;
  const message = converted
    ? `将覆盖 ${items.length} 个文件，其中 ${converted} 个已转换格式，原文件将被删除，不可还原！`
    : `将覆盖 ${items.length} 个文件，原文件将被替换，不可还原！`;
  const result: Action = await ElMessageBox.confirm(message, { confirmButtonText: '确认', cancelButtonText: '取消' }).catch(t => t);
  if (result !== 'confirm') return;

  try {
    await window.preload!.replaceFiles(toFiles(items));
    items.forEach(it => (it.compress.replaced = true));
    ElMessage.success(skipped ? `已覆盖 ${items.length} 个，跳过 ${skipped} 个同名文件` : '覆盖成功！');
  } catch (error: any) {
    ElMessage.error(error?.message ?? String(error));
  }
}
</script>
