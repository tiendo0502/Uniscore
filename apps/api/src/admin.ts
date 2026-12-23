import { checkRecord } from './domain/checks.ts';
import type { NormalizedRecord } from './domain/checks.ts';
import { linesOf } from './domain/decide.ts';
import { PROGRAM_TYPES, normalizeName, toSearchText } from './domain/normalize.ts';
import type { ProgramType } from './domain/normalize.ts';
import type { Env, Statement } from './env.ts';
import { HttpError, badRequest, conflict, json, notFound, optionalText, readJson, requireText, requireUrl } from './http.ts';
import { attachDirectEvidence, audit, inheritEvidence, parseLines, processDocument, upsertLines } from './process.ts';

const RELATIONS = ['split_from', 'merged_from', 'absorbed_into', 'replaces', 'maybe_related'];
const EDITABLE = ['program_name', 'program_code', 'program_type', 'combinations', 'group', 'score', 'scale', 'score_type', 'is_converted', 'year', 'method', 'round', 'campus', 'quota', 'secondary'];
const NOW = "strftime('%Y-%m-%dT%H:%M:%SZ', 'now')";

export async function createUniversity(request: Request, env: Env, actor: string): Promise<Response> {
  const body = await readJson(request);
  const name = requireText(body, 'name');
  const slug = requireText(body, 'slug', 100);
  if (!/^[a-z0-9]+(-[a-z0-9]+)*$/.test(slug)) throw badRequest('invalid_slug');
  const aliases = optionalText(body, 'aliases') ?? '';
  const id = crypto.randomUUID();
  await env.DB.batch([
    env.DB.prepare('INSERT INTO universities (id, slug, name, search_text, province, website) VALUES (?, ?, ?, ?, ?, ?)')
      .bind(id, slug, name, toSearchText(name + ' ' + aliases), optionalText(body, 'province'), body.website ? requireUrl(body, 'website') : null),
    audit(env, actor, 'university.create', 'university', id, { name }),
  ]);
  return json({ id }, 201);
}

export async function createCampus(request: Request, env: Env, actor: string, universityId: string): Promise<Response> {
  const name = requireText(await readJson(request), 'name');
  const id = crypto.randomUUID();
  await env.DB.batch([
    env.DB.prepare('INSERT INTO campuses (id, university_id, name, normalized_name) VALUES (?, ?, ?, ?)').bind(id, universityId, name, normalizeName(name)),
    audit(env, actor, 'campus.create', 'campus', id, { name }),
  ]);
  return json({ id }, 201);
}

export async function createSource(request: Request, env: Env, actor: string): Promise<Response> {
  const body = await readJson(request);
  if (typeof body.is_official !== 'boolean') throw badRequest('invalid_is_official');
  const id = crypto.randomUUID();
  await env.DB.batch([
    env.DB.prepare('INSERT INTO sources (id, university_id, name, base_url, is_official, default_round_id, default_program_type) VALUES (?, ?, ?, ?, ?, ?, ?)')
      .bind(id, requireText(body, 'university_id'), requireText(body, 'name'), requireUrl(body, 'base_url'), body.is_official ? 1 : 0,
        optionalText(body, 'default_round_id'), optionalText(body, 'default_program_type')),
    audit(env, actor, 'source.create', 'source', id, body),
  ]);
  return json({ id }, 201);
}

export async function listCatalog(env: Env): Promise<Response> {
  const [universities, sources, runs, methods, rounds] = await Promise.all([
    env.DB.prepare('SELECT id, slug, name, province FROM universities ORDER BY name').all(),
    env.DB.prepare('SELECT s.*, u.name AS university FROM sources s JOIN universities u ON u.id = s.university_id ORDER BY u.name, s.name').all(),
    env.DB.prepare(`SELECT r.*, s.name AS source, u.name AS university FROM crawl_runs r JOIN sources s ON s.id = r.source_id
      JOIN universities u ON u.id = s.university_id ORDER BY r.started_at DESC LIMIT 50`).all(),
    env.DB.prepare('SELECT id, name FROM methods ORDER BY sort').all(),
    env.DB.prepare('SELECT id, name FROM rounds ORDER BY sort').all(),
  ]);
  return json({ universities: universities.results, sources: sources.results, runs: runs.results, methods: methods.results, rounds: rounds.results });
}

export async function listDocuments(env: Env): Promise<Response> {
  const { results } = await env.DB.prepare(`
    SELECT d.id, d.url, d.title, d.kind, d.status, d.error, d.is_correction, d.skipped_rows, d.collected_at, s.is_official, u.name AS university,
      (SELECT COUNT(*) FROM staging_records r WHERE r.document_id = d.id AND r.status = 'extracted') AS waiting,
      (SELECT COUNT(*) FROM staging_records r WHERE r.document_id = d.id AND r.status = 'needs_review') AS needs_review,
      (SELECT COUNT(*) FROM version_evidence e JOIN result_versions v ON v.id = e.version_id
        WHERE e.document_id = d.id AND e.relation = 'direct' AND v.status = 'candidate') AS candidates,
      (SELECT COUNT(*) FROM version_evidence e JOIN result_versions v ON v.id = e.version_id
        WHERE e.document_id = d.id AND e.relation = 'direct' AND v.status = 'verified') AS verified
    FROM documents d JOIN sources s ON s.id = d.source_id JOIN universities u ON u.id = s.university_id
    ORDER BY d.collected_at DESC LIMIT 100`).all();
  return json({ documents: results });
}

const parseFields = (row: Record<string, unknown>, ...keys: string[]) =>
  ({ ...row, ...Object.fromEntries(keys.map((key) => [key, row[key] === null ? null : JSON.parse(row[key] as string)])) });

export async function getDocument(env: Env, id: string): Promise<Response> {
  const [document, records, versions, programs] = await Promise.all([
    env.DB.prepare('SELECT d.*, s.is_official, s.university_id, u.name AS university FROM documents d JOIN sources s ON s.id = d.source_id JOIN universities u ON u.id = s.university_id WHERE d.id = ?').bind(id).first(),
    // current_lines: điểm đang có của cùng kết quả, để so sánh khi mâu thuẫn. Chưa hỗ trợ kết quả tách theo cơ sở.
    env.DB.prepare(`SELECT id, row_index, raw, overrides, normalized, status, issues, warnings, suggestions, program_id, version_id,
        CASE WHEN issues = '["conflict"]' THEN (
          SELECT (SELECT json_group_array(json_object('combination', combination, 'group', group_name, 'scoreMilli', score_milli, 'scaleMilli', scale_milli,
              'isConverted', is_converted, 'quota', quota, 'secondary', secondary)) FROM score_lines WHERE version_id = v.id)
          FROM results x JOIN result_versions v ON v.result_id = x.id AND v.status IN ('candidate', 'verified', 'published')
          WHERE x.program_id = r.program_id AND x.year = r.normalized->>'year' AND x.method_id = r.normalized->>'methodId'
            AND x.round_id = r.normalized->>'roundId' AND x.score_type = r.normalized->>'scoreType'
            AND x.campus_id IS NULL AND r.normalized->>'campus' IS NULL
          ORDER BY v.status = 'published' LIMIT 1) END AS current_lines
      FROM staging_records r WHERE document_id = ? ORDER BY row_index LIMIT 2000`).bind(id).all(),
    env.DB.prepare(`
      SELECT v.id, v.version_no, v.status, v.change_reason, v.note, r.program_id, r.year, r.score_type, c.name AS campus, m.name AS method, o.name AS round,
        (SELECT name FROM program_names n WHERE n.program_id = r.program_id ORDER BY from_year DESC, id DESC LIMIT 1) AS program,
        (SELECT json_group_array(json_object('combination', combination, 'group', group_name, 'scoreMilli', score_milli, 'scaleMilli', scale_milli,
          'isConverted', is_converted, 'quota', quota, 'secondary', secondary)) FROM score_lines WHERE version_id = v.id) AS lines,
        (SELECT json_group_array(json_object('combination', l.combination, 'group', l.group_name, 'scoreMilli', l.score_milli, 'scaleMilli', l.scale_milli,
          'isConverted', l.is_converted, 'quota', l.quota, 'secondary', l.secondary)) FROM score_lines l JOIN result_versions p ON p.id = l.version_id
          WHERE p.result_id = r.id AND p.status = 'published' AND p.id <> v.id) AS published_lines
      FROM version_evidence e JOIN result_versions v ON v.id = e.version_id JOIN results r ON r.id = v.result_id
        JOIN methods m ON m.id = r.method_id JOIN rounds o ON o.id = r.round_id LEFT JOIN campuses c ON c.id = r.campus_id
      WHERE e.document_id = ? AND e.relation = 'direct' ORDER BY program, r.year LIMIT 2000`).bind(id).all(),
    env.DB.prepare(`SELECT p.id, p.type, (SELECT name FROM program_names n WHERE n.program_id = p.id ORDER BY from_year DESC, id DESC LIMIT 1) AS name
      FROM programs p JOIN sources s ON s.university_id = p.university_id JOIN documents d ON d.source_id = s.id WHERE d.id = ? ORDER BY name`).bind(id).all(),
  ]);
  if (!document) throw notFound();
  return json({
    document,
    records: records.results.map((r) => ({
      ...parseFields(r, 'raw', 'overrides', 'normalized', 'issues', 'warnings', 'suggestions'),
      current_lines: r.current_lines ? parseLines(r.current_lines as string) : [],
    })),
    versions: versions.results.map((v) => ({ ...v, lines: parseLines(v.lines as string), published_lines: parseLines(v.published_lines as string) })),
    programs: programs.results,
  });
}

function insertProgram(env: Env, universityId: string, id: string, record: NormalizedRecord): Statement[] {
  const writes = [
    env.DB.prepare('INSERT INTO programs (id, university_id, type) VALUES (?, ?, ?)').bind(id, universityId, record.programType),
    insertName(env, id, record),
  ];
  if (record.programCode) writes.push(insertCode(env, id, record));
  return writes;
}
const insertName = (env: Env, id: string, record: NormalizedRecord) =>
  env.DB.prepare('INSERT OR IGNORE INTO program_names (program_id, name, normalized_name, search_text, from_year) VALUES (?, ?, ?, ?, ?)')
    .bind(id, record.programName, record.normalizedName, toSearchText(record.programName), record.year);
const insertCode = (env: Env, id: string, record: NormalizedRecord) =>
  env.DB.prepare('INSERT OR IGNORE INTO program_codes (program_id, code, year) VALUES (?, ?, ?)').bind(id, record.programCode, record.year);

/**
 * Tạo hàng loạt chương trình mới từ một tài liệu. Bỏ qua trường hợp cần người xem riêng:
 * giống chương trình đã có, hoặc cùng tên nhưng nhiều mã.
 */
export async function createPrograms(env: Env, actor: string, documentId: string): Promise<Response> {
  const document = await env.DB.prepare('SELECT s.university_id FROM documents d JOIN sources s ON s.id = d.source_id WHERE d.id = ?').bind(documentId).first<{ university_id: string }>();
  if (!document) throw notFound();
  const { results } = await env.DB.prepare("SELECT id, normalized, suggestions FROM staging_records WHERE document_id = ? AND status = 'needs_review' AND issues = '[\"new_program\"]'")
    .bind(documentId).all<{ id: string; normalized: string; suggestions: string }>();

  const groups = new Map<string, { record: NormalizedRecord; codes: Set<string | null>; staging: string[]; similar: boolean }>();
  for (const row of results) {
    const record = JSON.parse(row.normalized) as NormalizedRecord;
    const key = record.programType + '|' + record.normalizedName;
    const group = groups.get(key) ?? { record, codes: new Set(), staging: [], similar: false };
    group.codes.add(record.programCode);
    group.staging.push(row.id);
    group.similar ||= row.suggestions !== '[]';
    groups.set(key, group);
  }
  const accepted = [...groups.values()].filter((g) => !g.similar && g.codes.size === 1);
  const programs = accepted.map((g) => ({ id: crypto.randomUUID(), search: toSearchText(g.record.programName), ...g.record }));
  if (programs.length > 0) {
    const data = JSON.stringify(programs);
    await env.DB.batch([
      env.DB.prepare("INSERT INTO programs (id, university_id, type) SELECT value->>'id', ?, value->>'programType' FROM json_each(?)").bind(document.university_id, data),
      env.DB.prepare(`INSERT INTO program_names (program_id, name, normalized_name, search_text, from_year)
        SELECT value->>'id', value->>'programName', value->>'normalizedName', value->>'search', value->>'year' FROM json_each(?)`).bind(data),
      env.DB.prepare(`INSERT INTO program_codes (program_id, code, year)
        SELECT value->>'id', value->>'programCode', value->>'year' FROM json_each(?) WHERE value->>'programCode' IS NOT NULL`).bind(data),
      env.DB.prepare("UPDATE staging_records SET status = 'extracted' WHERE status = 'needs_review' AND id IN (SELECT value FROM json_each(?))")
        .bind(JSON.stringify(accepted.flatMap((g) => g.staging))),
      env.DB.prepare(`INSERT INTO audit_log (actor, action, entity_type, entity_id, detail)
        SELECT ?, 'program.create', 'program', value->>'id', json_object('document_id', ?) FROM json_each(?)`).bind(actor, documentId, data),
    ]);
  }
  return json({ created: programs.length, skipped: groups.size - programs.length });
}

type ReviewRow = { id: string; document_id: string; status: string; raw: string; overrides: string; normalized: string | null; issues: string; university_id: string };

/** Quyết định của quản trị viên cho một bản ghi. Sau đó bản ghi đi lại toàn bộ các bước kiểm tra. */
export async function resolveRecord(request: Request, env: Env, actor: string, id: string): Promise<Response> {
  const body = await readJson(request);
  const row = await env.DB.prepare(`SELECT r.id, r.document_id, r.status, r.raw, r.overrides, r.normalized, r.issues, s.university_id
    FROM staging_records r JOIN documents d ON d.id = r.document_id JOIN sources s ON s.id = d.source_id WHERE r.id = ?`).bind(id).first<ReviewRow>();
  if (!row) throw notFound();
  if (row.status === 'promoted') throw conflict('already_promoted');

  const action = requireText(body, 'action');
  const writes: Statement[] = [];
  const retry = (assignments = '', ...values: (string | number | null)[]) =>
    writes.push(env.DB.prepare("UPDATE staging_records SET status = 'extracted'" + assignments + ' WHERE id = ?').bind(...values, id));
  const record = row.normalized ? (JSON.parse(row.normalized) as NormalizedRecord) : null;
  const requireRecord = () => {
    if (!record) throw conflict('fix_fields_first');
    return record;
  };

  switch (action) {
    case 'retry':
      retry();
      break;
    case 'edit': {
      requireText(body, 'reason');
      const overrides = body.overrides;
      if (typeof overrides !== 'object' || overrides === null || Object.keys(overrides).some((key) => !EDITABLE.includes(key))) throw badRequest('invalid_overrides');
      retry(', overrides = ?', JSON.stringify({ ...JSON.parse(row.overrides), ...overrides }));
      break;
    }
    case 'accept_change':
      requireText(body, 'reason');
      if (row.issues !== '["conflict"]') throw conflict('no_conflict');
      retry(', accept_change = 1');
      break;
    case 'match': {
      const current = requireRecord();
      const programId = requireText(body, 'program_id');
      const knownName = await assertMatchAllowed(env, row, current, programId, body);
      if (!knownName) writes.push(insertName(env, programId, current));
      if (current.programCode) writes.push(insertCode(env, programId, current));
      retry(', forced_program_id = ?', programId);
      break;
    }
    case 'create_program': {
      const current = requireRecord();
      const programId = crypto.randomUUID();
      writes.push(...insertProgram(env, row.university_id, programId, current));
      if (body.related_program_id !== undefined) {
        const kind = requireText(body, 'relation');
        if (!RELATIONS.includes(kind)) throw badRequest('invalid_relation');
        writes.push(env.DB.prepare('INSERT INTO program_relations (program_id, related_program_id, kind, note) VALUES (?, ?, ?, ?)')
          .bind(programId, requireText(body, 'related_program_id'), kind, optionalText(body, 'reason')));
      }
      retry(', forced_program_id = ?', programId);
      break;
    }
    case 'reject':
    case 'unresolved':
      requireText(body, 'reason');
      writes.push(env.DB.prepare('UPDATE staging_records SET status = ? WHERE id = ?').bind(action === 'reject' ? 'rejected' : 'unresolved', id));
      break;
    default:
      throw badRequest('invalid_action');
  }
  writes.push(audit(env, actor, 'staging.' + action, 'staging_record', id, body));
  await env.DB.batch(writes);
  if (action !== 'reject' && action !== 'unresolved') await processDocument(env, row.document_id, actor, id);
  return json(await env.DB.prepare('SELECT id, status, issues, program_id, version_id FROM staging_records WHERE id = ?').bind(id).first());
}

/** Thiết kế 02: đổi tên cần lý do; hai mục tách biệt trong cùng năm không được gộp nếu không nêu lý do bỏ qua. */
async function assertMatchAllowed(env: Env, row: ReviewRow, record: NormalizedRecord, programId: string, body: Record<string, unknown>): Promise<boolean> {
  const program = await env.DB.prepare(`SELECT p.type, EXISTS (SELECT 1 FROM program_names n WHERE n.program_id = p.id AND n.normalized_name = ?) AS known_name
    FROM programs p WHERE p.id = ? AND p.university_id = ?`).bind(record.normalizedName, programId, row.university_id).first<{ type: ProgramType; known_name: number }>();
  if (!program) throw badRequest('unknown_program');
  if (!program.known_name || program.type !== record.programType) requireText(body, 'reason');

  const separate = await env.DB.prepare(`SELECT 1 AS found FROM staging_records r JOIN documents d ON d.id = r.document_id JOIN sources s ON s.id = d.source_id
    WHERE r.program_id = ? AND r.id <> ? AND r.status = 'promoted' AND s.university_id = ? AND r.normalized->>'year' = ?
      AND (r.normalized->>'normalizedName' <> ? OR r.normalized->>'programType' <> ?) LIMIT 1`)
    .bind(programId, row.id, row.university_id, record.year, record.normalizedName, record.programType).first();
  if (separate && !optionalText(body, 'override_reason')) throw conflict('announced_separately_same_year');
  return program.known_name === 1;
}

const VERSIONS_OF_DOCUMENT = "SELECT version_id FROM version_evidence WHERE document_id = ? AND relation = 'direct'";

const auditVersions = (env: Env, actor: string, action: string, documentId: string, status: string) =>
  env.DB.prepare(`INSERT INTO audit_log (actor, action, entity_type, entity_id, detail)
    SELECT ?, ?, 'result_version', id, json_object('document_id', ?) FROM result_versions WHERE status = ? AND id IN (${VERSIONS_OF_DOCUMENT})`)
    .bind(actor, action, documentId, status, documentId);

export async function verifyDocument(env: Env, actor: string, documentId: string): Promise<Response> {
  const waiting = await env.DB.prepare("SELECT 1 AS found FROM staging_records WHERE document_id = ? AND status = 'extracted' LIMIT 1").bind(documentId).first();
  if (waiting) throw conflict('processing_incomplete');
  const [, updated] = await env.DB.batch([
    auditVersions(env, actor, 'version.verify', documentId, 'candidate'),
    env.DB.prepare(`UPDATE result_versions SET status = 'verified' WHERE status = 'candidate' AND id IN (${VERSIONS_OF_DOCUMENT}) RETURNING id`).bind(documentId),
  ]);
  return json({ verified: updated.results.length });
}

export async function publishDocument(env: Env, actor: string, documentId: string): Promise<Response> {
  const replaced = `status = 'published' AND result_id IN (SELECT result_id FROM result_versions WHERE status = 'verified' AND id IN (${VERSIONS_OF_DOCUMENT}))`;
  const results = await env.DB.batch([
    auditVersions(env, actor, 'version.publish', documentId, 'verified'),
    env.DB.prepare(`INSERT INTO audit_log (actor, action, entity_type, entity_id, detail)
      SELECT ?, 'version.supersede', 'result_version', id, json_object('document_id', ?) FROM result_versions WHERE ${replaced}`).bind(actor, documentId, documentId),
    env.DB.prepare(`UPDATE result_versions SET status = 'superseded' WHERE ${replaced} RETURNING id`).bind(documentId),
    env.DB.prepare(`UPDATE result_versions SET status = 'published', published_at = ${NOW}
      WHERE status = 'verified' AND id IN (${VERSIONS_OF_DOCUMENT}) RETURNING id`).bind(documentId),
  ]);
  return json({ published: results[3].results.length, superseded: results[2].results.length });
}

export async function closeVersion(request: Request, env: Env, actor: string, id: string, status: 'rejected' | 'withdrawn'): Promise<Response> {
  const reason = requireText(await readJson(request), 'reason');
  const [updated] = await env.DB.batch([
    env.DB.prepare('UPDATE result_versions SET status = ?, note = ? WHERE id = ? RETURNING id').bind(status, reason, id),
    env.DB.prepare(`INSERT INTO audit_log (actor, action, entity_type, entity_id, detail)
      SELECT ?, ?, 'result_version', id, json_object('reason', ?) FROM result_versions WHERE id = ?`).bind(actor, 'version.' + status, reason, id),
  ]);
  if (updated.results.length === 0) throw notFound();
  return json({ id, status });
}

/** UniScore trích xuất hoặc nhập sai: tạo phiên bản ứng viên với bộ dòng đúng, giữ nguyên bản cũ. */
export async function fixVersion(request: Request, env: Env, actor: string, id: string): Promise<Response> {
  const body = await readJson(request);
  const reason = requireText(body, 'reason');
  const documentId = requireText(body, 'document_id');
  const version = await env.DB.prepare(`SELECT v.result_id, v.status, r.year, (SELECT MAX(version_no) FROM result_versions WHERE result_id = v.result_id) AS latest
    FROM result_versions v JOIN results r ON r.id = v.result_id WHERE v.id = ?`).bind(id).first<{ result_id: string; status: string; year: number; latest: number }>();
  if (!version) throw notFound();
  if (version.status !== 'published') throw conflict('version_not_published');
  const evidence = await env.DB.prepare('SELECT 1 AS found FROM version_evidence WHERE version_id = ? AND document_id = ?').bind(id, documentId).first();
  if (!evidence) throw badRequest('document_is_not_evidence');
  if (!Array.isArray(body.lines) || body.lines.length === 0) throw badRequest('invalid_lines');

  const lines = body.lines.flatMap((line) => {
    // Dùng lại K1 để đọc điểm, thang và tổ hợp; các chiều của kết quả đã cố định.
    const { record, issues } = checkRecord(
      { ...line, program_name: 'x', program_type: PROGRAM_TYPES[0], year: version.year, method: 'x', round: 'x', score_type: 'cutoff' },
      { defaultRoundId: null, defaultProgramType: null, methodIds: new Set(['x']), roundIds: new Set(['x']), currentYear: version.year },
    );
    if (!record) throw new HttpError(400, issues[0]);
    return linesOf(record);
  });
  const next = crypto.randomUUID();
  await env.DB.batch([
    env.DB.prepare("INSERT INTO result_versions (id, result_id, version_no, change_reason, note) VALUES (?, ?, ?, 'uniscore_fix', ?)").bind(next, version.result_id, version.latest + 1, reason),
    upsertLines(env, next, lines),
    inheritEvidence(env, next, id),
    attachDirectEvidence(env, next, documentId),
    audit(env, actor, 'version.fix', 'result_version', next, { previous: id, reason }),
  ]);
  return json({ id: next }, 201);
}
