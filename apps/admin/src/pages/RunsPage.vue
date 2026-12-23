<script setup lang="ts">
import { AppBadge, StatePanel } from '@uniscore/ui';
import { useAdmin } from '../api.ts';
import type { Catalog } from '../api.ts';
import { formatTime } from '../labels.ts';

const { data, loadError, reload } = useAdmin<Catalog>('catalog');
const STATUS = {
  running: { label: 'Đang chạy', tone: 'info' },
  succeeded: { label: 'Thành công', tone: 'ok' },
  failed: { label: 'Có lỗi', tone: 'danger' },
} as const;
const statusOf = (status: string) => STATUS[status as keyof typeof STATUS];
</script>

<template>
  <h1 class="text-2xl font-bold">Lần chạy crawler</h1>
  <StatePanel v-if="loadError" state="error" class="mt-6" :retry="reload">{{ loadError }}</StatePanel>
  <StatePanel v-else-if="!data" state="loading" class="mt-6" />
  <StatePanel v-else-if="data.runs.length === 0" state="empty" title="Crawler chưa chạy lần nào" class="mt-6" />
  <ul v-else class="card mt-6 divide-y divide-line">
    <li v-for="item in data.runs" :key="item.id" class="px-5 py-4">
      <div class="flex flex-wrap items-center justify-between gap-3">
        <p><span class="font-semibold">{{ item.university }}</span> · {{ item.source }}<span class="block text-sm text-muted">{{ formatTime(item.started_at) }} · {{ item.documents }} tài liệu, {{ item.rows }} dòng, {{ item.errors }} lỗi</span></p>
        <AppBadge :tone="statusOf(item.status).tone">{{ statusOf(item.status).label }}</AppBadge>
      </div>
      <details v-if="item.message" class="mt-2"><summary class="text-sm text-primary">Xem lỗi</summary><pre class="mt-2 text-sm break-words whitespace-pre-wrap">{{ item.message }}</pre></details>
    </li>
  </ul>
</template>
