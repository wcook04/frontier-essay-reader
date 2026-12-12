"""Replay the static consumer path and verify corruption and HTTP behavior."""

import gzip
import json
import tempfile
import threading
import unittest
from pathlib import Path
from urllib.error import HTTPError
from urllib.request import Request, urlopen

from frontier_reader import Corpus
from frontier_reader.bundle import BundleError, export_bundle, verify_bundle
from frontier_reader.serve import make_server


class BundleTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.corpus = Corpus.load()

    def bundle(self):
        directory = tempfile.TemporaryDirectory()
        self.addCleanup(directory.cleanup)
        root = Path(directory.name)
        return root, export_bundle(self.corpus, root)

    def test_manifest_section_statement_source_path(self):
        root, m = self.bundle()

        def read(desc):
            return json.loads((root / desc["path"]).read_bytes())

        self.assertEqual(verify_bundle(root), m)
        self.assertEqual(export_bundle(self.corpus, root), m)
        section = read(m["sections"]["amodei"]["voluntary-actions-taken-by-anthropic-towards-these-principles"])
        note = read(section["statements"]["fn-6.s01"])
        self.assertEqual(note["id"], "fn-6.s01")
        self.assertTrue(any(ref["source"]["id"] == "openai-internal-risk" for ref in note["references"]))
        statement = read(read(m["statement_index"])["oa-measurement.s01"])
        self.assertEqual(statement["edition_id"], "openai")
        source = read(read(m["source_index"])[statement["references"][0]["source"]["id"]])
        self.assertEqual(len(source["citations"]), 2)

    def test_transfer_budgets_and_shard_integrity(self):
        root, m = self.bundle()

        def size(desc):
            return len(gzip.compress((root / desc["path"]).read_bytes(), mtime=0))

        bootstrap = len(gzip.compress((root / "manifest.json").read_bytes(), mtime=0))
        for edition in m["catalog"]["editions"]:
            first = m["sections"][edition["id"]][edition["sections"][0]["id"]]
            self.assertLess(bootstrap + size(first), 25 * 1024)
        ids = json.loads((root / m["statement_index"]["path"]).read_bytes())
        self.assertLess(max(size(ref) for ref in ids.values()), 12 * 1024)
        # Every compact row resolves to its full evidence by the same comparison ID.
        rows = json.loads((root / m["comparison"]["path"]).read_bytes())["rows"]
        graph = json.loads((root / m["graph"]["path"]).read_bytes())
        links = {(edge["from"], edge["to"]): edge for edge in graph["edges"]}
        complete = {row["id"]: row for row in rows}
        seen = set()
        for sid, descriptor in ids.items():
            statement = json.loads((root / descriptor["path"]).read_bytes())
            for link in statement["argument"]["edges"]:
                full = links[link["from"], link["to"]]
                self.assertEqual(link, {k: v for k, v in full.items() if k != "commentary"})
                if link.get("note_id"):
                    self.assertTrue(full["commentary"])
            for card in statement["comparisons"]:
                point = complete[card["id"]]
                seen.add(card["id"])
                self.assertIn(sid, point["sides"][statement["edition_id"]])
                self.assertEqual(card, {k: v for k, v in point.items() if k not in {"pairs", "elsewhere"}})
        self.assertEqual(seen, complete.keys())
        detail = root / ids["oa-measurement.s01"]["path"]
        detail.write_bytes(detail.read_bytes().replace(b"perplexity", b"perplexitx", 1))
        with self.assertRaisesRegex(BundleError, "SHA-256 mismatch"):
            verify_bundle(root)

    def test_internal_reviews_are_absent_from_export(self):
        root, m = self.bundle()
        synthesis = json.loads((root / m["synthesis"]["path"]).read_bytes())
        self.assertEqual(set(synthesis["in_brief"]), {"amodei", "openai"})
        self.assertIn("packet_reviews", self.corpus.research())
        for path in [root / "manifest.json", *(root / "objects").glob("*.json")]:
            body = path.read_bytes()
            for name in (b'"packet_reviews"', b'"raw_checks"', b'"return_archive"',
                         b'"reviewed_packets"', b'"related_material"', b'"packet":'):
                self.assertNotIn(name, body, path.name)

    def test_http_uses_immutable_etag_and_an_allowlist(self):
        root, m = self.bundle()
        (root / "unrelated.md").write_text("private test fixture", encoding="utf-8")
        with make_server(root) as server:
            thread = threading.Thread(target=server.serve_forever, daemon=True)
            thread.start()
            try:
                base = f"http://127.0.0.1:{server.server_port}"
                with urlopen(base + "/manifest.json", timeout=5) as result:
                    self.assertEqual(json.load(result), m)
                url = base + "/" + m["comparison"]["path"]
                with urlopen(Request(url, method="HEAD"), timeout=5) as result:
                    etag = result.headers["ETag"]
                    self.assertIn("immutable", result.headers["Cache-Control"])
                    self.assertEqual(result.read(), b"")
                with self.assertRaises(HTTPError) as error:
                    urlopen(Request(url, headers={"If-None-Match": etag}), timeout=5)
                self.assertEqual(error.exception.code, 304)
                error.exception.close()
                with self.assertRaises(HTTPError) as error:
                    urlopen(base + "/unrelated.md", timeout=5)
                self.assertEqual(error.exception.code, 404)
                error.exception.close()
            finally:
                server.shutdown()
                thread.join(timeout=5)


if __name__ == "__main__":
    unittest.main()
