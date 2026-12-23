/** Chạy API trên máy không cần Wrangler: node dev/server.ts. Dữ liệu nằm trong DB_PATH, mặc định là bộ nhớ. */
import { createServer } from 'node:http';
import worker from '../src/index.ts';
import type { Env } from '../src/env.ts';
import { LocalBucket, LocalDatabase } from './sqlite.ts';

const port = Number(process.env.PORT ?? 8787);
const database = new LocalDatabase(process.env.DB_PATH);
const env: Env = {
  DB: database,
  DOCS: new LocalBucket(),
  INGEST_TOKEN: process.env.INGEST_TOKEN ?? 'local-token',
  DEV_ADMIN_EMAIL: 'admin@localhost',
};
database.raw.exec("INSERT OR IGNORE INTO admins (email) VALUES ('admin@localhost')");

createServer(async (incoming, outgoing) => {
  const chunks: Buffer[] = [];
  for await (const chunk of incoming) chunks.push(chunk);
  const body = Buffer.concat(chunks);
  const request = new Request('http://localhost:' + port + incoming.url, {
    method: incoming.method,
    headers: Object.entries(incoming.headers).flatMap(([name, value]) => (typeof value === 'string' ? [[name, value] as [string, string]] : [])),
    body: body.length > 0 ? body : undefined,
  });
  const response = await worker.fetch(request, env);
  outgoing.writeHead(response.status, Object.fromEntries(response.headers));
  outgoing.end(Buffer.from(await response.arrayBuffer()));
}).listen(port, '127.0.0.1', () => console.log('API: http://localhost:' + port));
