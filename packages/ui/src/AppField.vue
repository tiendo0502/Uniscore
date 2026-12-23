<script setup lang="ts">
import { useId } from 'vue';

defineProps<{ label: string; hint?: string }>();
const id = useId();
</script>

<template>
  <div>
    <label :for="id" class="mb-1 block text-sm font-medium">{{ label }}</label>
    <slot :id="id" :described-by="hint ? id + '-hint' : undefined" />
    <p v-if="hint" :id="id + '-hint'" class="mt-1 text-sm text-muted">{{ hint }}</p>
  </div>
</template>
