<script setup lang="ts">
import { RouterLink } from 'vue-router';
import PageHeading from '../components/PageHeading.vue';
</script>

<template>
  <PageHeading title="Không tìm thấy trang" />
  <p class="mt-2 text-muted">Liên kết có thể đã cũ, hoặc dữ liệu này chưa được công bố.</p>
  <RouterLink to="/" class="link mt-6 inline-block">Về trang tra cứu</RouterLink>
</template>
