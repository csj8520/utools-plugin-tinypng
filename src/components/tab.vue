<template>
  <div class="tab">
    <span v-for="(it, idx) in list" :key="idx" @click="$emit('update:modelValue', idx)" :data-active="idx === modelValue" ref="els">
      <template v-if="!it.images.length">新批次</template>
      <template v-else-if="idx === list.length - 1">
        {{ dayjs(it.date).fromNow() }}
      </template>
      <template v-else>
        {{ `${dayjs(it.date).fromNow()} - ${it.images.length}张` }}
      </template>
      <i v-if="!it.images.length && list.length > 1" class="tab__close" title="关闭" @click.stop="$emit('close', idx)">×</i>
    </span>
    <button class="tab__add" title="新批次" @click="$emit('add')">＋</button>
  </div>
</template>

<style lang="scss" scoped>
.tab {
  position: relative;
  width: 100%;
  height: 50px;
  background: var(--el-fill-color-light);
  color: var(--el-text-color-primary);
  overflow-x: auto;
  overflow-y: hidden;
  white-space: nowrap;

  &::-webkit-scrollbar {
    display: none;
  }

  &:before {
    content: '';
    position: absolute;
    bottom: 0;
    left: 0;
    width: 160px;
    height: 2px;
    background: #90caf9;
    transform: translateX(calc(100% * v-bind(modelValue)));
    transition: transform 0.3s ease-in-out;
  }

  span {
    position: relative;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    width: 160px;
    height: 100%;
    overflow: hidden;
    transition: color 0.3s ease-in-out;

    &[data-active='true'] {
      color: #90caf9;
    }
  }

  &__close {
    position: absolute;
    right: 4px;
    top: 4px;
    width: 14px;
    height: 14px;
    line-height: 14px;
    text-align: center;
    font-style: normal;
    font-size: 12px;
    border-radius: 50%;
    color: var(--el-text-color-secondary);

    &:hover {
      color: var(--el-color-danger);
      background: var(--el-fill-color);
    }
  }

  &__add {
    position: absolute;
    right: 0;
    top: 0;
    width: 40px;
    height: 100%;
    border: none;
    background: var(--el-fill-color-light);
    color: var(--el-text-color-secondary);
    font-size: 16px;
    cursor: pointer;

    &:hover {
      color: var(--el-color-primary);
    }
  }
}
</style>

<script lang="ts" setup>
import dayjs from 'dayjs';
import { nextTick, PropType, ref, watch } from 'vue';

const props = defineProps({
  modelValue: { type: Number, default: 0 },
  list: { type: Array as PropType<TinypngConfig.List[]>, default: [] }
});

defineEmits(['update:modelValue', 'add', 'close']);

const els = ref<HTMLSpanElement[]>([]);

watch(
  () => props.modelValue,
  () => nextTick(() => els.value[props.modelValue]?.scrollIntoView({ behavior: 'smooth', inline: 'center' }))
);
</script>
