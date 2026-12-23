import { checkRecord } from './domain/checks.ts';
import type { NormalizedRecord, RawRow } from './domain/checks.ts';
import { decide, linesOf, unusualChange } from './domain/decide.ts';
import type { ExistingVersion, Line } from './domain/decide.ts';
import { matchProgram } from './domain/match.ts';
import type { KnownProgram } from './domain/match.ts';
import { normalizeName } from './domain/normalize.ts';
import type { Env, Statement } from './env.ts';
import { notFound } from './http.ts';

/** Gói miễn phí của D1 giới hạn 50 truy vấn mỗi lần gọi Worker; mỗi bản ghi dùng tối đa khoảng 12. */
const RECORDS_PER_CALL = 3;

export function audit(env: Env, actor: string, action: string, type: string, id: string, detail: unknown = {}): Statement {
  return env.DB.prepare('INSERT INTO audit_log (actor, action, entity_type, entity_id, detail) VALUES (?, ?, ?, ?, ?)')
    .bind(actor, action, type, id, JSON.stringify(detail));
}

const LINES_JSON = `(SELECT json_group_array(json_object(
  'combination', combination, 'group', group_name, 'scoreMilli', score_milli, 'scaleMilli', scale_milli,
  'isConverted', is_converted, 'quota', quota, 'secondary', secondary)) FROM score_lines WHERE version_id = v.id)`;

export function parseLines(value: string): Line[] {
  return (JSON.parse(value) as (Omit<Line, 'isConverted'> & { isConverted: number })[])
    .map((line) => ({ ...line, isConverted: line.isConverted === 1 }));
}

export function upsertLines(env: Env, versionId: string, lines: Line[]): Statement {
  return env.DB.prepare(`
    INSERT INTO score_lines (version_id, combination, group_name, score_milli, scale_milli, is_converted, quota, secondary)
    SELECT ?, value->>'combination', value->>'group', value->>'scoreMilli', value->>'scaleMilli', value->>'isConverted', value->>'quota', value->>'secondary'
    FROM json_each(?) WHERE true
    ON CONFLICT (version_id, COALESCE(combination, ''), COALESCE(group_name, '')) DO UPDATE SET
      score_milli = excluded.score_milli, scale_milli = excluded.scale_milli, is_converted = excluded.is_converted,
      quota = excluded.quota, secondary = excluded.secondary`).bind(versionId, JSON.stringify(lines));
}

export function attachDirectEvidence(env: Env, versionId: string, documentId: string): Statement {
  return env.DB.prepare(`INSERT INTO version_evidence (version_id, document_id, relation) VALUES (?, ?, 'direct')
    ON CONFLICT (version_id, document_id) DO UPDATE SET relation = 'direct'`).bind(versionId, documentId);
}

export function inheritEvidence(env: Env, versionId: string, previousId: string): Statement {
  return env.DB.prepare("INSERT INTO version_evidence (version_id, document_id, relation) SELECT ?, document_id, 'inherited' FROM version_evidence WHERE version_id = ?")
    .bind(versionId, previousId);
}

type DocumentContext = {
  id: string; is_correction: number; university_id: string; is_official: number;
  default_round_id: string | null; default_program_type: string | null;
};
type StagingRow = { id: string; raw: string; overrides: string; forced_program_id: string | null; accept_change: number };

/** Đưa các bản ghi đang chờ qua K1, ghép nối, K2 rồi tạo phiên bản ứng viên. Gọi lặp lại đến khi remaining = 0. */
export async function processDocument(env: Env, documentId: string, actor: string, recordId: string | null = null) {
  const document = await env.DB.prepare(`
    SELECT d.id, d.is_correction, s.university_id, s.is_official, s.default_round_id, s.default_program_type
    FROM documents d JOIN sources s ON s.id = d.source_id WHERE d.id = ?`).bind(documentId).first<DocumentContext>();
  if (!document) throw notFound();

  const [records, references, campuses, programs] = await Promise.all([
    env.DB.prepare(`SELECT id, raw, overrides, forced_program_id, accept_change FROM staging_records
      WHERE document_id = ? AND status = 'extracted' AND (? IS NULL OR id = ?) ORDER BY row_index LIMIT ?`)
      .bind(documentId, recordId, recordId, RECORDS_PER_CALL).all<StagingRow>(),
    env.DB.prepare("SELECT 'method' AS kind, id FROM methods UNION ALL SELECT 'round', id FROM rounds").all<{ kind: string; id: string }>(),
    env.DB.prepare('SELECT id, normalized_name FROM campuses WHERE university_id = ?').bind(document.university_id).all<{ id: string; normalized_name: string }>(),
    env.DB.prepare(`SELECT p.id, p.type,
        (SELECT json_group_array(DISTINCT normalized_name) FROM program_names WHERE program_id = p.id) AS names,
        (SELECT json_group_array(DISTINCT code) FROM program_codes WHERE program_id = p.id) AS codes
      FROM programs p WHERE p.university_id = ?`)
      .bind(document.university_id).all<{ id: string; type: KnownProgram['type']; names: string; codes: string }>(),
  ]);

  const ids = (kind: string) => new Set(references.results.filter((r) => r.kind === kind).map((r) => r.id));
  const context = {
    document,
    actor,
    methodIds: ids('method'),
    roundIds: ids('round'),
    campuses: new Map(campuses.results.map((c) => [c.normalized_name, c.id])),
    programs: programs.results.map((p) => ({ ...p, names: JSON.parse(p.names), codes: JSON.parse(p.codes) }) as KnownProgram),
  };

  const outcomes = { promoted: 0, needs_review: 0, unresolved: 0 };
  for (const record of records.results) outcomes[await processRecord(env, record, context)] += 1;

  const left = await env.DB.prepare("SELECT COUNT(*) AS n FROM staging_records WHERE document_id = ? AND status = 'extracted'").bind(documentId).first<{ n: number }>();
  return { ...outcomes, remaining: left?.n ?? 0 };
}

type Context = {
  document: DocumentContext; actor: string; methodIds: Set<string>; roundIds: Set<string>;
  campuses: Map<string, string>; programs: KnownProgram[];
};

async function processRecord(env: Env, row: StagingRow, context: Context): Promise<'promoted' | 'needs_review' | 'unresolved'> {
  const { document } = context;
  const hold = async (status: 'needs_review' | 'unresolved', issues: string[], record: NormalizedRecord | null, extra: { suggestions?: string[]; programId?: string } = {}) => {
    await env.DB.prepare('UPDATE staging_records SET status = ?, issues = ?, normalized = ?, suggestions = ?, program_id = ? WHERE id = ?')
      .bind(status, JSON.stringify(issues), record && JSON.stringify(record), JSON.stringify(extra.suggestions ?? []), extra.programId ?? null, row.id).run();
    return status;
  };

  const raw: RawRow = { ...JSON.parse(row.raw), ...JSON.parse(row.overrides) };
  const { record, issues } = checkRecord(raw, {
    defaultRoundId: document.default_round_id,
    defaultProgramType: document.default_program_type,
    methodIds: context.methodIds,
    roundIds: context.roundIds,
    currentYear: new Date().getUTCFullYear(),
  });
  if (document.is_official !== 1) return hold('unresolved', ['unofficial_source'], record);
  if (!record) return hold('needs_review', issues, null);

  const campusId = record.campus === null ? null : context.campuses.get(normalizeName(record.campus));
  if (campusId === undefined) return hold('needs_review', ['unknown_campus'], record);

  let programId = row.forced_program_id;
  if (!programId) {
    const match = matchProgram(record, context.programs);
    if (match.kind === 'review') return hold('needs_review', [match.reason], record, { suggestions: match.suggestions });
    programId = match.programId;
  }

  const [versions, previousYear] = await Promise.all([
    env.DB.prepare(`SELECT r.id AS result_id, v.id, v.status, v.version_no, ${LINES_JSON} AS lines
      FROM results r LEFT JOIN result_versions v ON v.result_id = r.id
      WHERE r.program_id = ? AND r.year = ? AND r.method_id = ? AND r.round_id = ? AND COALESCE(r.campus_id, '') = ? AND r.score_type = ?
      ORDER BY v.version_no`)
      .bind(programId, record.year, record.methodId, record.roundId, campusId ?? '', record.scoreType)
      .all<{ result_id: string; id: string | null; status: string; version_no: number; lines: string }>(),
    env.DB.prepare(`SELECT ${LINES_JSON} AS lines FROM results r JOIN result_versions v ON v.result_id = r.id AND v.status = 'published'
      WHERE r.program_id = ? AND r.year = ? AND r.method_id = ? AND r.round_id = ? AND COALESCE(r.campus_id, '') = ? AND r.score_type = ?`)
      .bind(programId, record.year - 1, record.methodId, record.roundId, campusId ?? '', record.scoreType).first<{ lines: string }>(),
  ]);

  const history = versions.results.filter((v) => v.id !== null);
  const existing = (...statuses: string[]): ExistingVersion | null => {
    const found = history.find((v) => statuses.includes(v.status));
    return found ? { id: found.id!, status: found.status as ExistingVersion['status'], lines: parseLines(found.lines) } : null;
  };
  const published = existing('published');
  const incoming = linesOf(record);
  const decision = decide({
    published,
    open: existing('candidate', 'verified'),
    hasHistory: history.length > 0,
    incoming,
    isCorrection: document.is_correction === 1 || row.accept_change === 1,
  });
  if (decision.kind === 'review') return hold('needs_review', [decision.reason], record, { programId });

  const previousLines = previousYear ? parseLines(previousYear.lines) : [];
  const warnings = incoming.some((line) => unusualChange(line, previousLines)) ? ['unusual_change'] : [];

  const writes: Statement[] = [];
  let versionId: string;
  if (decision.kind === 'new_version') {
    versionId = crypto.randomUUID();
    let resultId = versions.results[0]?.result_id;
    if (!resultId) {
      resultId = crypto.randomUUID();
      writes.push(env.DB.prepare('INSERT INTO results (id, program_id, year, method_id, round_id, campus_id, score_type) VALUES (?, ?, ?, ?, ?, ?, ?)')
        .bind(resultId, programId, record.year, record.methodId, record.roundId, campusId, record.scoreType));
    }
    writes.push(env.DB.prepare('INSERT INTO result_versions (id, result_id, version_no, change_reason) VALUES (?, ?, ?, ?)')
      .bind(versionId, resultId, (history.at(-1)?.version_no ?? 0) + 1, decision.reason));
    if (published) writes.push(inheritEvidence(env, versionId, published.id));
  } else {
    versionId = decision.versionId;
  }
  if (decision.kind !== 'attach_evidence') writes.push(upsertLines(env, versionId, decision.lines));
  writes.push(attachDirectEvidence(env, versionId, document.id));
  if (record.programCode) {
    writes.push(env.DB.prepare('INSERT OR IGNORE INTO program_codes (program_id, code, year) VALUES (?, ?, ?)').bind(programId, record.programCode, record.year));
  }
  writes.push(
    env.DB.prepare("UPDATE staging_records SET status = 'promoted', issues = '[]', suggestions = '[]', normalized = ?, warnings = ?, program_id = ?, version_id = ? WHERE id = ?")
      .bind(JSON.stringify(record), JSON.stringify(warnings), programId, versionId, row.id),
    audit(env, context.actor, 'staging.promote', 'staging_record', row.id, { decision: decision.kind, version_id: versionId }),
  );
  await env.DB.batch(writes);
  return 'promoted';
}
