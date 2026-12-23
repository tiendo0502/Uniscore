import type { NormalizedRecord } from './checks.ts';

export type Line = {
  combination: string | null;
  group: string | null;
  scoreMilli: number;
  scaleMilli: number;
  isConverted: boolean;
  quota: number | null;
  secondary: string | null;
};

export type ChangeReason = 'initial' | 'lines_added' | 'source_correction' | 'uniscore_fix' | 'replacement';

export type Decision =
  | { kind: 'attach_evidence'; versionId: string }
  | { kind: 'update_open'; versionId: string; lines: Line[] }
  | { kind: 'new_version'; reason: ChangeReason; lines: Line[] }
  | { kind: 'review'; reason: 'conflict' | 'open_version_verified' };

export type ExistingVersion = { id: string; status: 'candidate' | 'verified' | 'published'; lines: Line[] };

export const lineKey = (line: Pick<Line, 'combination' | 'group'>) => JSON.stringify([line.combination, line.group]);

export function linesOf(record: NormalizedRecord): Line[] {
  const combinations = record.combinations.length > 0 ? record.combinations : [null];
  return combinations.map((combination) => ({
    combination,
    group: record.group,
    scoreMilli: record.scoreMilli,
    scaleMilli: record.scaleMilli,
    isConverted: record.isConverted,
    quota: record.quota,
    secondary: record.secondary,
  }));
}

/** Thiết kế 01, mục 4: tạo phiên bản, bổ sung bản đang mở, gắn bằng chứng hay chuyển xem xét. */
export function decide(input: {
  published: ExistingVersion | null;
  open: ExistingVersion | null;
  hasHistory: boolean;
  incoming: Line[];
  isCorrection: boolean;
}): Decision {
  const { published, open, hasHistory, incoming, isCorrection } = input;
  const base = open ?? published;
  if (!base) return { kind: 'new_version', reason: hasHistory ? 'replacement' : 'initial', lines: incoming };

  const merged = new Map(base.lines.map((line) => [lineKey(line), line]));
  let conflict = false;
  const changed: Line[] = [];

  for (const line of incoming) {
    const current = merged.get(lineKey(line));
    if (!current) {
      changed.push(line);
    } else {
      // Nguồn không nêu chỉ tiêu hoặc tiêu chí phụ thì giữ giá trị đang có.
      const next = { ...line, quota: line.quota ?? current.quota, secondary: line.secondary ?? current.secondary };
      const scoreDiffers =
        next.scoreMilli !== current.scoreMilli || next.scaleMilli !== current.scaleMilli || next.isConverted !== current.isConverted;
      const quotaDiffers = next.quota !== current.quota;
      const secondaryDiffers = next.secondary !== current.secondary;
      if (!scoreDiffers && !quotaDiffers && !secondaryDiffers) continue;
      conflict ||= scoreDiffers || (quotaDiffers && current.quota !== null) || (secondaryDiffers && current.secondary !== null);
      changed.push(next);
    }
    merged.set(lineKey(line), changed.at(-1)!);
  }

  if (changed.length === 0) return { kind: 'attach_evidence', versionId: base.id };
  if (conflict && !isCorrection) return { kind: 'review', reason: 'conflict' };
  if (open?.status === 'verified') return { kind: 'review', reason: 'open_version_verified' };
  if (open) return { kind: 'update_open', versionId: open.id, lines: changed };
  return { kind: 'new_version', reason: conflict ? 'source_correction' : 'lines_added', lines: [...merged.values()] };
}

/** Ngưỡng cảnh báo tạm thời: lệch từ 10% thang điểm so với năm trước. Chỉ cảnh báo, không chặn. */
export function unusualChange(line: Line, previous: Line[]): boolean {
  const before = previous.find((p) => lineKey(p) === lineKey(line) && p.scaleMilli === line.scaleMilli && p.isConverted === line.isConverted);
  return before !== undefined && Math.abs(before.scoreMilli - line.scoreMilli) * 10 >= line.scaleMilli;
}
