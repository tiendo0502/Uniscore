"""Chuyển lưới ô thành bản ghi theo cấu hình cột của từng tài liệu."""

from __future__ import annotations

import re
import unicodedata
from dataclasses import dataclass, field

from .errors import CrawlError

EMPTY_SCORES = {"", "-", "–", "—", "/", "x"}


@dataclass
class Extraction:
    rows: list[dict] = field(default_factory=list)
    skipped: int = 0


def _label(text: str) -> str:
    return re.sub(r"[^\w]+", " ", unicodedata.normalize("NFC", text).casefold()).strip()


class _Layout:
    """Vị trí các cột trong một bảng đã tìm thấy tiêu đề."""

    def __init__(self, fields: dict[str, int], scores: list[tuple[int, dict]], width: int) -> None:
        self.fields = fields
        self.scores = scores
        self.width = width


def _find_layout(row: list[str], config: dict) -> _Layout | None:
    positions: dict[str, int] = {}
    for index, cell in enumerate(row):
        positions.setdefault(_label(cell), index)

    def locate(headers: list[str]) -> int | None:
        return next((positions[_label(h)] for h in headers if _label(h) in positions), None)

    fields = {name: locate(headers) for name, headers in config["columns"].items()}
    scores = [(locate(column["headers"]), column.get("context", {})) for column in config["score_columns"]]
    if fields.get("program_name") is None or all(position is None for position, _ in scores):
        return None
    missing = [name for name, position in fields.items() if position is None]
    missing += [column["headers"][0] for column, (position, _) in zip(config["score_columns"], scores) if position is None]
    if missing:
        raise CrawlError("missing_columns: " + ", ".join(missing))
    return _Layout({k: v for k, v in fields.items() if v is not None}, [(p, c) for p, c in scores if p is not None], len(row))


def extract_rows(tables: list[list[list[str]]], config: dict) -> Extraction:
    """Bảng kéo dài nhiều trang PDF thường không lặp tiêu đề, nên bố cục được dùng tiếp khi số cột không đổi."""
    result = Extraction()
    layout: _Layout | None = None
    for table in tables:
        if layout is not None and table and len(table[0]) != layout.width:
            layout = None
        for cells in table:
            found = _find_layout(cells, config)
            if found is not None:
                layout = found
                continue
            if layout is None or not any(cells):
                continue
            if len(cells) > 1 and len(set(cells)) == 1:  # tiêu đề nhóm ngành gộp hết các cột
                continue
            cells = cells + [""] * (layout.width - len(cells))
            values = {name: cells[position] for name, position in layout.fields.items() if cells[position]}
            scores = [(cells[position].strip(), context) for position, context in layout.scores]
            scores = [(score, context) for score, context in scores if score.casefold() not in EMPTY_SCORES]
            if "program_name" not in values or not scores:
                result.skipped += 1
                continue
            for score, context in scores:
                result.rows.append({**config.get("context", {}), **context, **values, "score": score})
    if not result.rows:
        raise CrawlError("no_score_table_found")
    return result
