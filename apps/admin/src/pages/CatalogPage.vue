<script setup lang="ts">
import { PROGRAM_TYPE_LABELS, safeUrl } from '@uniscore/shared';
import { AppBadge, AppButton, AppDialog, AppField, StatePanel } from '@uniscore/ui';
import { ref } from 'vue';
import { explain, post, useAdmin } from '../api.ts';
import type { Catalog, Notice } from '../api.ts';
import NoticeBar from '../components/NoticeBar.vue';

const { data, loadError, reload } = useAdmin<Catalog>('catalog');
const adding = ref<'universities' | 'sources' | null>(null);
const saving = ref(false);
const formError = ref('');
const notice = ref<Notice | null>(null);

function open(kind: 'universities' | 'sources') {
  formError.value = '';
  adding.value = kind;
}
// Lỗi hiện trong hộp thoại và giữ nguyên nội dung đã nhập.
async function save(event: Event) {
  const form = new FormData(event.target as HTMLFormElement);
  const body: Record<string, unknown> = Object.fromEntries(form);
  if (adding.value === 'sources') body.is_official = form.has('is_official');
  saving.value = true;
  formError.value = '';
  try {
    await post(adding.value!, body);
    notice.value = { tone: 'ok', text: adding.value === 'sources' ? 'Đã thêm nguồn. Chép ID để cấu hình crawler.' : 'Đã thêm trường. Bước tiếp theo là thêm nguồn.' };
    adding.value = null;
    await reload();
  } catch (error) {
    formError.value = explain(error);
  }
  saving.value = false;
}
async function copy(id: string) {
  try {
    await navigator.clipboard.writeText(id);
    notice.value = { tone: 'ok', text: 'Đã chép ID nguồn.' };
  } catch {
    notice.value = { tone: 'danger', text: 'Trình duyệt không cho chép tự động. ID nguồn: ' + id };
  }
}
</script>

<template>
  <h1 class="text-2xl font-bold">Trường và nguồn</h1>
  <NoticeBar :notice="notice" />
  <StatePanel v-if="loadError" state="error" class="mt-6" :retry="reload">{{ loadError }}</StatePanel>
  <StatePanel v-else-if="!data" state="loading" class="mt-6" />
  <template v-else>
    <section aria-labelledby="sources-title" class="mt-6">
      <div class="flex items-center justify-between gap-4">
        <h2 id="sources-title" class="text-xl font-semibold">Nguồn</h2>
        <AppButton :disabled="!data.universities.length" @click="open('sources')">Thêm nguồn</AppButton>
      </div>
      <ul v-if="data.sources.length" class="card mt-4 divide-y divide-line">
        <li v-for="source in data.sources" :key="source.id" class="flex flex-wrap items-center justify-between gap-3 px-5 py-4">
          <div class="min-w-0">
            <p class="font-semibold">{{ source.name }} <AppBadge :tone="source.is_official ? 'ok' : 'neutral'" class="ml-1">{{ source.is_official ? 'Chính thức' : 'Thứ cấp' }}</AppBadge></p>
            <p class="text-sm text-muted">{{ source.university }} · <a :href="safeUrl(source.base_url)" target="_blank" rel="noopener noreferrer" class="link break-all">{{ source.base_url }}</a></p>
          </div>
          <AppButton kind="quiet" @click="copy(source.id)">Chép ID</AppButton>
        </li>
      </ul>
      <StatePanel v-else state="empty" title="Chưa có nguồn nào" class="mt-4">{{ data.universities.length ? 'Thêm trang tuyển sinh của trường để crawler thu thập.' : 'Thêm trường trước, rồi thêm nguồn cho trường đó.' }}</StatePanel>
    </section>

    <section aria-labelledby="universities-title" class="mt-10">
      <div class="flex items-center justify-between gap-4">
        <h2 id="universities-title" class="text-xl font-semibold">Trường</h2>
        <AppButton @click="open('universities')">Thêm trường</AppButton>
      </div>
      <ul v-if="data.universities.length" class="card mt-4 divide-y divide-line">
        <li v-for="university in data.universities" :key="university.id" class="px-5 py-4"><span class="font-semibold">{{ university.name }}</span><span class="block text-sm text-muted">{{ [university.province, university.slug].filter(Boolean).join(' · ') }}</span></li>
      </ul>
      <StatePanel v-else state="empty" title="Chưa có trường nào" class="mt-4" />
    </section>

    <AppDialog v-if="adding" :title="adding === 'sources' ? 'Thêm nguồn' : 'Thêm trường'" @close="adding = null">
      <form id="catalog-form" class="space-y-4" @submit.prevent="save">
        <template v-if="adding === 'universities'">
          <AppField v-slot="{ id }" label="Tên trường"><input :id="id" name="name" required maxlength="300" class="field" /></AppField>
          <AppField v-slot="{ id, describedBy }" label="Đường dẫn" hint="Chữ thường không dấu, ví dụ dai-hoc-bach-khoa-ha-noi. Không đổi được sau khi tạo.">
            <input :id="id" name="slug" :aria-describedby="describedBy" required maxlength="100" pattern="[a-z0-9]+(-[a-z0-9]+)*" class="field" />
          </AppField>
          <AppField v-slot="{ id, describedBy }" label="Tên khác, viết tắt, mã trường" hint="Giúp người dùng tìm thấy trường."><input :id="id" name="aliases" :aria-describedby="describedBy" maxlength="300" class="field" /></AppField>
          <AppField v-slot="{ id }" label="Tỉnh, thành phố"><input :id="id" name="province" maxlength="100" class="field" /></AppField>
          <AppField v-slot="{ id }" label="Trang web"><input :id="id" name="website" type="url" placeholder="https://" class="field" /></AppField>
        </template>
        <template v-else>
          <AppField v-slot="{ id }" label="Trường"><select :id="id" name="university_id" required class="field"><option v-for="u in data.universities" :key="u.id" :value="u.id">{{ u.name }}</option></select></AppField>
          <AppField v-slot="{ id }" label="Tên nguồn"><input :id="id" name="name" required maxlength="300" placeholder="Ví dụ: Trang tuyển sinh" class="field" /></AppField>
          <AppField v-slot="{ id }" label="Địa chỉ"><input :id="id" name="base_url" type="url" required placeholder="https://" class="field" /></AppField>
          <AppField v-slot="{ id }" label="Khi tài liệu không ghi đợt xét tuyển">
            <select :id="id" name="default_round_id" class="field"><option value="">Chuyển quản trị viên xem xét</option><option value="main">Coi là đợt chính</option></select>
          </AppField>
          <AppField v-slot="{ id }" label="Khi tên ngành không ghi loại chương trình">
            <select :id="id" name="default_program_type" class="field">
              <option value="">Chuyển quản trị viên xem xét</option>
              <option v-for="(label, key) in PROGRAM_TYPE_LABELS" :key="key" :value="key">Coi là hệ {{ label.toLowerCase() }}</option>
            </select>
          </AppField>
          <label class="flex min-h-11 items-center gap-3"><input name="is_official" type="checkbox" class="size-5 accent-primary" />Nguồn chính thức của trường hoặc cơ quan nhà nước</label>
        </template>
        <p v-if="formError" role="alert" class="text-danger">{{ formError }}</p>
      </form>
      <template #footer>
        <AppButton @click="adding = null">Hủy</AppButton>
        <AppButton type="submit" form="catalog-form" kind="primary" :busy="saving">Lưu</AppButton>
      </template>
    </AppDialog>
  </template>
</template>
