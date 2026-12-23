/** D1 và R2 giả lập trên node:sqlite, chỉ dùng cho test và chạy thử trên máy. */
import { createHash } from 'node:crypto';
import { readFileSync, readdirSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import type { Bucket, Database, SqlResult, SqlValue, Statement } from '../src/env.ts';

/** Giới hạn truy vấn mỗi lần gọi Worker trên gói miễn phí của D1. */
export const FREE_PLAN_QUERIES = 50;

export class LocalDatabase implements Database {
  raw: DatabaseSync;
  queries = 0;

  constructor(path = ':memory:') {
    this.raw = new DatabaseSync(path);
    this.raw.exec('PRAGMA foreign_keys = ON');
    const initialized = this.raw.prepare("SELECT 1 FROM sqlite_master WHERE name = 'universities'").get();
    if (!initialized) {
      const folder = new URL('../migrations/', import.meta.url);
      for (const file of readdirSync(folder).sort()) this.raw.exec(readFileSync(new URL(file, folder), 'utf8'));
    }
  }

  prepare(sql: string): LocalStatement {
    return new LocalStatement(this, sql);
  }

  async batch(statements: Statement[]): Promise<SqlResult[]> {
    this.raw.exec('BEGIN IMMEDIATE');
    try {
      const results = (statements as LocalStatement[]).map((statement) => statement.execute());
      this.raw.exec('COMMIT');
      return results;
    } catch (error) {
      this.raw.exec('ROLLBACK');
      throw error;
    }
  }
}

class LocalStatement implements Statement {
  db: LocalDatabase;
  sql: string;
  values: SqlValue[];
  constructor(db: LocalDatabase, sql: string, values: SqlValue[] = []) {
    this.db = db;
    this.sql = sql;
    this.values = values;
  }
  bind(...values: SqlValue[]): Statement {
    if (values.some((value) => value === undefined)) throw new TypeError('D1_TYPE_ERROR: undefined');
    return new LocalStatement(this.db, this.sql, values);
  }
  execute<T = Record<string, unknown>>(): SqlResult<T> {
    this.db.queries += 1;
    const results = this.db.raw.prepare(this.sql).all(...this.values) as T[];
    const changes = (this.db.raw.prepare('SELECT changes() AS n').get() as { n: number }).n;
    return { results, meta: { changes } };
  }
  async all<T>(): Promise<SqlResult<T>> {
    return this.execute<T>();
  }
  async first<T>(): Promise<T | null> {
    return this.execute<T>().results[0] ?? null;
  }
  async run(): Promise<SqlResult> {
    return this.execute();
  }
}

export class LocalBucket implements Bucket {
  files = new Map<string, Uint8Array>();
  async put(key: string, value: ReadableStream | ArrayBuffer, options?: { sha256?: string }): Promise<void> {
    const bytes = new Uint8Array(await new Response(value).arrayBuffer());
    if (options?.sha256 && createHash('sha256').update(bytes).digest('hex') !== options.sha256) throw new Error('sha256 mismatch');
    this.files.set(key, bytes);
  }
}
