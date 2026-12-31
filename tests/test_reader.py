"""Verify the installed corpus, joins, graph bounds and editorial provenance."""

import copy
import json
import re
import unittest
from pathlib import Path

from frontier_reader import Corpus, CorpusError
from frontier_reader.corpus import DATA_DIR, span


class ReaderTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.reader = Corpus.load()
        cls.raw = json.loads((DATA_DIR / "corpus.json").read_bytes())
        cls.intake = json.loads((DATA_DIR / "intake.json").read_bytes())
        cls.snapshots = {key: cls.reader.source_bytes(key) for key in cls.raw["editions"]}

    def assert_rejected(self, edit, message):
        data = copy.deepcopy(self.raw)
        edit(data)
        with self.assertRaisesRegex(CorpusError, message):
            Corpus(data, self.snapshots, self.intake)

    def test_full_source_and_return_coverage(self):
        c = self.reader
        details = [c.statement(key) for key in c.sentence_ids]
        groups = {edition: [row for row in details if row["edition_id"] == edition]
                  for edition in ("amodei", "openai")}
        self.assertEqual({key: len(rows) for key, rows in groups.items()}, {"amodei": 160, "openai": 28})
        self.assertEqual(len(self.raw["editions"]["amodei"]["footnotes"]), 8)
        self.assertEqual(len(self.raw["blocks"]), 56)
        self.assertTrue(all(row["annotation"]["plain_language"] for row in details))
        self.assertTrue(all(row["source_check"]["kind"] == "literal_snapshot_match" for row in details))
        packets = c.research()["packet_reviews"]
        self.assertEqual(len(packets), 10)
        self.assertEqual(sum(row["raw_checks"] for row in packets), 988)
        self.assertEqual({key for row in packets for key in row["sentence_ids"]},
                         {row["id"] for row in groups["amodei"]})

    def test_openai_publication_day_has_provenance(self):
        edition = self.raw["editions"]["openai"]
        self.assertEqual(edition["published"], "2026-11-30")
        self.assertIn("launch post", edition["snapshot"]["date_basis"])
        self.assertEqual(edition["authors"], ["Sam Altman", "Greg Brockman", "OpenAI"])

    def test_references_keep_original_occurrences_and_share_catalog(self):
        c = self.reader
        a = c.statement("capability-measurement.s02")
        b = c.statement("oa-measurement.s01")
        r1, = a["references"]
        r2, = b["references"]
        self.assertNotEqual(r1["id"], r2["id"])
        self.assertEqual(r1["source"]["id"], r2["source"]["id"])
        self.assertEqual(r2["label"], "perplexity")
        original = b["original_text"]
        self.assertEqual(original[r2["start"]:r2["end"]], "perplexity")
        self.assertEqual({r["sentence_id"] for r in c.source("openai-perplexity")["citations"]}, {a["id"], b["id"]})

    def test_nested_footnote_and_locators_are_resolvable(self):
        row = self.reader.statement("internal-risk-reports.s02")
        note = next(occurrence for occurrence in row["references"] if occurrence["kind"] == "footnote")
        self.assertEqual(note["footnote"]["id"], "fn-6")
        self.assertEqual({row["id"] for row in note["sources"]},
                         {"openai-internal-risk", "openai-training-safety-cases"})
        self.assertIn("fn-6.s01", note["footnote"]["sentence_ids"])
        self.assertTrue(any(check["status"] == "qualified"
                            for check in self.reader.statement("fn-6.s01")["checks"]))

    def test_exact_neighbors_have_bounded_typed_edges(self):
        graph = self.reader.neighborhood("safety-thresholds.s04", hops=2, limit=3)
        nodes = {row["id"] for row in graph["nodes"]}
        self.assertEqual(len(nodes), 3)
        self.assertTrue(graph["truncated"])
        self.assertEqual(graph["root_basis"], "literal_sentence")
        self.assertTrue(all(edge["from"] in nodes and edge["to"] in nodes for edge in graph["edges"]))
        side = self.reader.neighborhood("five-part-framework.s01")
        self.assertIn(side["root_basis"], {"same_passage", "edition_topic"})
        self.assertTrue(side["nodes"])

    def test_comparisons_resolve_in_both_directions(self):
        for row in self.reader.comparison()["rows"]:
            self.assertEqual(set(row["sides"]), {"amodei", "openai"})
            for edition, ids in row["sides"].items():
                for key in ids:
                    detail = self.reader.statement(key)
                    self.assertEqual(detail["edition_id"], edition)
                    self.assertIn(row["id"], {peer["id"] for peer in detail["comparisons"]})

    def test_a_comparison_states_both_positions_and_how_they_stand(self):
        rows = {row["id"]: row for row in self.reader.comparison()["rows"]}
        stances = [row["stance"] for row in rows.values()]
        # Three questions on which each essay wants something the other doesn't ask for; the rest are answered
        # apart, by one essay only, or alike.
        self.assertEqual([row["id"] for row in rows.values() if row["stance"] == "disagree"],
                         ["law-or-shared-standards", "monitoring-control", "competition-with-leaders"])
        self.assertEqual(set(stances), {"disagree", "differently", "amodei_only", "openai_only", "agree"})
        self.assertLessEqual(len(rows), 18)
        # "Only one author proposes this" holds exactly when the other author's line says the subject is not mentioned.
        for row in rows.values():
            for edition, other in (("amodei", "openai"), ("openai", "amodei")):
                self.assertEqual(row["stance"] == f"{edition}_only", "doesn’t mention" in row["short"][other], row["id"])
                self.assertEqual(row["stance"] == f"{edition}_only", row["answer"][other] == "Not in this essay", row["id"])
            for edition, words in row.get("key", {}).items():
                self.assertIn(words, row["short"][edition])
        self.assertEqual(len({row["title"] for row in rows.values()}), len(rows))
        for row in rows.values():
            # "Our reading" names both essays and is one or two sentences: no scene, no question to the reader.
            self.assertIn("Amodei", row["crux"], row["id"])
            self.assertIn("OpenAI", row["crux"], row["id"])
            self.assertLessEqual(len(re.findall(r"[.?!](?: |$)", row["crux"])), 2, row["id"])
            self.assertNotRegex(row["crux"], r"\?|Suppose|Imagine", row["id"])
            self.assertEqual(set(row["short"]), {"amodei", "openai"})
            self.assertEqual(set(row["answer"]), {"amodei", "openai"}, row["id"])
            self.assertNotRegex(json.dumps(row), r"(?i)silen", row["id"])
            # What a company said outside its essay is a dated event, kept apart from the essay's position.
            for outside in row["elsewhere"]:
                self.assertIn(outside["edition"], {"amodei", "openai"})
                self.assertRegex(outside["start"], r"^\d{4}")
                self.assertTrue(outside["url"].startswith("https://"))
        # A sentence carries the strongest stance among the comparisons it is in.
        section = self.reader.section("openai", "two-principles")["sentences"]
        self.assertEqual(section["oa-limits.s02"]["comparison_stance"], "openai_only")
        self.assertEqual(section["oa-safeguards.s01"]["comparison_stance"], "disagree")
        self.assertEqual(section["oa-measurement.s02"]["comparison_stance"], "disagree")
        self.assertEqual(section["oa-measurement.s03"]["comparison_stance"], "differently")
        self.assertEqual(self.reader.section("openai", "purpose-and-competition")["sentences"]["oa-purpose.s01"]["comparison_stance"], "agree")
        # A sentence in no point of the comparison carries no stance.
        for marks in section.values():
            self.assertEqual(marks["comparison_stance"] is None, not marks["comparison_ids"])
        placed = [key for thread in self.reader.synthesis()["threads"] for key in thread["comparison_ids"]]
        self.assertEqual(sorted(placed), sorted(rows))
        self.assert_rejected(lambda p: p["comparisons"]["safe-or-capped"].update(stance="shared_position"), "invalid comparison label")
        self.assert_rejected(lambda p: p["comparisons"]["safe-or-capped"]["short"].pop("openai"), "missing comparison side")
        self.assert_rejected(lambda p: p["comparisons"]["safe-or-capped"].update(crux=""), "comparison text")
        self.assert_rejected(lambda p: p["comparisons"]["safe-or-capped"]["short"].update(openai="x" * 91), "too long")

    def test_a_merged_question_keeps_its_links_and_its_address(self):
        editorial = json.loads((DATA_DIR / "editorial.json").read_text("utf-8"))
        merged = editorial["comparisons_merged"]
        rows = {row["id"]: row for row in self.reader.comparison()["rows"]}
        self.assertFalse(set(merged) & set(rows))
        self.assertLessEqual(set(merged.values()), set(rows))
        self.assertIn("race-to-top>oa-competition-disperses-power", {pair["id"] for pair in rows["competition-with-leaders"]["pairs"]})
        self.assertIn("public-account>oa-publish-loss", {pair["id"] for pair in rows["outside-checkers"]["pairs"]})
        # The page sends the old addresses to the same questions.
        page = (Path(__file__).resolve().parents[1] / "web/src/compare/merged.ts").read_text("utf-8")
        self.assertEqual(dict(re.findall(r'^  "([\w-]+)": "([\w-]+)",$', page, re.M)), merged)

    def test_what_a_company_said_elsewhere_is_dated_and_sourced(self):
        rows = {row["id"]: row for row in self.reader.comparison()["rows"]}
        said = rows["national-and-shared"]["said_elsewhere"]["openai"]
        self.assertEqual((said["date"], said["answer"], said["url"]),
                         ("2026-11-20", "Yes", "https://openai.com/index/combatting-adversarial-distillation/"))
        for row in rows.values():
            for edition, line in row.get("said_elsewhere", {}).items():
                self.assertTrue(line["text"].startswith({"amodei": ("Amodei ", "Anthropic "), "openai": "OpenAI "}[edition]), row["id"])
                self.assertRegex(line["date"], r"^\d{4}-\d\d-\d\d$")
        # The export row's timeline holds both votes on the bill that combines the acts Amodei names.
        events = {item["event_id"]: item for item in rows["national-and-shared"]["elsewhere"]}
        for key in ("senate-passes-export-controls-modernization-2026-12-20", "house-passes-export-controls-modernization-2026-12-21"):
            self.assertIn(key, events)
            record = next(event for event in self.reader.timeline()["events"] if event["id"] == key)
            for name in ("MATCH", "AI OVERWATCH", "Chip Security"):
                self.assertIn(name, record["text"])

    def test_search_and_semantic_topic_are_separate(self):
        matches = self.reader.search("perplexity")
        self.assertEqual({x["edition_id"] for x in matches}, {"amodei", "openai"})
        self.assertEqual(self.reader.search("perplexity", edition_id="openai", limit=1)[0]["id"], "oa-measurement.s01")
        statement = self.reader.statement("oa-measurement.s01")
        self.assertIn("perplexity", {term["id"] for term in statement["terms"]})
        self.assertIn("thresholds", statement["topic_ids"])

    def test_offsets_include_browser_units(self):
        self.assertEqual(span("aπ🧪b", 1, 3), {"code_points": [1, 3], "utf8": [1, 7], "utf16": [1, 4]})
        row = self.reader.statement("oa-measurement.s01")
        block = self.raw["blocks"][row["anchor"]]
        visible = "".join(s["text"] for s in block["segments"])
        begin, end = row["span"]["utf16"]
        self.assertEqual(visible.encode("utf-16-le")[2 * begin:2 * end].decode("utf-16-le"), row["original_text"])

    def test_rejects_source_drift_and_crossed_comparison(self):
        with self.assertRaisesRegex(CorpusError, "source digest mismatch"):
            Corpus(self.raw, {**self.snapshots, "openai": self.snapshots["openai"] + b"\n"}, self.intake)
        self.assert_rejected(lambda p: p["sentences"]["oa-measurement.s01"].update(start=1),
                             "invalid literal sentence span")
        self.assert_rejected(
            lambda p: p["comparisons"]["perplexity-as-input"]["sides"]["openai"].append("capability-measurement.s01"),
            "crossed editions",
        )

    def test_rejects_a_new_argument_cycle(self):
        def add_cycle(p):
            p["argument"]["edges"].append({"from": "pace-frontier", "relation": "supports", "to": "risk-shapeable",
                                           "why": "A deliberately cyclic test relation."})
        self.assert_rejected(add_cycle, "motivation edges contain a cycle")


if __name__ == "__main__":
    unittest.main()
