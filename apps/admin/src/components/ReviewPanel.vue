<script setup lang="ts">
import { PROGRAM_TYPE_LABELS } from '@uniscore/shared';
import { AppButton, AppDialog, AppField, ScoreList } from '@uniscore/ui';
import { computed, ref, useId } from 'vue';
import { errorCode, explain, post } from '../api.ts';
import type { Catalog, Option, ProgramOption, StagingRecord } from '../api.ts';
import { FIELDS, FIELD_OF_ISSUE, RELATIONS, SCORE_TYPES, issueOf } from '../labels.ts';

const props = defineProps<{ record: StagingRecord; programs: ProgramOption[]; catalog: Catalog | null; sourceUrl?: string }>();
const emit = defineEmits<{ close: []; saved: [message: string] }>();

type Action = 'match' | 'create_program' | 'accept_change' | 'edit' | 'retry' | 'unresolved' | 'reject';
const LABELS: Record<Action, string> = {
  match: 'Là chương trình đã có',
  create_program: 'Là chương trình mới',
  accept_change: 'Chấp nhận điểm mới từ nguồn này',
  edit: 'Sửa trường dữ liệu bị đọc sai hoặc thiếu',
  retry: 'Thử xử lý lại',
  unresolved: 'Để chưa xác định',
  reject: 'Loại dòng này',
};

const issue = props.record.issues[0] ?? '';
const matching = ['new_program', 'code_differs', 'name_differs', 'multiple_candidates'].includes(issue);
const actions: Action[] = [
  ...(matching ? (['match', 'create_program'] as const) : []),
  ...(issue === 'conflict' ? (['accept_change'] as const) : []),
  'edit',
  ...(['open_version_verified', 'unknown_campus'].includes(issue) ? (['retry'] as const) : []),
  'unresolved',
  'reject',
];

// Không chọn sẵn cho các quyết định cần cân nhắc; chỉ chọn sẵn khi lỗi chỉ có một cách sửa rõ ràng.
const action = ref<Action | null>(FIELD_OF_ISSUE[issue] ? 'edit' : null);
const programId = ref(props.record.suggestions[0] ?? '');
const relatedId = ref('');
const relation = ref('maybe_related');
const field = ref(FIELD_OF_ISSUE[issue] ?? 'score');
const value = ref('');
const reason = ref('');
const overrideReason = ref('');
const needsOverride = ref(false);
const saving = ref(false);
const error = ref('');
const formId = useId();

const merged = computed(() => ({ ...props.record.raw, ...props.record.overrides }));
const suggested = computed(() => props.programs.filter((p) => props.record.suggestions.includes(p.id)));
const others = computed(() => props.programs.filter((p) => !props.record.suggestions.includes(p.id)));
const reasonRequired = computed(() => action.value !== null && !['match', 'create_program', 'retry'].includes(action.value));
const reasonHint = computed(() => (action.value === 'match' && issue !== 'code_differs' ? 'Bắt buộc khi tên khác: ghi rõ căn cứ, ví dụ tên thông báo đổi tên.' : 'Được lưu trong nhật ký kiểm toán.'));

/** Danh sách giá trị của các trường dùng mã nội bộ; null nếu là trường nhập tự do. */
function optionsOf(key: string): Option[] | null {
  switch (key) {
    case 'method': return props.catalog?.methods ?? [];
    case 'round': return props.catalog?.rounds ?? [];
    case 'score_type': return SCORE_TYPES;
    case 'program_type': return Object.entries(PROGRAM_TYPE_LABELS).map(([id, name]) => ({ id, name }));
    default: return null;
  }
}
const choices = computed(() => optionsOf(field.value));
function display(key: string, content: unknown): string {
  if (content === null || content === undefined || content === '') return 'Trống';
  if (typeof content === 'boolean') return content ? 'Có' : 'Không';
  return optionsOf(key)?.find((option) => option.id === content)?.name ?? String(content);
}
const programLabel = (program: ProgramOption) => program.name + ' (' + PROGRAM_TYPE_LABELS[program.type] + ')';

async function save() {
  if (!action.value) {
    error.value = 'Hãy chọn một cách xử lý.';
    return;
  }
  const body: Record<string, unknown> = { action: action.value, reason: reason.value.trim() };
  if (action.value === 'match') Object.assign(body, { program_id: programId.value, override_reason: overrideReason.value.trim() });
  if (action.value === 'create_program' && relatedId.value) Object.assign(body, { related_program_id: relatedId.value, relation: relation.value });
  if (action.value === 'edit') body.overrides = { [field.value]: value.value.trim() };

  saving.value = true;
  error.value = '';
  try {
    const result = await post<{ status: string; issues: string }>('records/' + props.record.id + '/resolve', body);
    const next = result.status === 'needs_review' ? (JSON.parse(result.issues) as string[])[0] : null;
    emit('saved', next ? 'Đã lưu. Dòng này còn cần xem: ' + issueOf(next).title.toLowerCase() + '.' : 'Đã lưu quyết định cho dòng ' + (props.record.row_index + 1) + '.');
  } catch (cause) {
    if (errorCode(cause) === 'announced_separately_same_year') needsOverride.value = true;
    else error.value = explain(cause);
  }
  saving.value = false;
}
</script>

<template>
  <AppDialog :title="issueOf(issue).title" side @close="emit('close')">
    <p class="rounded-lg bg-warn-soft px-4 py-3 text-warn">{{ issueOf(issue).help }}</p>

    <h3 class="mt-6 flex items-center justify-between font-semibold">
      Dữ liệu ở dòng {{ record.row_index + 1 }}
      <a v-if="sourceUrl" :href="sourceUrl" target="_blank" rel="noopener noreferrer" class="link text-sm font-normal">Mở nguồn gốc ↗</a>
    </h3>
    <dl class="mt-2 divide-y divide-line border-y border-line">
      <div v-for="(content, key) in merged" :key="key" class="grid grid-cols-[9rem_1fr] gap-3 py-2">
        <dt class="text-muted">{{ FIELDS[key] ?? key }}</dt>
        <dd class="font-medium break-words">{{ display(key, content) }}<span v-if="key in record.overrides" class="font-normal text-muted"> (đã sửa)</span></dd>
      </div>
    </dl>
    <template v-if="record.current_lines.length">
      <h3 class="mt-6 font-semibold">Điểm đang có trong hệ thống</h3>
      <ScoreList :lines="record.current_lines" class="mt-2" />
    </template>

    <form :id="formId" class="mt-6 space-y-5" @submit.prevent="save">
      <fieldset>
        <legend class="font-semibold">Cách xử lý</legend>
        <label
          v-for="option in actions" :key="option" class="mt-2 flex min-h-11 cursor-pointer items-center gap-3 rounded-lg border px-4 py-2"
          :class="action === option ? 'border-primary bg-primary-soft' : 'border-line hover:border-control'"
        >
          <input v-model="action" type="radio" name="action" :value="option" class="size-4 accent-primary" />{{ LABELS[option] }}
        </label>
      </fieldset>

      <AppField v-if="action === 'match'" v-slot="{ id }" label="Chương trình">
        <select :id="id" v-model="programId" required class="field">
          <option value="" disabled>Chọn chương trình</option>
          <optgroup v-if="suggested.length" label="Gợi ý"><option v-for="p in suggested" :key="p.id" :value="p.id">{{ programLabel(p) }}</option></optgroup>
          <optgroup label="Tất cả chương trình của trường"><option v-for="p in others" :key="p.id" :value="p.id">{{ programLabel(p) }}</option></optgroup>
        </select>
      </AppField>
      <div v-if="needsOverride && action === 'match'" class="space-y-3 rounded-lg border border-danger p-4">
        <p role="alert" class="text-danger">Trường công bố mục này tách biệt với chương trình đã chọn trong cùng năm, nên thường là hai chương trình khác nhau.</p>
        <AppField v-slot="{ id }" label="Lý do vẫn ghép"><textarea :id="id" v-model="overrideReason" required rows="2" maxlength="500" class="field" /></AppField>
      </div>

      <template v-if="action === 'create_program' && programs.length">
        <AppField v-slot="{ id, describedBy }" label="Liên quan đến chương trình cũ (không bắt buộc)" hint="Hai chương trình vẫn tách riêng và không nối xu hướng điểm.">
          <select :id="id" v-model="relatedId" :aria-describedby="describedBy" class="field">
            <option value="">Không có</option>
            <option v-for="p in [...suggested, ...others]" :key="p.id" :value="p.id">{{ programLabel(p) }}</option>
          </select>
        </AppField>
        <AppField v-if="relatedId" v-slot="{ id }" label="Quan hệ">
          <select :id="id" v-model="relation" class="field"><option v-for="r in RELATIONS" :key="r.id" :value="r.id">{{ r.name }}</option></select>
        </AppField>
      </template>

      <div v-if="action === 'edit'" class="grid gap-4 sm:grid-cols-2">
        <AppField v-slot="{ id }" label="Trường dữ liệu">
          <select :id="id" v-model="field" class="field" @change="value = ''">
            <template v-for="(label, key) in FIELDS" :key="key"><option v-if="key !== 'is_converted'" :value="key">{{ label }}</option></template>
          </select>
        </AppField>
        <AppField v-slot="{ id }" label="Giá trị đúng">
          <select v-if="choices" :id="id" v-model="value" required class="field">
            <option value="" disabled>Chọn</option>
            <option v-for="choice in choices" :key="choice.id" :value="choice.id">{{ choice.name }}</option>
          </select>
          <input v-else :id="id" v-model="value" required maxlength="300" class="field" />
        </AppField>
      </div>

      <AppField v-if="action && action !== 'retry'" v-slot="{ id, describedBy }" :label="reasonRequired ? 'Lý do' : 'Ghi chú hoặc căn cứ'" :hint="reasonHint">
        <textarea :id="id" v-model="reason" :aria-describedby="describedBy" :required="reasonRequired" rows="3" maxlength="500" class="field" />
      </AppField>
      <p v-if="error" role="alert" class="text-danger">{{ error }}</p>
    </form>

    <template #footer>
      <AppButton @click="emit('close')">Hủy</AppButton>
      <AppButton type="submit" :form="formId" kind="primary" :busy="saving">Lưu quyết định</AppButton>
    </template>
  </AppDialog>
</template>
