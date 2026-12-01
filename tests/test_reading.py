"""Verify what the reading interface needs before it fetches a sentence's detail."""

import copy
import json
import re
import tempfile
import unittest
from pathlib import Path

from frontier_reader import Corpus, CorpusError
from frontier_reader.corpus import DATA_DIR, stored, term_marker


class ReadingTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.reader = Corpus.load()
        cls.raw = json.loads((DATA_DIR / "corpus.json").read_bytes())
        cls.intake = json.loads((DATA_DIR / "intake.json").read_bytes())
        cls.snapshots = {key: cls.reader.source_bytes(key) for key in cls.raw["editions"]}
        # The record a reader sees: the stored files with the latest research round laid over them.
        cls.record = stored()

    def assert_rejected(self, edit, message):
        data = copy.deepcopy(self.raw)
        edit(data)
        with self.assertRaisesRegex(CorpusError, message):
            Corpus(data, self.snapshots, self.intake)

    def test_section_marks_agree_with_each_statement(self):
        c = self.reader
        seen = set()
        for edition in c.catalog()["editions"]:
            for section in edition["sections"]:
                shard = c.section(edition["id"], section["id"])
                for key, marks in shard["sentences"].items():
                    detail = c.statement(key)
                    seen.add(key)
                    self.assertEqual((marks["start"], marks["end"]), (detail["start"], detail["end"]))
                    self.assertEqual(marks["topic_ids"], detail["topic_ids"])
                    self.assertEqual(marks["findings"], len(detail["checks"]))
                    self.assertEqual(marks["links"], sum(ref["kind"] == "source" for ref in detail["references"]))
                    self.assertEqual(marks["comparison_ids"], [row["id"] for row in detail["comparisons"]])
                    self.assertEqual(set(marks["finding_statuses"]), {check["status"] for check in detail["checks"]})
        self.assertEqual(seen, set(c.sentence_ids))

    def test_only_author_headings_are_marked_as_the_authors(self):
        editions = {row["id"]: row for row in self.reader.catalog()["editions"]}
        self.assertEqual({s["title_by"] for s in editions["openai"]["sections"]}, {"reader"})
        self.assertEqual([s["title_by"] for s in editions["amodei"]["sections"]], ["reader", "author", "author", "author"])
        originals = self.snapshots["amodei"].decode("utf-8")
        for section in editions["amodei"]["sections"]:
            if section["title_by"] == "author":
                self.assertIn(f"[{section['title']}]", originals)

    def test_note_mentions_are_exact_whole_names(self):
        c = self.reader
        note = c.statement("personal-motivation.s01")["annotation"]
        mention, = note["mentions"]["reader_context"]
        self.assertEqual(note["reader_context"][mention["start"]:mention["end"]], "Machines of Loving Grace")
        self.assertEqual(mention["url"], "https://darioamodei.com/essay/machines-of-loving-grace")
        names = {name: key for key, source in self.raw["sources"].items()
                 for name in [source["title"], *source.get("aliases", [])]}
        for key in c.sentence_ids:
            detail = c.statement(key)
            texts = [(detail["annotation"][field], rows) for field, rows in detail["annotation"]["mentions"].items()]
            texts += [(check["text"], check["mentions"]) for check in detail["checks"]]
            for text, rows in texts:
                self.assertEqual(rows, sorted(rows, key=lambda row: row["start"]))
                self.assertEqual(len({row["source_id"] for row in rows}), len(rows))
                for before, after in zip(rows, rows[1:]):
                    self.assertLessEqual(before["end"], after["start"])
                for row in rows:
                    self.assertEqual(names[text[row["start"]:row["end"]]], row["source_id"])
        # The longer of two overlapping names wins, and a name inside a longer word is left alone.
        self.assertEqual([row["source_id"] for row in c.mentions("We Must Pace the Frontier, Part 2 follows We Must Pace the Frontier.")],
                         ["amodei-part-2", "pace-frontier-part-1"])
        self.assertEqual(c.mentions("METRics and MATCHED are ordinary words."), [])

    def test_source_catalog_keeps_author_links_apart_from_added_sources(self):
        rows = {row["id"]: row for row in self.reader.source_catalog()["sources"]}
        self.assertEqual(set(rows), set(self.raw["sources"]))
        self.assertEqual({key for key, row in rows.items() if row["essay_of"]}, {"amodei-part-2", "openai-human-control"})
        for key, row in rows.items():
            self.assertEqual(bool(row["linked_by"]), self.raw["sources"][key].get("cited_in_essay") is True, key)
            self.assertNotIn("aliases", row)
        self.assertEqual(rows["openai-perplexity"]["linked_by"], ["amodei", "openai"])
        self.assertEqual(rows["machines-of-loving-grace"]["linked_by"], [])
        self.assertIn("personal-motivation.s01", rows["machines-of-loving-grace"]["mentioned_in"])

    def test_topics_have_families_and_claims_have_titles(self):
        catalog = self.reader.catalog()
        families = [family["id"] for family in catalog["families"]]
        self.assertEqual({topic["family"] for topic in catalog["topics"].values()}, set(families))
        self.assertEqual(sorted(topic["order"] for topic in catalog["topics"].values()), list(range(len(catalog["topics"]))))
        graph = self.reader.full_graph()
        titles = [node["title"] for node in graph["nodes"].values()]
        self.assertEqual(len(set(titles)), len(titles))
        self.assertTrue(all(len(title) <= 46 for title in titles))
        self.assert_rejected(lambda d: d["topics"]["pace"].update(family="nowhere"), "invalid topic family")
        self.assert_rejected(lambda d: d["argument"]["nodes"]["pace-frontier"].update(title=""), "title")
        self.assert_rejected(lambda d: d["sources"]["metr"].update(aliases=["Machines of Loving Grace"]), "two sources")

    def test_every_returned_check_is_a_sourced_note(self):
        c = self.reader
        notes = self.record["notes"]
        self.assertEqual(notes["snapshots"], {key: row["snapshot"]["sha256"] for key, row in self.raw["editions"].items()})
        rows = [note for sentence in notes["sentences"].values() for note in sentence]
        # Both essays have notes, and each note says how it bears on its sentence and whose document it cites.
        self.assertTrue(any(sid.startswith("oa-") for sid in notes["sentences"]))
        self.assertEqual({note["bears"] for note in rows}, {"supports", "complicates", "against", "background"})
        self.assertLessEqual({note["party"] for note in rows}, {"author", "company", "government", "independent", "academic", "press"})
        self.assertEqual(len({note["id"] for note in rows}), len(rows))
        for sid, sentence in notes["sentences"].items():
            detail = c.statement(sid)
            # The statement gives every stored note once; those the commentary puts aside come last and say so.
            shown = [{key: value for key, value in note.items() if key != "aside"} for note in detail["notes"]]
            self.assertEqual(sorted(shown, key=lambda note: note["id"]), sorted(sentence, key=lambda note: note["id"]))
            aside = [bool(note.get("aside")) for note in detail["notes"]]
            self.assertEqual(aside, sorted(aside))
            self.assertEqual(c.section(detail["edition_id"], detail["section_id"])["sentences"][sid]["notes"], aside.count(False)
                             ) if detail["section_id"] else None
            for note in sentence:
                self.assertTrue(note["url"].startswith("https://"), note["id"])
                self.assertIn(note["status"], {"on_record", "stated", "caveat", "open", "background"})
                self.assertLessEqual(len(note["heading"]), 64, note["id"])
                self.assertNotRegex(note["heading"], r"[.?:]$", note["id"])
                self.assertNotIn("—", note["text"], note["id"])
        self.assertEqual(c.catalog()["counts"]["notes"], len(rows))
        self.assert_rejected(lambda d: d["sentences"].pop("personal-motivation.s01"), "unassigned|unknown|coverage")

    def test_every_note_source_is_listed_once(self):
        catalog = self.reader.source_catalog()
        notes = self.record["notes"]
        listed = [note["id"] for row in catalog["sources"] + catalog["cited_in_notes"] for note in row["notes"]]
        # A source is listed for the notes that cite it ("sentence#n") and the answers that cite it ("sentence?n").
        self.assertEqual(sorted(each for each in listed if "#" in each), sorted(note["id"] for rows in notes["sentences"].values() for note in rows))
        commentary = self.record["commentary"]["sentences"]
        answers = [f"{sid}?{index + 1}" for sid, row in commentary.items() for index, item in enumerate(row["questions"]) if item["source_id"]]
        # And for the phrases of a sentence's paragraph that cite it ("sentence~n").
        phrases = [f"{sid}~{index + 1}" for sid, row in commentary.items() for index, _cite in enumerate(row.get("cites", []))]
        self.assertEqual(sorted(each for each in listed if "#" not in each), sorted(answers + phrases))
        curated = {row["url"] for row in catalog["sources"]}
        for row in catalog["cited_in_notes"]:
            self.assertNotIn(row["url"], curated)
            self.assertTrue(row["url"].startswith("https://"))
            self.assertEqual(row["sentence_ids"], list(dict.fromkeys(note["sentence_id"] for note in row["notes"])))
        self.assertEqual(len({row["url"] for row in catalog["cited_in_notes"]}), len(catalog["cited_in_notes"]))

    def test_dated_events_are_sourced_and_tied_to_sentences(self):
        c = self.reader
        stored = self.record["events"]
        self.assertEqual(stored["snapshots"], {key: row["snapshot"]["sha256"] for key, row in self.raw["editions"].items()})
        timeline = c.timeline()
        events = timeline["events"]
        self.assertEqual(events, stored["events"])
        self.assertEqual(c.catalog()["counts"]["events"], len(events))
        self.assertEqual(timeline["essays"], {"amodei": "2026-11-30", "openai": "2026-11-30"})
        self.assertEqual(len({event["id"] for event in events}), len(events))
        direct = {}
        for event in events:
            self.assertTrue(event["sources"], event["id"])
            self.assertTrue(event["sentences"] or event["context"] or event["sources"], event["id"])
            for sid in event["sentences"]:
                direct.setdefault(sid, []).append(event["id"])
        for sid in c.sentence_ids:
            detail = c.statement(sid)
            self.assertEqual(detail["events"]["direct"], direct.get(sid, []), sid)
            self.assertFalse(set(detail["events"]["direct"]) & set(detail["events"]["context"]), sid)
            if detail["section_id"]:
                self.assertEqual(c.section(detail["edition_id"], detail["section_id"])["sentences"][sid]["events"], len(direct.get(sid, [])))
        # Events bear on both essays now, and an essay's own publication is not tied to its own sentences.
        self.assertTrue(any(sid.startswith("oa-") for sid in direct))
        for event in events:
            if "essay" in event:
                self.assertFalse([sid for sid in event["sentences"] + event["context"] if c.statement(sid)["edition_id"] == event["essay"]])
        notes = self.record["notes"]

        def rejected(edit, message):
            data = copy.deepcopy(stored)
            edit(data["events"][0])
            with self.assertRaisesRegex(CorpusError, message):
                Corpus(self.raw, self.snapshots, self.intake, notes, data)

        rejected(lambda event: event.update(sentences=["nowhere.s01"]), "unknown sentence")
        rejected(lambda event: event.update(kind="milestone"), "invalid kind")
        rejected(lambda event: event.update(start="9999"), "out-of-order")
        rejected(lambda event: event["sources"][0].update(url="http://example.org/"), "HTTPS|https")
        rejected(lambda event: event.update(title=event["title"] + "."), "punctuated")

    def test_reader_facing_locators_hold_no_capture_line_numbers(self):
        for key, finding in self.raw["findings"].items():
            for ref in finding["sources"]:
                self.assertNotRegex(ref["locator"], r"(?i)\blines? \d|ESSAY\.md|snapshot|source fragment", key)

    def test_commentary_leads_every_sentence(self):
        c = self.reader
        stored = self.record["commentary"]
        self.assertEqual(stored["snapshots"], {key: row["snapshot"]["sha256"] for key, row in self.raw["editions"].items()})
        self.assertEqual(set(stored["sentences"]), set(c.sentence_ids))
        self.assertEqual(sum(row["sentences"] for row in stored["returns"]), len(c.sentence_ids))
        # The notes added by hand are listed beside the import scripts, which the public repository does not hold.
        additions = DATA_DIR.parents[2] / "tools" / "round8_additions.json"
        hand = json.loads(additions.read_bytes())["notes"] if additions.is_file() else {}
        for sid, row in stored["sentences"].items():
            reading = c.statement(sid)["reading"]
            self.assertEqual(reading["commentary"], row["commentary"])
            self.assertNotIn("explains", reading)
            self.assertNotRegex(row["commentary"], r"—|\bsilent\b|;")
            self.assertEqual([item["q"] for item in reading["questions"]], [item["q"] for item in row["questions"]])
            for item in reading["questions"]:
                self.assertTrue(item["q"].endswith("?"))
                # An answer with a figure or a date names where it comes from.
                self.assertTrue(item["source"] or not re.search(r"\d", item["a"]), sid)
                if item["source"]:
                    self.assertTrue(item["source"]["url"].startswith("https://") and item["locator"])
            for link in reading["connects"]:
                self.assertEqual(c.statement(link["sentence_id"])["edition_id"], link["edition_id"])
            # A note added by hand is never put aside.
            self.assertFalse({note["id"] for note in hand.get(sid, [])} & set(row["notes_drop"]))
        self.assert_rejected_commentary(lambda d: d["sentences"].pop("oa-limits.s01"), "cover")
        self.assert_rejected_commentary(lambda d: d["sentences"]["oa-limits.s01"]["connects"].append({"sentence_id": "nowhere.s01", "how": "x"}), "unknown sentence")
        self.assert_rejected_commentary(lambda d: d["sentences"]["oa-limits.s01"]["questions"][0].update(source_id="no-such-source"), "unknown source")
        self.assert_rejected_commentary(lambda d: d["sentences"]["oa-limits.s01"]["notes_drop"].append("oa-limits.s02#r8-1"), "another sentence")

    def test_the_revision_is_laid_over_the_earlier_record(self):
        c = self.reader
        revision = self.record["revision"]
        before = stored(revised=False)
        self.assertEqual(revision["snapshots"], {key: row["snapshot"]["sha256"] for key, row in self.raw["editions"].items()})
        self.assertEqual(set(revision["sentences"]), set(c.sentence_ids))
        self.assertEqual(len(revision["returns"]), 15)
        # A cited phrase is the words at its place in the paragraph, and the page is given the place in UTF-16 units.
        cited = 0
        for sid, row in revision["sentences"].items():
            reading = c.statement(sid)["reading"]
            self.assertEqual(len(reading["cites"]), len(row["cites"]))
            for cite, shown in zip(row["cites"], reading["cites"], strict=True):
                self.assertEqual(row["commentary"][cite["start"]:cite["end"]], cite["quote"])
                units = row["commentary"].encode("utf-16-le")
                self.assertEqual(units[shown["start"] * 2:shown["end"] * 2].decode("utf-16-le"), cite["quote"])
                self.assertTrue(shown["source"]["url"].startswith("https://") and shown["locator"])
                cited += 1
            self.assertLessEqual(len(row["questions"]), 8)
            self.assertNotRegex(row["other_essay"]["text"], r"(?i)\bsilen")
        self.assertEqual(c.catalog()["counts"]["cited_phrases"], cited)
        # A note says what it tells you, a withdrawn note is gone, and a note added by hand is never withdrawn.
        held = {note["id"]: note for rows in before["notes"]["sentences"].values() for note in rows}
        shown = {note["id"]: note for rows in self.record["notes"]["sentences"].values() for note in rows}
        gone = set(revision["notes"]["dropped"])
        self.assertEqual(set(shown), (set(held) - gone) | {note["id"] for rows in revision["notes"]["added"].values() for note in rows})
        self.assertGreater(sum("tells" in note for note in shown.values()) / len(shown), 0.95)
        additions = DATA_DIR.parents[2] / "tools" / "round8_additions.json"
        if additions.is_file():
            self.assertFalse(gone & {note["id"] for rows in json.loads(additions.read_bytes())["notes"].values() for note in rows})
        # The earlier files are untouched: laying the revision over them changes a copy.
        self.assertEqual(before["notes"], json.loads((DATA_DIR / "notes.json").read_bytes()))
        # Every link of the map joins two claims once, and each point of the comparison keeps its topic.
        graph = c.full_graph()
        self.assertEqual(len({(edge["from"], edge["to"]) for edge in graph["edges"]}), len(graph["edges"]))
        self.assertTrue(all(row["topic_id"] in c.catalog()["topics"] for row in c.comparison()["rows"]))

    def test_a_term_is_marked_where_it_means_the_term(self):
        c = self.reader
        glossary = c.glossary()
        self.assertEqual(c.catalog()["counts"]["terms"], len(glossary))
        marks = term_marker(glossary)
        texts = c._texts()
        for key, entry in glossary.items():
            self.assertLessEqual(set(entry["places"]), set(c.sentence_ids), key)
            self.assertLessEqual(set(entry.get("ok", [])) | set(entry.get("local", {})), set(texts), key)
            self.assertLessEqual(len(entry["definition"]), 260, key)
        # A name is matched as written: the MATCH Act is not the verb, and a careful form is marked only where it was checked.
        act = next(key for key, entry in glossary.items() if "MATCH" in entry["forms"])
        self.assertEqual([key for _s, _e, key in marks("The MATCH Act would match allied controls.")], [act])
        careful = next((key, entry) for key, entry in glossary.items() if entry.get("careful") and entry.get("ok"))
        form = careful[1]["careful"][0]
        self.assertNotIn(careful[0], [key for _s, _e, key in marks(f"A sentence about {form} of another kind.")])
        self.assertIn(careful[0], [key for _s, _e, key in marks(f"A sentence about {form} of the right kind.", careful[1]["ok"][0])])
        # The background is short pieces, each tied to sentences, and a sentence lists the pieces that matter at it.
        primer = c.primer()
        self.assertEqual(c.catalog()["counts"]["background"], len(primer["pieces"]))
        for index, piece in enumerate(primer["pieces"]):
            self.assertIn(piece["for"], primer["readers"])
            for place in piece["sentences"]:
                self.assertIn(index, [each["index"] for each in c.statement(place["id"])["reading"]["background"]])

    def assert_rejected_revision(self, change, pattern):
        revision = json.loads((DATA_DIR / "revision.json").read_bytes())
        change(revision)
        with tempfile.TemporaryDirectory() as scratch:
            for path in DATA_DIR.iterdir():
                if path.is_file():
                    (Path(scratch) / path.name).write_bytes(path.read_bytes() if path.name != "revision.json" else json.dumps(revision).encode())
            with self.assertRaisesRegex(CorpusError, pattern):
                Corpus.load(Path(scratch))

    def test_a_malformed_revision_is_rejected(self):
        sid = next(sid for sid, row in self.record["revision"]["sentences"].items() if row["cites"])
        self.assert_rejected_revision(lambda d: d["sentences"][sid]["cites"][0].update(quote="other words"), "not at its place")
        self.assert_rejected_revision(lambda d: d["sentences"][sid]["cites"][0].update(source_id="no-such-source"), "unknown source")
        self.assert_rejected_revision(lambda d: d["primer"][0].update(sentence_ids=["nowhere.s01"]), "distinct known IDs")
        self.assert_rejected_revision(lambda d: next(iter(d["glossary"].values())).update(local={"nowhere.s01/c": "x" * 50}), "does not have")
        self.assert_rejected_revision(lambda d: d["argument"]["edges"].append(dict(d["argument"]["edges"][0])), "invalid argument edge")

    def assert_rejected_commentary(self, change, pattern):
        stored = json.loads((DATA_DIR / "commentary.json").read_bytes())
        change(stored)
        with tempfile.TemporaryDirectory() as scratch:
            # The rules for commentary.json are checked on it alone, without the later revision laid over it.
            for path in DATA_DIR.iterdir():
                if path.is_file() and path.name != "revision.json":
                    (Path(scratch) / path.name).write_bytes(path.read_bytes() if path.name != "commentary.json" else json.dumps(stored).encode())
            with self.assertRaisesRegex(CorpusError, pattern):
                Corpus.load(Path(scratch))


if __name__ == "__main__":
    unittest.main()
