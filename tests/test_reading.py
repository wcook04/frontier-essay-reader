"""Verify what the reading interface needs before it fetches a sentence's detail."""

import copy
import json
import re
import tempfile
import unittest
from pathlib import Path

from frontier_reader import Corpus, CorpusError
from frontier_reader.bundle import export_bundle, verify_bundle
from frontier_reader.corpus import DATA_DIR, stored, term_marker


# These two files number the questions and grade the claims of the finished edition, so a test that
# reads an earlier or a changed edition leaves them behind.
FINISHED = {"leads.json", "wording.json"}


class ReadingTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.reader = Corpus.load()
        cls.raw = json.loads((DATA_DIR / "corpus.json").read_bytes())
        cls.intake = json.loads((DATA_DIR / "intake.json").read_bytes())
        cls.snapshots = {key: cls.reader.source_bytes(key) for key in cls.raw["editions"]}
        # The record a reader sees: the stored files with the latest research round laid over them.
        cls.record = stored()
        # Synthetic overlays run without editorial.json. Its dates can precede the base events.
        additions = {event["id"] for event in cls.record["editorial"]["events"]}
        cls.base_event = next(event["id"] for event in cls.record["events"]["events"] if event["id"] not in additions)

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
        self.assertGreaterEqual(set(rows), set(self.raw["sources"]))
        self.assertEqual({key for key, row in rows.items() if row["essay_of"]}, {"amodei-part-2", "openai-human-control"})
        for key, row in rows.items():
            self.assertEqual(bool(row["linked_by"]), self.raw["sources"].get(key, {}).get("cited_in_essay") is True, key)
            self.assertNotIn("aliases", row)
        self.assertEqual(rows["openai-perplexity"]["linked_by"], ["amodei", "openai"])
        self.assertEqual(rows["machines-of-loving-grace"]["linked_by"], [])
        self.assertIn("personal-motivation.s01", rows["machines-of-loving-grace"]["mentioned_in"])

    def test_address_bookmark_survives_a_named_catalogue_entry(self):
        catalog = self.reader.source_catalog()
        rows = catalog["sources"] + catalog["cited_in_notes"]
        old = "ref-f9e9a266567f4114"
        self.assertNotIn(old, {row["id"] for row in rows})
        self.assertEqual([row["id"] for row in rows if row.get("reference_id") == old], ["s-63d18346c1"])
        for row in catalog["sources"]:
            if "reference_id" in row:
                self.assertEqual(self.reader.source(row["reference_id"]), self.reader.source(row["id"]))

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
                self.assertLessEqual(len(note["heading"]), 80, note["id"])
                self.assertNotRegex(note["heading"], r"[.?:]$", note["id"])
                self.assertNotIn("—", note["text"], note["id"])
        self.assertEqual(c.catalog()["counts"]["notes"], len(rows))
        self.assert_rejected(lambda d: d["sentences"].pop("personal-motivation.s01"), "unassigned|unknown|coverage")

    def test_note_search_and_reverse_map_links_match_the_reading(self):
        c = self.reader
        catalog = c.source_catalog()
        actual = {(ref["id"], claim["id"], claim["title"])
                  for row in catalog["sources"] + catalog["cited_in_notes"]
                  for ref in row["notes"] for claim in ref.get("claims", [])}
        expected = {(note["id"], key, claim["title"])
                    for key, claim in c.full_graph()["nodes"].items() for note in claim["evidence"]}
        self.assertEqual(actual, expected)
        for row in c.search_index():
            notes = c.statement(row["id"])["notes"]
            self.assertEqual(row["notes"], [{"id": n["id"], "text": n["text"], "tells": n.get("tells", "")} for n in notes])
        self.assertIn("risk-is-shaped.s01", {r["id"] for r in c.search("complete mediation")})
        self.assertIn("oa-purpose.s01", {r["id"] for r in c.search("introductory physics class")})

    def test_search_finds_source_titles_and_keeps_timestamps_whole(self):
        c = self.reader
        self.assertEqual([r["id"] for r in c.search("Kaplan 7:49")], ["recursive-speed-limit.s05"])
        self.assertEqual([r["id"] for r in c.search("12x")], ["recursive-speed-limit.s05"])
        self.assertIn("oa-benefits.s04", {r["id"] for r in c.search("Bucinca")})
        self.assertIn("oa-measurement.s01", {r["id"] for r in c.search("82.89")})
        self.assertIn("public-updates.s02", {r["id"] for r in c.search("Developer Productivity Experiment Design")})

    def test_multiple_sources_for_one_answer(self):
        statement = self.reader.statement("release-and-use-delays.s03")
        q = statement["reading"]["questions"][0]
        self.assertEqual([r["source"]["id"] for r in [q, *q["also"]]], ["openai-human-control", "amodei-part-2"])
        def bad_question(data, refs):
            data["sentences"]["oa-limits.s01"]["questions"][0]["also"] = refs
        self.assert_rejected_commentary(lambda data: bad_question(data, [{"source_id": "missing"}]), "unknown source")
        source = {"source_id": "amodei-part-2", "locator": "Voluntary Actions"}
        self.assert_rejected_commentary(lambda data: bad_question(data, [source, source]), "duplicate answer citation")

    def test_every_note_source_is_listed_once(self):
        catalog = self.reader.source_catalog()
        notes = self.record["notes"]
        listed = [note["id"] for row in catalog["sources"] + catalog["cited_in_notes"] for note in row["notes"]]
        # A source is listed for the notes that cite it ("sentence#n") and the answers that cite it ("sentence?n").
        self.assertEqual(sorted(each for each in listed if "#" in each), sorted(note["id"] for rows in notes["sentences"].values() for note in rows))
        commentary = self.record["commentary"]["sentences"]
        answers = [f"{sid}?{index + 1}" for sid, row in commentary.items() for index, item in enumerate(row["questions"]) if item["source_id"]]
        answers.extend(f"{sid}?{index + 1}.{ordinal}" for sid, row in commentary.items()
                       for index, item in enumerate(row["questions"]) for ordinal, _ in enumerate(item.get("also", []), 2))
        # And for the phrases of a sentence's paragraph that cite it ("sentence~n").
        phrases = [f"{sid}~{index + 1}" for sid, row in commentary.items() for index, _cite in enumerate(row.get("cites", []))]
        self.assertEqual(sorted(each for each in listed if "#" not in each), sorted(answers + phrases))
        curated = {row["url"] for row in catalog["sources"]}
        direct = {e["id"]: e["sentences"] for e in self.reader.timeline()["events"]}
        for row in catalog["cited_in_notes"]:
            self.assertNotIn(row["url"], curated)
            self.assertTrue(row["url"].startswith("https://"))
            used = [note["sentence_id"] for note in row["notes"]]
            used.extend(sid for eid in row.get("event_ids", []) for sid in direct[eid])
            self.assertEqual(row["sentence_ids"], list(dict.fromkeys(used)))
        self.assertEqual(len({row["url"] for row in catalog["cited_in_notes"]}), len(catalog["cited_in_notes"]))

    def test_map_readings_and_published_arguments_are_traceable_in_both_directions(self):
        graph = self.reader.full_graph()["nodes"]
        catalogue = self.reader.source_catalog()
        positions = {}
        for row in catalogue["sources"] + catalogue["cited_in_notes"]:
            key = row["id"]
            if "map_uses" in row:
                self.assertEqual(row["map_uses"], self.reader.source(key)["map_uses"])
            for item in row.get("map_uses", []):
                self.assertNotIn(item["id"], positions)
                positions[item["id"]] = (key, item["claim"], item["side"], item["who"], item["locator"])
        for claim, node in graph.items():
            notes = {note["id"] for note in node["evidence"]}
            voices = set()
            for side in ("for", "against"):
                for voice in node.get(f"case_{side}", []):
                    voices.add(voice["id"])
                    key = self.reader.source(voice["source_id"])["id"]
                    self.assertEqual(voice["catalog_id"], key)
                    self.assertEqual(positions.pop(voice["id"]),
                                     (key, claim, side, voice["who"], voice["locator"]))
            refs = set()
            for part in node["assessment"]:
                if "note" in part:
                    self.assertIn(part["note"], notes)
                    refs.add(part["note"])
                if "voice" in part:
                    self.assertIn(part["voice"], voices)
                    refs.add(part["voice"])
            self.assertGreaterEqual(len(refs), 2)
        self.assertFalse(positions)
        uses = self.reader.source("metr-perplexity-review")["map_uses"]
        self.assertEqual({v["side"] for v in uses if v["claim"] == "oa-publish-loss"}, {"for", "against"})
        gates = self.reader.source("gates-economist-interview-2026-12-10")
        clips = next(v["clips"] for v in gates["map_uses"] if v["claim"] == "common-rules")
        self.assertEqual([x["url"].split("&t=")[1] for x in clips], ["3326s", "3399s"])
        gap = next(v for v in gates["locations"] if v["second"] == 3373)
        self.assertFalse(gap.get("case_ids"))

    def test_map_assessments_reject_unrelated_evidence_and_changed_locations(self):
        for change, message in [
            (lambda a: a["assessments"]["risk-shapeable"][0].update(voice="for:metr-perplexity-review"),
             "published argument on this claim"),
            (lambda a: a["assessments"]["risk-shapeable"][1].update(note="embedded-evaluators.s04#r8-1"),
             "evidence on this claim"),
            (lambda a: a["assessments"]["risk-shapeable"].__delitem__(slice(1, None)), "two distinct"),
            (lambda a: a["nodes"]["common-rules"]["case_for"][1]["clips"][1].update(start=3400),
             "clips disagree"),
            (lambda a: a["nodes"]["common-rules"]["case_for"][1].update(source_id="metr-perplexity-review"),
             "argument source mismatch"),
        ]:
            with self.subTest(message=message), self.assertRaisesRegex(CorpusError, message):
                overlay = copy.deepcopy(self.record["editorial"])
                change(overlay["argument"])
                self._load_edition(overlay)

    def test_locations_cover_each_cited_page_and_instant(self):
        c = self.reader
        catalog = c.source_catalog()
        timeline = c.timeline()
        events = {event["id"]: event for event in timeline["events"]}
        for row in catalog["sources"] + catalog["cited_in_notes"]:
            key = row["id"]
            notes = row["notes"]
            refs = {(eid, i): events[eid]["sources"][i]
                    for eid in row.get("event_ids", [])
                    for i, sid in enumerate(timeline["source_ids"][eid]) if sid == key}
            cases = row.get("map_uses", [])
            cited = [*notes, *refs.values(), *(clip for use in cases for clip in use.get("clips", []))]
            pages = {r["pdf_page"] for r in cited if "pdf_page" in r}
            times = {r["clip"]["start"] for r in cited if "clip" in r}
            self.assertFalse(pages and times, key)
            locations = row.get("locations", [])
            self.assertEqual(c.source(key).get("locations", []), locations, key)
            field = "page" if pages else "second"
            self.assertEqual([loc[field] for loc in locations], sorted(pages | times), key)
            for loc in locations:
                value = loc[field]

                def contains(ref):
                    if pages:
                        return ref.get("pdf_page") == value
                    clip = ref.get("clip")
                    return clip and value in range(clip["start"], clip["end"])

                self.assertIn(loc["url"], {r["url"] for r in cited if contains(r) and
                                           (pages or r["clip"]["start"] == value)}, key)
                self.assertEqual(loc["note_ids"], [n["id"] for n in notes if contains(n)], key)
                self.assertEqual(loc.get("case_ids", []), [use["id"] for use in cases
                                 if any(contains(clip) for clip in use.get("clips", []))], key)
                self.assertEqual(loc["events"], [{"event_id": eid, "source_index": i}
                                                 for (eid, i), r in refs.items() if contains(r)], key)

    def test_overlapping_passages_keep_their_own_event_source_numbers(self):
        def at(key, time):
            return next(loc for loc in self.reader.source(key)["locations"] if loc["second"] == time)

        clip = at("kaplan-klimovic-eth-2026-12-10", 469)
        self.assertEqual([event["source_index"] for event in clip["events"]], [0, 5])
        self.assertGreaterEqual(len(clip["note_ids"]), 2)
        boundary = at("time-amodei-interview-dec-2026", 2408)
        self.assertEqual([ref["source_index"] for ref in boundary["events"]
                          if ref["event_id"] == "e-2026-11-30-e"], [4])

    def test_every_source_opens_the_corresponding_evidence_in_both_directions(self):
        c = self.reader
        catalog = c.source_catalog()
        rows = catalog["sources"] + catalog["cited_in_notes"]
        sources = {row["id"]: row for row in rows}
        self.assertEqual(len(rows), len(sources))
        self.assertEqual(set(sources), set(c.source_ids))
        events = c.timeline()
        expected = {}
        for event in events["events"]:
            ids = events["source_ids"][event["id"]]
            self.assertEqual(len(ids), len(event["sources"]))
            for key in ids:
                expected.setdefault(key, set()).add(event["id"])
                self.assertLessEqual(set(event["sentences"]), set(sources[key]["sentence_ids"]))
        statements = {sid: c.statement(sid) for sid in c.sentence_ids}
        for key, row in sources.items():
            card = c.source(key)
            self.assertEqual(set(row.get("event_ids", [])), expected.get(key, set()))
            for field in ("notes", "sentence_ids", "event_ids"):
                self.assertEqual(card.get(field), row.get(field))
            for ref in row["notes"]:
                sid = ref["sentence_id"]
                self.assertIn(sid, row["sentence_ids"])
                statement = statements[sid]
                if ref["use"] == "note":
                    note = next(note for note in statement["notes"] if note["id"] == ref["id"])
                    self.assertEqual((ref["url"], ref["locator"]), (note["url"], note["locator"]))
                elif ref["use"] == "question":
                    question = statement["reading"]["questions"][ref["number"] - 1]
                    self.assertEqual(ref["heading"], question["q"])
                    ordinal = ref["id"].split("?")[1].partition(".")[2]
                    use = question["also"][int(ordinal) - 2] if ordinal else question
                    self.assertEqual((ref["url"], ref["locator"]), (use["source"]["url"], use["locator"]))
                    self.assertEqual(c.source(use["source"]["id"])["id"], key)
                else:
                    self.assertEqual(ref["use"], "phrase")
                    reading = statement["reading"]
                    cite = reading["cites"][ref["number"] - 1]
                    self.assertEqual((ref["url"], ref["locator"]), (cite["source"]["url"], cite["locator"]))
                    chars = reading["commentary"].encode("utf-16-le")
                    self.assertEqual(ref["heading"], chars[cite["start"] * 2:cite["end"] * 2].decode("utf-16-le"))
        self.assertIn("personal-motivation.s01", sources["pace-frontier-part-1"]["sentence_ids"])
        self.assertIn("amodei-time-interview-2026-11-30", sources["time-2026-editor-letter"]["event_ids"])
        first, = events["source_ids"]["p01-r8-deepspeech-preprint"]
        self.assertIn("1512.02595", sources[first]["url"])

    def test_timeline_explains_one_direct_event_for_each_sentence(self):
        readings = self.reader.timeline()["sentence_readings"]
        self.assertEqual(readings.keys(), set(self.reader.sentence_ids))
        self.assertEqual(len({note["text"] for note in readings.values()}), len(readings))
        for sid, note in readings.items():
            self.assertIn(note["event_id"], self.reader.statement(sid)["events"]["direct"])
            self.assertTrue(note["text"].strip())
            self.assertLessEqual(len(note["text"]), 210, sid)

    def test_sentence_reading_cannot_use_context_or_skip_a_sentence(self):
        overlay = copy.deepcopy(self.record["editorial"])
        readings = overlay["sentence_readings"]
        sid = next(s for s in readings if self.reader.statement(s)["events"]["context"])
        readings[sid]["event_id"] = self.reader.statement(sid)["events"]["context"][0]
        with self.assertRaisesRegex(CorpusError, "needs a direct event"):
            self._load_edition(overlay)
        del readings[sid]
        with self.assertRaisesRegex(CorpusError, "must cover both essays"):
            self._load_edition(overlay)

    def test_timeline_explains_every_link_in_both_directions(self):
        timeline = self.reader.timeline()
        notes = timeline["event_readings"]
        seen = set()
        for event in timeline["events"]:
            key = event["id"]
            linked = set(event["sentences"] + event["context"])
            self.assertEqual(notes[key].keys(), linked, key)
            for sid in linked:
                text = notes[key][sid]
                self.assertTrue(text.strip())
                self.assertLessEqual(len(text), 210, (key, sid))
                self.assertNotIn(text, seen, (key, sid))
                seen.add(text)
                lead = timeline["sentence_readings"][sid]
                if lead["event_id"] == key:
                    self.assertEqual(text, lead["text"])

    def test_timeline_rejects_missing_unlinked_and_duplicate_notes(self):
        overlay = copy.deepcopy(self.record["editorial"])
        notes = overlay["event_readings"]
        key = next(key for key, values in notes.items() if values)
        sid, text = notes[key].popitem()
        with self.assertRaisesRegex(CorpusError, "must match the linked sentences"):
            self._load_edition(overlay)
        notes[key][sid] = text
        extra = next(s for s in self.reader.sentence_ids if s not in self.reader.timeline()["event_readings"][key])
        notes[key][extra] = text
        with self.assertRaisesRegex(CorpusError, "must match the linked sentences"):
            self._load_edition(overlay)
        del notes[key][extra]
        sid, lead = next(iter(overlay["sentence_readings"].items()))
        notes.setdefault(lead["event_id"], {})[sid] = lead["text"]
        with self.assertRaisesRegex(CorpusError, "repeat the starting event"):
            self._load_edition(overlay)

    def test_later_readings_follow_the_passages_instead_of_the_event_clock(self):
        timeline = self.reader.timeline()
        updates = timeline["followups"]
        dates = timeline["source_dates"]
        boundary = max(timeline["essays"].values())
        dated = {k for k, days in dates.items() if any(len(day) == 10 and day > boundary for day in days)}
        self.assertEqual(set(updates), dated)
        for event in timeline["events"]:
            key = event["id"]
            self.assertEqual(len(dates[key]), len(event["sources"]))
            if key in updates:
                note = updates[key]
                indices = note["source_indices"]
                self.assertEqual(note["date"], max(dates[key][i] for i in indices))
                self.assertEqual(note["date"], dates[key][indices[0]])
                self.assertEqual(bool(event["sentences"]), "sentence_id" in note)
        self.assertEqual(dates["altman-hope-forum-2026-12-03"][2], "2026-12-03")
        self.assertEqual(updates["altman-hope-forum-2026-12-03"]["date"], "2026-12-09")
        self.assertEqual(updates["e-2027-01-a"]["date"], "2026-12-10")
        self.assertEqual(dates["e-2026-11-06-a"], ["2026-11-06"] * 2)
        self.assertEqual(dates["metr-openai-assessment-status-2026-12-07"], [""])
        self.assertEqual(dates["e-2026-11-30-g"][0], "2026-11")

    def test_followup_cannot_drift_to_a_different_passage_or_unrelated_sentence(self):
        key = "anthropic-introduces-claude-2023-03-14"
        event = next(e for e in self.reader.timeline()["events"] if e["id"] == key)
        prior = {"source_index": 0, "source_id": self.reader.timeline()["source_ids"][key][0],
                 "locator": event["sources"][0]["locator"]}
        for edit, error in [
            (lambda n: n.update(sentence_id="oa-purpose.s01"), "direct sentence"),
            (lambda n: n.update(citations=[prior]), "after both essays"),
            (lambda n: n["citations"][0].update(locator="Later in the talk"), "no longer matches"),
            (lambda n: n["citations"][0].update(source_index=True), "source index"),
            (lambda n: n["citations"].extend(n["citations"]), "duplicate source index"),
        ]:
            with self.subTest(error=error), self.assertRaisesRegex(CorpusError, error):
                overlay = copy.deepcopy(self.record["editorial"])
                edit(overlay["followups"][key])
                self._load_edition(overlay)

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
        additions = Path(__file__).resolve().parents[1] / "tools" / "round8_additions.json"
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
        c, record = self._load_edition()
        revision = record["revision"]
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
        shown = {note["id"]: note for rows in record["notes"]["sentences"].values() for note in rows}
        gone = set(revision["notes"]["dropped"])
        self.assertEqual(set(shown), (set(held) - gone) | {note["id"] for rows in revision["notes"]["added"].values() for note in rows})
        self.assertGreater(sum("tells" in note for note in shown.values()) / len(shown), 0.95)
        additions = Path(__file__).resolve().parents[1] / "tools" / "round8_additions.json"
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
            # A definition written for one of this site’s answers goes when the answer is rewritten and no longer uses the word.
            for place in (each for each in entry.get("local", {}) if "/" in each):
                self.assertIn(key, {term for _s, _e, term in marks(texts[place], place)}, f"{key}: {place} doesn’t use the word")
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
                if path.is_file() and path.name not in {"editorial.json", *FINISHED}:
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
                if path.is_file() and path.name not in {"revision.json", "editorial.json", *FINISHED}:
                    (Path(scratch) / path.name).write_bytes(path.read_bytes() if path.name != "commentary.json" else json.dumps(stored).encode())
            with self.assertRaisesRegex(CorpusError, pattern):
                Corpus.load(Path(scratch))

    def _load_edition(self, editorial=None, *, revised=True):
        with tempfile.TemporaryDirectory() as scratch:
            folder = Path(scratch)
            for path in DATA_DIR.iterdir():
                if path.is_file() and path.name not in {"editorial.json", *FINISHED}:
                    (folder / path.name).write_bytes(path.read_bytes())
            if editorial is not None:
                (folder / "editorial.json").write_text(json.dumps(editorial), encoding="utf-8")
            return Corpus.load(folder, revised=revised), stored(folder, revised=revised)

    def _editorial(self):
        return {"schema": "frontier-reader.editorial.v1", "snapshots": self.record["revision"]["snapshots"]}

    def test_editorial_clips_reach_the_reader_and_the_reverse_index(self):
        editorial = self._editorial()
        sid = "oa-limits.s01"
        url = "https://www.youtube.com/watch?v=qXwZiW2ZYTQ"
        other_url = "https://www.youtube.com/watch?v=qxwZiW2ZYTQ"
        video = {"url": url, "title": "Recorded interview", "publisher": "Interviewer", "date": "2026-12-01",
                 "kind": "video", "party": "press"}
        clip = {"start": 3670, "end": 3681}
        ref = {"source_id": "interview", "clip": clip}
        other_ref = {"source_id": "second-interview", "clip": {"start": 2, "end": 10}}
        note_id = f"{sid}#editorial-1"
        event = {"id": "interview-event", "start": "2026-12-01", "end": "", "public": "", "planned": False,
                 "kind": "statement", "actor": "Interviewer", "title": "The interview airs", "text": "The interviewer published the discussion.",
                 "limit": "", "sources": [ref, other_ref], "sentences": [sid], "context": []}
        # This fixture overlays the research revision, without the production editorial changes.
        graph = self.record["revision"]["argument"]
        claim = self.record["corpus"]["argument"]["theses"][0]
        source = next(key for key in graph["nodes"] if key != claim and
                      not any({edge["from"], edge["to"]} == {key, claim} for edge in graph["edges"]))
        edge = {"from": source, "to": claim, "relation": "complements", "why": "The claims give two reasons for the proposal."}
        editorial.update(sources={"interview": video, "second-interview": {**video, "url": other_url}},
                         sentences={sid: {"commentary": "🌐 The interview adds context.", "cites": [
                             {**ref, "start": 2, "end": 15, "quote": "The interview"}], "questions_add": [
                             {**ref, "q": "What was discussed?", "a": "The interviewer asked about safeguards.",
                              "for": "", "locator": "Discussion of safeguards"}], "notes_first": [note_id]}},
                         notes={sid: [{**ref, "id": note_id, "heading": "An interview about safeguards", "text": "They discussed safeguards.",
                                       "status": "stated", "bears": "background", "lens": []}]},
                         notes_revised={note_id: {"locator": "Government oversight"}},
                         events=[event], events_revised={self.base_event: {"limit": "This is the revised limit."}},
                         argument={"nodes": {claim: {"text": "This is a revised claim."}}, "edges": [edge]},
                         comparisons={"safe-or-capped": {"elsewhere": [{"edition": "openai", "event_id": event["id"],
                                                                        "text": "The other interview is relevant.", "source_index": 1}]}})
        reader, _record = self._load_edition(editorial)
        original, bare = self._load_edition(editorial, revised=False)
        self.assertIsNone(bare["editorial"])
        self.assertNotIn(event["id"], original.statement(sid)["events"]["direct"])
        self.assertEqual(reader.source_bytes("openai"), original.source_bytes("openai"))
        statement = reader.statement(sid)
        self.assertEqual(statement["reading"]["cites"][0]["start"], 3)
        shown = statement["reading"]["cites"][0]
        timed = f"{url}&t=3670s"
        self.assertEqual((shown["source"]["id"], shown["source"]["url"], shown["locator"]), ("interview", timed, "1:01:10–1:01:21"))
        answered = statement["reading"]["questions"][-1]
        self.assertEqual(answered["source"]["url"], timed)
        self.assertEqual(answered["locator"], "1:01:10–1:01:21 · Discussion of safeguards")
        note = statement["notes"][0]
        self.assertEqual((note["id"], note["url"], note["source_title"]), (note_id, timed, video["title"]))
        self.assertEqual(note["locator"], "1:01:10–1:01:21 · Government oversight")
        self.assertIn(event["id"], statement["events"]["direct"])
        recorded = next(row for row in reader.timeline()["events"] if row["id"] == event["id"])
        self.assertEqual(recorded["sources"][0]["url"], timed)
        revised = next(row for row in reader.timeline()["events"] if row["id"] == self.base_event)
        self.assertEqual(revised["limit"], "This is the revised limit.")
        self.assertEqual(reader.full_graph()["nodes"][claim]["text"], "This is a revised claim.")
        self.assertIn(edge, reader.full_graph()["edges"])
        comparison = next(row for row in reader.comparison()["rows"] if row["id"] == "safe-or-capped")
        self.assertEqual(comparison["elsewhere"][0]["url"], f"{other_url}&t=2s")
        for key, canonical, uses in (("interview", url, 3), ("second-interview", other_url, 0)):
            sources = reader.source_catalog()
            row, = [item for item in sources["sources"] + sources["cited_in_notes"] if item.get("id") == key]
            self.assertEqual(row["url"], canonical)
            self.assertEqual(row["event_ids"], [event["id"]])
            self.assertEqual(row["sentence_ids"], [sid])
            self.assertEqual(len(row["notes"]), uses)
            self.assertEqual(reader.source(key)["url"], canonical)
        with tempfile.TemporaryDirectory() as scratch:
            folder = Path(scratch)
            manifest = export_bundle(reader, folder)
            verify_bundle(folder)
            source_index = json.loads((folder / manifest["source_index"]["path"]).read_bytes())
            self.assertIn("interview", source_index)
            self.assertIn("second-interview", source_index)

    def test_each_essay_has_a_connected_argument_and_scoped_evidence(self):
        c = self.reader
        graph = c.full_graph()
        nodes = graph["nodes"]
        editions = {key: c.statement(node["sentence_ids"][0])["edition_id"] for key, node in nodes.items()}
        beside = {key: set() for key in nodes}
        for edge in graph["edges"]:
            start, end = edge["from"], edge["to"]
            if edge["relation"] != "complements":
                self.assertEqual(editions[start], editions[end])
                beside[start].add(end)
                beside[end].add(start)
            if edge["basis"] == "stated":
                for key in (start, end):
                    self.assertTrue(set(nodes[key]["sentence_ids"]).intersection(edge["stated_in"]), edge)
            else:
                self.assertEqual(edge["stated_in"], [])
        # Every claim of an essay is joined to its main claim, by links that lead to it or from it.
        mains = {"amodei": "pace-frontier", "openai": "oa-human-control"}
        self.assertLessEqual(set(mains.values()), set(graph["theses"]))
        for edition, main in mains.items():
            joined, ahead = {main}, [main]
            while ahead:
                new = beside[ahead.pop()] - joined
                joined |= new
                ahead += new
            self.assertEqual(joined, {key for key in nodes if editions[key] == edition})
        for key, node in nodes.items():
            self.assertTrue(node["evidence"], key)
            notes = {n["id"]: n for sid in node["sentence_ids"] for n in c.statement(sid)["notes"]}
            for note in node["evidence"]:
                original = notes[note["id"]]
                # Only the sentence pane distinguishes notes that it puts aside.
                self.assertIn(note["sentence_id"], node["sentence_ids"])
                self.assertIn(note["id"], {n["id"] for n in c.statement(note["sentence_id"])["notes"]})
                self.assertEqual(note, {"sentence_id": note["sentence_id"],
                                        **{field: value for field, value in original.items() if field != "aside"}})
        self.assertEqual({edge["from"] for edge in graph["edges"] if edge["to"] == "five-principles"},
                         {"risk-assessment-policy", "independent-audit-policy", "evaluator-policy",
                          "waiting-period-policy", "safety-gate-policy"})

    def test_a_correction_dates_the_passage_without_redating_the_report(self):
        points = self.reader.timeline()["compared_in"]
        corrected = points["e-2026-11-06-a"][0]["citations"][0]
        initial = points["metr-full-report-2026-10-22"][0]["citations"][0]
        self.assertEqual(corrected["source_date"], "2026-11-06")
        self.assertEqual(initial["source_date"], "2026-11-05")
        overlay = copy.deepcopy(self.record["editorial"])
        overlay["events_revised"]["e-2026-11-06-a"]["sources"][0]["revised_on"] = "2026-11-04"
        with self.assertRaisesRegex(CorpusError, "invalid dated revision"):
            self._load_edition(overlay)

    def test_comparisons_and_timeline_agree_on_records_and_pages(self):
        c = self.reader
        doc = c.timeline()
        events = {event["id"]: event for event in doc["events"]}
        expected = {}
        for row in c.comparison()["rows"]:
            for record in row["elsewhere"]:
                eid = record["event_id"]
                event = events[eid]
                index = record.get("source_index", 0)
                self.assertEqual(record["source_id"], doc["source_ids"][eid][index])
                self.assertEqual(record["url"], event["sources"][index]["url"])
                self.assertEqual(record["locator"], event["sources"][index]["locator"])
                for field in ("planned", "start", "end", "public"):
                    self.assertEqual(record[field], event[field])
                expected.setdefault(eid, {})[row["id"]] = row["title"]
        self.assertEqual(set(expected), set(doc["compared_in"]))
        for eid, points in doc["compared_in"].items():
            self.assertEqual(len(points), len(expected[eid]))
            self.assertEqual({row["id"]: row["title"] for row in points}, expected[eid])
        self.assertGreater(len(expected["openai-astra-assessment-2026-12-11"]), 1)
        self.assertIn("company-pauses", expected["e-2026-09-20-b"])

    def test_timeline_retains_each_comparison_passage_on_the_right_event(self):
        c = self.reader
        timeline = c.timeline()
        expected = [(point["id"], passage["event_id"], passage.get("source_index", 0),
                     passage["edition"], passage["text"], passage["source_date"])
                    for point in c.comparison()["rows"] for passage in point["elsewhere"]]
        actual = [(point["id"], event_id, passage["source_index"], passage["edition"], passage["text"], passage["source_date"])
                  for event_id, points in timeline["compared_in"].items() for point in points
                  for passage in point["citations"]]
        self.assertCountEqual(actual, expected)
        dates = {index: date for key, event, index, _, _, date in actual
                 if key == "company-pauses" and event == "e-2026-09-20-b"}
        self.assertEqual(dates, {1: "2026-11-18", 2: "2026-10-23", 4: "2026-11-16"})
        for point in c.comparison()["rows"]:
            self.assertTrue(point["elsewhere"], point["id"])
            for reference in point["elsewhere"]:
                self.assertNotIn(reference["source_id"], {"amodei-part-2", "openai-human-control"})
        editorial = copy.deepcopy(self.record["editorial"])
        passages = editorial["comparisons"]["company-pauses"]["elsewhere"]
        passages.append(dict(passages[0]))
        with self.assertRaisesRegex(CorpusError, "duplicate outside citation"):
            self._load_edition(editorial)

    def test_dated_evidence_belongs_to_specific_links_on_both_maps(self):
        c = self.reader
        timeline = c.timeline()
        points = {point["id"]: point for point in c.comparison()["rows"]}
        seen = set()
        for graph_point in c.full_graph()["comparisons"]:
            point = points[graph_point["id"]]
            self.assertEqual(graph_point["elsewhere"], point["elsewhere"])
            for pair in point["pairs"]:
                pid = pair["id"]
                seen.add(pid)
                self.assertEqual(timeline["pair_labels"][pid], pair["label"])
                records = [entry for entry in point["elsewhere"] if pid in entry.get("pair_ids", [])]
                self.assertTrue(records, pid)
                for item in records:
                    event = item["event_id"]
                    link, = [ref for row in timeline["compared_in"][event] if row["id"] == point["id"]
                             for ref in row["citations"] if ref["source_index"] == item.get("source_index", 0)
                             and ref["edition"] == item["edition"]]
                    self.assertEqual(link["pair_ids"], item["pair_ids"])
                    self.assertEqual(link["text"], item["text"])
                    self.assertEqual(timeline["source_ids"][event][link["source_index"]], item["source_id"])
        self.assertEqual(seen, set(timeline["pair_labels"]))
        # Input and outcome measures are distinct passages of the same document.
        linked = points["applying-safety-rules"]["elsewhere"]
        self.assertTrue(any(row["url"].endswith("#page=85") and "21.57%" in row["text"] for row in linked))

    def test_rejects_duplicate_malformed_and_unrelated_citation_links(self):
        overlay = copy.deepcopy(self.record["editorial"])
        item = overlay["comparisons"]["company-pauses"]["elsewhere"][0]
        key = item["pair_ids"][0]
        other = overlay["comparisons"]["outside-checkers"]["elsewhere"][0]["pair_ids"][0]
        for invalid in ([key, key], [other], [], key, [None]):
            with self.subTest(invalid=invalid), self.assertRaisesRegex(CorpusError, "company-pauses"):
                item["pair_ids"] = invalid
                self._load_edition(copy.deepcopy(overlay))

    def test_cross_essay_links_open_points_quoting_both_claims(self):
        graph = self.reader.full_graph()
        comparisons = {point["id"]: point for point in graph["comparisons"]}
        linked = set()
        for edge in graph["edges"]:
            ends = [graph["nodes"][edge[k]]["sentence_ids"] for k in ("from", "to")]
            sides = [self.reader.statement(ids[0])["edition_id"] for ids in ends]
            if sides[0] == sides[1]:
                self.assertNotIn("comparison_id", edge)
                continue
            self.assertEqual((edge["relation"], edge["basis"]), ("complements", "reconstructed"))
            linked.add(edge["comparison_id"])
            point = comparisons[edge["comparison_id"]]
            for ids, side in zip(ends, sides):
                self.assertTrue(set(ids) & set(point["sides"][side]), edge)
        # OpenAI's essay has no claim on state law or on liability, so no line on the map can lead to one.
        self.assertEqual(set(comparisons) - linked, {"state-laws", "civil-liability"})
        for key in set(comparisons) - linked:
            self.assertEqual(comparisons[key]["sides"]["openai"], [])
        self.assertEqual(self.record["editorial"], json.loads((DATA_DIR / "editorial.json").read_bytes()))
        editorial = copy.deepcopy(self.record["editorial"])
        pair = next(e for e in editorial["argument"]["edges"] if e.get("comparison_id") == "company-pauses")
        del pair["comparison_id"]
        with self.assertRaisesRegex(CorpusError, "missing comparison ID"):
            self._load_edition(editorial)
        pair["comparison_id"] = "perplexity-as-input"
        with self.assertRaisesRegex(CorpusError, "must quote a sentence"):
            self._load_edition(editorial)

    def test_a_comparison_link_quotes_only_the_two_claims_on_that_line(self):
        graph = self.reader.full_graph()
        self.assertEqual(graph["comparisons"], self.reader.comparison()["rows"])
        expected = {f"{e['from']}>{e['to']}": e for e in graph["edges"] if e.get("comparison_id")}
        for row in graph["comparisons"]:
            for pair in row["pairs"]:
                edge = expected.pop(pair["id"])
                self.assertEqual(row["id"], edge["comparison_id"])
                self.assertEqual((pair["label"], pair["reading"]), (edge["label"], edge["reads_as"]))
                for side, claim in pair["claims"].items():
                    self.assertIn(claim, (edge["from"], edge["to"]))
                    self.assertEqual(pair["titles"][side], graph["nodes"][claim]["title"])
                    anchors = graph["nodes"][claim]["sentence_ids"]
                    self.assertEqual(pair["sides"][side], [s for s in row["sides"][side] if s in anchors])
                    self.assertTrue(pair["sides"][side])
                self.assertEqual(pair["sides"].keys(), row["sides"].keys())
        self.assertFalse(expected)
        pauses = next(r for r in graph["comparisons"] if r["id"] == "company-pauses")
        quotes = {p["claims"]["amodei"]: p["sides"]["amodei"] for p in pauses["pairs"]}
        self.assertEqual(quotes["smaller-research-continues"], ["fn-8.s01"])
        self.assertNotEqual(quotes["smaller-research-continues"], quotes["internal-rollout"])

    def test_close_reading_quotes_and_note_remain_on_the_same_link(self):
        graph = self.reader.full_graph()
        for link in graph["edges"]:
            if "comparison_id" in link:
                self.assertNotIn("note_id", link)
                self.assertNotIn("inferred_from", link)
                continue
            # A link inside an essay is read as one sentence. A comment is there only where it says more.
            self.assertNotIn("label", link)
            self.assertNotEqual(link.get("commentary"), link["reads_as"])
            cited = link["stated_in"] or link["inferred_from"]
            self.assertEqual("inferred_from" in link, link["basis"] == "reconstructed")
            endpoints = [graph["nodes"][link[key]] for key in ("from", "to")]
            self.assertTrue(all(set(cited).intersection(end["sentence_ids"]) for end in endpoints))
            if "note_id" in link:
                self.assertTrue(any(note["id"] == link["note_id"] and note["sentence_id"] in cited
                                    for end in endpoints for note in end["evidence"]))

    def test_opposite_relations_of_one_belief_run_the_same_way(self):
        # OpenAI: "This is both the reason to keep building AI and the reason to place limits".
        self.assertIn("both the reason to keep building AI and the reason to place limits",
                      self.reader.statement("oa-purpose.s02")["original_text"])
        links = {(e["from"], e["to"]): e for e in self.reader.full_graph()["edges"]}
        for claim in ("oa-ai-benefits", "oa-human-relative-limit"):
            self.assertNotIn((claim, "oa-human-control"), links)
            link = links["oa-human-control", claim]
            self.assertEqual((link["relation"], link["basis"]), ("motivates", "stated"))
            self.assertIn("oa-purpose.s02", link["stated_in"])

    def test_a_null_field_takes_the_field_off_an_inherited_link(self):
        overlay = copy.deepcopy(self.record["editorial"])
        key = next(k for k, v in overlay["argument"]["edges_revised"].items() if v.get("label", 0) is None)
        start, end = key.split(">")
        link = next(e for e in self.reader.full_graph()["edges"] if (e["from"], e["to"]) == (start, end))
        self.assertNotIn("label", link)
        overlay["argument"]["edges_revised"][key]["reads_as"] = None
        with self.assertRaises(CorpusError):
            self._load_edition(overlay)

    def test_close_reading_rejects_an_unrelated_note_and_mislabelled_passage(self):
        key = "risk-shapeable>pace-frontier"
        for patch, reason in [
            ({"inferred_from": ["risk-is-shaped.s04"]}, "two linked claims"),
            ({"inferred_from": ["risk-is-shaped.s04", "oa-limits.s01"]}, "two linked claims"),
            ({"inferred_from": "safety-levers.s02"}, "inferred passages"),
            ({"note_id": "risk-is-shaped.s01#unaided"}, "quoted passage"),
            ({"to": "common-rules"}, "unknown fields"),
        ]:
            overlay = copy.deepcopy(self.record["editorial"])
            overlay["argument"]["edges_revised"][key].update(patch)
            with self.subTest(patch=patch), self.assertRaisesRegex(CorpusError, reason):
                self._load_edition(overlay)
        overlay = copy.deepcopy(self.record["editorial"])
        overlay["argument"]["edges_revised"]["pace-frontier>risk-shapeable"] = {}
        with self.assertRaisesRegex(CorpusError, "unknown ID"):
            self._load_edition(overlay)

    def test_comparison_questions_resolve_one_anchored_note_on_each_side(self):
        c = self.reader
        graph = c.full_graph()
        tests = self.record["editorial"]["argument"]["tests"]
        seen = set()
        for point, mapped in zip(c.comparison()["rows"], graph["comparisons"], strict=True):
            self.assertEqual(point["pairs"], mapped["pairs"])
            for pair in point["pairs"]:
                test = pair["test"]
                self.assertEqual(test["question"], tests[pair["id"]]["question"])
                self.assertNotIn(test["question"], seen)
                seen.add(test["question"])
                self.assertEqual(test["notes"].keys(), pair["sides"].keys())
                for side, ref in test["notes"].items():
                    self.assertIn(ref["sentence_id"], pair["sides"][side])
                    claim = graph["nodes"][pair["claims"][side]]
                    note, = [n for n in claim["evidence"] if n["id"] == ref["id"]]
                    self.assertEqual(ref, {field: note[field] for field in ref})
                    self.assertIn(ref["url"], [n["url"] for n in c.statement(ref["sentence_id"])["notes"]])
        self.assertEqual(len(seen), len(tests))

    def test_comparison_question_rejects_an_unquoted_neighbour_of_the_same_claim(self):
        key = "six-week-delay-example>oa-competitive-pressure"
        # The same Amodei claim also appears in a comparison with the September pause.
        # That comparison quotes s02. This one only quotes s03.
        for note in ("training-delay.s02#new-run", "oa-reported-pause.s03#r8-1", "missing"):
            overlay = copy.deepcopy(self.record["editorial"])
            overlay["argument"]["tests"][key]["notes"]["amodei"] = note
            with self.assertRaisesRegex(CorpusError, "quoted amodei passage"):
                self._load_edition(overlay)
        for change, message in [({"notes": {}}, "one note per essay"), ({"reason": ""}, "expected text"),
                                ({"question": "A claim."}, "expected a comparison question")]:
            overlay = copy.deepcopy(self.record["editorial"])
            overlay["argument"]["tests"][key].update(change)
            with self.assertRaisesRegex(CorpusError, message):
                self._load_edition(overlay)
        overlay = copy.deepcopy(self.record["editorial"])
        overlay["argument"]["tests"]["unknown"] = overlay["argument"]["tests"].pop(key)
        with self.assertRaisesRegex(CorpusError, "comparison tests"):
            self._load_edition(overlay)

    def test_study_accounts_keep_their_versions_and_denominators(self):
        reader = self.reader
        item = next(q for q in reader.statement("oa-benefits.s04")["reading"]["questions"]
                    if "on Anthropic’s coding quiz" in q["q"])
        self.assertIn("17 percentage points", item["a"])
        self.assertIn("4.15 marks out of 27", item["a"])
        self.assertEqual(item["source"]["date"], "2026-01-29")
        self.assertEqual([a["source"]["date"] for a in item["also"]], ["2026-11-23"] * 2)
        self.assertTrue(item["also"][0]["source"]["url"].endswith("v3.pdf#page=9"))

    def test_sentence_graph_has_every_link_of_the_displayed_claim(self):
        c = self.reader
        edges = c.full_graph()["edges"]
        for sid in c.sentence_ids:
            sentence = c.statement(sid)
            graph = sentence["argument"]
            if sentence["edition_id"] == "openai":
                self.assertEqual(graph["root_basis"], "literal_sentence", sid)
            root = graph["roots"][0]
            self.assertEqual(graph["edges"], [edge for edge in edges if root in (edge["from"], edge["to"])], sid)
            self.assertFalse(graph["truncated"])
            self.assertTrue(all("evidence" not in node for node in graph["nodes"]))
        for sid, focus in {
            "oa-measurement.s02": "oa-monitorability", "oa-limits.s03": "oa-moving-limit",
            "oa-reported-pause.s02": "oa-september-pause", "oa-commitment.s01": "oa-conditional-stop",
            "release-and-use-delays.s04": "release-delay-example", "release-and-use-delays.s05": "internal-rollout",
            "fourteen-day-experiment.s02": "fourteen-days-example", "training-delay.s02": "six-week-delay-example",
            "legislation-intro.s01": "five-principles",
        }.items():
            self.assertEqual(c.statement(sid)["argument"]["roots"][0], focus, sid)

    def test_evidence_questions_follow_their_own_notes_without_renumbering_answers(self):
        c = self.reader
        notes = {ref["id"]: ref for group in c.source_catalog().values() if isinstance(group, list)
                 for source in group for ref in source.get("notes", []) if ref["use"] == "note"}
        seen = set()
        for row in c.search_index():
            sid = row["id"]
            statement = c.statement(sid)
            self.assertEqual(row.get("check"), statement["reading"].get("check"))
            if "check" not in row:
                self.assertFalse(statement["notes"], sid)
                continue
            check = row["check"]
            self.assertNotIn(check["q"], seen)
            seen.add(check["q"])
            for key in check["note_ids"]:
                self.assertEqual(notes[key]["sentence_id"], sid)
                self.assertIn(key, {n["id"] for n in statement["notes"]})
        self.assertEqual(len(seen), 180)
        self.assertEqual(c.search("KernelGen scores")[0]["id"], "oa-measurement.s01")

    def test_evidence_question_rejects_missing_duplicate_and_borrowed_notes(self):
        sid = "oa-measurement.s02"
        for refs in [[], None, "x", [{}], ["risk-is-shaped.s01#unaided"], [sid + "#astra-edits"] * 2]:
            overlay = copy.deepcopy(self.record["editorial"])
            overlay["sentences"][sid]["check"]["note_ids"] = refs
            with self.subTest(refs=refs), self.assertRaisesRegex(CorpusError, "distinct research notes"):
                self._load_edition(overlay)

    def test_search_answers_follow_the_order_in_the_reader(self):
        for row in self.reader.search_index():
            reading = self.reader.statement(row["id"])["reading"]
            self.assertEqual(row["questions"], [{key: item[key] for key in ("q", "a", "for")}
                                                for item in reading["questions"]], row["id"])

    def test_comparison_references_follow_the_selected_event_source(self):
        events = {event["id"]: event for event in self.reader.timeline()["events"]}
        rows = {row["id"]: row for row in self.reader.comparison()["rows"]}
        for row in rows.values():
            for item in row["elsewhere"]:
                source = events[item["event_id"]]["sources"][item.get("source_index", 0)]
                self.assertEqual((item["url"], item["locator"], item["source_title"]),
                                 (source["url"], source["locator"], source["title"]))
        reviews = rows["outside-checkers"]["elsewhere"]
        self.assertEqual({item["url"].split("#")[-1] for item in reviews
                          if item["event_id"] == "anthropic-rd-risk-update-2026-12-10"}, {"page=21", "page=35"})
        self.assertIn("training-delay.s04", rows["company-pauses"]["sides"]["amodei"])
        self.assertTrue(any(item["url"].endswith("#page=24") for item in rows["company-pauses"]["elsewhere"]))

    def test_background_revisions_retain_the_original_piece_and_anchors(self):
        title = "Who wrote the two essays?"
        pieces = {piece["title"]: piece for piece in self.reader.primer()["pieces"]}
        self.assertEqual(pieces[title]["text"], self.record["editorial"]["primer_text"][title])
        original = json.loads((DATA_DIR / "revision.json").read_bytes())["primer"]
        revised = next(piece for piece in self.record["revision"]["primer"] if piece["title"] == title)
        before = next(piece for piece in original if piece["title"] == title)
        self.assertEqual(revised, {**before, "text": pieces[title]["text"]})

    def test_key_events_use_the_original_chronology_and_cover_both_essays(self):
        timeline = self.reader.timeline()
        reasons = timeline["key_events"]
        selected = [event for event in timeline["events"] if event["id"] in reasons]
        self.assertEqual(len(selected), len(reasons))
        self.assertFalse(any(event["planned"] for event in selected))
        self.assertEqual({e["essay"] for e in selected if e.get("essay")}, {"amodei", "openai"})
        self.assertIn(timeline["lead"]["event_id"], reasons)
        self.assertIn("e-2026-09-20-b", reasons)
        self.assertIn("openai-eim1-2026-12-17", reasons)
        self.assertTrue(all(note.strip() for note in reasons.values()))
        self.assertEqual(len(set(reasons.values())), len(reasons))
        for event in selected:
            self.assertNotIn(reasons[event["id"]], (event["title"], event["text"]), event["id"])

    def test_timeline_distinguishes_stopping_a_test_from_proposing_a_stop_power(self):
        timeline = self.reader.timeline()
        events = {event["id"]: event for event in timeline["events"]}
        for key, kind in (("p01-r8-aisi-cyber-test", "test"), ("s5953-2026-12-14", "policy")):
            self.assertIn(key, timeline["key_events"])
            self.assertEqual(events[key]["kind"], kind)
        self.assertEqual(events["menendez-ai-commission-2026-12-15"]["kind"], "policy")
        self.assertEqual(events["p08-2025-10-13-ab316"]["kind"], "law")

    def test_key_event_selection_rejects_unknown_events_plans_and_missing_reasons(self):
        timeline = self.reader.timeline()
        plan = next(event["id"] for event in timeline["events"] if event["planned"])
        for key, reason, message in [("missing", "No event.", "recorded event"),
                                     (plan, "Still planned.", "recorded event"),
                                     (timeline["lead"]["event_id"], " ", "expected text")]:
            with self.subTest(key=key), self.assertRaisesRegex(CorpusError, message):
                overlay = copy.deepcopy(self.record["editorial"])
                overlay["key_events"][key] = reason
                self._load_edition(overlay)

    def test_timeline_lead_uses_a_direct_reading_and_a_comparison_citing_the_event(self):
        for field, value, message in [
            ("sentence_id", "embedded-evaluators.s01", "direct reading"),
            ("comparison_id", "company-pauses", "comparison citing"),
            ("event_id", "missing", "recorded event"),
        ]:
            with self.subTest(field=field), self.assertRaisesRegex(CorpusError, message):
                overlay = copy.deepcopy(self.record["editorial"])
                overlay["timeline_lead"][field] = value
                self._load_edition(overlay)

    def test_training_time_and_the_wait_after_training_have_distinct_evidence(self):
        timeline = self.reader.timeline()
        grok = "spacex-grok-5-beta-2026-12-31"
        self.assertIn(grok, timeline["key_events"])
        self.assertIn(grok, self.reader.statement("oa-measurement.s01")["events"]["direct"])
        wait = self.reader.statement("fourteen-day-experiment.s02")
        self.assertIn(grok, wait["events"]["context"])
        self.assertIn("aa-grok-5", timeline["source_ids"][grok])
        self.assertEqual(timeline["source_ids"][grok][0], "spacex-grok-5")
        nist = "nist-migration-2026-12-30"
        self.assertIn(nist, timeline["key_events"])
        self.assertEqual(timeline["source_ids"][nist][0], "nist-transition-update")
        self.assertIn("dec-5-anthropic-openai-cryptography", timeline["source_ids"][nist])

    def test_new_year_reports_keep_their_own_sources_and_dates(self):
        timeline = self.reader.timeline()
        sources = timeline["source_ids"]
        codex = "codex-analytics-2026-12-31"
        self.assertEqual(timeline["followups"][codex]["date"], "2027-01-01")
        self.assertEqual(set(sources[codex]), {"axios-data-checks", "mooth-local-edits"})
        self.assertEqual(sources["claude-sift-2027-01-01"][0], "claude-sift-disclosure")
        self.assertIn("claude-covered-models", sources["anthropic-opus-5-6-release-2026-12-21"])
        maths = "openai-maths-2026-12-31"
        certificate = "alpoge-buckmaster-certificate-2026-12-31"
        self.assertIn("buckmaster-certificate", sources[certificate])
        self.assertIn("openai-maths-merge", sources[maths])
        self.assertTrue(set(sources[maths]).isdisjoint(sources[certificate]))

    def test_grok_training_accounts_and_the_other_direction_of_trade(self):
        timeline = self.reader.timeline()
        events = {row["id"]: row for row in timeline["events"]}
        january, november = "anthropic-xai-cutoff-2026-01", "spacex-claude-grok-2026-11"
        self.assertEqual((events[january]["start"], events[january]["public"]), ("2026-01", "2026-01-15"))
        self.assertEqual((events[november]["start"], events[november]["public"]), ("2026-11", "2026-12-30"))
        self.assertEqual(timeline["followups"][january]["date"], "2026-12-30")
        self.assertEqual(timeline["source_ids"][november][:3],
                         ["spacex-grok-report", "musk-grok-reply", "kay-grok-clarification"])
        self.assertIn("fn-5.s01", events[november]["sentences"])
        self.assertIn("leadership-tension.s01", events[november]["sentences"])
        self.assertEqual(events["spacexai-commitments-2026-11-18"]["sources"][0]["pdf_page"], 191)
        self.assertIn("buist-opposition-2026-12-28", timeline["followups"])
        self.assertEqual(timeline["followups"]["hinton-abc-2026-12-27"]["date"], "2026-12-30")
        self.assertEqual(events["india-ai-paper-2026-12-24"]["sources"][0]["pdf_page"], 17)

    def test_which_claude_client_and_what_the_records_show(self):
        c = self.reader
        timeline = c.timeline()
        events = {event["id"]: event for event in timeline["events"]}
        cli = "claude-code-markers-2026-06-30"
        trial = "claude-umber-finch-2026-12-15"
        complaint = "boswell-claude-2026-12-30"
        self.assertNotIn(cli, timeline["followups"])
        self.assertIn(cli, c.statement("fn-5.s01")["events"]["direct"])
        self.assertIn(trial, c.statement("fn-5.s01")["events"]["context"])
        self.assertEqual([events[trial][k] for k in ("start", "end", "public")],
                         ["2026-12-15", "2026-12-27", "2026-12-27"])
        self.assertIn("terminal", events[trial]["limit"])
        self.assertIn("claude-windows-capture", timeline["source_ids"][trial])
        self.assertIn("liteloader-claude", timeline["source_ids"][trial])
        self.assertIn("osmani-fraud-test", timeline["source_ids"][trial])
        self.assertEqual(timeline["source_ids"][complaint][:3], ["boswell-complaint"] * 3)
        self.assertEqual([ref["pdf_page"] for ref in events[complaint]["sources"][:3]], [2, 34, 55])
        self.assertEqual(events[complaint]["start"], "2026-12-30")
        for source, key in (("claude-code-markers", "fn-5.s01?8"),
                            ("claude-umber-finch", "collective-action.s04?7"),
                            ("claude-windows-capture", "race-to-the-top.s02?10.2")):
            self.assertIn(key, {n["id"] for n in c.source(source)["notes"]})

    def test_openai_agent_team_pause_and_contested_reviews(self):
        c = self.reader
        timeline = c.timeline()
        fleets = "openai-fleets-2026-09-10"
        declarations = "contested-safety-reviews-2026-12-16"
        events = {event["id"]: event for event in timeline["events"]}
        self.assertEqual(events[fleets]["end"], "2026-10-20")
        self.assertEqual(timeline["followups"][fleets]["date"], "2026-12-22")
        self.assertIn(fleets, c.statement("oa-reported-pause.s02")["events"]["direct"])
        self.assertEqual(timeline["source_dates"][declarations], ["2026-12-16"] * 3 + ["2026-12-28"])
        self.assertEqual(timeline["followups"][declarations]["date"], "2026-12-28")
        self.assertEqual([ref["url"].split("#")[-1] for ref in events[declarations]["sources"][:3]],
                         ["page=6", "page=7", "page=12"])
        question = c.statement("oa-reported-pause.s03")["reading"]["questions"][8]
        self.assertIn("33", question["a"])
        self.assertEqual(question["source"]["id"], "openai-safety-cases-december")

    def test_chip_law_and_amodeis_case_for_pacing_are_separate(self):
        c = self.reader
        t = c.timeline()
        events = {e["id"]: e for e in t["events"]}
        law = "export-controls-law-2027-01-02"
        post = c.source("amodei-chip-controls")
        statement, = post["event_ids"]
        self.assertEqual(post["url"], "https://x.com/DarioAmodei/status/2139400228939702675")
        self.assertEqual(t["lead"], {"event_id": law, "sentence_id": "geopolitical-buffer.s06",
                                     "comparison_id": "national-and-shared"})
        for key, kind in ((law, "law"), (statement, "statement")):
            self.assertEqual((events[key]["start"], events[key]["kind"]), ("2027-01-02", kind))
            self.assertEqual(t["followups"][key]["date"], "2027-01-02")
        self.assertIn(law, t["key_events"])
        for key in (statement, "house-passes-export-controls-modernization-2026-12-21",
                    "chip-bill-unsigned-2026-12-27"):
            self.assertIn(key, events)
            self.assertNotIn(key, t["key_events"])
        self.assertIn("s-6088-enrolled", t["source_ids"][law])
        self.assertNotIn("amodei-chip-controls", t["source_ids"][law])
        self.assertIn(statement, c.statement("geopolitical-buffer.s05")["events"]["direct"])
        self.assertIn(statement, c.statement("oa-safeguards.s02")["events"]["context"])
        questions = [n for n in post["notes"] if n["use"] == "question"]
        self.assertEqual({n["locator"].split(",")[0] for n in questions},
                         {f"Paragraph {i}" for i in range(1, 5)})
        self.assertIn("geopolitical-buffer.s04?10", {n["id"] for n in questions})
        self.assertIn("spend-a-lead", {claim["id"] for n in post["notes"] for claim in n.get("claims", [])})

    def test_security_post_keeps_the_original_proposals_and_later_evidence_separate(self):
        c = self.reader
        post = c.source("amodei-security")
        self.assertEqual(post["url"], "https://x.com/DarioAmodei/status/2138418069097906601")
        event, = post["event_ids"]
        timeline = c.timeline()
        self.assertIn(event, timeline["key_events"])
        self.assertEqual(timeline["followups"][event]["date"], "2026-12-30")
        for sid in ("safety-thresholds.s02", "oa-competition.s03"):
            self.assertIn(event, c.statement(sid)["events"]["direct"])
        self.assertIn(event, c.statement("training-delay.s05")["events"]["context"])
        citations = [n for n in post["notes"] if n["use"] == "question"]
        self.assertEqual({n["locator"].split(",")[0] for n in citations}, {"Paragraph 1", "Paragraph 2"})
        self.assertIn("safety-thresholds.s02?9", {n["id"] for n in citations})
        self.assertIn("plain-cap-alternative", {claim["id"] for n in post["notes"] for claim in n.get("claims", [])})
        point = next(r for r in c.comparison()["rows"] if r["id"] == "safe-or-capped")
        self.assertTrue(any("plain-cap-alternative>oa-two-principles" in item.get("pair_ids", [])
                            and item["url"] == post["url"] for item in point["elsewhere"]))
        self.assertEqual(c.source("piper-weights")["date"], "2026-12-31")
        self.assertEqual(timeline["followups"]["piper-security-2026-12-30"]["date"], "2026-12-31")

    def test_december_disclosures_keep_occurrence_and_publication_dates_separate(self):
        timeline = self.reader.timeline()
        events = {event["id"]: event for event in timeline["events"]}
        gemini = events["gemini-intrusion-2026-12-24"]
        self.assertEqual((gemini["start"], gemini["end"], gemini["public"]),
                         ("2026-12-24", "2026-12-25", "2026-12-29"))
        self.assertEqual(set(timeline["source_ids"][gemini["id"]]), {"google-gemini-disclosure", "alphabet-gemini-8k"})
        self.assertIn("whether", gemini["limit"])
        self.assertIn("model weights", gemini["limit"])
        pilot = events["model-8-wait-2026-12-03"]
        self.assertEqual((pilot["start"], pilot["public"]), ("2026-12-03", "2026-12-21"))
        self.assertEqual(timeline["followups"][pilot["id"]]["date"], pilot["public"])
        self.assertIn(pilot["id"], timeline["key_events"])
        reading = self.reader.statement("fourteen-day-experiment.s02")["reading"]
        self.assertIn("Model 8", reading["check"]["a"])
        self.assertIn("0.3%", reading["commentary"])
        self.assertIn("12%", reading["commentary"])
        # The December interviews and the completed trial remain reachable from the same question.
        for source in ("amodei-cleo-abram-2026-12-17", "anthropic-model-8-pilot"):
            self.assertTrue(any(n["id"].split("?")[-1].split(".")[0] == "9"
                                and n["sentence_id"] == "fourteen-day-experiment.s02"
                                for n in self.reader.source(source)["notes"] if n["use"] == "question"))

    def test_altman_proposal_is_later_evidence_for_the_november_essays(self):
        c = self.reader
        source = c.source("altman-federal-agency")
        self.assertEqual(source["url"], "https://x.com/sama/status/2135841878721589325")
        event_id, = source["event_ids"]
        timeline = c.timeline()
        self.assertIn(event_id, timeline["key_events"])
        for sid in ("safety-thresholds.s04", "oa-measurement.s03"):
            self.assertEqual(timeline["sentence_readings"][sid]["event_id"], event_id)
            self.assertIn(event_id, c.statement(sid)["events"]["direct"])
        self.assertIn("safety-thresholds.s04", timeline["event_readings"]["e-2026-11-18-f"])
        followup = timeline["followups"][event_id]
        self.assertEqual((followup["date"], followup["sentence_id"]), ("2026-12-23", "oa-measurement.s03"))
        self.assertEqual(set(timeline["source_ids"][event_id]), {source["id"]})
        self.assertIn(event_id, c.statement("oa-reported-pause.s02")["events"]["context"])
        locators = {n["locator"].split(",")[0] for n in source["notes"] if n["use"] == "question"}
        self.assertEqual(locators, {"Opening", *(f"Principle {i}" for i in range(1, 6))})
        rows = {r["id"]: r for r in c.comparison()["rows"]}
        who = rows["who-decides-the-limits"]
        self.assertEqual(who["answer"]["openai"], "Society must decide")
        self.assertEqual(who["said_elsewhere"]["openai"]["url"], source["url"])
        self.assertEqual(rows["state-laws"]["sides"]["openai"], [])
        self.assertEqual(rows["state-laws"]["said_elsewhere"]["openai"]["event_id"], "p02-oai-federal-blueprint")
        for point, pair in (("who-decides-the-limits", "blocking-authority>oa-society-chooses-limit"),
                            ("safe-or-capped", "safety-gate-policy>oa-human-relative-limit")):
            entry = next(item for item in rows[point]["pairs"] if item["id"] == pair)
            self.assertEqual(entry["test"]["notes"]["openai"]["url"], source["url"])
            self.assertTrue(any(pair in item.get("pair_ids", []) and item["event_id"] == event_id
                                for item in rows[point]["elsewhere"]))

    def test_alignment_guide_connects_the_two_ways_of_counting_audits(self):
        c = self.reader
        source = c.source("anthropic-alignment-evaluations")
        self.assertEqual(source["url"], "https://alignment.anthropic.com/training/evaluations/")
        event_id, = source["event_ids"]
        timeline = c.timeline()
        self.assertEqual(timeline["followups"][event_id]["date"], "2026-12-21")
        self.assertIn("monitoring-control", {row["id"] for row in timeline["compared_in"][event_id]})
        # Following the newer chart back to the earlier audit must keep the page reference.
        questions = c.statement("evaluator-access.s01")["reading"]["questions"]
        audit, = [q for q in questions if q["source"] and q["source"]["id"] == source["id"]]
        self.assertIn("footnote 4", audit["locator"])
        self.assertEqual(audit["also"][0]["source"]["url"], c.source("anthropic-dec10-alignment-update")["url"] + "#page=34")
        # The existing monitorability question still starts at the December risk update.
        monitor = c.statement("oa-measurement.s02")["reading"]["questions"][8]
        self.assertEqual(monitor["source"]["id"], "anthropic-dec10-alignment-update")
        self.assertEqual(monitor["also"][0]["source"]["id"], source["id"])
        self.assertIn("systematic grader errors", monitor["also"][0]["locator"])
        claims = {claim["id"] for note in source["notes"] for claim in note.get("claims", [])}
        self.assertTrue({"safety-review-methods", "oa-moving-limit"} <= claims)

    def test_eim1_incident_keeps_prior_assessment_and_later_report_separate(self):
        reader = self.reader
        report = reader.source("openai-eim1")
        timeline = reader.timeline()
        study = reader.source("openai-eim1-sonnet")
        publication, = study["event_ids"]
        event_id = "openai-eim1-2026-12-17"
        self.assertEqual(set(report["event_ids"]), {event_id, publication})
        self.assertEqual((report["date"], study["date"]), ("2026-12-20", "2026-12-23"))
        self.assertIn(event_id, timeline["key_events"])
        self.assertNotIn(publication, timeline["key_events"])
        event = next(row for row in timeline["events"] if row["id"] == event_id)
        self.assertEqual((event["start"], event["end"], event["public"]),
                         ("2026-12-17", "2026-12-19", "2026-12-20"))
        self.assertEqual(timeline["followups"][event_id]["date"], event["public"])
        point = next(row for row in reader.comparison()["rows"] if row["id"] == "monitoring-control")
        pair = next(link for link in point["pairs"] if link["id"] == "risk-assessment-policy>oa-monitorability")
        notes = pair["test"]["notes"]
        self.assertEqual(notes["amodei"]["url"], reader.source("openai-internal-risk")["url"] + "#page=12")
        self.assertEqual(notes["openai"]["source_id"], report["id"])
        self.assertEqual(notes["openai"]["url"], report["url"])
        initial, revised = [item for item in point["elsewhere"] if item["event_id"] in report["event_ids"]]
        self.assertEqual((initial["source_date"], revised["source_date"]), (report["date"], study["date"]))
        self.assertTrue(initial["locator"].startswith("Internet access and safeguards,"))
        self.assertTrue(revised["locator"].startswith("Update (December 23, 2026),"))
        self.assertEqual(revised["locator"], notes["openai"]["locator"])
        for account in (initial, revised):
            self.assertEqual(account["pair_ids"], [pair["id"]])

    def test_sonnet_links_the_correction_to_both_essays_and_the_work_the_agents_did(self):
        reader = self.reader
        study = reader.source("openai-eim1-sonnet")
        publication, = study["event_ids"]
        timeline = reader.timeline()
        followup = timeline["followups"][publication]
        self.assertEqual((followup["date"], followup["sentence_id"]), ("2026-12-23", "safety-levers.s03"))
        self.assertEqual({timeline["source_ids"][publication][i] for i in followup["source_indices"]},
                         {"openai-eim1", study["id"]})
        for sid in ("safety-levers.s03", "oa-limits.s02"):
            self.assertIn(publication, reader.statement(sid)["events"]["direct"])
        sections = {n["locator"].split(",")[0] for n in study["notes"] if n["use"] == "question"}
        self.assertTrue({"Overview", "§1.8", "§2.2.3", "§2.4", "§2.5.1.3", "§3.1", "§3.4"} <= sections)
        claims = {claim["id"] for note in study["notes"] for claim in note.get("claims", [])}
        self.assertTrue({"research-feedback", "oa-understanding-control", "risk-shapeable"} <= claims)

    def test_system_card_links_retain_the_page_at_each_use(self):
        c = self.reader
        key = "openai-gpt-6-3-astra-system-card"
        source = c.source(key)
        url = source["url"]
        self.assertNotIn("#", url)
        self.assertEqual(sum(row["url"] == url for row in c.source_catalog()["sources"]), 1)
        target = url + "#page=98"
        reading = c.statement("oa-measurement.s02")["reading"]
        cite, external = [item for item in reading["cites"] if item["source"]["id"] == key]
        self.assertEqual((external["pdf_page"], external["source"]["url"]), (50, url + "#page=50"))
        self.assertIn("p. 49", external["locator"])
        self.assertEqual((cite["pdf_page"], cite["source"]["url"]), (98, target))
        self.assertIn("p. 97", cite["locator"])
        self.assertIn(target, [row.get("url") for row in source["notes"]])
        self.assertIn(target, [row["url"] for row in c.full_graph()["nodes"]["oa-monitorability"]["evidence"]])
        questions = [q for q in c.statement("oa-purpose.s02")["reading"]["questions"] if (q["source"] or {}).get("id") == key]
        self.assertEqual({q["pdf_page"] for q in questions}, {79, 89})
        for question in questions:
            self.assertEqual(question["source"]["url"], f"{url}#page={question['pdf_page']}")
        event = next(row for row in c.timeline()["events"] if row["id"] == "openai-astra-assessment-2026-12-11")
        self.assertEqual(event["sources"][0]["url"], target)
        row = next(row for row in c.comparison()["rows"] if row["id"] == "monitoring-control")
        self.assertIn(target, [item["url"] for item in row["elsewhere"]])
        self.assertTrue(c.full_graph()["nodes"]["internal-rollout"]["evidence"][0]["url"].endswith("#page=61"))

    def test_invalid_page_references_and_map_edits_are_rejected(self):
        sid = "oa-limits.s01"
        paper = {"url": "https://example.org/report.pdf", "title": "Research report", "date": "2026-12-01",
                 "publisher": "Example", "kind": "company_report", "party": "company", "pdf_pages": 3}
        question = {"q": "Which tests?", "a": "The author lists three.", "for": "", "source_id": "report",
                    "locator": "Appendix", "pdf_page": 2}
        for change, source, reason in (
            ({"pdf_page": True}, {}, "pdf_page"), ({"pdf_page": 0}, {}, "pdf_page"),
            ({"pdf_page": 4}, {}, "pdf_page"), ({"clip": {"start": 0, "end": 5}}, {}, "pdf_page"),
            ({}, {"url": "https://example.org/report"}, "canonical PDF"),
            ({}, {"url": paper["url"] + "#page=2"}, "canonical PDF"),
        ):
            with self.subTest(change=change, source=source), self.assertRaisesRegex(CorpusError, reason):
                self._load_edition({**self._editorial(), "sources": {"report": {**paper, **source}},
                                    "sentences": {sid: {"questions_add": [{**question, **change}]}}})
        edge = {"from": "leadership-tradeoff", "to": "pace-frontier", "relation": "qualifies",
                "why": "A reason to be cautious."}
        stated = {**edge, "basis": "stated", "stated_in": [sid], "label": "limits", "reads_as": edge["why"]}
        for edit, reason in (
            ({"focus": {sid: "pace-frontier"}}, "focus must be an anchored claim"),
            ({"evidence": {"pace-frontier": [sid + "#1"]}}, "anchored sentence"),
            ({"nodes_added": {"pace-frontier": {}}}, "already exists"),
            ({"edges_removed": [{k: edge[k] for k in ("from", "relation", "to")}]}, "expected one inherited"),
            ({"edges": [{**edge, "basis": "stated"}]}, "incomplete edge provenance"),
            ({"edges": [stated]}, "own essay"),
            ({"edges": [{**edge, "to": "oa-human-control"}]}, "cross-essay arrow"),
            ({"edges": [{**edge, "from": "risk-shapeable"}]}, "multiple argument links"),
        ):
            with self.subTest(edit=edit), self.assertRaisesRegex(CorpusError, reason):
                self._load_edition({**self._editorial(), "argument": edit})

    def test_a_page_that_moved_is_followed_everywhere(self):
        note = next(note for rows in self.record["notes"]["sentences"].values() for note in rows if note.get("url"))
        old, new = note["url"].partition("#")[0], "https://example.org/moved"
        text = json.dumps({"rows": self.record["notes"]["sentences"], "sources": self.record["research"]["sources"]})
        self.assertIn(old, text)
        _, record = self._load_edition({**self._editorial(), "moved": {old: {"url": new}}})
        held = json.dumps({name: record[name] for name in ("corpus", "notes", "events", "research", "commentary")})
        self.assertIn(new, held)
        self.assertNotIn(f'"{old}"', held)

    def test_malformed_editorial_data_is_rejected(self):
        sid = "oa-limits.s01"
        video = {"url": "https://www.youtube.com/watch?v=qxwZiW2ZYTQ", "title": "Interview",
                 "publisher": "Interviewer", "date": "", "kind": "video", "party": "press"}
        question = {"q": "What happened?", "a": "An interview was published.", "for": "", "source_id": "interview",
                    "clip": {"start": 2, "end": 4}}
        note_id = self.record["notes"]["sentences"][sid][0]["id"]
        elsewhere = {"edition": "openai", "event_id": self.base_event, "text": "A statement.", "source_index": 999}
        for edit, reason in (
            ({"snapshots": {}}, "different essay snapshots"),
            ({"primer_text": {"No such question": "An answer."}}, "expected one known title"),
            ({"sentences": {sid: {"typo": []}}}, "unknown fields typo"),
            ({"sentences": {sid: {"questions_add": [{**question, "clips": []}]}}}, "unknown fields clips"),
            ({"events_revised": {"unknown": {"title": "Revised event"}}}, "unknown ID unknown"),
            ({"moved": {"https://example.org/a": {"url": "http://example.org/b"}}}, "working https address"),
            ({"moved": {"https://example.org/a#part": {"url": "https://example.org/b"}}}, "working https address"),
            ({"notes_revised": {f"{sid}#unknown": {"text": "Revised note."}}}, "unknown ID"),
            ({"notes_revised": {note_id: {"source_id": "unknown"}}}, "must name the registered address"),
            ({"sources": {"interview": video}}, "unused source IDs interview"),
            ({"sentences": {sid: {"questions_add": [question]}}}, "unknown source"),
            ({"sources": {"interview": video}, "sentences": {sid: {"questions_add": [
                {**question, "clip": {"start": False, "end": 4}}]}}}, "clip needs integer seconds"),
            ({"sources": {"interview": video, "duplicate": video}}, "video is already registered"),
            ({"comparisons": {"safe-or-capped": {"elsewhere": [elsewhere]}}}, "outside event's sources"),
        ):
            with self.subTest(reason=reason), self.assertRaisesRegex(CorpusError, reason):
                self._load_edition({**self._editorial(), **edit})


if __name__ == "__main__":
    unittest.main()


class BulletTests(unittest.TestCase):
    """A short version is a few whole sentences, each opening in bold with who or what it is about."""

    def test_short_versions_keep_their_limits(self) -> None:
        corpus = Corpus.load()
        catalog = corpus.catalog()
        for edition in catalog["editions"]:
            self.assertTrue(1 <= len(edition["in_short"]) <= 5, edition["id"])
        sentences = [sid for sid, row in corpus._commentary.items() if "bullets" in row]
        self.assertGreaterEqual(len(sentences), 10)
        for sid in sentences:
            reading = corpus._reading(sid)
            for bullet in reading["bullets"]:
                self.assertLessEqual(len(f"{bullet['point']} {bullet['text']}".split()), 24, sid)
                for index in bullet["cites"]:
                    self.assertLess(index, len(reading["cites"]), sid)

    def test_the_validator_refuses_a_long_or_headless_bullet(self) -> None:
        from frontier_reader.corpus import _bullets
        _bullets([{"point": "SecureBio", "text": "objected, and Anthropic corrected it."}], "ok")
        with self.assertRaises(CorpusError):
            _bullets([{"point": "Long", "text": " ".join(["word"] * 24)}], "long")
        with self.assertRaises(CorpusError):
            _bullets([{"point": "A heading:", "text": "and a fragment"}], "heading")
        with self.assertRaises(CorpusError):
            _bullets([{"point": "", "text": "no bold part"}], "headless")
        with self.assertRaises(CorpusError):
            _bullets([{"point": "One", "text": "x"}] * 6, "too many")
