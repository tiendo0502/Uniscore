<script setup lang="ts">
import { PROGRAM_TYPE_LABELS, foldText, safeUrl } from '@uniscore/shared';
import { AppBadge, AppField, StatePanel } from '@uniscore/ui';
import { computed, ref } from 'vue';
import { RouterLink } from 'vue-router';
import { useApi } from '../api.ts';
import type { UniversityDetail } from '../api.ts';
import PageHeading from '../components/PageHeading.vue';
import NotFoundPage from './NotFoundPage.vue';

const props = defineProps<{ slug: string }>();
const { data, error, retry } = useApi<UniversityDetail>(() => '/v1/universities/' + encodeURIComponent(props.slug));
const filter = ref('');
const visible = computed(() => data.value?.programs.filter((p) => foldText(p.name).includes(foldText(filter.value.trim()))) ?? []);
const website = computed(() => safeUrl(data.value?.university.website ?? ''));
</script>

<template>
  <NotFoundPage v-if="error === 'not_found'" />
  <StatePanel v-else-if="error" state="error" :retry="retry" />
  <StatePanel v-else-if="!data" state="loading" />
  <template v-else>
    <PageHeading :title="data.university.name" :parents="[{ label: 'Các trường', to: '/truong' }]" />
    <p class="mt-2 flex flex-wrap gap-x-4 text-muted">
      <span v-if="data.university.province">{{ data.university.province }}</span>
      <a v-if="website" :href="website" rel="noopener noreferrer" class="link">Trang chính thức</a>
    </p>

    <h2 class="mt-10 text-xl font-semibold">Chương trình có điểm chuẩn</h2>
    <StatePanel v-if="data.programs.length === 0" state="empty" title="Chưa có điểm chuẩn được công bố" class="mt-4" />
    <template v-else>
      <AppField v-if="data.programs.length > 8" v-slot="{ id }" label="Lọc theo tên chương trình" class="mt-4 max-w-md">
        <input :id="id" v-model="filter" type="search" class="field" />
      </AppField>
      <ul class="card mt-4 divide-y divide-line">
        <li v-for="program in visible" :key="program.id">
          <RouterLink :to="{ name: 'program', params: { id: program.id } }" class="flex min-h-14 items-center justify-between gap-4 px-5 py-3 hover:text-primary">
            <span class="font-medium">{{ program.name }}</span>
            <AppBadge>{{ PROGRAM_TYPE_LABELS[program.type] }}</AppBadge>
          </RouterLink>
        </li>
        <li v-if="visible.length === 0" class="px-5 py-6 text-muted">Không có chương trình phù hợp.</li>
      </ul>
    </template>
  </template>
</template>
