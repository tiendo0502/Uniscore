import type { NormalizedRecord } from './checks.ts';
import type { ProgramType } from './normalize.ts';

export type KnownProgram = { id: string; type: ProgramType; names: string[]; codes: string[] };

export type MatchOutcome =
  | { kind: 'matched'; programId: string }
  | { kind: 'review'; reason: 'code_differs' | 'name_differs' | 'multiple_candidates' | 'new_program'; suggestions: string[] };

type Identity = Pick<NormalizedRecord, 'normalizedName' | 'programType' | 'programCode'>;

/** Ghép chương trình theo thiết kế 02, mục 4. Danh sách chỉ gồm chương trình của trường đã xác định. */
export function matchProgram(record: Identity, programs: KnownProgram[]): MatchOutcome {
  const sameName = programs.filter((p) => p.type === record.programType && p.names.includes(record.normalizedName));
  if (sameName.length > 1) {
    return { kind: 'review', reason: 'multiple_candidates', suggestions: sameName.map((p) => p.id) };
  }
  if (sameName.length === 1) {
    const [program] = sameName;
    if (record.programCode === null || program.codes.includes(record.programCode)) {
      return { kind: 'matched', programId: program.id };
    }
    return { kind: 'review', reason: 'code_differs', suggestions: [program.id] };
  }

  const sameCode = programs.filter(
    (p) => p.type === record.programType && record.programCode !== null && p.codes.includes(record.programCode),
  );
  if (sameCode.length > 0) return { kind: 'review', reason: 'name_differs', suggestions: sameCode.map((p) => p.id) };

  return { kind: 'review', reason: 'new_program', suggestions: similarPrograms(record, programs) };
}

/** Độ tương đồng chỉ để sắp xếp gợi ý cho quản trị viên, không bao giờ để tự ghép. */
function similarPrograms(record: Identity, programs: KnownProgram[]): string[] {
  const words = new Set(record.normalizedName.split(' '));
  const similarity = (name: string) => {
    const other = new Set(name.split(' '));
    const shared = [...words].filter((word) => other.has(word)).length;
    // Tên này nằm gọn trong tên kia ("Luật", "Luật kinh tế") cũng cần người xem.
    if (shared === Math.min(words.size, other.size)) return Math.max(0.5, shared / Math.max(words.size, other.size));
    return shared / (words.size + other.size - shared);
  };
  return programs
    .filter((p) => p.type === record.programType)
    .map((p) => ({ id: p.id, score: Math.max(0, ...p.names.map(similarity)) }))
    .filter((p) => p.score >= 0.5)
    .sort((a, b) => b.score - a.score)
    .slice(0, 3)
    .map((p) => p.id);
}
