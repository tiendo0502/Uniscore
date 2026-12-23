<script setup lang="ts">
import type { Notice } from '../api.ts';

defineProps<{ notice: Notice | null }>();
</script>

<template>
  <!-- Vùng này luôn có mặt để trình đọc màn hình đọc được thông báo mới. -->
  <div role="status" aria-live="polite">
    <p v-if="notice" class="mt-4 rounded-lg px-4 py-3" :class="notice.tone === 'ok' ? 'bg-ok-soft text-ok' : 'bg-danger-soft text-danger'">{{ notice.text }}</p>
  </div>
</template>
