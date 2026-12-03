<template>
  <div class="compress-item">
    <img v-if="!previewFailed" :src="fileUrl" :alt="data.name" @error="previewFailed = true" />
    <span v-else class="compress-item__fallback">{{ ext }}</span>
    <p>{{ data.name }}<template v-if="targetName && targetName !== data.name"> → {{ targetName }}</template></p>
    <span>{{ bytes(data.size) }}</span>
    <span>{{ data.compress?.size ? bytes(data.compress.size) : '-' }}</span>
    <span v-if="sizeDelta" :class="sizeDelta.startsWith('+') ? 'red' : 'green'">{{ sizeDelta }}</span>
    <span v-else>-</span>
    <button
      class="compress-item__btn"
      :disabled="data.compress.progress === 1 || data.compress.canceled || data.compress.error"
      @click="$emit('cancel')"
    >
      <icon name="cancel" />
    </button>
    <button class="compress-item__btn" :disabled="data.compress.progress < 1" @click="handleCopy">
      <icon name="copy" />
    </button>
    <button class="compress-item__btn" :disabled="data.compress.progress < 1" @click="handleReplace">
      <icon name="image-replace" />
    </button>

    <div class="compress-item__error" v-if="data.compress.error || data.compress.canceled">
      <p>{{ data.compress.canceled ? '已取消' : data.compress.msg }}</p>
      <button @click="$emit('refresh')">
        <icon name="refresh" />
      </button>
    </div>
  </div>
</template>

<style lang="scss" scoped>
.compress-item {
  position: relative;
  height: 56px;
  display: flex;
  align-items: center;
  padding: 0 20px;
  color: var(--el-text-color-primary);

  &:nth-child(2n) {
    background: var(--el-fill-color-dark);
  }

  &:before {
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

  > img {
    width: 30px;
    height: 30px;
    object-fit: contain;
  }

  &__fallback {
    width: 30px;
    height: 30px;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    font-size: 10px;
    color: var(--el-text-color-secondary);
    background: var(--el-fill-color);
    border-radius: 4px;
  }

  > p {
    flex: 1;
    padding-left: 20px;
  }

  > span {
    width: 90px;
    text-align: center;
  }

  .green {
    color: var(--el-color-success);
  }

  .red {
    color: var(--el-color-danger);
  }

  &__btn {
    padding: 5px;
    margin: 0 4px;
    font-size: 22px;
  }

  &__error {
    position: absolute;
    left: 0;
    top: 0;
    z-index: 2;
    width: 100%;
    height: 100%;
    background: rgba(0, 0, 0, 0.7);
    display: flex;
    flex-direction: column;
    justify-content: center;
    align-items: center;
    color: #ccc;

    p {
      line-height: 1.5;
    }

    button {
      font-size: 22px;
      color: #ccc;
    }
  }
}
</style>

<script lang="ts" setup>
import { computed, PropType, ref } from 'vue';
import { Action, ElMessage, ElMessageBox } from 'element-plus';

import { bytes } from '../utils';
import Icon from './icon.vue';

const props = defineProps({
  data: { type: Object as PropType<TinypngConfig.List.Image>, required: true }
});

defineEmits(['cancel', 'refresh']);

const progress = computed(() => (props.data.compress?.progress ?? 0) * 100 + '%');

/** 转换格式时产物与原名不同，提示实际落盘文件名 */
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
    .then(() => ElMessage.success('覆盖成功！'))
    .catch(error => ElMessage.success(error));
}
</script>
