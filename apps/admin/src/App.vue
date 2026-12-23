<script setup lang="ts">
import { RouterLink, RouterView } from 'vue-router';
import { useAdmin } from './api.ts';

const { data: me, loadError } = useAdmin<{ email: string }>('me');
const LINKS = [
  { to: '/', label: 'Tài liệu' },
  { to: '/truong-va-nguon', label: 'Trường và nguồn' },
  { to: '/lan-chay', label: 'Lần chạy' },
];
</script>

<template>
  <div class="min-h-dvh lg:grid lg:grid-cols-[15rem_1fr]">
    <aside class="border-b border-line bg-surface lg:border-r lg:border-b-0">
      <div class="lg:sticky lg:top-0 lg:flex lg:h-dvh lg:flex-col lg:p-4">
        <p class="flex items-center gap-2 px-4 pt-3 font-bold lg:px-3 lg:py-3"><img src="/favicon.svg" alt="" class="size-6" />UniScore quản trị</p>
        <nav aria-label="Chính" class="flex gap-1 overflow-x-auto px-2 py-2 lg:flex-col lg:px-0">
          <RouterLink v-for="link in LINKS" :key="link.to" v-slot="{ href, navigate, isExactActive }" :to="link.to" custom>
            <a
              :href="href" :aria-current="isExactActive ? 'page' : undefined" class="flex min-h-11 items-center rounded-lg px-3 whitespace-nowrap"
              :class="isExactActive ? 'bg-primary-soft font-medium text-primary' : 'text-muted hover:text-ink'" @click="navigate"
            >{{ link.label }}</a>
          </RouterLink>
        </nav>
        <p v-if="me" class="hidden truncate px-3 text-sm text-muted lg:mt-auto lg:block" :title="me.email">{{ me.email }}</p>
      </div>
    </aside>
    <main class="min-w-0 px-4 py-8 lg:px-10">
      <p v-if="loadError" role="alert" class="mb-6 rounded-lg bg-danger-soft p-4 text-danger">{{ loadError }}</p>
      <div class="mx-auto max-w-6xl"><RouterView v-slot="{ Component, route }"><component :is="Component" :key="route.path" /></RouterView></div>
    </main>
  </div>
</template>
