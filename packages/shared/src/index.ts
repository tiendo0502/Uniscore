export type ScoreLine = {
  combination: string | null;
  group: string | null;
  scoreMilli: number;
  scaleMilli: number;
  isConverted: boolean;
  quota: number | null;
  secondary: string | null;
};

const number = new Intl.NumberFormat('vi-VN', { maximumFractionDigits: 3 });
export const formatMilli = (milli: number) => number.format(milli / 1000);

/** Gộp các tổ hợp có cùng điểm để hiển thị gọn; điểm khác thang luôn nằm riêng. */
export function groupLines(lines: ScoreLine[]): { combinations: string[]; line: ScoreLine }[] {
  const groups = new Map<string, { combinations: string[]; line: ScoreLine }>();
  for (const line of lines) {
    const { combination, ...rest } = line;
    const key = JSON.stringify(rest);
    const group = groups.get(key) ?? { combinations: [], line };
    if (combination) group.combinations.push(combination);
    groups.set(key, group);
  }
  return [...groups.values()];
}

export const PROGRAM_TYPE_LABELS: Record<string, string> = {
  standard: 'Chuẩn',
  high_quality: 'Chất lượng cao',
  advanced: 'Tiên tiến',
  international: 'Quốc tế',
  joint: 'Liên kết',
};

export const CHANGE_REASON_LABELS: Record<string, string> = {
  initial: 'Công bố lần đầu',
  lines_added: 'Bổ sung tổ hợp hoặc nhóm xét tuyển',
  source_correction: 'Trường điều chỉnh',
  uniscore_fix: 'UniScore sửa lỗi nhập liệu, trường không đổi điểm',
  replacement: 'Thay thế bản đã gỡ',
};

/** So khớp khi lọc danh sách: bỏ dấu và chữ hoa. */
export const foldText = (text: string) => text.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().replaceAll('đ', 'd');

export type TrendInput = {
  year: number; method: string; round: string; campus: string | null; under_review: boolean; lines: ScoreLine[];
};
export type TrendSeries = { key: string; label: string; scaleMilli: number; points: { year: number; scoreMilli: number }[] };

/**
 * Các đường xu hướng của một chương trình. Mỗi đường chỉ nối điểm cùng phương thức, đợt, cơ sở,
 * tổ hợp, nhóm, thang và cách tính; các tổ hợp có điểm giống hệt nhau được gộp thành một đường.
 */
export function trendSeries(results: TrendInput[]): TrendSeries[] {
  const byLine = new Map<string, { context: (string | null)[]; line: ScoreLine; points: TrendSeries['points'] }>();
  for (const result of results) {
    if (result.under_review) continue;
    for (const line of result.lines) {
      const context = [result.method, result.round, result.campus, line.group, line.isConverted ? 'Điểm quy đổi' : null];
      const key = JSON.stringify([context, line.scaleMilli, line.combination]);
      const entry = byLine.get(key) ?? { context, line, points: [] };
      entry.points.push({ year: result.year, scoreMilli: line.scoreMilli });
      byLine.set(key, entry);
    }
  }

  const merged = new Map<string, { combinations: string[]; context: (string | null)[]; series: TrendSeries }>();
  for (const { context, line, points } of byLine.values()) {
    if (points.length < 2) continue;
    points.sort((a, b) => a.year - b.year);
    const key = JSON.stringify([context, line.scaleMilli, points]);
    const entry = merged.get(key) ?? { combinations: [], context, series: { key, label: '', scaleMilli: line.scaleMilli, points } };
    if (line.combination) entry.combinations.push(line.combination);
    merged.set(key, entry);
  }
  return [...merged.values()]
    .map(({ combinations, context, series }) => ({ ...series, label: [combinations.join(', '), ...context].filter(Boolean).join(' · ') }))
    .sort((a, b) => b.points.length - a.points.length);
}

/** Mốc trục điểm tròn số, bao trọn dữ liệu và không vượt ra ngoài thang điểm. */
export function scoreTicks(values: number[], scaleMilli: number): number[] {
  const min = Math.min(...values);
  const max = Math.max(...values);
  const steps = [250, 500, 1000, 2000, 5000, 10_000, 20_000, 50_000, 100_000, 200_000, 500_000];
  const step = steps.find((size) => Math.ceil(max / size) - Math.floor(min / size) <= 4) ?? 1_000_000;
  let low = Math.floor(min / step) * step;
  let high = Math.ceil(max / step) * step;
  if (low === high) {
    low = Math.max(0, low - step);
    high = Math.min(scaleMilli, high + step);
  }
  return Array.from({ length: Math.round((high - low) / step) + 1 }, (_, i) => low + i * step);
}

/** Chỉ mở liên kết web; dữ liệu nguồn không được phép chèn javascript:. */
export function safeUrl(value: string): string | undefined {
  return URL.canParse(value) && /^https?:$/.test(new URL(value).protocol) ? value : undefined;
}

export class ApiError extends Error {}

export async function requestJson<T>(url: string, init?: RequestInit): Promise<T> {
  const response = await fetch(url, init);
  const data = (await response.json().catch(() => ({}))) as { error?: string };
  if (!response.ok) throw new ApiError(data.error ?? 'http_' + response.status);
  return data as T;
}
