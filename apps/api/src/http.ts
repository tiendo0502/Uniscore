export class HttpError extends Error {
  status: number;
  code: string;
  constructor(status: number, code: string) {
    super(code);
    this.status = status;
    this.code = code;
  }
}

export const badRequest = (code: string) => new HttpError(400, code);
export const notFound = () => new HttpError(404, 'not_found');
export const conflict = (code: string) => new HttpError(409, code);

export function json(data: unknown, status = 200, headers: Record<string, string> = {}): Response {
  return new Response(JSON.stringify(data), { status, headers: { 'content-type': 'application/json; charset=utf-8', ...headers } });
}

export type Body = Record<string, unknown>;
const MAX_BODY_BYTES = 1_000_000;

export async function readJson(request: Request): Promise<Body> {
  if (!request.headers.get('content-type')?.startsWith('application/json')) throw new HttpError(415, 'json_required');
  if (Number(request.headers.get('content-length') ?? 0) > MAX_BODY_BYTES) throw new HttpError(413, 'body_too_large');
  const text = await request.text();
  if (text.length > MAX_BODY_BYTES) throw new HttpError(413, 'body_too_large');
  let value: unknown;
  try {
    value = JSON.parse(text);
  } catch {
    throw badRequest('invalid_json');
  }
  if (typeof value !== 'object' || value === null || Array.isArray(value)) throw badRequest('object_required');
  return value as Body;
}

export function requireText(source: Body, key: string, maxLength = 500): string {
  const value = source[key];
  if (typeof value !== 'string' || value.trim() === '' || value.length > maxLength) throw badRequest('invalid_' + key);
  return value.trim();
}

export function optionalText(source: Body, key: string, maxLength = 500): string | null {
  return source[key] === undefined || source[key] === null || source[key] === '' ? null : requireText(source, key, maxLength);
}

export function requireUrl(source: Body, key: string): string {
  const value = requireText(source, key, 2000);
  if (!URL.canParse(value) || !/^https?:$/.test(new URL(value).protocol)) throw badRequest('invalid_' + key);
  return value;
}

/** Lỗi do trigger hoặc ràng buộc của schema được trả về thành 409, không lộ câu SQL. */
export function toHttpError(error: unknown): HttpError | null {
  if (error instanceof HttpError) return error;
  const message = error instanceof Error ? error.message : '';
  const rule = /invalid_transition|missing_official_evidence|empty_version|version_locked|history_is_immutable/.exec(message);
  if (rule) return conflict(rule[0]);
  if (/UNIQUE constraint failed/.test(message)) return conflict('already_exists');
  if (/FOREIGN KEY constraint failed/.test(message)) return badRequest('unknown_reference');
  if (/CHECK constraint failed/.test(message)) return badRequest('invalid_value');
  return null;
}
