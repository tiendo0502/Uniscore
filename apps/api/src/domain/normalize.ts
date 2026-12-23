export const PROGRAM_TYPES = ['standard', 'high_quality', 'advanced', 'international', 'joint'] as const;
export type ProgramType = (typeof PROGRAM_TYPES)[number];

/** Danh mục viết tắt đã duyệt. Chỉ thêm khi chữ viết tắt không có nghĩa khác. */
const ABBREVIATIONS: Record<string, string> = {
  clc: 'chất lượng cao',
  cttt: 'chương trình tiên tiến',
};

/** Đưa hai cách đặt dấu (hoá/hóa, thuý/thúy) về một dạng. */
const TONE_PAIRS: Record<string, string> = {
  oà: 'òa', oá: 'óa', oả: 'ỏa', oã: 'õa', oạ: 'ọa',
  oè: 'òe', oé: 'óe', oẻ: 'ỏe', oẽ: 'õe', oẹ: 'ọe',
  uỳ: 'ùy', uý: 'úy', uỷ: 'ủy', uỹ: 'ũy', uỵ: 'ụy',
};

function unifyTone(word: string): string {
  const replacement = TONE_PAIRS[word.slice(-2)];
  if (!replacement || word.at(-3) === 'q') return word;
  return word.slice(0, -2) + replacement;
}

/** Tên dùng để so khớp: giữ dấu tiếng Việt và mọi từ phân biệt chương trình. */
export function normalizeName(raw: string): string {
  return raw
    .normalize('NFC')
    .toLowerCase()
    .replace(/[^\p{L}\p{N}+#]+/gu, ' ')
    .trim()
    .split(' ')
    .map((word) => ABBREVIATIONS[word] ?? unifyTone(word))
    .join(' ');
}

/** Tên không dấu, chỉ dùng cho tìm kiếm và gợi ý, không dùng để ghép tự động. */
export function toSearchText(raw: string): string {
  return normalizeName(raw).normalize('NFD').replace(/\p{M}/gu, '').replaceAll('đ', 'd');
}

/**
 * Nhận diện loại chương trình khi tên ghi rõ. "Kinh doanh quốc tế" là tên ngành,
 * nên "quốc tế" đứng một mình không được coi là loại chương trình.
 */
export function detectProgramType(normalizedName: string): ProgramType | null {
  if (/chất lượng cao/.test(normalizedName)) return 'high_quality';
  if (/chương trình tiên tiến|hệ tiên tiến|tiên tiến$/.test(normalizedName)) return 'advanced';
  if (/(chương trình|đào tạo|hệ) liên kết|liên kết (quốc tế|đào tạo)/.test(normalizedName)) return 'joint';
  if (/(chương trình|hệ) quốc tế/.test(normalizedName)) return 'international';
  return null;
}

/**
 * Đọc điểm về đơn vị phần nghìn. "1.050" là 1050 ở thang 1200 nhưng là 1,05 ở thang 30,
 * nên ba chữ số sau dấu phân cách chỉ đọc được khi đã biết thang điểm.
 */
export function parseMilli(raw: unknown, scaleMilli: number | null = null): number | null {
  const text = typeof raw === 'number' ? String(raw) : typeof raw === 'string' ? raw.trim() : '';
  const match = /^(\d{1,4})(?:[.,](\d{1,3}))?$/.exec(text);
  if (!match) return null;
  const [, whole, fraction = ''] = match;
  if (fraction.length === 3 && typeof raw === 'string') {
    if (scaleMilli === null) return null;
    if (scaleMilli >= 1_000_000) return Number(whole + fraction) * 1000;
  }
  return Number(whole) * 1000 + Number(fraction.padEnd(3, '0'));
}

/** Trả về null nếu có phần không đọc được, ví dụ khoảng "D01-D06". */
export function parseCombinations(raw: string): string[] | null {
  const parts = raw.toUpperCase().split(/[\s,;/]+|VÀ/u).filter(Boolean);
  if (!parts.every((part) => /^[A-Z]\d{2}$/.test(part))) return null;
  return [...new Set(parts)];
}
