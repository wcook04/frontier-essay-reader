"""Serve a verified static reader bundle on the IPv4 loopback interface."""

from __future__ import annotations

import hashlib
from http import HTTPStatus
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

from .bundle import MANIFEST_NAME, BundleError, _bundle_snapshot, _read_bundle_object


def _etag_matches(header: str, etag: str) -> bool:
    for candidate in header.split(","):
        validator = candidate.strip().removeprefix("W/")
        if validator in ("*", etag):
            return True
    return False


def make_server(output: Path, port: int = 0) -> ThreadingHTTPServer:
    """Validate the bundle and bind a server to 127.0.0.1, without starting its loop."""

    output = Path(output).absolute()
    _, manifest_bytes, allowed = _bundle_snapshot(output)
    manifest_etag = f'"{hashlib.sha256(manifest_bytes).hexdigest()}"'
    manifest_route = f"/{MANIFEST_NAME}"

    class BundleHandler(BaseHTTPRequestHandler):
        def do_GET(self) -> None:
            self._respond(send_body=True)

        def do_HEAD(self) -> None:
            self._respond(send_body=False)

        def _respond(self, *, send_body: bool) -> None:
            # BaseHTTPRequestHandler normalizes a leading double slash.
            target = self.requestline.split()[1]
            if target == manifest_route:
                data = manifest_bytes
                etag = manifest_etag
                content_type = "application/json; charset=utf-8"
                cache_control = "no-cache"
            else:
                descriptor = allowed.get(target[1:]) if target.startswith("/") else None
                if descriptor is None:
                    self.send_error(HTTPStatus.NOT_FOUND)
                    return
                try:
                    data = _read_bundle_object(output, descriptor)
                except BundleError:
                    self.send_error(HTTPStatus.INTERNAL_SERVER_ERROR, "Bundle object unavailable")
                    return
                etag = f'"{descriptor["sha256"]}"'
                content_type = (
                    "text/markdown; charset=utf-8" if target.endswith(".md")
                    else "text/plain; charset=utf-8" if target.endswith(".argdown")
                    else "application/json; charset=utf-8"
                )
                cache_control = "private, max-age=31536000, immutable"

            not_modified = _etag_matches(self.headers.get("If-None-Match", ""), etag)
            self.send_response(HTTPStatus.NOT_MODIFIED if not_modified else HTTPStatus.OK)
            self.send_header("ETag", etag)
            self.send_header("Cache-Control", cache_control)
            if not not_modified:
                self.send_header("Content-Type", content_type)
                self.send_header("Content-Length", str(len(data)))
            self.end_headers()
            if send_body and not not_modified:
                self.wfile.write(data)

    return ThreadingHTTPServer(("127.0.0.1", port), BundleHandler)
