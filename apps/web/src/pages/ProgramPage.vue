<script setup lang="ts">
import { CHANGE_REASON_LABELS, PROGRAM_TYPE_LABELS, safeUrl } from '@uniscore/shared';
import { AppBadge, ScoreList, StatePanel } from '@uniscore/ui';
import { RouterLink } from 'vue-router';
import { useApi } from '../api.ts';
import type { ProgramDetail } from '../api.ts';
import PageHeading from '../components/PageHeading.vue';
import TrendSection from '../components/TrendSection.vue';
import NotFoundPage from './NotFoundPage.vue';

const props = defineProps<{ id: string }>();
const { data, error, retry } = useApi<ProgramDetail>(() => '/v1/programs/' + encodeURIComponent(props.id));

/** [nhãn khi trang này là chương trình mới, nhãn khi là chương trình cũ] */
const RELATIONS: Record<string, [string, string]> = {
  split_from: ['Tách từ', 'Đã tách thành'],
  merged_from: ['Gộp từ', 'Đã gộp thành'],
  absorbed_into: ['Đã nhập vào', 'Đã nhận nhập'],
  replaces: ['Thay thế', 'Được thay thế bởi'],
};
const formatDate = (value: string) => new Date(value).toLocaleDateString('vi-VN');
</script>

<template>
  <NotFoundPage v-if="error === 'not_found'" />
  <StatePanel v-else-if="error" state="error" :retry="retry" />
  <StatePanel v-else-if="!data" state="loading" />
  <template v-else>
    <PageHeading
      :title="data.program.name"
      :parents="[{ label: 'Các trường', to: '/truong' }, { label: data.program.university, to: '/truong/' + data.program.university_slug }]"
    />
    <p class="mt-3"><AppBadge tone="info">Hệ {{ PROGRAM_TYPE_LABELS[data.program.type].toLowerCase() }}</AppBadge></p>
    <p v-if="data.names.length > 1" class="mt-3 text-sm text-muted">
      Tên qua các năm: {{ data.names.map((n) => n.name + ' (từ ' + n.from_year + ')').join(', ') }}
    </p>
    <p v-for="relation in data.relations" :key="relation.kind + relation.program_id" class="mt-2">
      {{ RELATIONS[relation.kind]?.[relation.is_subject ? 0 : 1] }}
      <RouterLink :to="{ name: 'program', params: { id: relation.program_id } }" class="link">{{ relation.name }}</RouterLink>
    </p>

    <TrendSection :results="data.results" />

    <h2 class="mt-10 text-xl font-semibold">Chi tiết và nguồn</h2>
    <div class="mt-4 space-y-3">
      <article
        v-for="result in data.results" :key="[result.year, result.method, result.round, result.campus].join()"
        class="card grid gap-4 p-5 sm:grid-cols-[1fr_18rem] sm:gap-8"
      >
        <div>
          <h3 class="text-lg font-semibold">{{ result.year }}</h3>
          <p>{{ result.method }}</p>
          <p class="text-sm text-muted">{{ [result.round, result.campus].filter(Boolean).join(' · ') }}</p>
          <p v-if="result.program_name !== data.program.name" class="text-sm text-muted">Tên khi đó: {{ result.program_name }}</p>
          <p v-if="!result.under_review && result.version_no > 1" class="mt-3">
            <AppBadge tone="warn">Đã cập nhật: {{ CHANGE_REASON_LABELS[result.change_reason] }}</AppBadge>
          </p>
          <ul v-if="result.evidence.length" class="mt-3 space-y-1 text-sm">
            <li v-for="source in result.evidence" :key="source.url + source.collected_at">
              Nguồn: <a :href="safeUrl(source.url)" rel="noopener noreferrer" class="link">{{ source.title }}</a>
              <span class="text-muted"> · thu thập {{ formatDate(source.collected_at) }}</span>
            </li>
          </ul>
        </div>
        <p v-if="result.under_review" class="text-warn">
          <strong class="block">Đang rà soát</strong>Điểm đã công bố trước đó được gỡ xuống để kiểm tra lại.
        </p>
        <ScoreList v-else :lines="result.lines" large />
      </article>
    </div>
  </template>
</template>
