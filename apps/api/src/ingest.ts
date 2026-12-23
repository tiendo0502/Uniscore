import type { Env } from './env.ts';
import { HttpError, badRequest, conflict, json, notFound, optionalText, readJson, requireText, requireUrl } from './http.ts';
import { audit, processDocument } from './process.ts';

const ACTOR = 'crawler';
const MAX_FILE_BYTES = 25_000_000;
const MAX_ROWS = 500;

export async function startRun(request: Request, env: Env): Promise<Response> {
  const body = await readJson(request);
  const id = crypto.randomUUID();
  await env.DB.prepare('INSERT INTO crawl_runs (id, source_id) VALUES (?, ?)').bind(id, requireText(body, 'source_id')).run();
  return json({ id }, 201);
}

export async function finishRun(request: Request, env: Env, id: string): Promise<Response> {
  const body = await readJson(request);
  const count = (key: string) => {
    const value = body[key];
    if (!Number.isInteger(value) || (value as number) < 0) throw badRequest('invalid_' + key);
    return value as number;
  };
  const status = requireText(body, 'status');
  if (status !== 'succeeded' && status !== 'failed') throw badRequest('invalid_status');
  const { meta } = await env.DB.prepare(`UPDATE crawl_runs SET status = ?, documents = ?, rows = ?, errors = ?, message = ?,
      finished_at = strftime('%Y-%m-%dT%H:%M:%SZ', 'now') WHERE id = ? AND status = 'running'`)
    .bind(status, count('documents'), count('rows'), count('errors'), optionalText(body, 'message', 2000), id).run();
  if (meta.changes === 0) throw notFound();
  return json({ ok: true });
}

/** Nhận file gốc. R2 tự đối chiếu sha256 nên Worker không phải đọc hết file. */
export async function uploadDocument(request: Request, env: Env): Promise<Response> {
  const query = Object.fromEntries(new URL(request.url).searchParams);
  const sourceId = requireText(query, 'source_id');
  const url = requireUrl(query, 'url');
  const title = requireText(query, 'title');
  const kind = requireText(query, 'kind');
  const sha256 = requireText(query, 'sha256');
  if (kind !== 'html' && kind !== 'pdf') throw badRequest('invalid_kind');
  if (!/^[0-9a-f]{64}$/.test(sha256)) throw badRequest('invalid_sha256');
  const size = Number(request.headers.get('content-length') ?? 0);
  if (!request.body || size <= 0) throw badRequest('empty_file');
  if (size > MAX_FILE_BYTES) throw new HttpError(413, 'file_too_large');

  const source = await env.DB.prepare('SELECT id FROM sources WHERE id = ?').bind(sourceId).first();
  if (!source) throw badRequest('unknown_source');
  const existing = await env.DB.prepare('SELECT id, status FROM documents WHERE source_id = ? AND url = ? AND sha256 = ?').bind(sourceId, url, sha256).first();
  if (existing) return json(existing);

  const id = crypto.randomUUID();
  const key = 'documents/' + encodeURIComponent(sourceId) + '/' + sha256 + '.' + kind;
  await env.DOCS.put(key, request.body, { sha256, httpMetadata: { contentType: kind === 'pdf' ? 'application/pdf' : 'text/html' } });
  await env.DB.batch([
    env.DB.prepare('INSERT INTO documents (id, source_id, run_id, url, title, kind, sha256, r2_key, is_correction) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)')
      .bind(id, sourceId, query.run_id || null, url, title, kind, sha256, key, query.is_correction === '1' ? 1 : 0),
    audit(env, ACTOR, 'document.collect', 'document', id, { url, sha256 }),
  ]);
  return json({ id, status: 'collected' }, 201);
}

/** Nhận các dòng đã trích xuất theo từng phần. Gửi lại cùng một phần không tạo bản ghi trùng. */
export async function submitRows(request: Request, env: Env, documentId: string): Promise<Response> {
  const body = await readJson(request);
  const document = await env.DB.prepare('SELECT status FROM documents WHERE id = ?').bind(documentId).first<{ status: string }>();
  if (!document) throw notFound();
  if (document.status === 'extracted') throw conflict('already_extracted');

  const error = optionalText(body, 'error', 2000);
  if (error) {
    await env.DB.batch([
      env.DB.prepare("UPDATE documents SET status = 'extract_failed', error = ? WHERE id = ?").bind(error, documentId),
      audit(env, ACTOR, 'document.extract_failed', 'document', documentId, { error }),
    ]);
    return json({ ok: true });
  }

  const { rows, offset = 0, final = false, skipped_rows: skipped = 0 } = body;
  if (!Array.isArray(rows) || rows.length > MAX_ROWS) throw badRequest('invalid_rows');
  if (!rows.every((row) => typeof row === 'object' && row !== null && !Array.isArray(row))) throw badRequest('invalid_rows');
  if (!Number.isInteger(offset) || (offset as number) < 0) throw badRequest('invalid_offset');
  if (!Number.isInteger(skipped) || (skipped as number) < 0) throw badRequest('invalid_skipped_rows');

  const items = rows.map((raw, i) => ({ id: crypto.randomUUID(), index: (offset as number) + i, raw: JSON.stringify(raw) }));
  const writes = [
    env.DB.prepare(`INSERT OR IGNORE INTO staging_records (id, document_id, row_index, raw)
      SELECT value->>'id', ?, value->>'index', value->>'raw' FROM json_each(?)`).bind(documentId, JSON.stringify(items)),
  ];
  if (final === true) {
    writes.push(
      env.DB.prepare("UPDATE documents SET status = 'extracted', error = NULL, skipped_rows = ? WHERE id = ?").bind(skipped as number, documentId),
      audit(env, ACTOR, 'document.extract', 'document', documentId, { rows: (offset as number) + rows.length, skipped }),
    );
  }
  await env.DB.batch(writes);
  return json({ ok: true });
}

export async function processNext(env: Env, documentId: string): Promise<Response> {
  return json(await processDocument(env, documentId, ACTOR));
}
