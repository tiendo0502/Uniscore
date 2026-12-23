import { PROGRAM_TYPES, detectProgramType, normalizeName, parseCombinations, parseMilli } from './normalize.ts';
import type { ProgramType } from './normalize.ts';

export const FIRST_YEAR = 2020;

/** Một dòng do crawler trích xuất. Mọi trường đều chưa đáng tin. */
export type RawRow = Partial<Record<
  | 'program_name' | 'program_code' | 'program_type' | 'combinations' | 'group' | 'score' | 'scale'
  | 'score_type' | 'is_converted' | 'year' | 'method' | 'round' | 'campus' | 'quota' | 'secondary',
  unknown
>>;

export type ScoreType = 'cutoff' | 'floor';

export type NormalizedRecord = {
  programName: string;
  normalizedName: string;
  programType: ProgramType;
  programCode: string | null;
  year: number;
  methodId: string;
  roundId: string;
  campus: string | null;
  scoreType: ScoreType;
  scoreMilli: number;
  scaleMilli: number;
  isConverted: boolean;
  combinations: string[];
  group: string | null;
  quota: number | null;
  secondary: string | null;
};

export type CheckOptions = {
  defaultRoundId: string | null;
  defaultProgramType: string | null;
  methodIds: ReadonlySet<string>;
  roundIds: ReadonlySet<string>;
  currentYear: number;
};

const text = (value: unknown): string | null => {
  const result = typeof value === 'string' ? value.replace(/\s+/g, ' ').trim() : typeof value === 'number' ? String(value) : '';
  return result === '' ? null : result;
};

/** K1: bản thân bản ghi có đọc được và hợp lệ không. Thiếu thông tin thì báo lỗi, không đoán. */
export function checkRecord(row: RawRow, options: CheckOptions): { record: NormalizedRecord | null; issues: string[] } {
  const issues: string[] = [];

  const programName = text(row.program_name);
  const normalizedName = programName ? normalizeName(programName) : '';
  if (!normalizedName) issues.push('missing_program_name');

  const type = text(row.program_type) ?? detectProgramType(normalizedName) ?? options.defaultProgramType;
  if (!type) issues.push('missing_program_type');
  else if (!PROGRAM_TYPES.includes(type as ProgramType)) issues.push('unknown_program_type');

  const year = Number(text(row.year) ?? NaN);
  if (!Number.isInteger(year) || year < FIRST_YEAR || year > options.currentYear) issues.push('year_out_of_range');

  const methodId = text(row.method) ?? '';
  if (!options.methodIds.has(methodId)) issues.push('unknown_method');

  const roundId = text(row.round) ?? options.defaultRoundId ?? '';
  if (!options.roundIds.has(roundId)) issues.push('unknown_round');

  const scoreType = text(row.score_type);
  if (!scoreType) issues.push('missing_score_type');
  else if (scoreType !== 'cutoff' && scoreType !== 'floor') issues.push('unknown_score_type');

  const scaleMilli = typeof row.scale === 'number' ? parseMilli(row.scale) : parseMilli(text(row.scale)?.replace(/[.,](?=\d{3}$)/, ''));
  if (!scaleMilli) issues.push('missing_scale');

  const scoreMilli = parseMilli(row.score, scaleMilli);
  if (scoreMilli === null) issues.push('invalid_score');
  else if (scaleMilli && scoreMilli > scaleMilli) issues.push('score_out_of_scale');

  const combinations = parseCombinations(text(row.combinations) ?? '');
  if (!combinations) issues.push('invalid_combination');

  const quotaText = text(row.quota);
  const quota = quotaText === null ? null : Number(quotaText);
  if (quota !== null && !(Number.isInteger(quota) && quota >= 0)) issues.push('invalid_quota');

  if (issues.length > 0) return { record: null, issues };
  return {
    issues,
    record: {
      programName: programName!,
      normalizedName,
      programType: type as ProgramType,
      programCode: text(row.program_code)?.toUpperCase() ?? null,
      year,
      methodId,
      roundId,
      campus: text(row.campus),
      scoreType: scoreType as ScoreType,
      scoreMilli: scoreMilli!,
      scaleMilli: scaleMilli!,
      isConverted: row.is_converted === true,
      combinations: combinations!,
      group: text(row.group),
      quota,
      secondary: text(row.secondary),
    },
  };
}
