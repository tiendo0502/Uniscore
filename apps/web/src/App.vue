<script setup lang="ts">
import { RouterLink, RouterView } from 'vue-router';
</script>

<template>
  <a href="#content" class="sr-only focus:not-sr-only focus:absolute focus:z-10 focus:bg-surface focus:p-3">Đến nội dung chính</a>
  <header class="border-b border-line bg-surface">
    <nav aria-label="Chính" class="mx-auto flex max-w-5xl items-center gap-2 px-4 py-2">
      <RouterLink to="/" class="mr-auto flex min-h-11 items-center gap-2 text-lg font-bold">
        <img src="/favicon.svg" alt="" class="size-7" />UniScore
      </RouterLink>
      <RouterLink to="/" class="nav-link" exact-active-class="nav-link-active">Tra cứu</RouterLink>
      <RouterLink to="/truong" class="nav-link" active-class="nav-link-active">Các trường</RouterLink>
    </nav>
  </header>
  <main id="content" tabindex="-1" class="mx-auto min-h-[70dvh] max-w-5xl px-4 py-8 outline-none sm:py-12">
    <RouterView v-slot="{ Component, route }">
      <component :is="Component" :key="route.path" />
    </RouterView>
  </main>
  <footer class="border-t border-line">
    <p class="mx-auto max-w-5xl px-4 py-8 text-sm text-muted">
      UniScore là dự án phi lợi nhuận. Mỗi điểm chuẩn đều kèm liên kết tới nguồn chính thức; hãy mở nguồn để kiểm tra trước khi đăng ký xét tuyển.
    </p>
  </footer>
</template>

<style scoped>
@reference './style.css';

.nav-link {
  @apply flex min-h-11 items-center rounded-lg px-3 text-muted hover:text-ink;
}
.nav-link-active {
  @apply font-medium text-primary;
}
</style>
