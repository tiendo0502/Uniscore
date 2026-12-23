<script setup lang="ts">
import { foldText } from '@uniscore/shared';
import { AppField, StatePanel } from '@uniscore/ui';
import { computed, ref } from 'vue';
import { RouterLink } from 'vue-router';
import { useApi } from '../api.ts';
import type { University } from '../api.ts';
import PageHeading from '../components/PageHeading.vue';

const { data, error, retry } = useApi<{ universities: University[] }>(() => '/v1/universities');
const filter = ref('');
const visible = computed(() => data.value?.universities.filter((u) => foldText(u.name + ' ' + (u.province ?? '')).includes(foldText(filter.value.trim()))) ?? []);
</script>

<template>
  <PageHeading title="Các trường đại học" />
  <StatePanel v-if="error" state="error" class="mt-6" :retry="retry" />
  <StatePanel v-else-if="!data" state="loading" class="mt-6" />
  <template v-else>
    <AppField v-slot="{ id }" label="Lọc theo tên trường hoặc tỉnh thành" class="mt-6 max-w-md">
      <input :id="id" v-model="filter" type="search" class="field" />
    </AppField>
    <p role="status" class="mt-4 text-sm text-muted">{{ visible.length }} trường</p>
    <ul v-if="visible.length" class="mt-2 grid gap-3 sm:grid-cols-2">
      <li v-for="university in visible" :key="university.slug">
        <RouterLink :to="{ name: 'university', params: { slug: university.slug } }" class="card block h-full p-4 hover:border-primary">
          <span class="font-semibold">{{ university.name }}</span>
          <span v-if="university.province" class="block text-sm text-muted">{{ university.province }}</span>
        </RouterLink>
      </li>
    </ul>
    <StatePanel v-else state="empty" title="Không có trường phù hợp" class="mt-2" />
  </template>
</template>
