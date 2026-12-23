import { ApiError, requestJson } from '@uniscore/shared';
import type { ScoreLine } from '@uniscore/shared';
import { ref, shallowRef, watch } from 'vue';

const BASE: string = import.meta.env.VITE_API_URL ?? 'http://localhost:8787';

export type ResultContext = { year: number; method: string; round: string; campus: string | null; lines: ScoreLine[] };
export type SearchResult = ResultContext & {
  program_id: string; program: string; type: string; university: string; university_slug: string;
};
export type SearchResponse = { results: SearchResult[]; page: number; has_more: boolean };
export type Meta = { methods: { id: string; name: string }[]; years: number[] };
export type University = { slug: string; name: string; province: string | null; website?: string | null };
export type UniversityDetail = { university: University; programs: { id: string; name: string; type: string }[] };
export type ProgramResult = ResultContext & {
  program_name: string; under_review: boolean; version_no: number; change_reason: string;
  evidence: { title: string; url: string; collected_at: string }[];
};
export type ProgramDetail = {
  program: { id: string; name: string; type: string; university: string; university_slug: string };
  names: { name: string; from_year: number }[];
  relations: { kind: string; is_subject: boolean; program_id: string; name: string }[];
  results: ProgramResult[];
};

/** Tải dữ liệu theo đường dẫn. Khi đường dẫn đổi, giữ kết quả cũ cho đến khi có kết quả mới để trang không bị giật. */
export function useApi<T>(path: () => string) {
  const data = shallowRef<T | null>(null);
  const error = ref<'not_found' | 'failed' | null>(null);
  const loading = ref(true);
  const attempt = ref(0);

  watch([path, attempt], async ([current], _, onCleanup) => {
    const controller = new AbortController();
    onCleanup(() => controller.abort());
    loading.value = true;
    try {
      const result = await requestJson<T>(BASE + current, { signal: controller.signal });
      if (controller.signal.aborted) return;
      data.value = result;
      error.value = null;
    } catch (cause) {
      if (controller.signal.aborted) return;
      data.value = null;
      error.value = cause instanceof ApiError && cause.message === 'not_found' ? 'not_found' : 'failed';
    }
    loading.value = false;
  }, { immediate: true });

  return { data, error, loading, retry: () => { attempt.value += 1; } };
}
