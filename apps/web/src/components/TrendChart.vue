<script setup lang="ts">
import { formatMilli, scoreTicks } from '@uniscore/shared';
import type { TrendSeries } from '@uniscore/shared';
import { computed, onBeforeUnmount, onMounted, ref, useTemplateRef } from 'vue';

const props = defineProps<{ series: TrendSeries }>();

const HEIGHT = 260;
const MARGIN = { top: 28, right: 28, bottom: 32, left: 52 };

const frame = useTemplateRef('frame');
const width = ref(640);
const observer = new ResizeObserver(([entry]) => { width.value = Math.max(280, entry.contentRect.width); });
onMounted(() => observer.observe(frame.value!));
onBeforeUnmount(() => observer.disconnect());

const chart = computed(() => {
  const { points, scaleMilli } = props.series;
  const ticks = scoreTicks(points.map((p) => p.scoreMilli), scaleMilli);
  const [low, high] = [ticks[0], ticks.at(-1)!];
  const [first, last] = [points[0].year, points.at(-1)!.year];
  const x = (year: number) => MARGIN.left + ((year - first) / (last - first)) * (width.value - MARGIN.left - MARGIN.right);
  const y = (score: number) => HEIGHT - MARGIN.bottom - ((score - low) / (high - low)) * (HEIGHT - MARGIN.top - MARGIN.bottom);
  const dots = points.map((p) => ({ ...p, x: x(p.year), y: y(p.scoreMilli) }));
  return {
    dots,
    ticks: ticks.map((value) => ({ value, y: y(value) })),
    // Năm thiếu dữ liệu để đứt đoạn, không nối để tránh hiểu nhầm là có điểm.
    path: dots.map((dot, i) => (i > 0 && dot.year - dots[i - 1].year === 1 ? 'L' : 'M') + dot.x + ' ' + dot.y).join(' '),
  };
});

const selected = ref<number | null>(null);
const active = computed(() => (selected.value === null ? null : (chart.value.dots[selected.value] ?? null)));

function select(event: PointerEvent) {
  const position = event.clientX - (event.currentTarget as SVGElement).getBoundingClientRect().left;
  const distances = chart.value.dots.map((dot) => Math.abs(dot.x - position));
  selected.value = distances.indexOf(Math.min(...distances));
}
function step(offset: number) {
  const last = chart.value.dots.length - 1;
  selected.value = Math.min(last, Math.max(0, (selected.value ?? (offset > 0 ? -1 : last + 1)) + offset));
}
const summary = computed(() => props.series.label + ': ' + props.series.points.map((p) => p.year + ' là ' + formatMilli(p.scoreMilli)).join(', '));
</script>

<template>
  <div ref="frame" class="relative">
    <svg
      :width="width" :height="HEIGHT" role="img" :aria-label="summary" tabindex="0" class="block max-w-full touch-pan-y"
      @pointermove="select" @pointerdown="select" @pointerleave="selected = null" @blur="selected = null"
      @keydown.left.prevent="step(-1)" @keydown.right.prevent="step(1)" @keydown.esc="selected = null"
    >
      <g v-for="tick in chart.ticks" :key="tick.value">
        <line :x1="MARGIN.left" :x2="width - MARGIN.right" :y1="tick.y" :y2="tick.y" stroke="var(--line)" />
        <text :x="MARGIN.left - 10" :y="tick.y" text-anchor="end" dominant-baseline="middle" class="fill-muted text-xs tabular-nums">{{ formatMilli(tick.value) }}</text>
      </g>
      <text v-for="dot in chart.dots" :key="dot.year" :x="dot.x" :y="HEIGHT - 8" text-anchor="middle" class="fill-muted text-xs tabular-nums">{{ dot.year }}</text>
      <line v-if="active" :x1="active.x" :x2="active.x" :y1="MARGIN.top" :y2="HEIGHT - MARGIN.bottom" stroke="var(--control)" />
      <path :d="chart.path" fill="none" stroke="var(--series)" stroke-width="2" stroke-linejoin="round" stroke-linecap="round" />
      <circle v-for="(dot, i) in chart.dots" :key="dot.year" :cx="dot.x" :cy="dot.y" :r="i === selected ? 6 : 4.5" fill="var(--series)" stroke="var(--surface)" stroke-width="2" />
      <text
        v-if="!active" :x="chart.dots.at(-1)!.x" :y="chart.dots.at(-1)!.y - 12" text-anchor="middle" class="fill-ink text-sm font-semibold"
      >{{ formatMilli(chart.dots.at(-1)!.scoreMilli) }}</text>
    </svg>
    <div
      v-if="active" role="status" class="card pointer-events-none absolute top-0 -translate-x-1/2 px-3 py-1.5 whitespace-nowrap shadow-md"
      :style="{ left: Math.min(width - 60, Math.max(60, active.x)) + 'px' }"
    >
      <strong>{{ formatMilli(active.scoreMilli) }}</strong><span class="text-muted">/{{ formatMilli(series.scaleMilli) }}</span>
      <span class="ml-2 text-sm text-muted">{{ active.year }}</span>
    </div>
  </div>
</template>
