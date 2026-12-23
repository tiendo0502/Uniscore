-- UniScore: schema khởi tạo cho Cloudflare D1.
-- Điểm lưu dạng số nguyên phần nghìn (25,75 -> 25750) để so sánh chính xác.

CREATE TABLE universities (
  id TEXT PRIMARY KEY,
  slug TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  search_text TEXT NOT NULL,
  province TEXT,
  website TEXT,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now'))
);

CREATE TABLE campuses (
  id TEXT PRIMARY KEY,
  university_id TEXT NOT NULL REFERENCES universities(id),
  name TEXT NOT NULL,
  normalized_name TEXT NOT NULL,
  UNIQUE (university_id, normalized_name)
);

CREATE TABLE programs (
  id TEXT PRIMARY KEY,
  university_id TEXT NOT NULL REFERENCES universities(id),
  type TEXT NOT NULL CHECK (type IN ('standard', 'high_quality', 'advanced', 'international', 'joint')),
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now'))
);
CREATE INDEX programs_university ON programs(university_id);

-- Tên và mã là thuộc tính có lịch sử, không phải danh tính (thiết kế 02).
CREATE TABLE program_names (
  id INTEGER PRIMARY KEY,
  program_id TEXT NOT NULL REFERENCES programs(id),
  name TEXT NOT NULL,
  normalized_name TEXT NOT NULL,
  search_text TEXT NOT NULL,
  from_year INTEGER NOT NULL,
  UNIQUE (program_id, normalized_name, from_year)
);

CREATE TABLE program_codes (
  program_id TEXT NOT NULL REFERENCES programs(id),
  code TEXT NOT NULL,
  year INTEGER NOT NULL,
  PRIMARY KEY (program_id, code, year)
);

CREATE TABLE program_relations (
  program_id TEXT NOT NULL REFERENCES programs(id),
  related_program_id TEXT NOT NULL REFERENCES programs(id),
  kind TEXT NOT NULL CHECK (kind IN ('split_from', 'merged_from', 'absorbed_into', 'replaces', 'maybe_related')),
  note TEXT,
  PRIMARY KEY (program_id, related_program_id, kind),
  CHECK (program_id <> related_program_id)
);

CREATE TABLE methods (id TEXT PRIMARY KEY, name TEXT NOT NULL, sort INTEGER NOT NULL);
CREATE TABLE rounds (id TEXT PRIMARY KEY, name TEXT NOT NULL, sort INTEGER NOT NULL);

-- default_*: quy tắc của nguồn đã được quản trị viên duyệt, dùng khi tài liệu không ghi rõ.
CREATE TABLE sources (
  id TEXT PRIMARY KEY,
  university_id TEXT NOT NULL REFERENCES universities(id),
  name TEXT NOT NULL,
  base_url TEXT NOT NULL,
  is_official INTEGER NOT NULL CHECK (is_official IN (0, 1)),
  default_round_id TEXT REFERENCES rounds(id),
  default_program_type TEXT CHECK (default_program_type IN ('standard', 'high_quality', 'advanced', 'international', 'joint')),
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now'))
);

CREATE TABLE crawl_runs (
  id TEXT PRIMARY KEY,
  source_id TEXT NOT NULL REFERENCES sources(id),
  status TEXT NOT NULL DEFAULT 'running' CHECK (status IN ('running', 'succeeded', 'failed')),
  documents INTEGER NOT NULL DEFAULT 0,
  rows INTEGER NOT NULL DEFAULT 0,
  errors INTEGER NOT NULL DEFAULT 0,
  message TEXT,
  started_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now')),
  finished_at TEXT
);

CREATE TABLE documents (
  id TEXT PRIMARY KEY,
  source_id TEXT NOT NULL REFERENCES sources(id),
  run_id TEXT REFERENCES crawl_runs(id),
  url TEXT NOT NULL,
  title TEXT NOT NULL,
  kind TEXT NOT NULL CHECK (kind IN ('html', 'pdf')),
  sha256 TEXT NOT NULL,
  r2_key TEXT NOT NULL,
  is_correction INTEGER NOT NULL DEFAULT 0 CHECK (is_correction IN (0, 1)),
  status TEXT NOT NULL DEFAULT 'collected' CHECK (status IN ('collected', 'extracted', 'extract_failed')),
  skipped_rows INTEGER NOT NULL DEFAULT 0,
  error TEXT,
  collected_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now')),
  UNIQUE (source_id, url, sha256)
);

CREATE TABLE results (
  id TEXT PRIMARY KEY,
  program_id TEXT NOT NULL REFERENCES programs(id),
  year INTEGER NOT NULL CHECK (year >= 2020),
  method_id TEXT NOT NULL REFERENCES methods(id),
  round_id TEXT NOT NULL REFERENCES rounds(id),
  campus_id TEXT REFERENCES campuses(id), -- NULL = không phân biệt cơ sở
  score_type TEXT NOT NULL CHECK (score_type IN ('cutoff', 'floor'))
);
-- Khóa 6 chiều (thiết kế 01, mục 3.1).
CREATE UNIQUE INDEX results_key ON results(program_id, year, method_id, round_id, COALESCE(campus_id, ''), score_type);

CREATE TABLE result_versions (
  id TEXT PRIMARY KEY,
  result_id TEXT NOT NULL REFERENCES results(id),
  version_no INTEGER NOT NULL,
  status TEXT NOT NULL DEFAULT 'candidate' CHECK (status IN ('candidate', 'verified', 'published', 'superseded', 'rejected', 'withdrawn')),
  change_reason TEXT NOT NULL CHECK (change_reason IN ('initial', 'lines_added', 'source_correction', 'uniscore_fix', 'replacement')),
  note TEXT,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now')),
  published_at TEXT,
  UNIQUE (result_id, version_no)
);
CREATE UNIQUE INDEX one_published_version ON result_versions(result_id) WHERE status = 'published';
CREATE UNIQUE INDEX one_open_version ON result_versions(result_id) WHERE status IN ('candidate', 'verified');

CREATE TABLE score_lines (
  version_id TEXT NOT NULL REFERENCES result_versions(id),
  combination TEXT, -- NULL = áp dụng chung
  group_name TEXT,  -- NULL = áp dụng chung
  score_milli INTEGER NOT NULL CHECK (score_milli >= 0),
  scale_milli INTEGER NOT NULL,
  is_converted INTEGER NOT NULL DEFAULT 0 CHECK (is_converted IN (0, 1)),
  quota INTEGER,
  secondary TEXT,
  CHECK (score_milli <= scale_milli)
);
CREATE UNIQUE INDEX score_lines_key ON score_lines(version_id, COALESCE(combination, ''), COALESCE(group_name, ''));

-- direct: tài liệu trực tiếp chứa nội dung; inherited: mang sang từ phiên bản trước.
CREATE TABLE version_evidence (
  version_id TEXT NOT NULL REFERENCES result_versions(id),
  document_id TEXT NOT NULL REFERENCES documents(id),
  relation TEXT NOT NULL CHECK (relation IN ('direct', 'inherited')),
  PRIMARY KEY (version_id, document_id)
);
CREATE INDEX version_evidence_document ON version_evidence(document_id);

CREATE TABLE staging_records (
  id TEXT PRIMARY KEY,
  document_id TEXT NOT NULL REFERENCES documents(id),
  row_index INTEGER NOT NULL,
  raw TEXT NOT NULL,
  overrides TEXT NOT NULL DEFAULT '{}',
  normalized TEXT,
  status TEXT NOT NULL DEFAULT 'extracted' CHECK (status IN ('extracted', 'needs_review', 'unresolved', 'rejected', 'promoted')),
  issues TEXT NOT NULL DEFAULT '[]',
  warnings TEXT NOT NULL DEFAULT '[]',
  suggestions TEXT NOT NULL DEFAULT '[]',
  forced_program_id TEXT REFERENCES programs(id),
  accept_change INTEGER NOT NULL DEFAULT 0,
  program_id TEXT REFERENCES programs(id),
  version_id TEXT REFERENCES result_versions(id),
  UNIQUE (document_id, row_index)
);
CREATE INDEX staging_status ON staging_records(document_id, status);
CREATE INDEX staging_program ON staging_records(program_id);

CREATE TABLE admins (email TEXT PRIMARY KEY, active INTEGER NOT NULL DEFAULT 1);

CREATE TABLE audit_log (
  id INTEGER PRIMARY KEY,
  actor TEXT NOT NULL,
  action TEXT NOT NULL,
  entity_type TEXT NOT NULL,
  entity_id TEXT NOT NULL,
  detail TEXT NOT NULL DEFAULT '{}',
  at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now'))
);

-- Ràng buộc vòng đời (thiết kế 01, mục 2.4) đặt ở DB để mọi đường ghi đều phải tuân theo.
CREATE TRIGGER version_starts_as_candidate BEFORE INSERT ON result_versions
WHEN NEW.status <> 'candidate'
BEGIN SELECT RAISE(ABORT, 'invalid_transition'); END;

CREATE TRIGGER version_transition BEFORE UPDATE OF status ON result_versions
WHEN OLD.status <> NEW.status AND NOT (
  (OLD.status = 'candidate' AND NEW.status IN ('verified', 'rejected')) OR
  (OLD.status = 'verified' AND NEW.status IN ('published', 'rejected')) OR
  (OLD.status = 'published' AND NEW.status IN ('superseded', 'withdrawn')))
BEGIN SELECT RAISE(ABORT, 'invalid_transition'); END;

CREATE TRIGGER version_verify_requirements BEFORE UPDATE OF status ON result_versions
WHEN NEW.status = 'verified' AND OLD.status <> 'verified'
BEGIN
  SELECT RAISE(ABORT, 'missing_official_evidence') WHERE NOT EXISTS (
    SELECT 1 FROM version_evidence e
    JOIN documents d ON d.id = e.document_id
    JOIN sources s ON s.id = d.source_id
    WHERE e.version_id = NEW.id AND e.relation = 'direct' AND s.is_official = 1);
  SELECT RAISE(ABORT, 'empty_version') WHERE NOT EXISTS (
    SELECT 1 FROM score_lines WHERE version_id = NEW.id);
END;

CREATE TRIGGER version_no_delete BEFORE DELETE ON result_versions
BEGIN SELECT RAISE(ABORT, 'history_is_immutable'); END;

CREATE TRIGGER result_key_immutable BEFORE UPDATE ON results
BEGIN SELECT RAISE(ABORT, 'history_is_immutable'); END;

CREATE TRIGGER lines_locked_insert BEFORE INSERT ON score_lines
WHEN (SELECT status FROM result_versions WHERE id = NEW.version_id) <> 'candidate'
BEGIN SELECT RAISE(ABORT, 'version_locked'); END;

CREATE TRIGGER lines_locked_update BEFORE UPDATE ON score_lines
WHEN (SELECT status FROM result_versions WHERE id = OLD.version_id) <> 'candidate'
BEGIN SELECT RAISE(ABORT, 'version_locked'); END;

CREATE TRIGGER lines_locked_delete BEFORE DELETE ON score_lines
WHEN (SELECT status FROM result_versions WHERE id = OLD.version_id) <> 'candidate'
BEGIN SELECT RAISE(ABORT, 'version_locked'); END;

CREATE TRIGGER audit_no_update BEFORE UPDATE ON audit_log
BEGIN SELECT RAISE(ABORT, 'history_is_immutable'); END;

CREATE TRIGGER audit_no_delete BEFORE DELETE ON audit_log
BEGIN SELECT RAISE(ABORT, 'history_is_immutable'); END;
