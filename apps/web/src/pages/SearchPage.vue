<script setup lang="ts">
import { AppButton, AppField, StatePanel } from '@uniscore/ui';
import { computed, ref, watch } from 'vue';
import { RouterLink, useRoute, useRouter } from 'vue-router';
import { useApi } from '../api.ts';
import type { Meta, SearchResponse } from '../api.ts';
import ResultCard from '../components/ResultCard.vue';

const FILTERS = ['q', 'year', 'method'] as const;
type Filters = Record<(typeof FILTERS)[number], string>;

const route = useRoute();
const router = useRouter();

// URL là nguồn duy nhất của bộ lọc, nên kết quả chia sẻ được và nút quay lại hoạt động đúng.
const active = computed(() => Object.fromEntries(FILTERS.map((key) => [key, String(route.query[key] ?? '')])) as Filters);
const page = computed(() => Number(route.query.page) || 1);
const filtering = computed(() => FILTERS.some((key) => active.value[key]));
const text = ref('');
watch(() => active.value.q, (value) => { text.value = value; }, { immediate: true });
document.title = 'UniScore – Tra cứu điểm chuẩn đại học';

const toQuery = (filters: Filters, pageNumber = 1) => ({
  ...Object.fromEntries(Object.entries(filters).filter(([, value]) => value)),
  ...(pageNumber > 1 ? { page: String(pageNumber) } : {}),
});
const apply = (change: Partial<Filters>) => router.push({ query: toQuery({ ...active.value, q: text.value.trim(), ...change }) });

const { data: meta } = useApi<Meta>(() => '/v1/meta');
const { data, error, loading, retry } = useApi<SearchResponse>(() => '/v1/search?' + new URLSearchParams(toQuery(active.value, page.value)));
</script>

<template>
  <h1 class="text-3xl font-bold tracking-tight sm:text-4xl">Tra cứu điểm chuẩn đại học</h1>
  <p class="mt-2 text-muted">Dữ liệu từ năm 2020, đã đối chiếu với nguồn chính thức của trường.</p>

  <form role="search" class="card mt-6 grid gap-4 p-4 sm:grid-cols-[1fr_9rem_15rem_auto] sm:items-end sm:p-5" @submit.prevent="apply({})">
    <AppField v-slot="{ id }" label="Trường, ngành hoặc mã ngành">
      <input :id="id" v-model="text" type="search" maxlength="100" enterkeyhint="search" placeholder="Ví dụ: công nghệ thông tin" class="field" />
    </AppField>
    <AppField v-slot="{ id }" label="Năm">
      <select :id="id" :value="active.year" class="field" @change="apply({ year: ($event.target as HTMLSelectElement).value })">
        <option value="">Tất cả</option>
        <option v-for="year in meta?.years" :key="year" :value="String(year)">{{ year }}</option>
      </select>
    </AppField>
    <AppField v-slot="{ id }" label="Phương thức">
      <select :id="id" :value="active.method" class="field" @change="apply({ method: ($event.target as HTMLSelectElement).value })">
        <option value="">Tất cả</option>
        <option v-for="method in meta?.methods" :key="method.id" :value="method.id">{{ method.name }}</option>
      </select>
    </AppField>
    <AppButton kind="primary" type="submit">Tìm kiếm</AppButton>
  </form>

  <section aria-labelledby="results-title" class="mt-8">
    <div class="mb-4 flex min-h-11 items-center justify-between gap-4">
      <h2 id="results-title" class="text-xl font-semibold">{{ filtering ? 'Kết quả' : 'Điểm chuẩn mới nhất' }}</h2>
      <RouterLink v-if="filtering" to="/" class="link">Xóa bộ lọc</RouterLink>
    </div>

    <StatePanel v-if="error" state="error" :retry="retry">Hãy kiểm tra kết nối mạng rồi thử lại.</StatePanel>
    <StatePanel v-else-if="!data" state="loading" />
    <StatePanel v-else-if="data.results.length === 0" state="empty" :title="filtering ? 'Không tìm thấy điểm chuẩn phù hợp' : 'Chưa có điểm chuẩn nào được công bố'">
      <template v-if="filtering">Thử từ khóa ngắn hơn hoặc bỏ bớt bộ lọc. Dữ liệu chưa xác minh không hiển thị ở đây.</template>
    </StatePanel>
    <div v-else :aria-busy="loading" class="space-y-3 transition-opacity" :class="loading && 'opacity-60'">
      <ResultCard v-for="result in data.results" :key="[result.program_id, result.year, result.method, result.round, result.campus].join()" :result="result" />
      <nav v-if="data.page > 1 || data.has_more" aria-label="Phân trang" class="flex items-center justify-between pt-3">
        <RouterLink v-if="data.page > 1" :to="{ query: toQuery(active, data.page - 1) }" class="link">← Trang trước</RouterLink>
        <span v-else />
        <span class="text-muted">Trang {{ data.page }}</span>
        <RouterLink v-if="data.has_more" :to="{ query: toQuery(active, data.page + 1) }" class="link">Trang sau →</RouterLink>
        <span v-else />
      </nav>
    </div>
  </section>
</template>
