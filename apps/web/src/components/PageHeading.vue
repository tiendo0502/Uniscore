<script setup lang="ts">
import { watchEffect } from 'vue';
import { RouterLink } from 'vue-router';

const props = defineProps<{ title: string; parents?: { label: string; to: string }[] }>();
watchEffect(() => { document.title = props.title + ' – UniScore'; });
</script>

<template>
  <nav v-if="parents?.length" aria-label="Đường dẫn" class="mb-3 text-sm text-muted">
    <template v-for="parent in parents" :key="parent.to">
      <RouterLink :to="parent.to" class="hover:text-primary hover:underline">{{ parent.label }}</RouterLink>
      <span aria-hidden="true" class="mx-2">/</span>
    </template>
  </nav>
  <h1 class="text-3xl font-bold tracking-tight">{{ title }}</h1>
</template>
