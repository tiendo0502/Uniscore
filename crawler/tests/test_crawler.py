from __future__ import annotations

import http.server
import json
import os
import socket
import subprocess
import threading
import time
import urllib.request
from pathlib import Path

import pymupdf
import pytest

from uniscore_crawler.api import ApiClient
from uniscore_crawler.errors import CrawlError
from uniscore_crawler.fetch import Fetcher
from uniscore_crawler.html_tables import read_html_tables
from uniscore_crawler.mapping import extract_rows
from uniscore_crawler.pdf_tables import read_pdf_tables
from uniscore_crawler.run import crawl

CONFIG = {
    "context": {"year": 2024, "score_type": "cutoff"},
    "columns": {"program_code": ["Mã ngành"], "program_name": ["Tên ngành"], "combinations": ["Tổ hợp"]},
    "score_columns": [
        {"headers": ["Điểm THPT"], "context": {"method": "thpt_exam", "scale": 30}},
        {"headers": ["Học bạ"], "context": {"method": "transcript", "scale": 30}},
    ],
}
HTML = """
<table><tr><td>Menu</td></tr></table>
<table>
  <tr><th>Mã ngành</th><th>Tên ngành</th><th>Tổ hợp</th><th>Điểm THPT</th><th>Học bạ</th></tr>
  <tr><td colspan="5">Khối ngành công nghệ</td></tr>
  <tr><td rowspan="2">101</td><td rowspan="2">Công nghệ<br>thông tin</td><td>A00</td><td>25,50</td><td>27</td></tr>
  <tr><td>D01</td><td>25,00</td><td>-</td></tr>
  <tr><td>102</td><td>Kế toán</td><td>A00, D01</td><td></td><td></td></tr>
</table>
"""


def test_html_o_gop_va_nhieu_cot_diem():
    result = extract_rows(read_html_tables(HTML), CONFIG)
    assert [(r["program_name"], r["combinations"], r["method"], r["score"]) for r in result.rows] == [
        ("Công nghệ thông tin", "A00", "thpt_exam", "25,50"),
        ("Công nghệ thông tin", "A00", "transcript", "27"),
        ("Công nghệ thông tin", "D01", "thpt_exam", "25,00"),
    ]
    assert result.skipped == 1  # ngành Kế toán không có điểm; tiêu đề nhóm không tính là dòng dữ liệu


def test_thieu_cot_thi_bao_loi_khong_doan():
    config = {**CONFIG, "columns": {**CONFIG["columns"], "quota": ["Chỉ tiêu"]}}
    with pytest.raises(CrawlError, match="missing_columns: quota"):
        extract_rows(read_html_tables(HTML), config)
    with pytest.raises(CrawlError, match="no_score_table_found"):
        extract_rows(read_html_tables("<p>Không có bảng</p>"), CONFIG)


def make_pdf(pages: list[list[list[str]]]) -> bytes:
    document = pymupdf.open()
    for rows in pages:
        page = document.new_page()
        for r, cells in enumerate(rows):
            for c, text in enumerate(cells):
                box = pymupdf.Rect(40 + c * 100, 40 + r * 24, 140 + c * 100, 64 + r * 24)
                page.draw_rect(box)
                page.insert_text((box.x0 + 4, box.y0 + 16), text, fontsize=9)
    return document.tobytes()


PDF_CONFIG = {"columns": {"program_name": ["Nganh"], "program_code": ["Ma"]}, "score_columns": [{"headers": ["Diem"]}]}


def test_pdf_bang_keo_dai_sang_trang_sau():
    content = make_pdf([[["Ma", "Nganh", "Diem"], ["101", "CNTT", "25,5"]], [["102", "Luat", "24"], ["103", "Toan", "23"]]])
    rows = extract_rows(read_pdf_tables(content), PDF_CONFIG).rows
    assert [(r["program_code"], r["score"]) for r in rows] == [("101", "25,5"), ("102", "24"), ("103", "23")]


def test_pdf_scan_va_pdf_hong_bi_tu_choi():
    blank = pymupdf.open()
    blank.new_page()
    with pytest.raises(CrawlError, match="pdf_has_no_text_layer"):
        read_pdf_tables(blank.tobytes())
    with pytest.raises(CrawlError, match="pdf_unreadable"):
        read_pdf_tables(b"khong phai pdf")


def test_chi_tai_tu_may_chu_da_khai_bao():
    fetcher = Fetcher(["truong.example"])
    for url, reason in [("https://khac.example/", "host_not_allowed"), ("http://truong.example/", "https_required"), ("file:///etc/passwd", "host_not_allowed")]:
        with pytest.raises(CrawlError, match=reason):
            fetcher.get(url)
    with pytest.raises(CrawlError, match="api_requires_https"):
        ApiClient("http://api.example", "token")


def free_port() -> int:
    with socket.socket() as sock:
        sock.bind(("127.0.0.1", 0))
        return sock.getsockname()[1]


@pytest.fixture
def site():
    class Handler(http.server.BaseHTTPRequestHandler):
        def do_GET(self):  # noqa: N802
            pages = {"/robots.txt": "User-agent: *\nDisallow: /cam", "/diem": HTML, "/trong": "<p>Đang cập nhật</p>", "/cam": HTML}
            if self.path == "/ra-ngoai":
                self.send_response(302)
                self.send_header("Location", "https://khac.example/")
                self.end_headers()
                return
            body = pages.get(self.path)
            self.send_response(200 if body else 404)
            self.end_headers()
            self.wfile.write((body or "").encode())

        def log_message(self, *args):
            pass

    server = http.server.ThreadingHTTPServer(("127.0.0.1", 0), Handler)
    threading.Thread(target=server.serve_forever, daemon=True).start()
    yield f"http://127.0.0.1:{server.server_port}"
    server.shutdown()


@pytest.fixture
def api():
    port = free_port()
    folder = Path(__file__).parents[2] / "apps" / "api"
    process = subprocess.Popen(["node", "dev/server.ts"], cwd=folder, env={**os.environ, "PORT": str(port), "INGEST_TOKEN": "t"}, stdout=subprocess.DEVNULL)
    base = f"http://127.0.0.1:{port}"

    def call(method: str, path: str, body: dict | None = None) -> dict:
        request = urllib.request.Request(base + path, method=method, data=None if body is None else json.dumps(body).encode(),
                                         headers={"Content-Type": "application/json"})
        with urllib.request.urlopen(request) as response:
            return json.load(response)

    for _ in range(100):
        try:
            call("GET", "/v1/meta")
            break
        except OSError:
            time.sleep(0.05)
    yield base, call
    process.terminate()
    process.wait()


def test_robots_va_chuyen_huong(site):
    fetcher = Fetcher(["127.0.0.1"], allow_local=True, delay=0)
    with pytest.raises(CrawlError, match="blocked_by_robots_txt"):
        fetcher.get(site + "/cam")
    with pytest.raises(CrawlError, match="host_not_allowed"):
        fetcher.get(site + "/ra-ngoai")


def test_toan_bo_luong_tu_trang_web_den_api_cong_khai(site, api):
    base, call = api
    university = call("POST", "/admin/universities", {"name": "Đại học X", "slug": "dai-hoc-x"})["id"]
    source_id = call("POST", "/admin/sources", {
        "university_id": university, "name": "Trang tuyển sinh", "base_url": site, "is_official": True,
        "default_round_id": "main", "default_program_type": "standard",
    })["id"]
    documents = [{**CONFIG, "url": site + path, "title": "Điểm chuẩn 2024", "kind": "html"} for path in ("/diem", "/trong", "/mat")]
    source = {"source_id": source_id, "documents": documents}
    fetcher = Fetcher(["127.0.0.1"], allow_local=True, delay=0)
    client = ApiClient(base, "t")

    assert crawl(source, fetcher, client) == 2
    stored = {d["url"].rsplit("/", 1)[1]: d for d in call("GET", "/admin/documents")["documents"]}
    assert stored["diem"]["needs_review"] == 3 and stored["diem"]["skipped_rows"] == 1
    assert (stored["trong"]["status"], stored["trong"]["error"]) == ("extract_failed", "no_score_table_found")
    assert call("GET", "/admin/catalog")["runs"][0]["errors"] == 2

    path = f"/admin/documents/{stored['diem']['id']}"
    assert call("POST", path + "/create-programs", {})["created"] == 1
    while call("POST", path + "/process", {})["remaining"]:
        pass
    assert call("GET", "/v1/search")["results"] == []
    assert call("POST", path + "/verify", {})["verified"] == 2
    assert call("POST", path + "/publish", {})["published"] == 2
    assert {r["method"] for r in call("GET", "/v1/search")["results"]} == {"Điểm thi tốt nghiệp THPT", "Xét học bạ"}

    source["documents"] = documents[:1]
    assert crawl(source, fetcher, client) == 0  # chạy lại không tạo thêm bản ghi
    assert len(call("GET", path)["records"]) == 3
