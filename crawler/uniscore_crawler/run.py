"""Chạy: python -m uniscore_crawler.run sources/<nguon>.json [--dry-run]"""

from __future__ import annotations

import argparse
import json
import os
import sys
import urllib.error
from pathlib import Path

from .api import ApiClient
from .errors import CrawlError
from .fetch import Fetcher
from .html_tables import read_html_tables
from .mapping import Extraction, extract_rows
from .pdf_tables import read_pdf_tables


def extract(document: dict, content: bytes) -> Extraction:
    if document["kind"] == "pdf":
        tables = read_pdf_tables(content)
    else:
        tables = read_html_tables(content.decode(document.get("encoding", "utf-8"), "replace"))
    return extract_rows(tables, document)


def crawl(source: dict, fetcher: Fetcher, api: ApiClient) -> int:
    """Lỗi của một tài liệu được ghi lại và không làm dừng các tài liệu khác. Trả về số lỗi."""
    run_id = api.start_run(source["source_id"])
    documents = rows = 0
    errors: list[str] = []
    for document in source["documents"]:
        document_id = None
        try:
            content = fetcher.get(document["url"])
            stored = api.upload(source["source_id"], run_id, document, content)
            document_id = stored["id"]
            documents += 1
            if stored["status"] != "extracted":
                extraction = extract(document, content)
                api.submit_rows(document_id, extraction.rows, extraction.skipped)
                rows += len(extraction.rows)
            document_id = None  # từ đây lỗi không còn là lỗi trích xuất
            api.process(stored["id"])
        except (CrawlError, urllib.error.URLError, TimeoutError) as error:
            errors.append(f"{document['url']}: {error}")
            if document_id is not None:
                api.report_failure(document_id, str(error))
    api.finish_run(run_id, status="failed" if errors else "succeeded", documents=documents, rows=rows,
                   errors=len(errors), message="\n".join(errors)[:2000] or None)
    for error in errors:
        print("LỖI", error, file=sys.stderr)
    print(f"Tài liệu: {documents}, bản ghi: {rows}, lỗi: {len(errors)}")
    return len(errors)


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("config", type=Path)
    parser.add_argument("--dry-run", action="store_true", help="tải và in bản ghi, không gửi lên API")
    arguments = parser.parse_args()
    source = json.loads(arguments.config.read_text(encoding="utf-8"))
    fetcher = Fetcher(source["allowed_hosts"], allow_local=os.environ.get("UNISCORE_ALLOW_LOCAL") == "1")

    if arguments.dry_run:
        for document in source["documents"]:
            extraction = extract(document, fetcher.get(document["url"]))
            print(json.dumps({"url": document["url"], "skipped": extraction.skipped, "rows": extraction.rows}, ensure_ascii=False, indent=2))
        return 0
    api = ApiClient(os.environ["UNISCORE_API_URL"], os.environ["UNISCORE_INGEST_TOKEN"])
    return 1 if crawl(source, fetcher, api) else 0


if __name__ == "__main__":
    sys.exit(main())
