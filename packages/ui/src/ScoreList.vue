<script setup lang="ts">
import { formatMilli, groupLines } from '@uniscore/shared';
import type { ScoreLine } from '@uniscore/shared';
import { computed } from 'vue';
import AppBadge from './AppBadge.vue';

/** Điểm luôn đi kèm thang điểm để không bị so sánh nhầm giữa các thang. */
const props = withDefaults(defineProps<{ lines: ScoreLine[]; large?: boolean }>(), { large: false });

const groups = computed(() =>
  groupLines(props.lines).map(({ combinations, line }) => ({
    line,
    label: combinations.join(', ') || 'Áp dụng chung',
    details: [line.group, line.secondary, line.quota !== null && 'Chỉ tiêu ' + line.quota].filter(Boolean).join(' · '),
  })),
);
</script>

<template>
  <ul class="space-y-2">
    <li v-for="{ line, label, details } in groups" :key="label + line.group + line.scaleMilli" class="flex items-baseline justify-between gap-4">
      <span class="min-w-0">
        <span class="text-sm font-medium">{{ label }}</span>
        <span v-if="details" class="block text-sm text-muted">{{ details }}</span>
        <AppBadge v-if="line.isConverted" tone="warn">Điểm quy đổi</AppBadge>
      </span>
      <span class="shrink-0 whitespace-nowrap">
        <strong class="font-semibold tabular-nums" :class="large && 'text-2xl'">{{ formatMilli(line.scoreMilli) }}</strong>
        <span class="text-sm text-muted">/{{ formatMilli(line.scaleMilli) }}</span>
      </span>
    </li>
  </ul>
</template>
