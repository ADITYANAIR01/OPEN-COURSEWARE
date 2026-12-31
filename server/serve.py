#!/usr/bin/env python3
"""OpenCourseware Hub server — zero dependencies (Python 3.9+ stdlib).

Serves the web UI, JSON APIs and library media with HTTP Range support
(so <video> seeking works). Run:

    python3 server/serve.py            # http://127.0.0.1:8765
    python3 server/serve.py --port 9000
"""
import argparse
import json
import mimetypes
import os
import re
import sys
import time
import urllib.parse
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
WEB = ROOT / "web"
LIB = ROOT / "library"
HLS_ROOT = ROOT / "hls-out"  # scripts/make-hls.py output; cloud twin = S3 hls/ prefix
CATALOG = ROOT / "catalog" / "catalog.json"
sys.path.insert(0, str(ROOT / "server"))
import scan  # noqa: E402  (local module)
import thumbs  # noqa: E402  (local module — qlmanage frame extraction, no AI/image input)

MIME_EXTRA = {
    ".mp4": "video/mp4", ".m4v": "video/mp4", ".mkv": "video/x-matroska",
    ".webm": "video/webm", ".pdf": "application/pdf", ".zip": "application/zip",
    ".epub": "application/epub+zip", ".ipynb": "application/x-ipynb+json",
    ".csv": "text/csv", ".md": "text/markdown", ".js": "text/javascript",
    ".json": "application/json", ".svg": "image/svg+xml",
    ".html": "text/html", ".htm": "text/html", ".txt": "text/plain; charset=utf-8",
    ".py": "text/plain; charset=utf-8", ".sql": "text/plain; charset=utf-8",
    ".vtt": "text/vtt", ".srt": "application/x-subrip",
}

_manifest_cache = {"at": 0.0, "data": None}


class Handler(BaseHTTPRequestHandler):
    protocol_version = "HTTP/1.1"
    server_version = "OpenCoursewareHub/1.0"

    def log_message(self, fmt, *args):  # keep quiet
        pass

    # ---------- routing ----------
    def do_GET(self):
        u = urllib.parse.urlparse(self.path)
        path = u.path
        if path == "/":
            path = "/index.html"
        if path == "/api/health":
            return self._json({"ok": True, "service": "opencourseware-hub", "version": "0.1.0"})
        if path == "/api/catalog" or path == "/catalog.json":
            return self._json_file(CATALOG)
        if path == "/captions.json":
            # Dual-mode like catalog/manifest: committed artifact ships to the
            # cloud web bucket; locally serve.py aliases it. Missing = no map.
            cap = ROOT / "data" / "captions.json"
            if cap.is_file():
                return self._json_file(cap)
            return self._json({"generatedAt": 0, "captions": {}})
        if path == "/api/manifest" or path == "/manifest.json":
            # /catalog.json + /manifest.json are dual-mode aliases: the cloud
            # build ships these exact paths as S3 artifacts (see web/assets/js/api.js).
            fresh = "fresh" in urllib.parse.parse_qs(u.query)
            return self._json_manifest(fresh)
        if path == "/hls.json":
            hl = ROOT / "data" / "hls.json"
            if hl.is_file():
                return self._json_file(hl)
            return self._json({"generatedAt": 0, "hls": {}})
        if path.startswith("/hls/"):
            return self._hls_file(path[len("/hls/"):])
        if path.startswith("/media/"):
            return self._media(path[len("/media/"):])
        if path.startswith("/thumb/"):
            return self._thumb(path[len("/thumb/"):])
        return self._static(path)

    def do_HEAD(self):
        u = urllib.parse.urlparse(self.path)
        if u.path.startswith("/media/"):
            return self._media(u.path[len("/media/"):], head_only=True)
        self.send_response(404)
        self.send_header("Content-Length", "0")
        self.end_headers()

    def do_POST(self):
        u = urllib.parse.urlparse(self.path)
        if u.path == "/api/rescan":
            if not LIB.is_dir():
                # No media tree on this machine: a rescan would "succeed" with
                # 0 files and clobber the committed 6,635-file manifest.
                existing = scan.load_existing_manifest() or {}
                return self._json({
                    "error": "library/ not found on this machine — serving the "
                             "committed manifest; rescan disabled until the "
                             "media tree is present.",
                    "files": existing.get("fileCount", 0),
                }, 409)
            m = scan.build_manifest()
            _manifest_cache["data"] = m
            _manifest_cache["at"] = time.time()
            return self._json({"ok": True, "files": m["fileCount"], "bytes": m["totalBytes"]})
        return self._json({"error": "not found"}, 404)

    # ---------- handlers ----------
    def _json_manifest(self, fresh: bool):
        now = time.time()
        # Cache for 1h (was 10s — idle reloads re-scanned all 6,635 files). Use POST /api/rescan or ?fresh=1 to refresh.
        if fresh or _manifest_cache["data"] is None or now - _manifest_cache["at"] > 3600:
            _manifest_cache["data"] = scan.build_manifest()
            _manifest_cache["at"] = now
        self._json(_manifest_cache["data"])

    def _safe(self, root: Path, rel: str):
        rel = urllib.parse.unquote(rel)
        target = (root / rel).resolve()
        try:
            target.relative_to(root.resolve())
        except ValueError:
            return None
        return target if target.is_file() else None

    def _static(self, path: str):
        f = self._safe(WEB, path.lstrip("/"))
        if f is None:
            return self._text(404, "Not found")
        ctype = MIME_EXTRA.get(f.suffix.lower()) or mimetypes.guess_type(f.name)[0] or "application/octet-stream"
        body = f.read_bytes()
        self.send_response(200)
        self.send_header("Content-Type", ctype)
        self.send_header("Content-Length", str(len(body)))
        self.send_header("Cache-Control", "no-cache")
        self.end_headers()
        self.wfile.write(body)

    def _media(self, rel: str, head_only: bool = False):
        f = self._safe(LIB, rel)
        if f is None:
            return self._text(404, "Not found in library/")
        size = f.stat().st_size
        ctype = MIME_EXTRA.get(f.suffix.lower()) or mimetypes.guess_type(f.name)[0] or "application/octet-stream"
        start, end, code = 0, size - 1, 200
        rng = self.headers.get("Range")
        if rng:
            m = re.match(r"bytes=(\d*)-(\d*)", rng.strip())
            if m and (m.group(1) or m.group(2)):
                if m.group(1):
                    start = int(m.group(1))
                    end = int(m.group(2)) if m.group(2) else size - 1
                else:  # suffix form: bytes=-N
                    start = max(0, size - int(m.group(2)))
                    end = size - 1
                end = min(end, size - 1)
                code = 206
                if start > end or start >= size:
                    self.send_response(416)
                    self.send_header("Content-Range", f"bytes */{size}")
                    self.send_header("Content-Length", "0")
                    self.end_headers()
                    return
        length = end - start + 1
        self.send_response(code)
        self.send_header("Content-Type", ctype)
        self.send_header("Accept-Ranges", "bytes")
        self.send_header("Content-Length", str(length))
        if code == 206:
            self.send_header("Content-Range", f"bytes {start}-{end}/{size}")
        self.send_header("Cache-Control", "no-store")
        self.end_headers()
        if head_only:
            return
        try:
            with open(f, "rb") as fh:
                fh.seek(start)
                remaining = length
                while remaining > 0:
                    chunk = fh.read(min(512 * 1024, remaining))
                    if not chunk:
                        break
                    self.wfile.write(chunk)
                    remaining -= len(chunk)
        except (BrokenPipeError, ConnectionResetError):
            pass  # user navigated away mid-stream

    def _hls_file(self, rel: str):
        """HLS playlist/segments from hls-out/ (local twin of the S3 hls/
        prefix behind CloudFront's hls/* behavior — same URL shape both modes)."""
        f = self._safe(HLS_ROOT, rel)
        if f is None:
            return self._text(404, "Not found in hls-out/")
        ctype = {".m3u8": "application/vnd.apple.mpegurl", ".ts": "video/mp2t"}.get(f.suffix.lower(), "application/octet-stream")
        body = f.read_bytes()
        self.send_response(200)
        self.send_header("Content-Type", ctype)
        self.send_header("Content-Length", str(len(body)))
        self.send_header("Cache-Control", "max-age=3600" if f.suffix.lower() == ".ts" else "no-cache")
        self.end_headers()
        self.wfile.write(body)

    def _thumb(self, rel: str):
        """Real thumbnail for a library video: a Quick-Look-extracted first frame,
        cached as PNG under data/thumbs/<rel>.png. No AI, no image input —
        deterministic. 404 means 'no thumbnail'; the UI keeps its procedural
        gradient fallback.

        Cloud-build parity: the frontend requests /thumb/<rel>.png (the S3 bucket
        mirrors data/thumbs/ 1:1 under the thumb/ prefix, so keys match request
        paths exactly). The trailing .png is stripped here so the library lookup
        and the thumbs cache path resolve identically to before."""
        if rel.endswith(".png"):
            rel = rel[:-4]
        f = self._safe(LIB, rel)
        if f is None:
            return self._text(404, "Not found in library/")
        rel_posix = urllib.parse.unquote(rel)
        ext = f.suffix.lower()
        if ext in thumbs.IMAGE_EXT:
            # Image files are their own thumbnail.
            ctype = mimetypes.guess_type(f.name)[0] or "application/octet-stream"
            body = f.read_bytes()
            self.send_response(200)
            self.send_header("Content-Type", ctype)
            self.send_header("Content-Length", str(len(body)))
            self.send_header("Cache-Control", "max-age=3600")
            self.end_headers()
            self.wfile.write(body)
            return
        if ext not in thumbs.VIDEO_EXT:
            return self._text(404, "No thumbnail for this file type")
        p = thumbs.get(rel_posix, f)
        if p is None:
            return self._text(404, "Thumbnail extraction failed (format unsupported?)")
        st = p.stat()
        etag = f'W/"{int(st.st_mtime)}-{st.st_size}"'
        if self.headers.get("If-None-Match") == etag:
            self.send_response(304)
            self.send_header("ETag", etag)
            self.end_headers()
            return
        body = p.read_bytes()
        self.send_response(200)
        self.send_header("Content-Type", "image/png")
        self.send_header("Content-Length", str(len(body)))
        self.send_header("ETag", etag)
        self.send_header("Cache-Control", "max-age=3600")  # local hub; revalidate hourly
        self.end_headers()
        self.wfile.write(body)

    def _json(self, obj, code=200):
        body = json.dumps(obj).encode()
        self.send_response(code)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(body)))
        self.send_header("Cache-Control", "no-cache")
        self.end_headers()
        self.wfile.write(body)

    def _json_file(self, p: Path):
        if not p.is_file():
            return self._json({"error": f"{p.name} missing"}, 500)
        return self._json(json.loads(p.read_text()))

    def _text(self, code, msg):
        body = msg.encode()
        self.send_response(code)
        self.send_header("Content-Type", "text/plain; charset=utf-8")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)


def main():
    ap = argparse.ArgumentParser(description="OpenCourseware Hub server")
    ap.add_argument("--port", type=int, default=int(os.environ.get("PORT", 8765)))
    ap.add_argument("--host", default="127.0.0.1")
    args = ap.parse_args()
    if LIB.is_dir():
        scan.build_manifest()
    else:
        existing = scan.load_existing_manifest() or {}
        print(f"warning: library/ not found — serving committed manifest "
              f"({existing.get('fileCount', 0)} files); /media/* will 404 until "
              "the media tree is present (see README).")
    srv = ThreadingHTTPServer((args.host, args.port), Handler)
    print(f"OpenCourseware Hub running → http://{args.host}:{args.port}  (Ctrl-C to stop)")
    try:
        srv.serve_forever()
    except KeyboardInterrupt:
        print("\nstopped")


if __name__ == "__main__":
    main()