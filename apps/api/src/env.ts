/** Phần API của Cloudflare mà Worker dùng. Khai báo tại đây để test chạy được không cần package ngoài. */
export type SqlValue = string | number | null;
export type SqlResult<T = Record<string, unknown>> = { results: T[]; meta: { changes: number } };

export interface Statement {
  bind(...values: SqlValue[]): Statement;
  all<T = Record<string, unknown>>(): Promise<SqlResult<T>>;
  first<T = Record<string, unknown>>(): Promise<T | null>;
  run(): Promise<SqlResult>;
}
export interface Database {
  prepare(sql: string): Statement;
  /** Chạy trong một transaction: một câu lỗi thì không câu nào có hiệu lực. */
  batch(statements: Statement[]): Promise<SqlResult[]>;
}
export interface Bucket {
  put(key: string, value: ReadableStream | ArrayBuffer, options?: { sha256?: string; httpMetadata?: { contentType?: string } }): Promise<unknown>;
}

export type Env = {
  DB: Database;
  DOCS: Bucket;
  /** Ví dụ "ten-team.cloudflareaccess.com". */
  ACCESS_TEAM_DOMAIN?: string;
  ACCESS_AUD?: string;
  INGEST_TOKEN?: string;
  /** Chỉ có tác dụng khi truy cập qua localhost. */
  DEV_ADMIN_EMAIL?: string;
};
