"""Đọc bảng HTML thành lưới ô, trải đều các ô gộp (rowspan, colspan)."""

from __future__ import annotations

from html.parser import HTMLParser

MAX_SPAN = 200


class _Table:
    def __init__(self) -> None:
        self.rows: list[list[str]] = []
        # Ô gộp dọc: cột -> (số hàng còn lại, nội dung), cho hàng đang đọc và hàng kế tiếp.
        self.pending: dict[int, tuple[int, str]] = {}
        self.next_pending: dict[int, tuple[int, str]] = {}
        self.row: list[str] | None = None
        self.cell: list[str] | None = None
        self.span = (1, 1)

    def start_row(self) -> None:
        self.end_row()
        self.row = []
        self._fill_pending()

    def _fill_pending(self) -> None:
        while self.row is not None and len(self.row) in self.pending:
            column = len(self.row)
            left, text = self.pending.pop(column)
            self.row.append(text)
            if left > 1:
                self.next_pending[column] = (left - 1, text)

    def start_cell(self, rowspan: int, colspan: int) -> None:
        self.end_cell()
        if self.row is None:
            self.start_row()
        self.cell = []
        self.span = (rowspan, colspan)

    def end_cell(self) -> None:
        if self.cell is None or self.row is None:
            return
        text = " ".join("".join(self.cell).split())
        rowspan, colspan = self.span
        for _ in range(colspan):
            if rowspan > 1:
                self.next_pending[len(self.row)] = (rowspan - 1, text)
            self.row.append(text)
            self._fill_pending()
        self.cell = None

    def end_row(self) -> None:
        self.end_cell()
        if self.row is not None:
            # Ô gộp từ hàng trên nằm sau ô cuối cùng của hàng này.
            for column in sorted(self.pending):
                left, text = self.pending[column]
                self.row.extend([""] * (column - len(self.row)))
                self.row.append(text)
                if left > 1:
                    self.next_pending[column] = (left - 1, text)
            if self.row:
                self.rows.append(self.row)
            self.pending = self.next_pending
        self.next_pending = {}
        self.row = None


class _Parser(HTMLParser):
    def __init__(self) -> None:
        super().__init__(convert_charrefs=True)
        self.stack: list[_Table] = []
        self.tables: list[list[list[str]]] = []
        self.ignored = 0

    def handle_starttag(self, tag: str, attrs: list[tuple[str, str | None]]) -> None:
        if tag in ("script", "style"):
            self.ignored += 1
        elif tag == "table":
            self.stack.append(_Table())
        elif self.stack:
            table = self.stack[-1]
            if tag == "tr":
                table.start_row()
            elif tag in ("td", "th"):
                values = dict(attrs)
                table.start_cell(_span(values.get("rowspan")), _span(values.get("colspan")))
            elif tag in ("br", "p", "div", "li") and table.cell is not None:
                table.cell.append(" ")

    def handle_endtag(self, tag: str) -> None:
        if tag in ("script", "style"):
            self.ignored = max(0, self.ignored - 1)
        elif self.stack:
            if tag == "table":
                self.close_table()
            elif tag == "tr":
                self.stack[-1].end_row()
            elif tag in ("td", "th"):
                self.stack[-1].end_cell()

    def handle_data(self, data: str) -> None:
        if self.stack and self.stack[-1].cell is not None and not self.ignored:
            self.stack[-1].cell.append(data)

    def close_table(self) -> None:
        table = self.stack.pop()
        table.end_row()
        if table.rows:
            self.tables.append(table.rows)


def _span(value: str | None) -> int:
    return min(max(int(value), 1), MAX_SPAN) if value and value.isdigit() else 1


def read_html_tables(content: str) -> list[list[list[str]]]:
    parser = _Parser()
    parser.feed(content)
    parser.close()
    while parser.stack:  # thẻ table bị thiếu thẻ đóng
        parser.close_table()
    return parser.tables
