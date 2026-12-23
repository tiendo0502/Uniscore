<script setup lang="ts">
import { PROGRAM_TYPE_LABELS } from '@uniscore/shared';
import { AppBadge, ScoreList } from '@uniscore/ui';
import { RouterLink } from 'vue-router';
import type { SearchResult } from '../api.ts';

defineProps<{ result: SearchResult }>();
</script>

<template>
  <article class="card grid gap-4 p-5 sm:grid-cols-[1fr_16rem] sm:gap-8">
    <div>
      <h2 class="text-lg font-semibold">
        <RouterLink :to="{ name: 'program', params: { id: result.program_id } }" class="text-primary hover:underline">{{ result.program }}</RouterLink>
      </h2>
      <RouterLink :to="{ name: 'university', params: { slug: result.university_slug } }" class="hover:underline">{{ result.university }}</RouterLink>
      <p class="mt-3 flex flex-wrap gap-2">
        <AppBadge tone="info">{{ result.year }}</AppBadge>
        <AppBadge>{{ result.method }}</AppBadge>
        <AppBadge>{{ result.round }}</AppBadge>
        <AppBadge v-if="result.campus">{{ result.campus }}</AppBadge>
        <AppBadge v-if="result.type !== 'standard'">{{ PROGRAM_TYPE_LABELS[result.type] }}</AppBadge>
      </p>
    </div>
    <ScoreList :lines="result.lines" class="border-t border-line pt-4 sm:border-t-0 sm:border-l sm:pt-0 sm:pl-8" />
  </article>
</template>
