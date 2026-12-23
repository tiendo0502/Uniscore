import assert from 'node:assert/strict';
import { test } from 'node:test';
import { checkRecord } from '../src/domain/checks.ts';
import type { CheckOptions, RawRow } from '../src/domain/checks.ts';
import { decide, unusualChange } from '../src/domain/decide.ts';
import type { ExistingVersion, Line } from '../src/domain/decide.ts';
import { matchProgram } from '../src/domain/match.ts';
import type { KnownProgram } from '../src/domain/match.ts';
import { detectProgramType, normalizeName, parseCombinations, parseMilli, toSearchText } from '../src/domain/normalize.ts';

test('chuẩn hóa tên: chữ hoa, dấu câu, viết tắt, cách đặt dấu', () => {
  assert.equal(normalizeName('  Công Nghệ  Thông Tin (CLC) '), 'công nghệ thông tin chất lượng cao');
  assert.equal(normalizeName('Hoá học'), normalizeName('Hóa học'));
  assert.equal(normalizeName('Thuỷ lợi'), normalizeName('Thủy lợi'));
  assert.equal(normalizeName('Quản lý quý'), 'quản lý quý');
  assert.equal(normalizeName('Toán'.normalize('NFD')), 'toán');
  assert.equal(toSearchText('Điện tử Hoá'), 'dien tu hoa');
});

test('không nhầm tên ngành có chữ quốc tế với loại chương trình', () => {
  const type = (name: string) => detectProgramType(normalizeName(name));
  assert.equal(type('Kinh doanh quốc tế'), null);
  assert.equal(type('Luật quốc tế'), null);
  assert.equal(type('Kế toán (Chương trình quốc tế)'), 'international');
  assert.equal(type('Kế toán - CLC'), 'high_quality');
  assert.equal(type('Cơ điện tử (CTTT)'), 'advanced');
});

test('đọc điểm theo thang', () => {
  assert.equal(parseMilli('24,5'), parseMilli('24.50'));
  assert.equal(parseMilli('25.125', 30_000), 25_125);
  assert.equal(parseMilli('1.050', 1_200_000), 1_050_000);
  assert.equal(parseMilli('1.050'), null);
  for (const bad of ['', '-', 'Đạt', '25,5*', '-3', null]) assert.equal(parseMilli(bad), null);
});

test('đọc tổ hợp, từ chối khoảng không rõ nghĩa', () => {
  assert.deepEqual(parseCombinations('A00, A01; D01 và D07'), ['A00', 'A01', 'D01', 'D07']);
  assert.deepEqual(parseCombinations(''), []);
  assert.equal(parseCombinations('D01-D06'), null);
});

const options: CheckOptions = {
  defaultRoundId: null, defaultProgramType: 'standard', currentYear: 2026,
  methodIds: new Set(['thpt_exam']), roundIds: new Set(['main']),
};
const row: RawRow = { program_name: 'Kế toán', score: '25,5', scale: 30, score_type: 'cutoff', year: 2024, method: 'thpt_exam', round: 'main' };

test('K1 báo đúng lỗi và không tự đoán phần thiếu', () => {
  assert.deepEqual(checkRecord(row, options).issues, []);
  const issues = (change: RawRow) => checkRecord({ ...row, ...change }, options).issues;
  assert.deepEqual(issues({ scale: undefined }), ['missing_scale']);
  assert.deepEqual(issues({ score: '31' }), ['score_out_of_scale']);
  assert.deepEqual(issues({ year: 2019 }), ['year_out_of_range']);
  assert.deepEqual(issues({ round: undefined }), ['unknown_round']);
  assert.deepEqual(issues({ score_type: undefined }), ['missing_score_type']);
  assert.deepEqual(checkRecord(row, { ...options, defaultProgramType: null }).issues, ['missing_program_type']);
  assert.equal(checkRecord({ ...row, scale: '1.200', score: '1.050' }, options).record?.scoreMilli, 1_050_000);
});

const programs: KnownProgram[] = [
  { id: 'it', type: 'standard', names: ['công nghệ thông tin'], codes: ['101'] },
  { id: 'it-clc', type: 'high_quality', names: ['công nghệ thông tin chất lượng cao'], codes: ['101'] },
  { id: 'se', type: 'standard', names: ['kỹ thuật phần mềm'], codes: ['103'] },
];
const match = (normalizedName: string, programCode: string | null, programType: 'standard' | 'high_quality' = 'standard') =>
  matchProgram({ normalizedName, programCode, programType }, programs);

test('ghép chương trình theo bảng quyết định', () => {
  assert.deepEqual(match('công nghệ thông tin', '101'), { kind: 'matched', programId: 'it' });
  assert.deepEqual(match('công nghệ thông tin', null), { kind: 'matched', programId: 'it' });
  assert.deepEqual(match('công nghệ thông tin', 'IT1'), { kind: 'review', reason: 'code_differs', suggestions: ['it'] });
  assert.deepEqual(match('công nghệ phần mềm', '103'), { kind: 'review', reason: 'name_differs', suggestions: ['se'] });
  assert.deepEqual(match('luật', '900'), { kind: 'review', reason: 'new_program', suggestions: [] });
  assert.deepEqual(match('công nghệ thông tin chất lượng cao', '101', 'high_quality'), { kind: 'matched', programId: 'it-clc' });
});

const line = (combination: string | null, score: number, extra: Partial<Line> = {}): Line => ({
  combination, group: null, scoreMilli: score * 1000, scaleMilli: 30_000, isConverted: false, quota: null, secondary: null, ...extra,
});
const version = (status: ExistingVersion['status'], ...lines: Line[]): ExistingVersion => ({ id: status, status, lines });
const run = (published: ExistingVersion | null, open: ExistingVersion | null, incoming: Line[], isCorrection = false) =>
  decide({ published, open, incoming, isCorrection, hasHistory: published !== null || open !== null });

test('quyết định phiên bản theo thiết kế 01', () => {
  const published = version('published', line('A00', 25.5), line('A01', 25.5));
  assert.equal(run(null, null, [line('A00', 25.5)]).kind, 'new_version');
  assert.deepEqual(run(published, null, [line('A00', 25.5)]), { kind: 'attach_evidence', versionId: 'published' });
  assert.deepEqual(run(published, null, [line('A01', 25.75)]), { kind: 'review', reason: 'conflict' });

  const corrected = run(published, null, [line('A01', 25.75)], true);
  assert.ok(corrected.kind === 'new_version' && corrected.reason === 'source_correction');
  assert.deepEqual(corrected.lines, [line('A00', 25.5), line('A01', 25.75)]);

  const added = run(published, null, [line('D01', 24)]);
  assert.ok(added.kind === 'new_version' && added.reason === 'lines_added' && added.lines.length === 3);
});

test('bản đang mở: bổ sung khi là ứng viên, khóa khi đã xác minh', () => {
  assert.deepEqual(run(null, version('candidate', line('A00', 25)), [line('A01', 25)]), {
    kind: 'update_open', versionId: 'candidate', lines: [line('A01', 25)],
  });
  assert.deepEqual(run(null, version('verified', line('A00', 25)), [line('A01', 25)]), { kind: 'review', reason: 'open_version_verified' });
});

test('thiếu chỉ tiêu không phải thay đổi; chỉ tiêu khác nhau là mâu thuẫn', () => {
  const published = version('published', line('A00', 25, { quota: 100 }));
  assert.equal(run(published, null, [line('A00', 25)]).kind, 'attach_evidence');
  assert.equal(run(published, null, [line('A00', 25, { quota: 120 })]).kind, 'review');
});

test('cảnh báo lệch nhiều chỉ khi cùng thang', () => {
  assert.equal(unusualChange(line('A00', 25), [line('A00', 21)]), true);
  assert.equal(unusualChange(line('A00', 25), [line('A00', 24)]), false);
  assert.equal(unusualChange(line('A00', 25), [line('A00', 21, { scaleMilli: 40_000 })]), false);
});
