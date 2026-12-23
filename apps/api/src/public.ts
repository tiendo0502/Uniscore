import { toSearchText } from './domain/normalize.ts';
import type { Env, SqlValue } from './env.ts';
import { badRequest, json, notFound } from './http.ts';
import { parseLines } from './process.ts';

const PAGE_SIZE = 20;
const cached = (data: unknown) => json(data, 200, { 'cache-control': 'public, max-age=300' });

const NAME_IN_YEAR = `COALESCE(
  (SELECT name FROM program_names n WHERE n.program_id = p.id AND n.from_year <= r.year ORDER BY from_year DESC, id DESC LIMIT 1),
  (SELECT name FROM program_names n WHERE n.program_id = p.id ORDER BY from_year, id LIMIT 1))`;
const LINES = `(SELECT json_group_array(json_object('combination', combination, 'group', group_name, 'scoreMilli', score_milli, 'scaleMilli', scale_milli,
  'isConverted', is_converted, 'quota', quota, 'secondary', secondary)) FROM (SELECT * FROM score_lines WHERE version_id = v.id ORDER BY combination, group_name))`;

/** Từ khóa đã qua toSearchText nên không còn ký tự đại diện của LIKE. */
const likePattern = (word: string) => '%' + word + '%';

export async function meta(env: Env): Promise<Response> {
  const [methods, rounds, years] = await Promise.all([
    env.DB.prepare('SELECT id, name FROM methods ORDER BY sort').all(),
    env.DB.prepare('SELECT id, name FROM rounds ORDER BY sort').all(),
    env.DB.prepare("SELECT DISTINCT r.year FROM results r JOIN result_versions v ON v.result_id = r.id AND v.status = 'published' WHERE r.score_type = 'cutoff' ORDER BY r.year DESC").all<{ year: number }>(),
  ]);
  return cached({ methods: methods.results, rounds: rounds.results, years: years.results.map((y) => y.year) });
}

/** Tra cứu điểm chuẩn đã xuất bản. Tìm được bằng tên không dấu, tên cũ và mã. */
export async function search(url: URL, env: Env): Promise<Response> {
  const query = url.searchParams;
  const where = ["r.score_type = 'cutoff'"];
  const values: SqlValue[] = [];

  const words = toSearchText((query.get('q') ?? '').slice(0, 100)).split(' ').filter(Boolean).slice(0, 8);
  for (const word of words) {
    where.push(`(u.search_text LIKE ? OR EXISTS (SELECT 1 FROM program_names n WHERE n.program_id = p.id AND n.search_text LIKE ?)
      OR EXISTS (SELECT 1 FROM program_codes c WHERE c.program_id = p.id AND c.code LIKE ?))`);
    values.push(likePattern(word), likePattern(word), likePattern(word));
  }
  const year = query.get('year');
  if (year) {
    if (!/^\d{4}$/.test(year)) throw badRequest('invalid_year');
    where.push('r.year = ?');
    values.push(Number(year));
  }
  if (query.get('method')) {
    where.push('r.method_id = ?');
    values.push(query.get('method'));
  }
  if (query.get('university')) {
    where.push('u.slug = ?');
    values.push(query.get('university'));
  }
  const page = Number(query.get('page') ?? 1);
  if (!Number.isInteger(page) || page < 1 || page > 500) throw badRequest('invalid_page');

  const { results } = await env.DB.prepare(`
    SELECT p.id AS program_id, p.type, u.name AS university, u.slug AS university_slug, r.year, m.name AS method, o.name AS round, c.name AS campus,
      ${NAME_IN_YEAR} AS program, ${LINES} AS lines
    FROM results r
      JOIN result_versions v ON v.result_id = r.id AND v.status = 'published'
      JOIN programs p ON p.id = r.program_id JOIN universities u ON u.id = p.university_id
      JOIN methods m ON m.id = r.method_id JOIN rounds o ON o.id = r.round_id LEFT JOIN campuses c ON c.id = r.campus_id
    WHERE ${where.join(' AND ')}
    ORDER BY r.year DESC, u.name, program, m.sort, o.sort, r.id LIMIT ? OFFSET ?`)
    .bind(...values, PAGE_SIZE + 1, (page - 1) * PAGE_SIZE).all<Record<string, unknown> & { lines: string }>();
  return cached({
    results: results.slice(0, PAGE_SIZE).map((row) => ({ ...row, lines: parseLines(row.lines) })),
    page,
    has_more: results.length > PAGE_SIZE,
  });
}

export async function listUniversities(env: Env): Promise<Response> {
  const { results } = await env.DB.prepare('SELECT slug, name, province FROM universities ORDER BY name').all();
  return cached({ universities: results });
}

export async function getUniversity(env: Env, slug: string): Promise<Response> {
  const university = await env.DB.prepare('SELECT id, slug, name, province, website FROM universities WHERE slug = ?').bind(slug).first();
  if (!university) throw notFound();
  const { id, ...details } = university;
  const { results } = await env.DB.prepare(`
    SELECT p.id, p.type, (SELECT name FROM program_names n WHERE n.program_id = p.id ORDER BY from_year DESC, id DESC LIMIT 1) AS name
    FROM programs p WHERE p.university_id = ? AND EXISTS (
      SELECT 1 FROM results r JOIN result_versions v ON v.result_id = r.id WHERE r.program_id = p.id AND r.score_type = 'cutoff' AND v.status = 'published')
    ORDER BY name`).bind(id as string).all();
  return cached({ university: details, programs: results });
}

export async function getProgram(env: Env, id: string): Promise<Response> {
  const program = await env.DB.prepare(`SELECT p.id, p.type, u.name AS university, u.slug AS university_slug,
      (SELECT name FROM program_names n WHERE n.program_id = p.id ORDER BY from_year DESC, n.id DESC LIMIT 1) AS name
    FROM programs p JOIN universities u ON u.id = p.university_id WHERE p.id = ?`).bind(id).first();
  if (!program) throw notFound();

  const [results, names, relations] = await Promise.all([
    // Bản bị gỡ mà chưa có bản thay thế vẫn trả về dưới dạng "đang rà soát", không kèm điểm.
    env.DB.prepare(`
      SELECT r.year, r.method_id, m.name AS method, o.name AS round, c.name AS campus, ${NAME_IN_YEAR} AS program_name,
        v.status, v.version_no, v.change_reason, v.published_at, ${LINES} AS lines,
        (SELECT json_group_array(json_object('title', d.title, 'url', d.url, 'collected_at', d.collected_at))
          FROM version_evidence e JOIN documents d ON d.id = e.document_id JOIN sources s ON s.id = d.source_id
          WHERE e.version_id = v.id AND s.is_official = 1) AS evidence
      FROM results r JOIN programs p ON p.id = r.program_id
        JOIN result_versions v ON v.id = (SELECT id FROM result_versions x WHERE x.result_id = r.id AND x.status IN ('published', 'withdrawn')
          ORDER BY x.status = 'published' DESC, x.version_no DESC LIMIT 1)
        JOIN methods m ON m.id = r.method_id JOIN rounds o ON o.id = r.round_id LEFT JOIN campuses c ON c.id = r.campus_id
      WHERE r.program_id = ? AND r.score_type = 'cutoff'
      ORDER BY r.year DESC, m.sort, o.sort, c.name`).bind(id).all<Record<string, unknown> & { status: string; lines: string; evidence: string }>(),
    env.DB.prepare('SELECT name, from_year FROM program_names WHERE program_id = ? ORDER BY from_year, id').bind(id).all(),
    env.DB.prepare(`SELECT x.kind, x.program_id = ? AS is_subject, q.id AS program_id,
        (SELECT name FROM program_names n WHERE n.program_id = q.id ORDER BY from_year DESC, n.id DESC LIMIT 1) AS name
      FROM program_relations x JOIN programs q ON q.id = CASE WHEN x.program_id = ? THEN x.related_program_id ELSE x.program_id END
      WHERE (x.program_id = ? OR x.related_program_id = ?) AND x.kind <> 'maybe_related'`).bind(id, id, id, id).all<Record<string, unknown>>(),
  ]);
  if (results.results.length === 0) throw notFound();

  return cached({
    program,
    names: names.results,
    relations: relations.results.map((r) => ({ ...r, is_subject: r.is_subject === 1 })),
    results: results.results.map(({ status, lines, evidence, ...row }) =>
      status === 'published'
        ? { ...row, under_review: false, lines: parseLines(lines), evidence: JSON.parse(evidence) }
        : { ...row, under_review: true, lines: [], evidence: [] }),
  });
}
