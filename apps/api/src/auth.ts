import type { Env } from './env.ts';
import { HttpError } from './http.ts';

const unauthorized = () => new HttpError(401, 'unauthorized');
const encoder = new TextEncoder();

type Jwk = JsonWebKey & { kid?: string };
const JWKS_TTL_MS = 60 * 60 * 1000;
let jwksCache: { url: string; keys: Jwk[]; expires: number } | null = null;

async function accessKey(teamDomain: string, kid: string): Promise<Jwk | undefined> {
  const url = 'https://' + teamDomain + '/cdn-cgi/access/certs';
  const cached = jwksCache?.url === url && jwksCache.expires > Date.now() ? jwksCache.keys : null;
  const hit = cached?.find((key) => key.kid === kid);
  if (hit) return hit;
  const response = await fetch(url);
  if (!response.ok) throw new HttpError(503, 'access_keys_unavailable');
  const { keys } = (await response.json()) as { keys: Jwk[] };
  jwksCache = { url, keys, expires: Date.now() + JWKS_TTL_MS };
  return keys.find((key) => key.kid === kid);
}

function decodePart(part: string): Uint8Array<ArrayBuffer> {
  const binary = atob(part.replaceAll('-', '+').replaceAll('_', '/'));
  return Uint8Array.from(binary, (char) => char.charCodeAt(0));
}

function decodeJson(part: string): Record<string, unknown> {
  return JSON.parse(new TextDecoder().decode(decodePart(part)));
}

/** Xác minh JWT do Cloudflare Access ký và trả về email. */
export async function verifyAccessToken(token: string, teamDomain: string, audience: string): Promise<string> {
  const parts = token.split('.');
  if (parts.length !== 3) throw unauthorized();
  let header, claims, signature;
  try {
    header = decodeJson(parts[0]);
    claims = decodeJson(parts[1]);
    signature = decodePart(parts[2]);
  } catch {
    throw unauthorized();
  }
  if (header.alg !== 'RS256' || typeof header.kid !== 'string') throw unauthorized();
  const jwk = await accessKey(teamDomain, header.kid);
  if (!jwk) throw unauthorized();
  const key = await crypto.subtle.importKey('jwk', jwk, { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' }, false, ['verify']);
  const valid = await crypto.subtle.verify('RSASSA-PKCS1-v1_5', key, signature, encoder.encode(parts[0] + '.' + parts[1]));

  const now = Date.now() / 1000;
  const audiences = Array.isArray(claims.aud) ? claims.aud : [claims.aud];
  const accepted =
    valid &&
    audiences.includes(audience) &&
    claims.iss === 'https://' + teamDomain &&
    typeof claims.exp === 'number' && claims.exp > now &&
    (typeof claims.nbf !== 'number' || claims.nbf <= now + 30) &&
    typeof claims.email === 'string';
  if (!accepted) throw unauthorized();
  return (claims.email as string).toLowerCase();
}

const LOCAL_HOSTS = ['localhost', '127.0.0.1'];

/** Trên máy, trang quản trị chạy ở cổng khác với API nên chỉ so tên máy. */
function isSameSite(origin: string, url: URL): boolean {
  if (origin === url.origin) return true;
  return LOCAL_HOSTS.includes(url.hostname) && URL.canParse(origin) && LOCAL_HOSTS.includes(new URL(origin).hostname);
}

export async function requireAdmin(request: Request, env: Env): Promise<string> {
  const url = new URL(request.url);
  const token = request.headers.get('cf-access-jwt-assertion');
  let email: string;
  if (token && env.ACCESS_TEAM_DOMAIN && env.ACCESS_AUD) {
    email = await verifyAccessToken(token, env.ACCESS_TEAM_DOMAIN, env.ACCESS_AUD);
  } else if (env.DEV_ADMIN_EMAIL && LOCAL_HOSTS.includes(url.hostname)) {
    email = env.DEV_ADMIN_EMAIL.toLowerCase();
  } else {
    throw unauthorized();
  }

  // Cookie của Access được trình duyệt tự gửi, nên thao tác ghi phải đến từ đúng trang quản trị.
  if (request.method !== 'GET') {
    const origin = request.headers.get('origin');
    if (origin !== null && !isSameSite(origin, url)) throw new HttpError(403, 'cross_origin');
    if (request.headers.get('sec-fetch-site') === 'cross-site') throw new HttpError(403, 'cross_origin');
  }

  const admin = await env.DB.prepare('SELECT email FROM admins WHERE email = ? AND active = 1').bind(email).first();
  if (!admin) throw new HttpError(403, 'not_an_admin');
  return email;
}

export async function requireCrawler(request: Request, env: Env): Promise<void> {
  const given = /^Bearer (.+)$/.exec(request.headers.get('authorization') ?? '')?.[1];
  if (!env.INGEST_TOKEN || !given) throw unauthorized();
  const [a, b] = await Promise.all(
    [given, env.INGEST_TOKEN].map(async (value) => new Uint8Array(await crypto.subtle.digest('SHA-256', encoder.encode(value)))),
  );
  if (a.reduce((diff, byte, i) => diff | (byte ^ b[i]), 0) !== 0) throw unauthorized();
}
