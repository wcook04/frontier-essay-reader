"""Replay the static consumer path and verify corruption and HTTP behavior."""

import gzip
import hashlib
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
        # Every source on one sentence, fetched after its first notes are shown.
        self.assertLess(max(size(ref) for ref in ids.values()), 12.5 * 1024)
        contexts = json.loads((root / m["context_index"]["path"]).read_bytes())
        self.assertLess(max(size(ref) for ref in contexts.values()), 7 * 1024)
        # What a press on a sentence waits for. A cap in bytes, since a share of the full file moves when that file shrinks.
        self.assertLess(sum(size(ref) for ref in contexts.values()) / len(contexts), 4 * 1024)
        self.assertEqual(m["bibliographies"].keys(), m["sections"].keys())
        self.assertEqual(m["bibliography_pages"].keys(), m["sections"].keys())
        for pages in m["bibliography_pages"].values():
            self.assertTrue(pages)
            for ref in pages:
                self.assertLess(size(ref), 24 * 1024)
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
            for card in statement["comparisons"]:
                point = complete[card["id"]]
                seen.add(card["id"])
                self.assertIn(sid, point["sides"][statement["edition_id"]])
                self.assertEqual(card, {k: v for k, v in point.items() if k not in {"pairs", "elsewhere", "answer"}})
        self.assertEqual(seen, complete.keys())
        detail = root / ids["oa-measurement.s01"]["path"]
        detail.write_bytes(detail.read_bytes().replace(b"perplexity", b"perplexitx", 1))
        with self.assertRaisesRegex(BundleError, "SHA-256 mismatch"):
            verify_bundle(root)

    def test_context_and_bibliography_match_every_citation(self):
        root, manifest = self.bundle()

        def read(desc):
            return json.loads((root / desc["path"]).read_bytes())

        sources = read(manifest["sources"])
        for edition, descriptor in manifest["bibliographies"].items():
            bibliography = read(descriptor)["sources"]
            pages = manifest["bibliography_pages"][edition]
            self.assertEqual([row for part in pages for row in read(part)["sources"]], bibliography)
            order = {sid: i for i, sid in enumerate(self.corpus.sentence_ids)
                     if self.corpus.statement(sid)["edition_id"] == edition}
            expected = [row for row in sources["sources"] if edition in row["linked_by"] or
                        any(sid in order for sid in row["sentence_ids"])]
            self.assertEqual([row["id"] for row in bibliography], [row["id"] for row in expected])
            for row, source in zip(bibliography, expected):
                self.assertNotIn("notes", row)
                self.assertEqual(row["citations"], [{"sentence_id": c["sentence_id"]} for c in source["citations"]])
                self.assertEqual(row["first_sentence_id"], min(order.keys() & set(source["sentence_ids"]), key=order.get))
                for field in ("url", "title", "kind", "party", "linked_by", "essay_of"):
                    self.assertEqual(row.get(field), source.get(field))

        targets = {ref["id"]: (row["id"], ref) for group in sources.values() for row in group for ref in row["notes"]}
        details = read(manifest["statement_index"])
        contexts = read(manifest["context_index"])
        timeline = read(manifest["timeline"])
        self.assertEqual(contexts.keys(), details.keys())
        seen = set()
        for sid, descriptor in contexts.items():
            context, full = read(descriptor), read(details[sid])
            self.assertEqual(context["id"], sid)
            self.assertNotIn("events", context)
            for relation, field in (("direct", "sentences"), ("context", "context")):
                ids = [timeline["events"][i]["id"] for i in full["event_positions"][relation]]
                self.assertEqual(ids, [e["id"] for e in timeline["events"] if sid in e[field]])
                self.assertEqual(ids, self.corpus.statement(sid)["events"][relation])
            self.assertEqual(context["argument"]["roots"], full["argument"]["roots"])
            self.assertNotIn("edges", context["argument"])
            self.assertEqual(context["references"], [ref for ref in full["references"] if ref["kind"] == "footnote"])
            reading = full["reading"]
            for key in ("commentary", "questions", "cites", "check", "background", "caveat", "connects", "other_essay"):
                self.assertEqual(context["reading"].get(key), reading.get(key), (sid, key))
            self.assertEqual({note["id"] for note in context["notes"]}, set(reading.get("check", {}).get("note_ids", [])))
            # A question may cite several works. Phrases and notes can also
            # share a URL while referring to different parts of that document.
            uses = {note["id"]: note["url"] for note in full["notes"]}
            for i, answer in enumerate(reading["questions"], 1):
                if answer["source"]:
                    for j, ref in enumerate([answer, *answer.get("also", [])], 1):
                        uses[f"{sid}?{i}" + (f".{j}" if j > 1 else "")] = ref["source"]["url"]
            for i, cite in enumerate(reading["cites"], 1):
                uses[f"{sid}~{i}"] = cite["source"]["url"]
            self.assertIs(manifest["inline_citations"], True)
            resolved = {}
            for i, answer in enumerate(context["reading"]["questions"], 1):
                for j, ref in enumerate([answer, *answer.get("also", [])], 1):
                    if ref["source"]:
                        key = f"{sid}?{i}" + (f".{j}" if j > 1 else "")
                        resolved[key] = {"source": ref["source"]["id"]}
            for i, cite in enumerate(context["reading"]["cites"], 1):
                resolved[f"{sid}~{i}"] = {"source": cite["source"]["id"]}
            for key, explicit in context["citation_links"].items():
                self.assertNotEqual(resolved.get(key), explicit, key)
                resolved[key] = explicit
            self.assertEqual(resolved.keys(), uses.keys(), sid)
            for key, url in uses.items():
                source, ref = targets[key]
                self.assertEqual((ref["sentence_id"], ref["url"]), (sid, url), key)
                link = resolved[key]
                self.assertEqual((link["source"], link.get("claims")), (source, ref.get("claims")), key)
            seen.update(uses)
        self.assertEqual(seen, targets.keys())

    def test_bibliography_pages_require_the_exact_order_and_support_earlier_bundles(self):
        root, m = self.bundle()
        doc = root / "manifest.json"
        pages = m["bibliography_pages"]["amodei"]
        self.assertGreater(len(pages), 1)
        pages.reverse()
        doc.write_text(json.dumps(m))
        with self.assertRaisesRegex(BundleError, "Wrong bibliography page"):
            verify_bundle(root)
        pages.reverse()
        pages.pop()
        doc.write_text(json.dumps(m))
        with self.assertRaisesRegex(BundleError, "Incomplete bibliography"):
            verify_bundle(root)
        del m["bibliography_pages"]
        doc.write_text(json.dumps(m))
        self.assertEqual(verify_bundle(root), m)

    def test_context_verification_checks_the_citation_format(self):
        root, manifest = self.bundle()
        doc = root / "manifest.json"
        for flag, error in (("true", "Invalid inline citation"), (False, "Context differs")):
            manifest["inline_citations"] = flag
            doc.write_text(json.dumps(manifest))
            with self.assertRaisesRegex(BundleError, error):
                verify_bundle(root)

    def test_context_verification_rejects_a_valid_object_from_another_sentence(self):
        root, manifest = self.bundle()
        contexts = json.loads((root / manifest["context_index"]["path"]).read_bytes())
        contexts["oa-benefits.s02"] = contexts["oa-benefits.s01"]
        data = json.dumps(contexts).encode()
        digest = hashlib.sha256(data).hexdigest()
        path = f"objects/{digest}.json"
        (root / path).write_bytes(data)
        manifest["context_index"] = {"path": path, "sha256": digest, "bytes": len(data)}
        (root / "manifest.json").write_text(json.dumps(manifest))
        with self.assertRaisesRegex(BundleError, "Context differs.*oa-benefits.s02"):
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
