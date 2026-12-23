<script setup lang="ts">
withDefaults(defineProps<{ tone?: 'neutral' | 'info' | 'ok' | 'warn' | 'danger' }>(), { tone: 'neutral' });

const STYLES = {
  neutral: 'bg-page text-muted ring-1 ring-inset ring-line',
  info: 'bg-primary-soft text-primary',
  ok: 'bg-ok-soft text-ok',
  warn: 'bg-warn-soft text-warn',
  danger: 'bg-danger-soft text-danger',
};
</script>

<template>
  <span class="inline-flex items-center rounded-md px-2 py-0.5 text-sm font-medium" :class="STYLES[tone]"><slot /></span>
</template>
