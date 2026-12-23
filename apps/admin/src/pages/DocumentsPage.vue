<script setup lang="ts">
import { foldText } from '@uniscore/shared';
import { AppBadge, AppField, StatePanel } from '@uniscore/ui';
import { computed, ref } from 'vue';
import { RouterLink } from 'vue-router';
import { useAdmin } from '../api.ts';
import type { DocumentRow } from '../api.ts';
import { formatTime } from '../labels.ts';

const { data, loadError, reload } = useAdmin<{ documents: DocumentRow[] }>('documents');
const filter = ref('');
const onlyPending = ref(true);

/** Việc kế tiếp của từng tài liệu, theo đúng thứ tự quy trình. */
function nextStep(doc: DocumentRow): { label: string; tone: 'warn' | 'info' | 'danger' | 'neutral' | 'ok' } {
  if (doc.status === 'extract_failed') return { label: 'Lỗi trích xuất', tone: 'danger' };
  if (doc.waiting > 0 || doc.status === 'collected') return { label: 'Đang xử lý', tone: 'neutral' };
  if (doc.needs_review > 0) return { label: doc.needs_review + ' dòng cần xem', tone: 'warn' };
  if (doc.candidates > 0) return { label: doc.candidates + ' chờ xác minh', tone: 'info' };
  if (doc.verified > 0) return { label: doc.verified + ' chờ xuất bản', tone: 'info' };
  return { label: 'Đã xong', tone: 'ok' };
}
const rows = computed(() => data.value?.documents.map((doc) => ({ doc, step: nextStep(doc) })) ?? []);
const pending = computed(() => rows.value.filter((row) => row.step.tone !== 'ok'));
const visible = computed(() =>
  (onlyPending.value ? pending.value : rows.value).filter(({ doc }) => foldText(doc.title + ' ' + doc.university).includes(foldText(filter.value.trim()))));
</script>

<template>
  <h1 class="text-2xl font-bold">Tài liệu</h1>
  <StatePanel v-if="loadError" state="error" class="mt-6" :retry="reload">{{ loadError }}</StatePanel>
  <StatePanel v-else-if="!data" state="loading" class="mt-6" />
  <StatePanel v-else-if="data.documents.length === 0" state="empty" title="Chưa có tài liệu nào" class="mt-6">
    Thêm trường và nguồn tại <RouterLink to="/truong-va-nguon" class="link">Trường và nguồn</RouterLink>, sau đó chạy crawler.
  </StatePanel>
  <template v-else>
    <div class="mt-6 flex flex-wrap items-end justify-between gap-4">
      <div role="group" aria-label="Lọc theo tình trạng" class="inline-flex rounded-lg border border-line bg-surface p-1">
        <button
          v-for="option in [true, false]" :key="String(option)" type="button" :aria-pressed="onlyPending === option" class="min-h-9 rounded-md px-4"
          :class="onlyPending === option ? 'bg-primary-soft font-medium text-primary' : 'text-muted'" @click="onlyPending = option"
        >{{ option ? 'Cần làm (' + pending.length + ')' : 'Tất cả (' + rows.length + ')' }}</button>
      </div>
      <AppField v-slot="{ id }" label="Tìm theo tiêu đề hoặc trường" class="w-full sm:w-72"><input :id="id" v-model="filter" type="search" class="field" /></AppField>
    </div>
    <ul v-if="visible.length" class="card mt-4 divide-y divide-line">
      <li v-for="{ doc, step } in visible" :key="doc.id">
        <RouterLink :to="{ name: 'document', params: { id: doc.id } }" class="flex flex-wrap items-center justify-between gap-3 px-5 py-4 hover:bg-page">
          <span class="min-w-0">
            <span class="font-semibold">{{ doc.title }}</span>
            <AppBadge v-if="doc.is_correction" class="ml-2">Đính chính</AppBadge>
            <AppBadge v-if="!doc.is_official" class="ml-2">Nguồn thứ cấp</AppBadge>
            <span class="block text-sm text-muted">{{ doc.university }} · {{ formatTime(doc.collected_at) }}</span>
          </span>
          <AppBadge :tone="step.tone">{{ step.label }}</AppBadge>
        </RouterLink>
      </li>
    </ul>
    <StatePanel v-else state="empty" :title="filter ? 'Không có tài liệu phù hợp' : 'Không còn việc cần làm'" class="mt-4" />
  </template>
</template>
