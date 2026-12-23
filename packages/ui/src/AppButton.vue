<script setup lang="ts">
withDefaults(defineProps<{ kind?: 'primary' | 'secondary' | 'danger' | 'quiet'; type?: 'button' | 'submit'; busy?: boolean; disabled?: boolean }>(), {
  kind: 'secondary',
  type: 'button',
});

const STYLES = {
  primary: 'bg-primary text-on-primary hover:opacity-90',
  secondary: 'border border-control bg-surface text-ink hover:bg-page',
  danger: 'border border-danger text-danger hover:bg-danger-soft',
  quiet: 'text-primary hover:bg-primary-soft',
};
</script>

<template>
  <button
    :type="type"
    :disabled="disabled || busy"
    :aria-busy="busy || undefined"
    class="inline-flex min-h-11 items-center justify-center gap-2 rounded-lg px-4 py-2 font-medium transition-colors disabled:opacity-50"
    :class="STYLES[kind]"
  >
    <span v-if="busy" aria-hidden="true" class="size-4 animate-spin rounded-full border-2 border-current border-t-transparent" />
    <slot />
  </button>
</template>
