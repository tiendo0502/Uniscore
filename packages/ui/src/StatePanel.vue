<script setup lang="ts">
import AppButton from './AppButton.vue';

/** Một chỗ duy nhất cho ba trạng thái không có nội dung: đang tải, lỗi, trống. */
defineProps<{ state: 'loading' | 'error' | 'empty'; title?: string; retry?: () => void }>();
</script>

<template>
  <div v-if="state === 'loading'" role="status" class="space-y-3">
    <span class="sr-only">Đang tải</span>
    <div v-for="n in 3" :key="n" aria-hidden="true" class="card h-24 animate-pulse" />
  </div>
  <div v-else :role="state === 'error' ? 'alert' : 'status'" class="card px-6 py-12 text-center">
    <p class="text-lg font-semibold">{{ title ?? (state === 'error' ? 'Không tải được dữ liệu' : 'Chưa có dữ liệu') }}</p>
    <div class="mx-auto mt-2 max-w-prose text-muted"><slot /></div>
    <AppButton v-if="retry" class="mt-5" @click="retry">Thử lại</AppButton>
  </div>
</template>
