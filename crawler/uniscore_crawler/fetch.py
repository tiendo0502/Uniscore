"""Tải tài liệu từ đúng các máy chủ đã khai báo, tôn trọng robots.txt."""

from __future__ import annotations

import os
import time
import urllib.error
import urllib.request
import urllib.robotparser
from urllib.parse import urlsplit

from .errors import CrawlError

MAX_BYTES = 25_000_000
TIMEOUT_SECONDS = 30
DELAY_SECONDS = 2.0
USER_AGENT = os.environ.get("CRAWLER_USER_AGENT", "admission-score-crawler/0.1")
LOCAL_HOSTS = {"localhost", "127.0.0.1"}


class _CheckedRedirects(urllib.request.HTTPRedirectHandler):
    def __init__(self, fetcher: "Fetcher") -> None:
        self.fetcher = fetcher

    def redirect_request(self, req, fp, code, msg, headers, newurl):  # noqa: ANN001
        self.fetcher.check_url(newurl)
        return super().redirect_request(req, fp, code, msg, headers, newurl)


class Fetcher:
    def __init__(self, allowed_hosts: list[str], allow_local: bool = False, delay: float = DELAY_SECONDS) -> None:
        self.allowed_hosts = {host.lower() for host in allowed_hosts}
        self.allow_local = allow_local
        self.delay = delay
        self.opener = urllib.request.build_opener(_CheckedRedirects(self))
        self.robots: dict[str, urllib.robotparser.RobotFileParser] = {}
        self.last_request = 0.0

    def check_url(self, url: str) -> None:
        parts = urlsplit(url)
        host = (parts.hostname or "").lower()
        if host not in self.allowed_hosts:
            raise CrawlError(f"host_not_allowed: {host}")
        if parts.scheme != "https" and not (self.allow_local and parts.scheme == "http" and host in LOCAL_HOSTS):
            raise CrawlError("https_required")

    def get(self, url: str) -> bytes:
        self.check_url(url)
        if not self._robots_for(url).can_fetch(USER_AGENT, url):
            raise CrawlError("blocked_by_robots_txt")
        return self._read(url)

    def _robots_for(self, url: str) -> urllib.robotparser.RobotFileParser:
        parts = urlsplit(url)
        origin = f"{parts.scheme}://{parts.netloc}"
        if origin not in self.robots:
            parser = urllib.robotparser.RobotFileParser()
            try:
                parser.parse(self._read(origin + "/robots.txt").decode("utf-8", "replace").splitlines())
            except urllib.error.HTTPError as error:
                if error.code >= 500 or error.code in (401, 403):
                    parser.disallow_all = True
                else:
                    parser.allow_all = True
            self.robots[origin] = parser
        return self.robots[origin]

    def _read(self, url: str) -> bytes:
        time.sleep(max(0.0, self.last_request + self.delay - time.monotonic()))
        request = urllib.request.Request(url, headers={"User-Agent": USER_AGENT})
        try:
            with self.opener.open(request, timeout=TIMEOUT_SECONDS) as response:
                content = response.read(MAX_BYTES + 1)
        finally:
            self.last_request = time.monotonic()
        if len(content) > MAX_BYTES:
            raise CrawlError("file_too_large")
        return content
