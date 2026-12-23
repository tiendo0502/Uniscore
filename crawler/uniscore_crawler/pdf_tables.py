"""Đọc bảng trong PDF có lớp chữ. PDF scan không được đoán nội dung, phải xử lý riêng."""

from __future__ import annotations

import pymupdf

from .errors import CrawlError


def read_pdf_tables(content: bytes) -> list[list[list[str]]]:
    try:
        document = pymupdf.open(stream=content, filetype="pdf")
    except Exception as error:
        raise CrawlError("pdf_unreadable") from error
    with document:
        if document.needs_pass:
            raise CrawlError("pdf_encrypted")
        tables: list[list[list[str]]] = []
        has_text = False
        for page in document:
            has_text = has_text or bool(page.get_text().strip())
            for table in page.find_tables().tables:
                tables.append([[" ".join((cell or "").split()) for cell in row] for row in table.extract()])
        if not has_text:
            raise CrawlError("pdf_has_no_text_layer")
        return tables
