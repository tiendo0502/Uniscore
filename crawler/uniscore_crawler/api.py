"""Gửi dữ liệu vào vùng staging qua API. Crawler không có quyền xác minh hoặc xuất bản."""

from __future__ import annotations

import hashlib
import json
import urllib.error
import urllib.request
from urllib.parse import urlencode, urlsplit

from .errors import CrawlError

CHUNK_ROWS = 200
TIMEOUT_SECONDS = 60


class ApiClient:
    def __init__(self, base_url: str, token: str) -> None:
        parts = urlsplit(base_url)
        if parts.scheme != "https" and parts.hostname not in ("localhost", "127.0.0.1"):
            raise CrawlError("api_requires_https")
        self.base_url = base_url.rstrip("/")
        self.token = token

    def _send(self, method: str, path: str, data: bytes, content_type: str) -> dict:
        request = urllib.request.Request(self.base_url + path, data=data, method=method, headers={
            "Authorization": f"Bearer {self.token}", "Content-Type": content_type,
        })
        try:
            with urllib.request.urlopen(request, timeout=TIMEOUT_SECONDS) as response:
                return json.load(response)
        except urllib.error.HTTPError as error:
            raise CrawlError(f"api_error {error.code}: {error.read(500).decode('utf-8', 'replace')}") from error

    def _post(self, path: str, body: dict) -> dict:
        return self._send("POST", path, json.dumps(body, ensure_ascii=False).encode(), "application/json")

    def start_run(self, source_id: str) -> str:
        return self._post("/ingest/runs", {"source_id": source_id})["id"]

    def finish_run(self, run_id: str, **summary) -> None:  # noqa: ANN003
        self._post(f"/ingest/runs/{run_id}/finish", summary)

    def upload(self, source_id: str, run_id: str, document: dict, content: bytes) -> dict:
        query = urlencode({
            "source_id": source_id, "run_id": run_id, "url": document["url"], "title": document["title"], "kind": document["kind"],
            "sha256": hashlib.sha256(content).hexdigest(), "is_correction": "1" if document.get("is_correction") else "0",
        })
        return self._send("PUT", "/ingest/documents?" + query, content, "application/octet-stream")

    def submit_rows(self, document_id: str, rows: list[dict], skipped: int) -> None:
        for offset in range(0, len(rows), CHUNK_ROWS):
            chunk = rows[offset:offset + CHUNK_ROWS]
            self._post(f"/ingest/documents/{document_id}/rows", {
                "rows": chunk, "offset": offset, "final": offset + len(chunk) == len(rows), "skipped_rows": skipped,
            })

    def report_failure(self, document_id: str, error: str) -> None:
        self._post(f"/ingest/documents/{document_id}/rows", {"error": error})

    def process(self, document_id: str) -> None:
        while self._post(f"/ingest/documents/{document_id}/process", {})["remaining"] > 0:
            pass
