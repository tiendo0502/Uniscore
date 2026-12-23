import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { beforeEach, test } from 'node:test';
import { FREE_PLAN_QUERIES, LocalBucket, LocalDatabase } from '../dev/sqlite.ts';
import type { Env } from '../src/env.ts';
import worker from '../src/index.ts';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Any = any;
let db: LocalDatabase;
let env: Env;
let sourceId: string;
let universityId: string;
let peakQueries = 0;

async function call(method: string, path: string, body?: unknown, headers: Record<string, string> = {}): Promise<{ status: number; data: Any }> {
  db.queries = 0;
  const response = await worker.fetch(new Request('http://localhost' + path, {
    method, headers: { ...(body === undefined ? {} : { 'content-type': 'application/json' }), ...headers },
    body: body === undefined ? undefined : JSON.stringify(body),
  }), env);
  peakQueries = Math.max(peakQueries, db.queries);
  return { status: response.status, data: await response.json() };
}
const ok = async (method: string, path: string, body?: unknown, headers?: Record<string, string>) => {
  const { status, data } = await call(method, path, body, headers);
  assert.ok(status < 300, method + ' ' + path + ' -> ' + status + ' ' + JSON.stringify(data));
  return data;
};
const crawler = { authorization: 'Bearer secret' };

async function upload(content: string, source = sourceId, isCorrection = false) {
  const query = new URLSearchParams({
    source_id: source, url: 'https://truong-x.example/' + content.length, title: 'Thông báo ' + content, kind: 'html',
    sha256: createHash('sha256').update(content).digest('hex'), is_correction: isCorrection ? '1' : '0',
  });
  const size = String(Buffer.byteLength(content));
  const response = await worker.fetch(new Request('http://localhost/ingest/documents?' + query, { method: 'PUT', body: content, headers: { ...crawler, 'content-length': size } }), env);
  return { status: response.status, data: (await response.json()) as Any };
}

const base = { program_name: 'Công nghệ thông tin', program_code: '101', score: '25,50', scale: 30, score_type: 'cutoff', year: 2024, method: 'thpt_exam', combinations: 'A00, A01' };

async function ingest(name: string, rows: object[], options: { source?: string; isCorrection?: boolean } = {}): Promise<string> {
  const { data } = await upload(name, options.source, options.isCorrection);
  await ok('POST', '/ingest/documents/' + data.id + '/rows', { rows, final: true }, crawler);
  await processAll(data.id);
  return data.id;
}
async function processAll(id: string) {
  for (;;) if ((await ok('POST', '/ingest/documents/' + id + '/process', {}, crawler)).remaining === 0) return;
}
async function publish(id: string) {
  await ok('POST', '/admin/documents/' + id + '/verify', {});
  return ok('POST', '/admin/documents/' + id + '/publish', {});
}
async function ingestNew(name: string, rows: object[]) {
  const id = await ingest(name, rows);
  await ok('POST', '/admin/documents/' + id + '/create-programs', {});
  await processAll(id);
  return id;
}
const records = async (id: string): Promise<Any[]> => (await ok('GET', '/admin/documents/' + id)).records;
const search = async (query = ''): Promise<Any[]> => (await ok('GET', '/v1/search?' + query)).results;

beforeEach(async () => {
  db = new LocalDatabase();
  env = { DB: db, DOCS: new LocalBucket(), INGEST_TOKEN: 'secret', DEV_ADMIN_EMAIL: 'admin@localhost' };
  db.raw.exec("INSERT INTO admins (email) VALUES ('admin@localhost')");
  universityId = (await ok('POST', '/admin/universities', { name: 'Đại học X', slug: 'dai-hoc-x', aliases: 'DHX' })).id;
  sourceId = (await ok('POST', '/admin/sources', {
    university_id: universityId, name: 'Trang tuyển sinh', base_url: 'https://truong-x.example', is_official: true,
    default_round_id: 'main', default_program_type: 'standard',
  })).id;
});

test('từ thu thập đến công khai: chỉ thấy dữ liệu sau khi xuất bản', async () => {
  const id = await ingest('v1', [base, { ...base, program_name: 'Công nghệ thông tin (CLC)', score: 24 }]);
  assert.deepEqual((await records(id)).map((r) => r.issues), [['new_program'], ['new_program']]);
  assert.deepEqual(await ok('POST', '/admin/documents/' + id + '/create-programs', {}), { created: 2, skipped: 0 });
  await processAll(id);
  assert.equal((await search()).length, 0);
  assert.deepEqual(await publish(id), { published: 2, superseded: 0 });

  const found = await search('q=cong nghe dhx&year=2024');
  assert.equal(found.length, 2);
  assert.deepEqual(found.map((r) => r.lines.length), [2, 2]);
  assert.equal((await search('q=101')).length, 2);
  assert.equal((await search('q=%25')).length, 2, 'ký tự đặc biệt bị bỏ khi chuẩn hóa');
  const program = await ok('GET', '/v1/programs/' + found[0].program_id);
  assert.equal(program.results[0].evidence[0].title, 'Thông báo v1');
  assert.equal(JSON.stringify(program).includes('r2_key'), false);
});

test('tài liệu trùng nội dung chỉ thêm bằng chứng; đính chính tạo phiên bản 2 và giữ phiên bản 1', async () => {
  await publish(await ingestNew('v1', [base]));
  await ingest('pdf giống', [{ ...base, score: 25.5 }]);
  assert.equal(db.raw.prepare('SELECT COUNT(*) n FROM result_versions').get()!.n, 1);

  const correction = await ingest('đính chính', [{ ...base, combinations: 'A01', score: '25,75' }], { isCorrection: true });
  assert.deepEqual(await publish(correction), { published: 1, superseded: 1 });
  const [row] = await search();
  assert.deepEqual(row.lines.map((l: Any) => [l.combination, l.scoreMilli]), [['A00', 25500], ['A01', 25750]]);
  const program = await ok('GET', '/v1/programs/' + row.program_id);
  assert.equal(program.results[0].change_reason, 'source_correction');
  assert.equal(program.results[0].evidence.length, 3);
  assert.deepEqual(db.raw.prepare('SELECT status FROM result_versions ORDER BY version_no').all().map((r) => r.status), ['superseded', 'published']);
});

test('điểm mâu thuẫn không có đính chính: giữ bản đang xuất bản, chờ quản trị viên', async () => {
  await publish(await ingestNew('v1', [base]));
  const id = await ingest('khác điểm', [{ ...base, score: 26 }]);
  const [record] = await records(id);
  assert.deepEqual(record.issues, ['conflict']);
  assert.deepEqual(record.current_lines.map((l: Any) => l.scoreMilli), [25500, 25500], 'quản trị viên thấy điểm đang có để so sánh');
  assert.equal((await search())[0].lines[0].scoreMilli, 25500);
  const resolved = await ok('POST', '/admin/records/' + record.id + '/resolve', { action: 'accept_change', reason: 'Trường đã xác nhận' });
  assert.equal(resolved.status, 'promoted');
  await publish(id);
  assert.equal((await search())[0].lines[0].scoreMilli, 26000);
});

test('nguồn không chính thức không tạo phiên bản', async () => {
  const source = (await ok('POST', '/admin/sources', { university_id: universityId, name: 'Báo', base_url: 'https://bao.example', is_official: false, default_round_id: 'main', default_program_type: 'standard' })).id;
  const id = await ingest('báo', [base], { source });
  assert.deepEqual((await records(id))[0].issues, ['unofficial_source']);
  assert.equal(db.raw.prepare('SELECT COUNT(*) n FROM result_versions').get()!.n, 0);
});

test('khác mã, đổi tên và chặn gộp cùng năm', async () => {
  const first = await ingestNew('v1', [base]);
  const programId = (await records(first))[0].program_id;

  const [code] = await records(await ingest('đổi mã', [{ ...base, year: 2025, program_code: 'IT1' }]));
  assert.deepEqual([code.issues, code.suggestions], [['code_differs'], [programId]]);
  assert.equal((await ok('POST', '/admin/records/' + code.id + '/resolve', { action: 'match', program_id: programId })).status, 'promoted');

  const [renamed] = await records(await ingest('đổi tên', [{ ...base, year: 2023, program_name: 'Tin học' }]));
  assert.deepEqual(renamed.issues, ['name_differs']);
  const path = '/admin/records/' + renamed.id + '/resolve';
  assert.equal((await call('POST', path, { action: 'match', program_id: programId })).data.error, 'invalid_reason');
  assert.equal((await ok('POST', path, { action: 'match', program_id: programId, reason: 'Đề án 2024 nêu đổi tên' })).status, 'promoted');

  const [separate] = await records(await ingest('mục khác cùng năm', [{ ...base, program_name: 'Khoa học máy tính' }]));
  const blocked = await call('POST', '/admin/records/' + separate.id + '/resolve', { action: 'match', program_id: programId, reason: 'x' });
  assert.deepEqual([blocked.status, blocked.data.error], [409, 'announced_separately_same_year']);
  const created = await ok('POST', '/admin/records/' + separate.id + '/resolve', { action: 'create_program', related_program_id: programId, relation: 'maybe_related' });
  assert.equal(created.status, 'promoted');
  assert.notEqual(created.program_id, programId);
});

test('tạo hàng loạt bỏ qua cùng tên nhiều mã và tên gần giống chương trình đã có', async () => {
  const id = await ingest('v1', [base, { ...base, program_code: '102' }, { ...base, program_name: 'Luật', program_code: '300' }]);
  assert.deepEqual(await ok('POST', '/admin/documents/' + id + '/create-programs', {}), { created: 1, skipped: 1 });
  await processAll(id);
  const next = await ingest('năm sau', [{ ...base, year: 2025, program_name: 'Luật kinh tế', program_code: '301' }]);
  assert.deepEqual(await ok('POST', '/admin/documents/' + next + '/create-programs', {}), { created: 0, skipped: 1 });
});

test('thiếu thang điểm: quản trị viên bổ sung rồi bản ghi được kiểm tra lại', async () => {
  await ingestNew('v1', [base]);
  const [record] = await records(await ingest('thiếu thang', [{ ...base, year: 2023, scale: null }]));
  assert.deepEqual(record.issues, ['missing_scale']);
  assert.equal((await ok('POST', '/admin/records/' + record.id + '/resolve', { action: 'edit', overrides: { scale: 30 }, reason: 'Ghi ở đầu trang' })).status, 'promoted');
});

test('điểm sàn là kết quả riêng và không hiện công khai', async () => {
  const id = await ingestNew('v1', [base, { ...base, score: 20, score_type: 'floor' }]);
  assert.deepEqual(await publish(id), { published: 2, superseded: 0 });
  const rows = await search();
  assert.equal(rows.length, 1);
  assert.equal(rows[0].lines[0].scoreMilli, 25500);
  assert.equal((await ok('GET', '/v1/programs/' + rows[0].program_id)).results.length, 1);
});

test('gỡ phiên bản: công khai báo đang rà soát, không hiện lại bản cũ', async () => {
  await publish(await ingestNew('v1', [base]));
  await publish(await ingest('đính chính', [{ ...base, score: 26 }], { isCorrection: true }));
  const { program_id: programId } = (await search())[0];
  const current = db.raw.prepare("SELECT id FROM result_versions WHERE status = 'published'").get()!.id;
  await ok('POST', '/admin/versions/' + current + '/withdraw', { reason: 'Gắn nhầm' });
  assert.equal((await search()).length, 0);
  const [result] = (await ok('GET', '/v1/programs/' + programId)).results;
  assert.deepEqual([result.under_review, result.lines], [true, []]);
});

test('UniScore sửa lỗi: phiên bản mới có lý do riêng và chỉ công khai sau khi duyệt', async () => {
  const id = await ingestNew('v1', [base]);
  await publish(id);
  const current = db.raw.prepare("SELECT id FROM result_versions WHERE status = 'published'").get()!.id;
  await ok('POST', '/admin/versions/' + current + '/fix', { document_id: id, reason: 'Đọc nhầm cột', lines: [{ combinations: 'A00', score: '25,25', scale: 30 }] });
  assert.equal((await search())[0].lines.length, 2);
  await publish(id);
  const [row] = await search();
  assert.deepEqual(row.lines.map((l: Any) => l.scoreMilli), [25250]);
  assert.equal((await ok('GET', '/v1/programs/' + row.program_id)).results[0].change_reason, 'uniscore_fix');
});

test('DB chặn mọi đường ghi trái vòng đời', async () => {
  const id = await ingestNew('v1', [base]);
  assert.throws(() => db.raw.exec("UPDATE result_versions SET status = 'published'"), /invalid_transition/);
  await publish(id);
  assert.throws(() => db.raw.exec('UPDATE score_lines SET score_milli = 1'), /version_locked/);
  assert.throws(() => db.raw.exec('DELETE FROM score_lines'), /version_locked/);
  assert.throws(() => db.raw.exec('DELETE FROM result_versions'), /history_is_immutable/);
  assert.throws(() => db.raw.exec('DELETE FROM audit_log'), /history_is_immutable/);
  const actions = db.raw.prepare("SELECT DISTINCT action FROM audit_log WHERE entity_type = 'result_version' ORDER BY action").all().map((r) => r.action);
  assert.deepEqual(actions, ['version.publish', 'version.verify']);
});

test('gửi lại cùng dữ liệu không tạo trùng; chưa xử lý xong thì chưa được xác minh', async () => {
  const first = await upload('trùng');
  assert.deepEqual(await upload('trùng'), { status: 200, data: { id: first.data.id, status: 'collected' } });
  for (let i = 0; i < 2; i++) await ok('POST', '/ingest/documents/' + first.data.id + '/rows', { rows: [base], offset: 0 }, crawler);
  assert.equal(db.raw.prepare('SELECT COUNT(*) n FROM staging_records').get()!.n, 1);
  assert.equal((await call('POST', '/admin/documents/' + first.data.id + '/verify', {})).data.error, 'processing_incomplete');
});

test('quyền truy cập', async () => {
  assert.equal((await call('POST', '/ingest/runs', { source_id: sourceId })).status, 401);
  assert.equal((await call('POST', '/ingest/runs', { source_id: sourceId }, { authorization: 'Bearer sai' })).status, 401);
  assert.equal((await call('GET', '/admin/documents', undefined, crawler)).status, 200, 'localhost dùng DEV_ADMIN_EMAIL');
  assert.equal((await call('POST', '/admin/documents/x/verify', {}, { origin: 'https://evil.example' })).status, 403);
  assert.equal((await call('POST', '/admin/documents/x/verify', {}, { origin: 'null' })).status, 403);
  assert.equal((await call('POST', '/admin/documents/x/verify', {}, { origin: 'http://localhost:3001' })).status, 200);
  const remote = await worker.fetch(new Request('https://api.example/admin/documents'), env);
  assert.equal(remote.status, 401);
  db.raw.exec('UPDATE admins SET active = 0');
  assert.equal((await call('GET', '/admin/documents')).status, 403);
});

test('không vượt giới hạn truy vấn của D1 gói miễn phí', async () => {
  const rows = ['A00', 'A01', 'D01', 'D07', 'B00', 'C00', 'C01'].map((combinations) => ({ ...base, combinations }));
  peakQueries = 0;
  await publish(await ingestNew('nhiều dòng', rows));
  assert.ok(peakQueries <= FREE_PLAN_QUERIES, 'cao nhất: ' + peakQueries);
  assert.equal((await search())[0].lines.length, 7);
});
