import assert from 'node:assert/strict';
import { test } from 'node:test';
import { foldText, formatMilli, groupLines, safeUrl, scoreTicks, trendSeries } from '../src/index.ts';
import type { ScoreLine } from '../src/index.ts';

const line = (combination: string | null, scoreMilli: number, scaleMilli = 30_000): ScoreLine =>
  ({ combination, group: null, scoreMilli, scaleMilli, isConverted: false, quota: null, secondary: null });

test('định dạng điểm kiểu Việt Nam', () => {
  assert.equal(formatMilli(25_750), '25,75');
  assert.equal(formatMilli(1_050_000), '1.050');
});

test('gộp tổ hợp cùng điểm, không gộp khác thang', () => {
  const groups = groupLines([line('A00', 25_000), line('A01', 25_000), line('D01', 24_000), line('D07', 25_000, 40_000)]);
  assert.deepEqual(groups.map((g) => g.combinations), [['A00', 'A01'], ['D01'], ['D07']]);
});

test('xu hướng chỉ nối điểm cùng ngữ cảnh và gộp tổ hợp giống nhau', () => {
  const result = (year: number, lines: ScoreLine[], extra = {}) =>
    ({ year, method: 'THPT', round: 'Đợt chính', campus: null, under_review: false, lines, ...extra });
  const series = trendSeries([
    result(2024, [line('A00', 25_000), line('A01', 25_000), line('D01', 24_000)]),
    result(2023, [line('A00', 24_000), line('A01', 24_000), line('D01', 30_000, 40_000)]),
    result(2022, [line('A00', 20_000)], { under_review: true }),
    result(2022, [line('A00', 27_000)], { method: 'Học bạ' }),
  ]);
  assert.deepEqual(series.map((s) => [s.label, s.points]), [
    ['A00, A01 · THPT · Đợt chính', [{ year: 2023, scoreMilli: 24_000 }, { year: 2024, scoreMilli: 25_000 }]],
  ]);
});

test('mốc trục tròn số và nằm trong thang', () => {
  assert.deepEqual(scoreTicks([25_000, 25_250], 30_000), [25_000, 25_250]);
  assert.deepEqual(scoreTicks([22_100, 26_000], 30_000), [22_000, 23_000, 24_000, 25_000, 26_000]);
  assert.deepEqual(scoreTicks([30_000, 30_000], 30_000), [29_750, 30_000]);
});

test('lọc không phân biệt dấu', () => assert.equal(foldText('Đà Nẵng'), 'da nang'));

test('chặn liên kết không phải web', () => {
  assert.equal(safeUrl('javascript:alert(1)'), undefined);
  assert.equal(safeUrl('https://truong.example/a'), 'https://truong.example/a');
});
