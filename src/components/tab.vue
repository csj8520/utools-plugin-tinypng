<template>
  <div class="relative h-[50px] w-full text-[var(--el-text-color-primary)]">
    <!-- 加号按钮锚在外层视口：放进滚动容器会跟着内容一起滚走 -->
    <div class="tab relative h-full overflow-x-auto overflow-y-hidden whitespace-nowrap bg-[var(--el-fill-color-light)]">
      <span
        v-for="(it, idx) in list"
        :key="idx"
        ref="els"
        class="relative inline-flex h-full w-[160px] items-center justify-center overflow-hidden transition-colors duration-300"
        :class="idx === modelValue && 'text-#90caf9'"
        @click="$emit('update:modelValue', idx)"
      >
        <template v-if="!it.images.length">新批次</template>
        <template v-else-if="idx === list.length - 1">
          {{ fromNow(it.date) }}
        </template>
        <template v-else>
          {{ `${fromNow(it.date)} - ${it.images.length}张` }}
        </template>
        <i
          v-if="!it.images.length && list.length > 1"
          title="关闭"
          class="absolute right-1 top-1 flex h-[14px] w-[14px] items-center justify-center rounded-full text-[12px] leading-none text-secondary hover:bg-[var(--el-fill-color)] hover:text-danger"
          @click.stop="$emit('close', idx)"
        >
          <i class="i-mdi-close" />
        </i>
      </span>
    </div>
    <button
      title="新批次"
      class="absolute right-0 top-0 flex h-full w-[40px] items-center justify-center cursor-pointer border-none bg-[var(--el-fill-color-light)] text-[16px] text-secondary hover:text-primary"
      @click="$emit('add')"
    >
      <i class="i-mdi-plus" />
    </button>
  </div>
</template>

<style scoped>
.tab::-webkit-scrollbar {
  display: none;
}
.tab::before {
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
</style>

<script lang="ts" setup>
import { formatDistanceToNow } from 'date-fns';
import { zhCN } from 'date-fns/locale';
import { nextTick, PropType, ref, watch } from 'vue';

/** date-fns 无全局 locale 配置，相对时间在此显式传中文 */
function fromNow(date: number) {
  return formatDistanceToNow(date, { addSuffix: true, locale: zhCN });
}

const props = defineProps({
  modelValue: { type: Number, default: 0 },
  list: { type: Array as PropType<TinypngConfig.List[]>, default: () => [] }
});

defineEmits(['update:modelValue', 'add', 'close']);

const els = ref<HTMLSpanElement[]>([]);

watch(
  () => props.modelValue,
  () => nextTick(() => els.value[props.modelValue]?.scrollIntoView({ behavior: 'smooth', inline: 'center' }))
);
</script>
