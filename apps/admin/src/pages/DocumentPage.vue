<script setup lang="ts">
import { CHANGE_REASON_LABELS, safeUrl } from '@uniscore/shared';
import { AppBadge, AppButton, StatePanel } from '@uniscore/ui';
import { computed, ref } from 'vue';
import { RouterLink } from 'vue-router';
import { post, processAll, useAction, useAdmin } from '../api.ts';
import type { Catalog, DocumentDetail, StagingRecord, Version } from '../api.ts';
import ConfirmDialog from '../components/ConfirmDialog.vue';
import NoticeBar from '../components/NoticeBar.vue';
import ReviewPanel from '../components/ReviewPanel.vue';
import { RECORD_STATUS, VERSION_STATUS, formatTime, issueOf, lineTexts } from '../labels.ts';

const props = defineProps<{ id: string }>();
const path = 'documents/' + encodeURIComponent(props.id);
const { data, loadError, reload } = useAdmin<DocumentDetail>(path);
const { data: catalog } = useAdmin<Catalog>('catalog');
const { busy, notice, run } = useAction(reload);

const TABS = { review: 'Cần xem xét', versions: 'Phiên bản', rows: 'Tất cả dòng' } as const;
const tab = ref<keyof typeof TABS>('review');
const reviewing = ref<StagingRecord | null>(null);
const confirming = ref<'verify' | 'publish' | null>(null);
const closing = ref<Version | null>(null);
const remaining = ref<number | null>(null);

const review = computed(() => data.value?.records.filter((r) => r.status === 'needs_review') ?? []);
const waiting = computed(() => data.value?.records.filter((r) => r.status === 'extracted').length ?? 0);
const newPrograms = computed(() => review.value.filter((r) => r.issues[0] === 'new_program').length);
const warned = computed(() => data.value?.records.filter((r) => r.warnings.length).map((r) => r.row_index + 1) ?? []);
const countVersions = (status: string) => data.value?.versions.filter((v) => v.status === status).length ?? 0;
const candidates = computed(() => countVersions('candidate'));
const verified = computed(() => countVersions('verified'));
const replacing = computed(() => data.value?.versions.filter((v) => v.status === 'verified' && v.published_lines.length).length ?? 0);

const steps = computed(() => [
  { label: 'Xử lý', count: waiting.value },
  { label: 'Xem xét', count: review.value.length },
  { label: 'Xác minh', count: candidates.value },
  { label: 'Xuất bản', count: verified.value },
]);
const currentStep = computed(() => steps.value.findIndex((step) => step.count > 0));
const tabCounts = computed(() => ({ review: review.value.length, versions: data.value?.versions.length ?? 0, rows: data.value?.records.length ?? 0 }));
const resultLabel = (v: Version) => [v.year, v.method, v.round, v.campus, v.score_type === 'floor' && 'Điểm sàn'].filter(Boolean).join(' · ');

async function processWaiting() {
  await processAll(props.id, (left) => { remaining.value = left; });
  remaining.value = null;
}
const process = () => run(async () => { await processWaiting(); return 'Đã xử lý xong các dòng đang chờ.'; });
const createPrograms = () => run(async () => {
  const { created, skipped } = await post<{ created: number; skipped: number }>(path + '/create-programs');
  await processWaiting();
  return 'Đã tạo ' + created + ' chương trình.' + (skipped ? ' ' + skipped + ' tên cần xem riêng vì có nhiều mã hoặc giống chương trình đã có.' : '');
});
async function confirmStep() {
  const step = confirming.value;
  await run(async () => step === 'verify'
    ? 'Đã xác minh ' + (await post<{ verified: number }>(path + '/verify')).verified + ' phiên bản. Bước tiếp theo là xuất bản.'
    : 'Đã xuất bản ' + (await post<{ published: number }>(path + '/publish')).published + ' phiên bản.');
  confirming.value = null;
}
async function closeVersion(reason: string) {
  const version = closing.value!;
  const action = version.status === 'published' ? 'withdraw' : 'reject';
  await run(async () => { await post('versions/' + version.id + '/' + action, { reason }); return action === 'withdraw' ? 'Đã gỡ khỏi trang công khai.' : 'Đã từ chối phiên bản.'; });
  closing.value = null;
}
async function saved(message: string) {
  reviewing.value = null;
  await run(async () => message);
}
</script>

<template>
  <RouterLink to="/" class="text-sm text-muted hover:text-primary">← Tài liệu</RouterLink>
  <StatePanel v-if="loadError && !data" state="error" class="mt-4" :retry="reload">{{ loadError }}</StatePanel>
  <StatePanel v-else-if="!data" state="loading" class="mt-4" />
  <template v-else>
    <h1 class="mt-2 text-2xl font-bold">{{ data.document.title }}</h1>
    <p class="mt-1 flex flex-wrap items-center gap-x-4 gap-y-1 text-muted">
      {{ data.document.university }} · {{ formatTime(data.document.collected_at) }}
      <a :href="safeUrl(data.document.url)" target="_blank" rel="noopener noreferrer" class="link">Mở nguồn gốc ↗</a>
      <AppBadge v-if="data.document.is_correction">Đính chính</AppBadge>
      <AppBadge v-if="!data.document.is_official">Nguồn thứ cấp, không xuất bản được</AppBadge>
    </p>

    <p v-if="data.document.error" class="mt-4 rounded-lg bg-danger-soft px-4 py-3 text-danger">Không trích xuất được tài liệu: {{ data.document.error }}</p>
    <p v-if="data.document.skipped_rows" class="mt-4 rounded-lg bg-warn-soft px-4 py-3 text-warn">
      {{ data.document.skipped_rows }} dòng trong bảng bị bỏ qua vì thiếu tên ngành hoặc điểm. Hãy đối chiếu với nguồn gốc.
    </p>
    <p v-if="warned.length" class="mt-4 rounded-lg bg-warn-soft px-4 py-3 text-warn">Điểm lệch nhiều so với năm trước ở dòng {{ warned.join(', ') }}. Kiểm tra lại trước khi xác minh.</p>

    <section aria-label="Tiến trình" class="card mt-6 p-5">
      <ol class="grid grid-cols-2 gap-4 sm:grid-cols-4">
        <li v-for="(step, i) in steps" :key="step.label" :aria-current="i === currentStep ? 'step' : undefined" class="border-t-4 pt-3" :class="i === currentStep ? 'border-primary' : 'border-line'">
          <span class="block text-sm" :class="i === currentStep ? 'font-medium text-primary' : 'text-muted'">{{ i + 1 }}. {{ step.label }}</span>
          <span class="text-2xl font-semibold">{{ step.count }}</span>
        </li>
      </ol>
      <div class="mt-5 flex flex-wrap items-center gap-3">
        <AppButton v-if="waiting" :kind="currentStep === 0 ? 'primary' : 'secondary'" :busy="busy" @click="process">Xử lý {{ waiting }} dòng đang chờ</AppButton>
        <AppButton v-if="newPrograms" :kind="currentStep === 1 ? 'primary' : 'secondary'" :busy="busy" @click="createPrograms">Tạo hàng loạt chương trình mới ({{ newPrograms }} dòng)</AppButton>
        <AppButton v-if="candidates" :kind="currentStep === 2 ? 'primary' : 'secondary'" :disabled="busy || waiting > 0" @click="confirming = 'verify'">Xác minh {{ candidates }} phiên bản</AppButton>
        <AppButton v-if="verified" :kind="currentStep === 3 ? 'primary' : 'secondary'" :disabled="busy" @click="confirming = 'publish'">Xuất bản {{ verified }} phiên bản</AppButton>
        <p v-if="currentStep === -1" class="text-muted">Tài liệu này không còn việc cần làm.</p>
        <p v-if="remaining" role="status" class="text-muted">Còn {{ remaining }} dòng…</p>
      </div>
    </section>
    <NoticeBar :notice="notice" />

    <div role="group" aria-label="Nội dung" class="mt-8 flex gap-1 overflow-x-auto border-b border-line">
      <button
        v-for="(label, key) in TABS" :key="key" type="button" :aria-pressed="tab === key" class="-mb-px min-h-11 border-b-2 px-4 whitespace-nowrap"
        :class="tab === key ? 'border-primary font-medium text-primary' : 'border-transparent text-muted hover:text-ink'" @click="tab = key"
      >{{ label }} ({{ tabCounts[key] }})</button>
    </div>

    <template v-if="tab === 'review'">
      <ul v-if="review.length" class="card mt-4 divide-y divide-line">
        <li v-for="record in review" :key="record.id" class="flex flex-wrap items-center justify-between gap-3 px-5 py-4">
          <div class="min-w-0">
            <p class="font-medium">{{ record.raw.program_name ?? 'Không có tên' }} <span class="font-normal text-muted">{{ [record.raw.program_code, record.raw.combinations, record.raw.score].filter(Boolean).join(' · ') }}</span></p>
            <p class="text-sm text-warn">{{ record.issues.map((code) => issueOf(code).title).join('; ') }}</p>
          </div>
          <AppButton @click="reviewing = record">Xem xét</AppButton>
        </li>
      </ul>
      <StatePanel v-else state="empty" title="Không có dòng nào cần xem xét" class="mt-4" />
    </template>

    <template v-else-if="tab === 'versions'">
      <div v-if="data.versions.length" class="card mt-4 overflow-x-auto">
        <table class="w-full text-left">
          <thead class="border-b border-line text-sm text-muted">
            <tr><th v-for="title in ['Chương trình', 'Điểm trong phiên bản này', 'Đang công khai', 'Trạng thái']" :key="title" scope="col" class="px-5 py-3 font-medium">{{ title }}</th><th><span class="sr-only">Thao tác</span></th></tr>
          </thead>
          <tbody class="divide-y divide-line align-top">
            <tr v-for="version in data.versions" :key="version.id">
              <td class="px-5 py-4"><span class="font-medium">{{ version.program }}</span><span class="block text-sm text-muted">{{ resultLabel(version) }}</span></td>
              <td class="px-5 py-4 tabular-nums"><span v-for="text in lineTexts(version.lines)" :key="text" class="block">{{ text }}</span></td>
              <td class="px-5 py-4 text-muted tabular-nums">
                <span v-for="text in lineTexts(version.published_lines)" :key="text" class="block">{{ text }}</span>
                <template v-if="!version.published_lines.length">{{ version.status === 'published' ? 'Phiên bản này' : 'Chưa có' }}</template>
              </td>
              <td class="px-5 py-4">
                <AppBadge :tone="VERSION_STATUS[version.status].tone">{{ VERSION_STATUS[version.status].label }}</AppBadge>
                <span class="mt-1 block text-sm text-muted">Phiên bản {{ version.version_no }} · {{ CHANGE_REASON_LABELS[version.change_reason] }}</span>
              </td>
              <td class="px-5 py-4 text-right">
                <AppButton v-if="['candidate', 'verified', 'published'].includes(version.status)" kind="danger" :disabled="busy" @click="closing = version">{{ version.status === 'published' ? 'Gỡ' : 'Từ chối' }}</AppButton>
              </td>
            </tr>
          </tbody>
        </table>
      </div>
      <StatePanel v-else state="empty" title="Chưa có phiên bản nào từ tài liệu này" class="mt-4" />
    </template>

    <div v-else class="card mt-4 overflow-x-auto">
      <table class="w-full text-left">
        <thead class="border-b border-line text-sm text-muted">
          <tr><th v-for="title in ['Dòng', 'Tên ngành', 'Mã', 'Tổ hợp', 'Điểm', 'Trạng thái']" :key="title" scope="col" class="px-5 py-3 font-medium">{{ title }}</th></tr>
        </thead>
        <tbody class="divide-y divide-line">
          <tr v-for="record in data.records" :key="record.id">
            <td class="px-5 py-3 tabular-nums">{{ record.row_index + 1 }}</td>
            <td class="px-5 py-3">{{ record.raw.program_name }}</td>
            <td class="px-5 py-3">{{ record.raw.program_code }}</td>
            <td class="px-5 py-3">{{ record.raw.combinations }}</td>
            <td class="px-5 py-3 tabular-nums">{{ record.raw.score }}</td>
            <td class="px-5 py-3"><AppBadge :tone="RECORD_STATUS[record.status].tone">{{ RECORD_STATUS[record.status].label }}</AppBadge></td>
          </tr>
        </tbody>
      </table>
    </div>

    <ReviewPanel v-if="reviewing" :record="reviewing" :programs="data.programs" :catalog="catalog" :source-url="safeUrl(data.document.url)" @close="reviewing = null" @saved="saved" />
    <ConfirmDialog v-if="confirming === 'verify'" :title="'Xác minh ' + candidates + ' phiên bản?'" confirm-label="Xác minh" :busy="busy" @close="confirming = null" @confirm="confirmStep">
      Bạn xác nhận đã đối chiếu điểm với nguồn gốc. Sau bước này nội dung bị khóa; muốn sửa phải tạo phiên bản mới.
      <template v-if="review.length"> Còn {{ review.length }} dòng chưa xem xét sẽ không nằm trong lần xác minh này.</template>
    </ConfirmDialog>
    <ConfirmDialog v-if="confirming === 'publish'" :title="'Xuất bản ' + verified + ' phiên bản?'" confirm-label="Xuất bản" :busy="busy" @close="confirming = null" @confirm="confirmStep">
      Điểm sẽ hiển thị công khai trong vài phút.<template v-if="replacing"> {{ replacing }} kết quả đang công khai sẽ được thay bằng phiên bản mới; bản cũ vẫn được lưu.</template>
    </ConfirmDialog>
    <ConfirmDialog
      v-if="closing" :title="closing.status === 'published' ? 'Gỡ khỏi trang công khai?' : 'Từ chối phiên bản?'" :confirm-label="closing.status === 'published' ? 'Gỡ' : 'Từ chối'"
      danger needs-reason :busy="busy" @close="closing = null" @confirm="closeVersion"
    >
      <strong>{{ closing.program }}</strong>, {{ resultLabel(closing) }}.
      <template v-if="closing.status === 'published'"> Người dùng sẽ thấy "Đang rà soát" cho đến khi có phiên bản thay thế.</template>
    </ConfirmDialog>
  </template>
</template>
