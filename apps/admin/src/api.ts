import { requestJson } from '@uniscore/shared';
import type { ScoreLine } from '@uniscore/shared';
import { ref, shallowRef } from 'vue';

export type DocumentRow = {
  id: string; url: string; title: string; status: string; error: string | null; is_correction: number; is_official: number;
  skipped_rows: number; collected_at: string; university: string; waiting: number; needs_review: number; candidates: number; verified: number;
};
export type StagingRecord = {
  id: string; row_index: number; raw: Record<string, unknown>; overrides: Record<string, unknown>; status: string;
  issues: string[]; warnings: string[]; suggestions: string[]; program_id: string | null; current_lines: ScoreLine[];
};
export type Version = {
  id: string; version_no: number; status: string; change_reason: string; program: string; year: number; score_type: string;
  method: string; round: string; campus: string | null; lines: ScoreLine[]; published_lines: ScoreLine[];
};
export type ProgramOption = { id: string; name: string; type: string };
export type DocumentDetail = { document: DocumentRow; records: StagingRecord[]; versions: Version[]; programs: ProgramOption[] };
export type Option = { id: string; name: string };
export type Catalog = {
  universities: (Option & { slug: string; province: string | null })[];
  sources: (Option & { university: string; is_official: number; base_url: string; default_round_id: string | null; default_program_type: string | null })[];
  runs: { id: string; university: string; source: string; status: string; documents: number; rows: number; errors: number; message: string | null; started_at: string }[];
  methods: Option[];
  rounds: Option[];
};

const ERRORS: Record<string, string> = {
  processing_incomplete: 'Còn bản ghi chưa xử lý xong. Hãy bấm "Xử lý bản ghi đang chờ" trước.',
  missing_official_evidence: 'Có phiên bản thiếu nguồn chính thức nên không xác minh được.',
  invalid_transition: 'Trạng thái đã thay đổi, có thể do người khác vừa thao tác. Dữ liệu đã được tải lại.',
  invalid_reason: 'Cần nhập lý do.',
  invalid_slug: 'Đường dẫn chỉ gồm chữ thường không dấu, số và dấu gạch ngang.',
  already_exists: 'Dữ liệu này đã tồn tại.',
  already_promoted: 'Bản ghi này đã được xử lý.',
  fix_fields_first: 'Bản ghi còn thiếu thông tin. Hãy sửa trường dữ liệu trước.',
  not_an_admin: 'Tài khoản này không có quyền quản trị.',
  unauthorized: 'Phiên đăng nhập đã hết. Hãy tải lại trang để đăng nhập.',
};
export const errorCode = (error: unknown) => (error instanceof Error ? error.message : 'unknown');
export const explain = (error: unknown) => ERRORS[errorCode(error)] ?? 'Không thực hiện được (' + errorCode(error) + '). Hãy thử lại.';

export const post = <T>(path: string, body: unknown = {}) =>
  requestJson<T>('/admin/' + path, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });

/** Xử lý theo từng phần nhỏ vì mỗi lần gọi Worker bị giới hạn số truy vấn. */
export async function processAll(documentId: string, onProgress?: (remaining: number) => void) {
  for (;;) {
    const { remaining } = await post<{ remaining: number }>('documents/' + documentId + '/process');
    onProgress?.(remaining);
    if (remaining === 0) return;
  }
}

export function useAdmin<T>(path: string) {
  const data = shallowRef<T | null>(null);
  const loadError = ref('');

  async function reload() {
    try {
      data.value = await requestJson<T>('/admin/' + path);
      loadError.value = '';
    } catch (error) {
      loadError.value = explain(error);
    }
  }
  void reload();
  return { data, loadError, reload };
}

export type Notice = { tone: 'ok' | 'danger'; text: string };

/** Chạy một thao tác ghi: khóa nút, báo kết quả, luôn tải lại dữ liệu. */
export function useAction(reload: () => Promise<void>) {
  const busy = ref(false);
  const notice = ref<Notice | null>(null);

  async function run(task: () => Promise<string>): Promise<boolean> {
    busy.value = true;
    notice.value = null;
    let succeeded = false;
    try {
      notice.value = { tone: 'ok', text: await task() };
      succeeded = true;
    } catch (error) {
      notice.value = { tone: 'danger', text: explain(error) };
    }
    await reload();
    busy.value = false;
    return succeeded;
  }
  return { busy, notice, run };
}
