"""静态网站骨架的自动化验收测试。

仅使用 Python 标准库，兼容 Python 3.6：
- 不依赖 http.server.ThreadingHTTPServer（3.7+）
- 不依赖 SimpleHTTPRequestHandler(directory=...)（3.7+），改用 os.chdir。
"""

import os
import threading
import unittest
from html.parser import HTMLParser
from http.server import HTTPServer, SimpleHTTPRequestHandler
from urllib.request import urlopen

REPO_ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))


class _QuietHandler(SimpleHTTPRequestHandler):
    def log_message(self, fmt, *args):
        pass


class _PageParser(HTMLParser):
    def __init__(self):
        HTMLParser.__init__(self)
        self.ids = set()
        self.hrefs = []
        self.external_resources = []
        self.nav_count = 0

    def handle_starttag(self, tag, attrs):
        attrs = dict(attrs)
        if "id" in attrs:
            self.ids.add(attrs["id"])
        if tag == "a" and "href" in attrs:
            self.hrefs.append(attrs["href"])
        if tag == "nav":
            self.nav_count += 1
        if tag in ("script", "link", "img"):
            url = attrs.get("src") or attrs.get("href") or ""
            if url.startswith("http://") or url.startswith("https://") or url.startswith("//"):
                self.external_resources.append(url)


class _TitleParser(HTMLParser):
    def __init__(self):
        HTMLParser.__init__(self)
        self._in_title = False
        self.text = ""

    def handle_starttag(self, tag, attrs):
        if tag == "title":
            self._in_title = True

    def handle_endtag(self, tag):
        if tag == "title":
            self._in_title = False

    def handle_data(self, data):
        if self._in_title:
            self.text += data


class SiteTestCase(unittest.TestCase):
    server = None
    thread = None
    base_url = None
    original_cwd = None

    @classmethod
    def setUpClass(cls):
        cls.original_cwd = os.getcwd()
        os.chdir(REPO_ROOT)
        cls.server = HTTPServer(("127.0.0.1", 0), _QuietHandler)
        cls.thread = threading.Thread(target=cls.server.serve_forever)
        cls.thread.daemon = True
        cls.thread.start()
        cls.base_url = "http://127.0.0.1:%d" % cls.server.server_address[1]

    @classmethod
    def tearDownClass(cls):
        cls.server.shutdown()
        cls.thread.join(timeout=5)
        cls.server.server_close()
        os.chdir(cls.original_cwd)

    def _get(self, path):
        response = urlopen(self.base_url + path, timeout=5)
        try:
            return (
                response.getcode(),
                response.headers.get("Content-Type", ""),
                response.read().decode("utf-8"),
            )
        finally:
            response.close()

    def test_index_return_shape_and_status(self):
        status, content_type, body = self._get("/")
        self.assertEqual(status, 200)
        self.assertIn("text/html", content_type)
        self.assertTrue(body.strip(), "index.html 内容不应为空")

    def test_index_has_site_title(self):
        _, _, body = self._get("/")
        parser = _TitleParser()
        parser.feed(body)
        self.assertIn("Test Site", parser.text)
        self.assertIn("<h1", body)
        self.assertIn("Test Site", body)

    def test_navigation_links_resolve_to_existing_anchors(self):
        _, _, body = self._get("/")
        parser = _PageParser()
        parser.feed(body)
        self.assertGreaterEqual(parser.nav_count, 1, "页面应包含 nav 导航结构")
        anchors = [href for href in parser.hrefs if href.startswith("#")]
        self.assertGreaterEqual(len(anchors), 3, "导航应至少包含 3 个锚点链接")
        for href in anchors:
            target = href[1:]
            self.assertIn(target, parser.ids, "导航目标 %s 缺少对应 id" % href)

    def test_stylesheet_served(self):
        status, content_type, body = self._get("/styles.css")
        self.assertEqual(status, 200)
        self.assertIn("text/css", content_type)
        self.assertIn(":root", body)

    def test_no_external_or_script_resources(self):
        _, _, body = self._get("/")
        parser = _PageParser()
        parser.feed(body)
        self.assertEqual(parser.external_resources, [], "骨架不应依赖外部资源")
        self.assertNotIn("<script", body.lower(), "骨架未引入 JS，页面不应包含 script 标签")

    def test_assets_and_baseline_files_exist(self):
        self.assertTrue(os.path.isfile(os.path.join(REPO_ROOT, "index.html")))
        self.assertTrue(os.path.isfile(os.path.join(REPO_ROOT, "styles.css")))
        self.assertTrue(os.path.isfile(os.path.join(REPO_ROOT, "dome.py")), "既有 dome.py 不应被删除")


if __name__ == "__main__":
    unittest.main(verbosity=2)
