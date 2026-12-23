<script setup lang="ts">
import { onMounted, useId, useTemplateRef } from 'vue';

/** Dùng thẻ dialog gốc: trình duyệt tự giữ tiêu điểm bên trong và đóng bằng phím Esc. Hiển thị bằng v-if. */
withDefaults(defineProps<{ title: string; side?: boolean }>(), { side: false });
const emit = defineEmits<{ close: [] }>();

const dialog = useTemplateRef('dialog');
const titleId = useId();
onMounted(() => dialog.value?.showModal());
</script>

<template>
  <dialog
    ref="dialog"
    :aria-labelledby="titleId"
    class="bg-surface p-0 text-ink shadow-xl backdrop:bg-black/50"
    :class="side ? 'my-0 mr-0 ml-auto h-dvh max-h-none w-full max-w-xl' : 'm-auto w-[calc(100%-2rem)] max-w-lg rounded-xl'"
    @close="emit('close')"
  >
    <div class="flex max-h-dvh flex-col" :class="side && 'h-full'">
      <header class="flex items-start justify-between gap-4 border-b border-line px-6 py-4">
        <h2 :id="titleId" class="text-lg font-semibold">{{ title }}</h2>
        <button type="button" aria-label="Đóng" class="-mr-2 grid size-9 shrink-0 place-items-center rounded-lg text-xl text-muted hover:bg-page" @click="dialog?.close()">×</button>
      </header>
      <div class="min-h-0 flex-1 overflow-y-auto px-6 py-5"><slot /></div>
      <footer v-if="$slots.footer" class="flex flex-wrap justify-end gap-3 border-t border-line px-6 py-4"><slot name="footer" /></footer>
    </div>
  </dialog>
</template>
