import * as admin from './admin.ts';
import { requireAdmin, requireCrawler } from './auth.ts';
import type { Env } from './env.ts';
import { HttpError, json, notFound, toHttpError } from './http.ts';
import * as ingest from './ingest.ts';
import { processDocument } from './process.ts';
import * as publicApi from './public.ts';

const PUBLIC_HEADERS = { 'access-control-allow-origin': '*' };

async function route(request: Request, env: Env): Promise<Response> {
  const url = new URL(request.url);
  let segments: string[];
  try {
    segments = url.pathname.split('/').filter(Boolean).map(decodeURIComponent);
  } catch {
    throw notFound();
  }
  const [area, resource = '', id = '', action = '', ...rest] = segments;
  if (rest.length > 0) throw notFound();
  // Ví dụ "POST documents/:id/verify".
  const key = [request.method, [resource, id && ':id', action].filter(Boolean).join('/')].join(' ');

  if (area === 'v1') {
    switch (key) {
      case 'GET meta': return publicApi.meta(env);
      case 'GET search': return publicApi.search(url, env);
      case 'GET universities': return publicApi.listUniversities(env);
      case 'GET universities/:id': return publicApi.getUniversity(env, id);
      case 'GET programs/:id': return publicApi.getProgram(env, id);
    }
  } else if (area === 'ingest') {
    await requireCrawler(request, env);
    switch (key) {
      case 'POST runs': return ingest.startRun(request, env);
      case 'POST runs/:id/finish': return ingest.finishRun(request, env, id);
      case 'PUT documents': return ingest.uploadDocument(request, env);
      case 'POST documents/:id/rows': return ingest.submitRows(request, env, id);
      case 'POST documents/:id/process': return ingest.processNext(env, id);
    }
  } else if (area === 'admin') {
    const actor = await requireAdmin(request, env);
    switch (key) {
      case 'GET me': return json({ email: actor });
      case 'GET catalog': return admin.listCatalog(env);
      case 'POST universities': return admin.createUniversity(request, env, actor);
      case 'POST universities/:id/campuses': return admin.createCampus(request, env, actor, id);
      case 'POST sources': return admin.createSource(request, env, actor);
      case 'GET documents': return admin.listDocuments(env);
      case 'GET documents/:id': return admin.getDocument(env, id);
      case 'POST documents/:id/process': return json(await processDocument(env, id, actor));
      case 'POST documents/:id/create-programs': return admin.createPrograms(env, actor, id);
      case 'POST documents/:id/verify': return admin.verifyDocument(env, actor, id);
      case 'POST documents/:id/publish': return admin.publishDocument(env, actor, id);
      case 'POST records/:id/resolve': return admin.resolveRecord(request, env, actor, id);
      case 'POST versions/:id/reject': return admin.closeVersion(request, env, actor, id, 'rejected');
      case 'POST versions/:id/withdraw': return admin.closeVersion(request, env, actor, id, 'withdrawn');
      case 'POST versions/:id/fix': return admin.fixVersion(request, env, actor, id);
    }
  }
  throw notFound();
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const isPublic = new URL(request.url).pathname.startsWith('/v1/');
    let response: Response;
    try {
      response = await route(request, env);
    } catch (error) {
      const known = toHttpError(error);
      if (!known) console.error(error);
      const { status, code } = known ?? new HttpError(500, 'internal_error');
      response = json({ error: code }, status);
    }
    if (isPublic) for (const [name, value] of Object.entries(PUBLIC_HEADERS)) response.headers.set(name, value);
    else response.headers.set('cache-control', 'no-store');
    return response;
  },
};
