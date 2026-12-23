<script setup lang="ts">
import { formatMilli, trendSeries } from '@uniscore/shared';
import { AppField } from '@uniscore/ui';
import { computed, ref } from 'vue';
import type { ProgramResult } from '../api.ts';
import TrendChart from './TrendChart.vue';

const props = defineProps<{ results: ProgramResult[] }>();

const all = computed(() => trendSeries(props.results));
const chosen = ref('');
const series = computed(() => all.value.find((s) => s.key === chosen.value) ?? all.value[0]);
</script>

<template>
  <section v-if="series" aria-labelledby="trend-title" class="mt-10">
    <h2 id="trend-title" class="text-xl font-semibold">Điểm chuẩn qua các năm</h2>
    <AppField v-if="all.length > 1" v-slot="{ id }" label="Tổ hợp và phương thức" class="mt-4 max-w-xl">
      <select :id="id" :value="series.key" class="field" @change="chosen = ($event.target as HTMLSelectElement).value">
        <option v-for="option in all" :key="option.key" :value="option.key">{{ option.label }}</option>
      </select>
    </AppField>
    <div class="card mt-4 p-4 sm:p-5">
      <p class="mb-2 text-sm text-muted">{{ series.label }} · thang {{ formatMilli(series.scaleMilli) }}. Trục điểm được thu hẹp quanh dữ liệu, không bắt đầu từ 0.</p>
      <TrendChart :series="series" />
      <details class="mt-3">
        <summary class="text-sm text-primary">Xem dạng bảng</summary>
        <table class="mt-2 text-left">
          <thead class="text-sm text-muted"><tr><th scope="col" class="py-1 pr-8 font-medium">Năm</th><th scope="col" class="py-1 font-medium">Điểm</th></tr></thead>
          <tbody class="tabular-nums">
            <tr v-for="point in series.points" :key="point.year"><td class="py-1 pr-8">{{ point.year }}</td><td class="py-1">{{ formatMilli(point.scoreMilli) }}</td></tr>
          </tbody>
        </table>
      </details>
    </div>
  </section>
</template>
