"""Load, validate and query the two essays and their shared editorial corpus."""

from __future__ import annotations

import hashlib
import json
import re
import unicodedata
from collections import defaultdict
from collections.abc import Iterable
from datetime import date
from graphlib import CycleError, TopologicalSorter
from pathlib import Path
from urllib.parse import urlsplit

from . import revision as revised_record

SCHEMA = "frontier-reader.corpus.v1"
DATA_DIR = Path(__file__).resolve().parent / "data"
ID = re.compile(r"[a-z0-9][a-z0-9._-]*\Z")
LINK = re.compile(r"\[([^\[\]]+)\]\((https?://[^\s()]+)\)")
LIST_MARKER = re.compile(r"^\s*(?:\d+\. |[-] )")
WORD = re.compile(r"[^\W_]+(?:[.:]\d+)*", re.UNICODE)
YOUTUBE_VIDEO = re.compile(r"https://www\.youtube\.com/watch\?v=[A-Za-z0-9_-]{11}\Z")
STATUSES = {"documented", "attributed", "qualified", "open"}
# How the interface names each essay: by its author, or by the company that wrote it.
ESSAY_NAMES = {"amodei": "Amodei", "openai": "OpenAI"}
NOTE_STATUSES = {"on_record", "stated", "caveat", "open", "background"}
NOTE_DATE = re.compile(r"(\d{4}(-\d{2}(-\d{2})?)?)?\Z")
EVENT_KINDS = {"law", "policy", "publication", "statement", "test", "release", "agreement", "action"}
EVENT_DATE = re.compile(r"\d{4}(-\d{2}(-\d{2})?)?\Z")
# How one claim bears on another. `carries_out` is a way of doing what the other claim calls for, `part_of` one of the things it names.
RELATIONS = {"supports", "motivates", "carries_out", "part_of", "addresses", "qualifies", "illustrates", "complements"}
# What a sentence is doing, how a note bears on it, and whose document a note cites (Round 8).
SENTENCE_KINDS = {"fact", "own_report", "forecast", "proposal", "argument", "value", "definition", "transition"}
NOTE_BEARS = {"supports", "complicates", "against", "background"}
NOTE_LENSES = {"economics", "law", "technical", "security", "history", "policy", "international", "business"}
PARTIES = {"author", "company", "government", "independent", "academic", "press"}
LINK_BASES = {"stated", "reconstructed"}
# The kind of reader a question under a sentence is for; empty is any reader.
QUESTION_READERS = {"", "economics", "law", "technical", "security", "history", "policy", "international", "business"}
# How far a claim's title and text stand from the essay: said in one sentence in much the same words,
# said there in other words, put together from several sentences, or partly this site's own reading.
WORDING = ("stated", "reworded", "gathered", "supplied")
REFERENCE = {"who": ("name", "what"), "numbers": ("quantity", "context"), "precedents": ("name", "how_it_works"),
             "terms": ("term", "definition")}
# How the two essays stand on a point, strongest difference first: the positions conflict; both
# address it and differ; only one author proposes it and the other does not mention it; agreement.
COMPARISON_STANCES = ("disagree", "differently", "amodei_only", "openai_only", "agree")
TERM_KINDS = {"term", "body", "person", "law", "document", "measure"}
# The kinds of glossary entry whose forms are names, matched with their capitals.
NAMED_KINDS = {"body", "person", "law", "document"}
# Who a page of background is written for.
PRIMER_READERS = ("newcomer", "technical", "security", "law", "economics")


class CorpusError(ValueError):
    """A corpus failed its source, identity or relationship contract."""


def require(condition: bool, message: str) -> None:
    """Reject a malformed source or editorial relation with a useful locator."""
    if not condition:
        raise CorpusError(message)


def known(ids: Iterable[str], table: dict, label: str, *, empty: bool = False) -> None:
    """Check a stable ID list without silently fixing orphaned or duplicate joins."""
    values = list(ids)
    require((empty or bool(values)) and len(set(values)) == len(values) and set(values) <= table.keys(),
            f"{label}: expected distinct known IDs, got {values!r}")


def _link_text(text: str) -> str:
    return LINK.sub(r"\1", text)


def _prefix_offsets(text: str, position: int) -> tuple[int, int]:
    before = text[:position]
    return len(before.encode("utf-8")), len(before.encode("utf-16-le")) // 2


def span(text: str, start: int, end: int) -> dict:
    """Emit half-open code point, UTF-8 and browser UTF-16 ranges in block text."""
    byte_start, unit_start = _prefix_offsets(text, start)
    byte_end, unit_end = _prefix_offsets(text, end)
    return {"code_points": [start, end], "utf8": [byte_start, byte_end],
            "utf16": [unit_start, unit_end]}


def _nonempty_text(value: object, field: str) -> None:
    require(isinstance(value, str) and bool(value.strip()), f"{field}: expected text")


def _bullets(rows: object, field: str, *, most: int = 5, point_words: int = 6) -> None:
    """A short version is a few whole sentences, each opening in bold with who or what it is about."""
    require(isinstance(rows, list) and 1 <= len(rows) <= most, f"{field}: expected one to {most} bullets")
    for index, row in enumerate(rows):
        label = f"{field}[{index}]"
        _nonempty_text(row.get("point"), f"{label}.point")
        _nonempty_text(row.get("text"), f"{label}.text")
        require(len(row["point"].split()) <= point_words, f"{label}: the bold part runs past {point_words} words")
        require(len(f"{row['point']} {row['text']}".split()) <= 24, f"{label}: more than 24 words")
        require(not row["point"].endswith(":"), f"{label}: the bold part opens the sentence, it is no heading")
        require("—" not in row["point"] + row["text"], f"{label}: em dash")


def _https(url: str, field: str) -> None:
    parsed = urlsplit(url)
    require(parsed.scheme == "https" and bool(parsed.hostname) and not parsed.username
            and not parsed.password, f"{field}: expected a public HTTPS locator")


def _words(text: str) -> list[str]:
    folded = unicodedata.normalize("NFD", text.casefold().replace("×", "x"))
    return WORD.findall(re.sub(r"[\u0300-\u036f]", "", folded))


def _same_page(url: str) -> str:
    """One key for an address however it was written: no scheme, `www.`, fragment or closing slash."""
    if YOUTUBE_VIDEO.fullmatch(url):
        return url
    return re.sub(r"^https?://(www\.)?", "", url.split("#")[0]).rstrip("/").casefold()


def _day_key(day: str) -> str:
    """Order a year, a month and a day together: a year sorts before its months, a month before its days."""
    return day + "-00-00"[len(day) - 4:]


def _site(url: str) -> str:
    return re.sub(r"^https?://(www\.)?", "", url).split("/")[0].casefold()


def _timestamp(seconds: int) -> str:
    hours, remainder = divmod(seconds, 3600)
    minutes, seconds = divmod(remainder, 60)
    return f"{hours}:{minutes:02}:{seconds:02}" if hours else f"{minutes}:{seconds:02}"


def _clip_fields(ref: dict, source: dict, label: str) -> dict:
    """Validate a source-relative clip and derive values understood by existing readers."""
    clip = ref["clip"]
    require(isinstance(clip, dict) and clip.keys() == {"start", "end"}
            and all(type(value) is int for value in clip.values()) and 0 <= clip["start"] < clip["end"],
            f"{label}: clip needs integer seconds with 0 <= start < end")
    require(source.get("kind") == "video" and bool(YOUTUBE_VIDEO.fullmatch(source["url"])),
            f"{label}: clip needs a canonical YouTube video source")
    start, end = clip["start"], clip["end"]
    context = ref.get("locator", "")
    require(isinstance(context, str), f"{label}: locator must be text")
    locator = f"{_timestamp(start)}–{_timestamp(end)}"
    if context.strip():
        locator += f" · {context.strip()}"
    return {"url": f"{source['url']}&t={start}s", "locator": locator}


def _passage_fields(ref: dict, source: dict, label: str) -> dict:
    """Resolve one precise location without changing the canonical source URL."""
    if "pdf_page" in ref:
        page = ref["pdf_page"]
        pages = source.get("pdf_pages")
        require("clip" not in ref and type(pages) is int and type(page) is int and 1 <= page <= pages,
                f"{label}: pdf_page must be a viewer page in the registered PDF, without a clip")
        _nonempty_text(ref.get("locator"), f"{label}.locator")
        return {"url": f"{source['url']}#page={page}", "locator": ref["locator"], "pdf_page": page}
    if "clip" in ref:
        return {**_clip_fields(ref, source, label), "clip": ref["clip"]}
    return {}


def _named_reference(ref: dict, sources: dict, label: str, *, note: bool = False) -> dict:
    """Resolve attribution for a note or event that names its source by ID."""
    key = ref.get("source_id")
    require(key in sources, f"{label}: unknown source {key!r}")
    source = sources[key]
    fields = {"url": "url", "title": "title"}
    if note:
        fields = {"url": "url", "source_title": "title", "publisher": "publisher",
                  "party": "party", "date": "date", "source_kind": "kind"}
    attributed = {field: source[name] for field, name in fields.items()}
    for field, value in attributed.items():
        require(field not in ref or ref[field] == value, f"{label}: {field} differs from source {key}")
    return {**ref, **attributed, **_passage_fields(ref, source, label)}


def _resolve_named_references(record: dict) -> None:
    """Keep the stored overlay and the note and timeline queries in the same shape."""
    sources = {**(record["research"] or {}).get("sources", {}), **(record["commentary"] or {}).get("sources", {})}
    editorial = record["editorial"] or {}
    additions = editorial.get("notes", {})
    added_notes = {note["id"] for rows in additions.values() for note in rows}
    revised_sources = {
        note_id for note_id, changes in editorial.get("notes_revised", {}).items() if "source_id" in changes
    }
    by_sentence = (record["notes"] or {}).get("sentences", {})
    for sid, notes in by_sentence.items():
        by_sentence[sid] = [
            _named_reference(note, sources, note["id"], note=True)
            if "clip" in note or "pdf_page" in note or (note["id"] in added_notes and note.get("source_id")) else note
            for note in notes
        ]
        for note in by_sentence[sid]:
            key = note.get("source_id")
            if note["id"] in revised_sources and key and "clip" not in note:
                require(key in sources and _same_page(note["url"]) == _same_page(sources[key]["url"]),
                        f"{note['id']}: revised source {key!r} must name the registered address")
    for event in (record["events"] or {}).get("events", []):
        event["sources"] = [
            _named_reference(ref, sources, f"{event['id']}.sources[{index}]")
            if "clip" in ref or "pdf_page" in ref or "source_id" in ref else ref
            for index, ref in enumerate(event["sources"])
        ]


def _editorial_object(pairs: list[tuple[str, object]]) -> dict:
    result = {}
    for key, value in pairs:
        require(key not in result, f"editorial.json: duplicate key {key!r}")
        result[key] = value
    return result


def term_marker(doc: dict):
    """A function finding the defined terms in a text: `marks(text, where)` yields (start, end, entry id).

    This is the rule the page follows (web/src/glossary/gloss.tsx), kept the same in both places.
    A form matches as whole words, with or without a closing "s", longest form first. A name (a
    person, body, law or document) matches only as it is written, capitals included. A form that is
    an ordinary word elsewhere (`careful`) matches only in a place listed in `ok`. An entry marked
    `quiet` (the essays' own authors and their companies, named in most paragraphs) is defined on
    the Glossary page and never marked in running text.
    """
    by_form: dict[str, list[str]] = defaultdict(list)
    for key, entry in doc.items():
        for form in () if entry.get("quiet") else entry["forms"]:
            if key not in by_form[form.casefold()]:
                by_form[form.casefold()].append(key)
    # Where a name and an ordinary term share a spelling ("FRONTIER", "frontier"), the name is tried first.
    for keys in by_form.values():
        keys.sort(key=lambda key: doc[key].get("kind") not in NAMED_KINDS)
    forms = sorted(by_form, key=lambda form: (-len(form), form))
    find = re.compile(r"(?<![\w-])(" + "|".join(re.escape(form) for form in forms) + r")(s?)(?![\w-])", re.I) if forms else None

    def allowed(key: str, written: str, where: str) -> bool:
        entry = doc[key]
        if entry.get("kind") in NAMED_KINDS and written not in entry["forms"]:
            return False
        careful = {form.casefold() for form in entry.get("careful", [])}
        return written.casefold() not in careful or where in entry.get("ok", [])

    def marks(text: str, where: str = ""):
        for found in find.finditer(text) if find else ():
            key = next((each for each in by_form[found.group(1).casefold()] if allowed(each, found.group(1), where)), None)
            if key is not None:
                yield found.start(), found.end(), key

    return marks


def stored(data_dir: Path | None = None, *, revised: bool = True) -> dict[str, dict | None]:
    """The record by file, including the optional revision and editorial layers.

    By default the generated revision is applied first, then the editorial changes.
    With `revised=False` the files are returned as their importers wrote them.
    """
    path = DATA_DIR if data_dir is None else Path(data_dir)

    def read(name: str) -> dict | None:
        return json.loads((path / f"{name}.json").read_bytes()) if (path / f"{name}.json").is_file() else None

    record = {name: read(name) for name in ("corpus", "notes", "events", "research", "commentary")}
    record["revision"] = read("revision") if revised else None
    if record["revision"] is not None:
        record["corpus"], record["notes"], record["events"], record["research"], record["commentary"] = revised_record.apply(
            record["corpus"], record["notes"], record["events"], record["research"], record["commentary"], record["revision"])
    record["editorial"] = None
    editorial_path = path / "editorial.json"
    if revised and editorial_path.is_file():
        record["editorial"] = json.loads(editorial_path.read_bytes(), object_pairs_hook=_editorial_object)
        record["corpus"], record["notes"], record["events"], record["research"], record["commentary"] = revised_record.apply_editorial(
            record["corpus"], record["notes"], record["events"], record["research"], record["commentary"], record["editorial"])
        # Background pieces are addressed by title, so a reordered research
        # import cannot silently put new text under the wrong question.
        updates = record["editorial"].get("primer_text", {})
        pieces = (record["revision"] or {}).get("primer", [])
        if not isinstance(updates, dict):
            raise ValueError("editorial.primer_text: expected a mapping of titles to text")
        for title, text in updates.items():
            match = [piece for piece in pieces if piece["title"] == title]
            if len(match) != 1 or not isinstance(text, str) or not text.strip():
                raise ValueError(f"editorial.primer_text: expected one known title and text for {title!r}")
            match[0]["text"] = text
    # Which questions lead at each sentence, and how closely each claim on the map follows the essay.
    record["leads"] = read("leads") if revised else None
    record["wording"] = read("wording") if revised else None
    if revised:
        _resolve_named_references(record)
    return record


class Corpus:
    """An indexed, read-only view of an edition revision and its editorial record."""

    @classmethod
    def load(cls, data_dir: Path | None = None, *, revised: bool = True) -> Corpus:
        """Open and verify the installed data, or an explicitly selected local edition.

        `revised=False` skips both the revision and editorial layers.
        """
        path = DATA_DIR if data_dir is None else Path(data_dir)
        try:
            record = stored(path, revised=revised)
            payload = record["corpus"]
            snapshots = {}
            for key, row in payload["editions"].items():
                require(bool(ID.fullmatch(key)), f"{key}: invalid edition ID")
                filename = row["snapshot"]["file"]
                require(filename == f"{key}.md", f"{key}: invalid original source filename")
                snapshots[key] = (path / filename).read_bytes()
            intake = json.loads((path / "intake.json").read_bytes())
            return cls(payload, snapshots, intake, record["notes"], record["events"], record["research"],
                       record["commentary"], record["revision"], record["editorial"], record["leads"], record["wording"])
        except CorpusError:
            raise
        except (OSError, ValueError, KeyError, TypeError, AttributeError) as error:
            raise CorpusError(f"invalid corpus in {path}: {error}") from error

    def __init__(self, payload: dict, snapshots: dict[str, bytes], intake: dict, notes: dict | None = None,
                 events: dict | None = None, research: dict | None = None, commentary: dict | None = None,
                 revision: dict | None = None, editorial: dict | None = None, leads: dict | None = None,
                 wording: dict | None = None):
        self._data = payload
        self._leads: dict[str, list[int]] = leads or {}
        self._wording: dict[str, dict] = wording or {}
        self._revision = revision or {}
        self._primer: list[dict] = self._revision.get("primer", [])
        self._primer_by_sentence: dict[str, list[int]] = defaultdict(list)
        self._events: list[dict] = (events or {}).get("events", [])
        self._events_source = (events or {}).get("snapshots")
        self._events_by_sentence: dict[str, dict[str, list[str]]] = {}
        self._events_by_id: dict[str, dict] = {}
        self._notes: dict[str, list[dict]] = (notes or {}).get("sentences", {})
        self._notes_source = (notes or {}).get("snapshots")
        self._research: dict[str, dict] = (research or {}).get("sentences", {})
        self._research_source = (research or {}).get("snapshots")
        self._reference: dict[str, list[dict]] = (research or {}).get("reference", {})
        self._research_sources: dict[str, dict] = (research or {}).get("sources", {})
        self._reference_by_sentence: dict[str, dict[str, list[dict]]] = {}
        self._commentary: dict[str, dict] = (commentary or {}).get("sentences", {})
        self._commentary_source = (commentary or {}).get("snapshots")
        # Every source the research cites, by id: those behind the notes and those behind the answers.
        self._cited_sources: dict[str, dict] = {**self._research_sources, **(commentary or {}).get("sources", {})}
        self._claim_evidence = (editorial or {}).get("argument", {}).get("evidence", {})
        self._claim_focus = (editorial or {}).get("argument", {}).get("focus", {})
        self._editorial_sources = (editorial or {}).get("sources", {})
        self._snapshots = snapshots
        self._editions = payload["editions"]
        self._blocks = payload["blocks"]
        self._sentences = payload["sentences"]
        self._sources = payload["sources"]
        self._topics = payload["topics"]
        self._families = payload["families"]
        self._glossary = payload["glossary"]
        self._findings = payload["findings"]
        self._argument = payload["argument"]
        self._comparisons = payload["comparisons"]
        self._packets = payload["packet_reviews"]
        self._synthesis = payload["synthesis"]
        self._intake = intake
        self._text: dict[str, str] = {}
        self._sections: dict[tuple[str, str], dict] = {}
        self._edition_sentences: dict[str, tuple[str, ...]] = {}
        self._checks_by_sentence: dict[str, list[str]] = defaultdict(list)
        self._claims_by_sentence: dict[str, list[str]] = defaultdict(list)
        self._comparisons_by_sentence: dict[str, list[str]] = defaultdict(list)
        self._edges_by_claim: dict[str, list[dict]] = defaultdict(list)
        self._claims_by_block: dict[str, list[str]] = defaultdict(list)
        self._claims_by_topic: dict[tuple[str, str], list[str]] = defaultdict(list)
        self._findings_by_source: dict[str, list[str]] = defaultdict(list)
        self._citations_by_source: dict[str, list[dict]] = defaultdict(list)
        self._mentions_by_source: dict[str, list[str]] = defaultdict(list)
        self._names: list[tuple[str, str]] = []
        self._validate_source()
        self._validate_editorial()
        self._validate_notes()
        # The map cites a selected subset of the sentence notes by ID. Resolve
        # them after the editorial corrections and source locators are applied.
        self._evidence_by_claim = {}
        self._claims_by_note: dict[str, list[dict]] = defaultdict(list)
        for key, ids in self._claim_evidence.items():
            require(key in self._argument["nodes"], f"unknown evidence claim: {key}")
            available = {note["id"]: {**note, "sentence_id": sid} for sid in self._argument["nodes"][key]["sentence_ids"]
                         for note in self._notes.get(sid, [])}
            require(isinstance(ids, list), f"{key}: expected a list of evidence IDs")
            known(ids, available, f"{key}: evidence must belong to an anchored sentence")
            self._evidence_by_claim[key] = [available[nid] for nid in ids]
            for nid in ids:
                self._claims_by_note[nid].append({"id": key, "title": self._argument["nodes"][key]["title"]})
        self._validate_link_notes()
        self._resolve_pair_tests((editorial or {}).get("argument", {}).get("tests", {}))
        self._validate_events()
        self._validate_research()
        self._validate_commentary()
        self._validate_in_short()
        self._validate_leads()
        self._validate_wording()
        self._validate_revision()
        self.sentence_ids = tuple(key for values in self._edition_sentences.values() for key in values)
        self._sentence_readings = self._resolve_sentence_readings((editorial or {}).get("sentence_readings", {}))
        self._event_readings = self._resolve_event_readings((editorial or {}).get("event_readings"))
        self._timeline_lead = (editorial or {}).get("timeline_lead")
        if self._timeline_lead is not None:
            self._validate_timeline_lead(self._timeline_lead)
        self._key_events = (editorial or {}).get("key_events", {})
        self._validate_key_events(self._key_events)
        self._prepare_cases((editorial or {}).get("argument", {}).get("assessments", {}))
        self._prepare_source_uses()
        for key, comparison in self._comparisons.items():
            for said in comparison.get("said_elsewhere", {}).values():
                require(len(self._event_source_date(said["event_id"], said.get("source_index", 0))) == 10,
                        f"{key}: what a company said elsewhere needs a source dated to the day")
        self._followups = self._resolve_followups((editorial or {}).get("followups", {}))
        self.source_ids = (*self._sources, *self._supplemental_sources, *self._additional_sources)
        self._prepare_search()

    def _validate_source(self) -> None:
        require(self._data["schema"] == SCHEMA, "unknown corpus schema")
        date.fromisoformat(self._data["as_of"])
        for table in (self._editions, self._blocks, self._sentences, self._sources, self._topics,
                      self._glossary, self._findings, self._argument["nodes"], self._comparisons):
            require(all(ID.fullmatch(key) for key in table), "invalid stable ID")
        require(self._editions.keys() == self._snapshots.keys(), "original source inventory differs")
        source_lines = {}
        ownership = {}
        for key, edition in self._editions.items():
            original = self._snapshots[key]
            actual = hashlib.sha256(original).hexdigest()
            require(actual == edition["snapshot"]["sha256"], f"{key}: original source digest mismatch")
            public_by = date.fromisoformat(edition["public_by"])
            require(public_by <= date.fromisoformat(self._data["as_of"]), f"{key}: edition outside cutoff")
            if edition["published"] is not None:
                require(date.fromisoformat(edition["published"]) <= public_by, f"{key}: publication after capture")
            source_lines[key] = original.decode("utf-8").splitlines()
            known([edition["source_id"]], self._sources, key)
            sections = edition["sections"]
            require(bool(sections) and len({section["id"] for section in sections}) == len(sections),
                    f"{key}: missing or duplicate sections")
            block_order = []
            for section in sections:
                sid = section["id"]
                require(bool(ID.fullmatch(sid)), f"{key}: invalid section ID")
                require(section["title_by"] in {"author", "reader"}, f"{sid}: unknown heading origin")
                self._sections[key, sid] = section
                known(section["blocks"], self._blocks, sid)
                for block_id in section["blocks"]:
                    require(block_id not in ownership, f"{block_id}: block has multiple sections")
                    ownership[block_id] = key, sid
                block_order.extend(section["blocks"])
            footnotes = edition["footnotes"]
            known(footnotes, self._blocks, key, empty=True)
            for block_id in footnotes:
                require(block_id not in ownership, f"{block_id}: duplicate footnote")
                ownership[block_id] = key, None
            self._edition_sentences[key] = tuple(
                sentence_id for block_id in block_order + footnotes
                for sentence_id in self._blocks[block_id]["sentence_ids"]
            )
        require(ownership.keys() == self._blocks.keys(), "unassigned source blocks")
        order = [sid for ids in self._edition_sentences.values() for sid in ids]
        known(order, self._sentences, "corpus sentence coverage")
        require(set(order) == self._sentences.keys(), "unassigned source sentences")
        for key, block in self._blocks.items():
            edition_id, section = ownership[key]
            require((edition_id, section) == (block["edition"], block["section"]),
                    f"{key}: block owner inconsistent")
            source_line = block["source_line"]
            lines = source_lines[edition_id]
            require(type(source_line) is int and 1 <= source_line <= len(lines), f"{key}: invalid source line")
            reference_targets = self._validate_block(key, block, lines[source_line - 1])
            self._validate_sentences(key, block, reference_targets)

    def _validate_block(self, key: str, block: dict, raw_line: str) -> dict:
        kind = block["kind"]
        if kind == "footnote":
            number = block["number"]
            prefix = f"{number}. {number} "
            require(raw_line.startswith(prefix), f"{key}: footnote source label differs")
            raw_line = raw_line.removeprefix(prefix)
            raw_line = re.sub(r"\[↩︎\]\(https://[^\s()]+#fnref:\d+\)$", "", raw_line)
        elif kind == "list_item":
            marker = LIST_MARKER.match(raw_line)
            require(marker is not None and marker.group().strip() == block["marker"],
                    f"{key}: list marker differs")
            raw_line = raw_line[marker.end():]
        else:
            require(kind == "paragraph", f"{key}: unknown block kind")
        text = "".join(segment["text"] for segment in block["segments"])
        require(bool(text) and _link_text(raw_line) == text, f"{key}: original source text differs")
        self._text[key] = text
        refs = {}
        offset = 0
        for segment in block["segments"]:
            label = segment["text"]
            if ref := segment.get("reference"):
                ref_id, target = ref["id"], ref["target"]
                require(bool(label) and ref_id not in refs and ref_id.startswith(f"{key}.ref-"),
                        f"{key}: duplicate or malformed reference {ref_id}")
                if ref["kind"] == "footnote":
                    require(target in self._blocks and self._blocks[target]["kind"] == "footnote"
                            and self._blocks[target]["edition"] == block["edition"]
                            and str(self._blocks[target]["number"]) == label, f"{ref_id}: invalid footnote")
                else:
                    require(ref["kind"] == "source" and target in self._sources, f"{ref_id}: invalid source")
                refs[ref_id] = ref, label, offset, offset + len(label)
            offset += len(label)
        raw_links = LINK.findall(raw_line)
        linked = [
            (label, self._blocks[ref["target"]]["source_url"] if ref["kind"] == "footnote"
             else self._sources[ref["target"]]["url"])
            for ref, label, _, _ in refs.values()
        ]
        require(raw_links == linked, f"{key}: authored inline reference differs")
        return refs

    def _validate_sentences(self, key: str, block: dict, block_refs: dict) -> None:
        text = self._text[key]
        label = block.get("list_label", "")
        require(not label or text.startswith(label), f"{key}: sentence heading differs")
        previous = len(label)
        refs_seen = []
        known(block["sentence_ids"], self._sentences, key)
        for sid in block["sentence_ids"]:
            row = self._sentences[sid]
            start, end = row["start"], row["end"]
            require(row["anchor"] == key and row["source_line"] == block["source_line"]
                    and sid.startswith(f"{key}.s"), f"{sid}: wrong source block")
            require(previous <= start < end <= len(text) and not text[previous:start].strip()
                    and text[start:end] == row["original_text"], f"{sid}: invalid literal sentence span")
            require(row["span"] == span(text, start, end), f"{sid}: encoded range differs")
            for link in row["references"]:
                ref_id = link["id"]
                require(ref_id in block_refs, f"{sid}: unknown inline reference")
                ref, label, lo, hi = block_refs[ref_id]
                require(start <= lo < hi <= end and link == {
                    **ref, "label": label, "start": lo - start, "end": hi - start,
                }, f"{sid}: shifted inline reference {ref_id}")
                refs_seen.append(ref_id)
                if ref["kind"] == "source":
                    self._citations_by_source[ref["target"]].append({"sentence_id": sid, "reference_id": ref_id})
            previous = end
        require(not text[previous:].strip() and refs_seen == list(block_refs),
                f"{key}: sentence coverage or reference order differs")

    def _validate_editorial(self) -> None:
        for sid, row in self._sentences.items():
            note = row["annotation"]
            for name in ("plain_language", "reader_context", "kind"):
                _nonempty_text(note[name], f"{sid}.{name}")
            known(row["topic_ids"], self._topics, sid)
            known(row["term_ids"], self._glossary, sid, empty=True)
        families = [family["id"] for family in self._families]
        require(len(set(families)) == len(families) and all(ID.fullmatch(key) for key in families),
                "invalid or duplicate topic family")
        for family in self._families:
            _nonempty_text(family["name"], family["id"])
        for key, topic in self._topics.items():
            _nonempty_text(topic["label"], key)
            # What the topic is about, in one sentence: the card a reader sees on pointing at the topic.
            _nonempty_text(topic["says"], f"{key}.says")
            require(len(topic["says"]) <= 200 and not re.search(r"(?i)\bsilen", topic["says"]), f"{key}.says: one sentence of 200 characters at most")
            require(set(topic["color"]) == {"light", "dark"}
                    and all(re.fullmatch(r"#[0-9a-f]{6}", color) for color in topic["color"].values()),
                    f"{key}: invalid topic color")
            require(topic["family"] in families and type(topic["order"]) is int, f"{key}: invalid topic family")
        require(sorted(topic["order"] for topic in self._topics.values()) == list(range(len(self._topics)))
                and {topic["family"] for topic in self._topics.values()} == set(families),
                "topic colour order or family coverage differs")
        for key, term in self._glossary.items():
            _nonempty_text(term["label"], key)
            _nonempty_text(term["definition"], key)
        for key, source in self._sources.items():
            _nonempty_text(source["title"], key)
            _https(source["url"], key)
            if url := source.get("evidence_url"):
                _https(url, key)
            for name in [source["title"], *source.get("aliases", [])]:
                _nonempty_text(name, f"{key}: source name")
                self._names.append((name, key))
        require(len({name for name, _ in self._names}) == len(self._names), "a source name belongs to two sources")
        self._names.sort(key=lambda row: (-len(row[0]), row[0]))
        for key, check in self._findings.items():
            known(check["sentence_ids"], self._sentences, key)
            require(check["status"] in STATUSES, f"{key}: invalid evidence status")
            _nonempty_text(check["text"], key)
            require(bool(check["sources"]), f"{key}: finding has no verification locator")
            for ref in check["sources"]:
                require(ref["source_id"] in self._sources, f"{key}: unknown evidence source")
                _nonempty_text(ref["locator"], key)
            for source in dict.fromkeys(ref["source_id"] for ref in check["sources"]):
                self._findings_by_source[source].append(key)
            for sid in check["sentence_ids"]:
                self._checks_by_sentence[sid].append(key)
        nodes = self._argument["nodes"]
        known(self._argument["theses"], nodes, "argument theses")
        claim_edition = {}
        for key, node in nodes.items():
            _nonempty_text(node["title"], f"{key}.title")
            _nonempty_text(node["text"], f"{key}.text")
            known(node["sentence_ids"], self._sentences, key)
            known(node["topic_ids"], self._topics, key)
            for side in ("case_for", "case_against"):
                for voice in node.get(side, []):
                    for name in ("who", "role", "says", "locator", "source_title"):
                        _nonempty_text(voice[name], f"{key}.{side}.{name}")
                    _https(voice["url"], f"{key}.{side}")
            for sid in node["sentence_ids"]:
                self._claims_by_sentence[sid].append(key)
            anchors = list(dict.fromkeys(self._sentences[sid]["anchor"] for sid in node["sentence_ids"]))
            editions = {self._blocks[anchor]["edition"] for anchor in anchors}
            require(len(editions) == 1, f"{key}: a claim must have one edition")
            for anchor in anchors:
                self._claims_by_block[anchor].append(key)
            edition, = editions
            claim_edition[key] = edition
            for topic in node["topic_ids"]:
                self._claims_by_topic[edition, topic].append(key)
        for sid, first in self._claim_focus.items():
            roots = self._claims_by_sentence.get(sid, [])
            require(first in roots, f"{sid}: focus must be an anchored claim")
            roots.insert(0, roots.pop(roots.index(first)))
        signatures = set()
        pairs = set()
        dependencies = TopologicalSorter({key: () for key in nodes})
        drawn = TopologicalSorter({key: () for key in nodes})
        # Legacy imports predate explicit links to Compare. A map that opts in
        # must identify every crossing, so none can look like the author's reasoning.
        self._pairs_by_point = defaultdict(list)
        paired = any("comparison_id" in edge for edge in self._argument["edges"])
        for edge in self._argument["edges"]:
            start, target = edge["from"], edge["to"]
            # Both maps identify a link by its endpoints. Parallel relations
            # would share a wire and silently overwrite one another's captions.
            signature = start, edge["relation"], target
            pairs.add(frozenset((start, target)))
            known([start, target], nodes, "argument edge")
            require(edge["relation"] in RELATIONS and signature not in signatures, "invalid argument edge")
            _nonempty_text(edge["why"], "argument edge rationale")
            same_essay = claim_edition[start] == claim_edition[target]
            require(same_essay or edge["relation"] == "complements", f"{start} to {target}: cross-essay arrow")
            if paired and not same_essay:
                require("comparison_id" in edge, f"{start} to {target}: missing comparison ID")
            if "comparison_id" in edge:
                point = self._comparisons.get(edge["comparison_id"])
                require(not same_essay and point is not None and edge.get("basis") == "reconstructed",
                        f"{start} to {target}: comparison needs two essays and a known point")
                # One point can cover several distinct lines on the map. Only quote
                # sentences cited by both that point and the claim at this end.
                claims = {claim_edition[k]: k for k in (start, target)}
                sides = {}
                for side, key in claims.items():
                    sides[side] = [s for s in point["sides"][side] if s in nodes[key]["sentence_ids"]]
                    require(sides[side], f"{key}: comparison must quote a sentence of the linked claim")
                self._pairs_by_point[edge["comparison_id"]].append({
                    "id": f"{start}>{target}", "claims": claims, "sides": sides,
                    "titles": {side: nodes[k]["title"] for side, k in claims.items()},
                    "label": edge.get("label"), "reading": edge.get("reads_as"),
                })
            provenance = {"basis", "stated_in", "reads_as"}
            if provenance.intersection(edge):
                require(provenance <= edge.keys(), f"{start} to {target}: incomplete edge provenance")
                # The link in one sentence, and whether the author makes it in the text. A comparison also
                # has a short statement of what it finds, which stands on its line on the map.
                if "label" in edge or "comparison_id" in edge:
                    _nonempty_text(edge.get("label"), "argument edge label")
                    require(len(edge["label"]) <= 64, f"{start} to {target}: label too long for its line")
                require(edge["reads_as"].endswith(".") and edge["basis"] in LINK_BASES,
                        f"{start} to {target}: invalid words or basis")
                known(edge["stated_in"], self._sentences, "argument edge", empty=True)
                require((edge["basis"] == "stated") == bool(edge["stated_in"]), f"{start} to {target}: stated links name their sentences")
                if edge["basis"] == "stated":
                    if paired:
                        require(all(set(nodes[key]["sentence_ids"]).intersection(edge["stated_in"])
                                    for key in (start, target)), f"{start} to {target}: cite both claims")
                    require(same_essay and all(self._blocks[self._sentences[sid]["anchor"]]["edition"] == claim_edition[start]
                                               for sid in edge["stated_in"]),
                            f"{start} to {target}: stated link must cite its own essay")
            if "inferred_from" in edge:
                passages = edge["inferred_from"]
                require(same_essay and edge.get("basis") == "reconstructed" and isinstance(passages, list)
                        and all(isinstance(sid, str) for sid in passages),
                        f"{start} to {target}: inferred passages require an editorial link within one essay")
                anchors = [set(nodes[k]["sentence_ids"]) for k in (start, target)]
                known(passages, self._sentences, "inferred passages")
                require(set(passages) <= anchors[0] | anchors[1] and all(a.intersection(passages) for a in anchors),
                        f"{start} to {target}: infer from the two linked claims")
            signatures.add(signature)
            self._edges_by_claim[start].append(edge)
            self._edges_by_claim[target].append(edge)
            if edge["relation"] != "complements":
                drawn.add(target, start)
            if edge["relation"] in {"supports", "motivates"}:
                dependencies.add(target, start)
        try:
            tuple(dependencies.static_order())
        except CycleError as error:
            raise CorpusError("support and motivation edges contain a cycle") from error
        try:
            tuple(drawn.static_order())
        except CycleError as error:
            raise CorpusError("drawn argument edges contain a cycle") from error
        require(len(pairs) == len(signatures), "multiple argument links between the same two claims")
        for key, comparison in self._comparisons.items():
            require(comparison["stance"] in COMPARISON_STANCES and comparison["topic_id"] in self._topics,
                    f"{key}: invalid comparison label")
            pair_ids = {pair["id"]: pair for pair in self._pairs_by_point.get(key, [])}
            for row in comparison.get("elsewhere", []):
                # What a company has said outside its essay, kept apart from the essay's own position.
                require(row["edition"] in self._editions and bool(row["event_id"]), f"{key}: invalid outside statement")
                _nonempty_text(row["text"], f"{key}: outside statement")
                # A dated account can qualify one line without saying anything
                # about the other claims grouped under the same question.
                if "pair_ids" in row:
                    ids = row["pair_ids"]
                    require(isinstance(ids, list) and all(isinstance(i, str) for i in ids),
                            f"{key}: expected a list of comparison links")
                    known(ids, pair_ids, f"{key}: outside citation links")
            require(comparison["sides"].keys() == self._editions.keys() == comparison["short"].keys(),
                    f"{key}: missing comparison side")
            # A few words that answer the question, set beside it in the picture of the two essays. They come
            # with the editorial layer, so the record beneath it has none.
            answer = comparison.get("answer", {})
            require(not answer or answer.keys() == self._editions.keys(), f"{key}: missing one essay's short answer")
            require(all(len(line) <= 30 for line in answer.values()), f"{key}: an answer is too long for the picture")
            texts = [comparison["title"], comparison["crux"], *comparison["short"].values(),
                     *answer.values()]
            require(max(len(line) for line in comparison["short"].values()) <= 90, f"{key}: a one-line position is too long")
            for edition, words in comparison.get("key", {}).items():
                require(edition in self._editions and bool(words) and words in comparison["short"][edition], f"{key}: the words in bold are not in the position")
            for text in texts:
                _nonempty_text(text, f"{key}: comparison text")
            require(len(comparison["title"]) <= 72 and not re.search(r"[.:]$", comparison["title"]) and "—" not in "".join(texts),
                    f"{key}: comparison title too long or punctuated, or an em dash")
            for edition in self._editions:
                values = comparison["sides"][edition]
                # An essay that doesn’t mention the question may have no sentence near it.
                absent = comparison["stance"].endswith("_only") and comparison["stance"] != f"{edition}_only"
                known(values, self._sentences, key, empty=absent)
                require(set(values) <= set(self._edition_sentences[edition]), f"{key}: crossed editions")
                for sid in values:
                    self._comparisons_by_sentence[sid].append(key)
        owned = []
        intake = {row["packet"]: row for row in self._intake["packets"]}
        require(self._intake["source_sha256"] == self._editions["amodei"]["snapshot"]["sha256"],
                "intake is for a different essay snapshot")
        require(set(self._packets) == set(intake), "packet review and intake inventories differ")
        for key, packet in self._packets.items():
            known(packet["sentence_ids"], self._sentences, key)
            require(packet["topic_id"] in self._topics, f"{key}: missing packet topic")
            require(set(packet["sentence_ids"]) == set(intake[key]["scope"]["sentence_ids"]),
                    f"{key}: packet review source scope differs")
            known(packet["finding_ids"], self._findings, key, empty=True)
            for sid in packet["sentence_ids"]:
                require(self._sentences[sid]["annotation"].get("packet") == key,
                        f"{sid}: packet provenance differs")
            owned.extend(packet["sentence_ids"])
        known(owned, self._sentences, "packet coverage")
        require(set(owned) == set(self._edition_sentences["amodei"]), "packet coverage differs from essay")
        for edition, summary in self._synthesis["in_brief"].items():
            require(edition in self._editions and len(summary) == 5, f"{edition}: expected five summary rows")
            for item in summary:
                known(item["sentence_ids"], self._sentences, edition)
                require(set(item["sentence_ids"]) <= set(self._edition_sentences[edition]),
                        f"{edition}: summary has a foreign anchor")
        require(self._synthesis["in_brief"].keys() == self._editions.keys(), "missing edition summary")
        for item in self._synthesis["threads"]:
            known(item["sentence_ids"], self._sentences, item["id"])
            known(item["finding_ids"], self._findings, item["id"], empty=True)
            known(item["comparison_ids"], self._comparisons, item["id"], empty=True)
        for event in self._synthesis["timeline"]:
            require(event["finding_id"] in self._findings, "timeline event has no finding")
            if event["precision"] == "month":
                date.fromisoformat(event["date"] + "-01")
            else:
                require(event["precision"] == "day", "invalid timeline precision")
                date.fromisoformat(event["date"])

    def _validate_events(self) -> None:
        """Each event is a dated fact with its sources, tied to the sentences it bears on."""
        if not self._events:
            return
        require(self._events_source == {key: edition["snapshot"]["sha256"] for key, edition in self._editions.items()},
                "events are for different essay snapshots")
        every = set(self._sentences)
        seen = set()
        last = ""
        for event in self._events:
            key = event["id"]
            require(bool(ID.fullmatch(key)) and key not in seen, f"{key}: invalid or repeated event")
            seen.add(key)
            require(bool(EVENT_DATE.match(event["start"])) and _day_key(event["start"]) >= last,
                    f"{key}: invalid or out-of-order date")
            last = _day_key(event["start"])
            for field in ("end", "public"):
                require(event[field] == "" or bool(EVENT_DATE.match(event[field])), f"{key}.{field}: invalid date")
            require(event["end"] == "" or _day_key(event["end"]) >= _day_key(event["start"]), f"{key}: ends before it starts")
            require(event["kind"] in EVENT_KINDS and isinstance(event["planned"], bool), f"{key}: invalid kind")
            for field in ("title", "text"):
                _nonempty_text(event[field], f"{key}.{field}")
            require(isinstance(event["actor"], str) and isinstance(event["limit"], str), f"{key}: actor and limit are text")
            require(len(event["title"]) <= 80 and not re.search(r"[.?:]$", event["title"]), f"{key}: title too long or punctuated")
            require("—" not in event["text"] + event["limit"] + event["title"], f"{key}: em dash")
            require(isinstance(event["sources"], list) and bool(event["sources"]), f"{key}: event has no source")
            for ref in event["sources"]:
                _https(ref["url"], key)
                if "revised_on" in ref:
                    # A dated correction applies to one cited passage. It must
                    # never change the release date for the whole document.
                    source = self._cited_sources.get(ref.get("source_id"), {})
                    issued = source.get("date")
                    revised = ref["revised_on"]
                    require(isinstance(issued, str) and isinstance(revised, str)
                            and re.fullmatch(r"\d{4}-\d{2}-\d{2}", revised)
                            and issued and issued <= revised <= self._data["as_of"]
                            and ref.get("locator"), f"{key}: invalid dated revision")
                    date.fromisoformat(revised)
                require(isinstance(ref["title"], str) and isinstance(ref["locator"], str), f"{key}: source title and location are text")
            direct, loose = event["sentences"], event["context"]
            require(len(set(direct)) == len(direct) and len(set(loose)) == len(loose) and not set(direct) & set(loose),
                    f"{key}: repeated sentence")
            require(set(direct) | set(loose) <= every, f"{key}: unknown sentence")
            require(event.get("essay") in (None, *self._editions), f"{key}: unknown essay")
            if event.get("essay"):
                require(not set(direct + loose).intersection(self._edition_sentences[event["essay"]]),
                        f"{key}: an essay cannot be evidence for its own sentences")
            self._events_by_id[key] = event
            for sid in direct:
                self._events_by_sentence.setdefault(sid, {"direct": [], "context": []})["direct"].append(key)
            for sid in loose:
                self._events_by_sentence.setdefault(sid, {"direct": [], "context": []})["context"].append(key)

    def _resolve_sentence_readings(self, readings: dict) -> dict:
        """Keep the choice of a starting point separate from the chronological order."""
        require(isinstance(readings, dict), "sentence_readings must be keyed by sentence")
        if not readings:
            return {}
        require(readings.keys() == set(self.sentence_ids), "sentence_readings must cover both essays exactly")
        seen = set()
        for sid, note in readings.items():
            label = f"{sid}: timeline reading"
            require(isinstance(note, dict) and note.keys() == {"event_id", "text"}, f"{label} needs an event and text")
            require(note["event_id"] in self._events_by_sentence.get(sid, {}).get("direct", []),
                    f"{label} needs a direct event")
            _nonempty_text(note["text"], label)
            require(note["text"] not in seen, f"{label} repeats another sentence's reading")
            seen.add(note["text"])
        return readings

    def _resolve_event_readings(self, readings: dict | None) -> dict:
        """One explanation per link, including the sentence's starting event and related context."""
        if readings is None:
            return {}
        require(isinstance(readings, dict) and readings.keys() <= self._events_by_id.keys(),
                "event_readings must be keyed by known events")
        result = {}
        for event in self._events:
            key = event["id"]
            label = f"{key}: timeline connections"
            notes = readings.get(key, {})
            require(isinstance(notes, dict), f"{label} need sentence IDs")
            notes = dict(notes)
            expected = set(event["sentences"] + event["context"])
            for sid in expected:
                lead = self._sentence_readings.get(sid)
                if lead and lead["event_id"] == key:
                    require(sid not in notes, f"{label} repeat the starting event for {sid}")
                    notes[sid] = lead["text"]
            require(notes.keys() == expected, f"{label} must match the linked sentences")
            for sid, text in notes.items():
                _nonempty_text(text, f"{label} for {sid}")
            result[key] = notes
        return result

    def _validate_key_events(self, notes: dict) -> None:
        """A selection points to dated records. It never adds or reorders events."""
        require(isinstance(notes, dict), "key_events must be keyed by event")
        for key, reason in notes.items():
            event = self._events_by_id.get(key)
            require(event and not event["planned"] and event["start"] <= self._data["as_of"],
                    f"{key}: key event needs a recorded event")
            _nonempty_text(reason, f"{key}: key event reading")
        if notes and self._timeline_lead:
            require(self._timeline_lead["event_id"] in notes, "timeline lead must be among the key events")

    def _validate_timeline_lead(self, lead: dict) -> None:
        """Feature an existing event and its reading without duplicating either."""
        require(isinstance(lead, dict) and lead.keys() == {"event_id", "sentence_id", "comparison_id"}
                and all(isinstance(value, str) for value in lead.values()), "invalid timeline lead")
        key, sid = lead["event_id"], lead["sentence_id"]
        event = self._events_by_id.get(key)
        require(event and not event["planned"] and event["start"] <= self._data["as_of"]
                and sid in event["sentences"] and sid in self._event_readings.get(key, {}),
                "timeline lead needs a recorded event and direct reading")
        point = self._comparisons.get(lead["comparison_id"])
        require(point and any(sid in side for side in point["sides"].values())
                and any(item["event_id"] == key for item in point.get("elsewhere", [])),
                "timeline lead needs a comparison citing the event and sentence")

    def _event_source_date(self, event_id: str, index: int) -> str:
        """Date of this account, which may differ from the event and its first public mention."""
        revision = self._events_by_id[event_id]["sources"][index].get("revised_on")
        if revision:
            return revision
        key = self._catalog_ids[self._event_pages[event_id][index]]
        record = (self._cited_sources.get(key) or self._sources.get(key)
                  or self._supplemental_sources.get(key) or self._additional_sources[key])
        return record.get("date") or record.get("published") or ""

    def _resolve_followups(self, notes: dict) -> dict:
        """Pin each reading to specific later passages. Never substitute the event date."""
        require(isinstance(notes, dict), "followups must be keyed by event")
        if not notes:
            return {}
        published = max(edition["published"] for edition in self._editions.values())
        result = {}
        for key, note in notes.items():
            event = self._events_by_id.get(key)
            label = f"{key}: followup"
            require(event and isinstance(note, dict) and {"title", "text", "citations"} <= note.keys()
                    <= {"title", "text", "citations", "sentence_id"}, f"{label} needs an event and cited text")
            for field in ("title", "text"):
                _nonempty_text(note[field], f"{label} {field}")
            if event["sentences"] or "sentence_id" in note:
                require(note.get("sentence_id") in event["sentences"], f"{label} needs a direct sentence")
            refs = note["citations"]
            require(isinstance(refs, list) and refs, f"{label} needs citations")
            indices = []
            dates = []
            for ref in refs:
                index = ref.get("source_index") if isinstance(ref, dict) else None
                require(type(index) is int and 0 <= index < len(event["sources"]) and index not in indices,
                        f"{label} invalid or duplicate source index")
                source_id = self._catalog_ids[self._event_pages[key][index]]
                require(ref == {"source_index": index, "source_id": source_id,
                                "locator": event["sources"][index]["locator"]},
                        f"{label} citation no longer matches its passage")
                day = self._event_source_date(key, index)
                require(len(day) == 10 and published < day <= self._data["as_of"],
                        f"{label} needs a dated source after both essays")
                date.fromisoformat(day)
                dates.append(day)
                indices.append(index)
            require(dates[0] == max(dates), f"{label} lead passage must be from the latest account cited")
            result[key] = {"date": dates[0], "source_indices": indices,
                           **{k: v for k, v in note.items() if k != "citations"}}
        return result

    def timeline(self) -> dict:
        """Return every dated event in order, with the day each essay was published."""
        # An event may supply two passages for one point. Link back to the
        # comparison once, without inferring links from shared topics.
        compared_in: dict[str, list[dict]] = defaultdict(list)
        for key, point in self._comparisons.items():
            citations = defaultdict(list)
            for item in point.get("elsewhere", []):
                event_id, index = item["event_id"], item.get("source_index", 0)
                citations[event_id].append({
                    "source_index": index, "source_date": self._event_source_date(event_id, index),
                    "edition": item["edition"], "text": item["text"],
                    "pair_ids": item.get("pair_ids", []),
                })
            for event_id, passages in citations.items():
                compared_in[event_id].append({"id": key, "title": point["title"], "citations": passages})
        return {"as_of": self._data["as_of"],
                **({"lead": self._timeline_lead} if self._timeline_lead else {}),
                **({"key_events": self._key_events} if self._key_events else {}),
                "compared_in": dict(compared_in),
                "sentence_readings": self._sentence_readings,
                "event_readings": self._event_readings,
                "followups": self._followups,
                "source_dates": {key: [self._event_source_date(key, i) for i in range(len(pages))]
                                 for key, pages in self._event_pages.items()},
                "pair_labels": {pair["id"]: pair["label"]
                                for pairs in self._pairs_by_point.values() for pair in pairs},
                "essays": {key: edition["published"] for key, edition in self._editions.items()},
                "events": self._events,
                "source_ids": {key: [self._catalog_ids[page] for page in pages]
                               for key, pages in self._event_pages.items()}}

    def _validate_link_notes(self) -> None:
        """A research note bears on a quoted passage, not on the arrow as a whole."""
        for edge in self._argument["edges"]:
            start, end = edge["from"], edge["to"]
            if "commentary" in edge:
                _nonempty_text(edge["commentary"], f"{start} to {end}: link commentary")
            if "note_id" not in edge:
                continue
            passages = edge.get("inferred_from") or edge.get("stated_in")
            require(passages and "comparison_id" not in edge and any(
                note["id"] == edge["note_id"] and note["sentence_id"] in passages
                for key in (start, end) for note in self._evidence_by_claim.get(key, [])
            ), f"{start} to {end}: expected a research note on a quoted passage of this link")

    def _resolve_pair_tests(self, tests: dict) -> None:
        """Keep the site’s questions separate from the authors’ claims and dated events."""
        pairs = {pair["id"]: pair for group in self._pairs_by_point.values() for pair in group}
        known(tests, pairs, "comparison tests", empty=True)
        for key, test in tests.items():
            pair = pairs[key]
            require(isinstance(test, dict) and test.keys() == {"question", "reason", "notes"},
                    f"{key}: comparison test needs a question, reason and notes")
            for name in ("question", "reason"):
                _nonempty_text(test[name], f"{key}.test.{name}")
            require(test["question"].endswith("?"), f"{key}: expected a comparison question")
            ids = test["notes"]
            require(isinstance(ids, dict) and ids.keys() == pair["sides"].keys(),
                    f"{key}: comparison test needs one note per essay")
            notes = {}
            for side, claim in pair["claims"].items():
                # A note on a neighbouring sentence of the very same claim
                # may belong to a different comparison. Require both anchors.
                ref = next((n for n in self._evidence_by_claim.get(claim, [])
                            if n["id"] == ids[side] and n["sentence_id"] in pair["sides"][side]), None)
                require(ref is not None, f"{key}: expected map evidence for the quoted {side} passage")
                notes[side] = {field: ref[field] for field in
                               ("id", "sentence_id", "heading", "publisher", "source_title", "locator", "url")}
                if "source_id" in ref:
                    notes[side]["source_id"] = ref["source_id"]
            pair["test"] = {**test, "notes": notes}

    def _validate_notes(self) -> None:
        """Each note adds one sourced fact to one sentence and names where in the source it is."""
        if not self._notes:
            return
        require(self._notes_source == {key: edition["snapshot"]["sha256"] for key, edition in self._editions.items()},
                "notes are for different essay snapshots")
        seen = set()
        for sid, notes in self._notes.items():
            require(sid in self._sentences and bool(notes), f"{sid}: notes for an unknown sentence")
            for note in notes:
                key = note["id"]
                require(key.startswith(f"{sid}#") and key not in seen, f"{key}: misplaced or repeated note")
                seen.add(key)
                for field in ("heading", "text", "locator"):
                    _nonempty_text(note[field], f"{key}.{field}")
                _https(note["url"], key)
                require(note["status"] in NOTE_STATUSES and bool(NOTE_DATE.match(note["date"])), f"{key}: invalid status or date")
                require(len(note["heading"]) <= 80 and "—" not in note["text"], f"{key}: heading too long or an em dash in the text")
                require(note["bears"] in NOTE_BEARS and set(note["lens"]) <= NOTE_LENSES and note["party"] in PARTIES,
                        f"{key}: invalid bearing, lens or party")
                for field in ("source_title", "publisher"):
                    _nonempty_text(note[field], f"{key}.{field}")
                if "tells" in note:
                    # One sentence on what the fact tells a reader about this sentence of the essay.
                    require(isinstance(note["tells"], str) and 20 <= len(note["tells"]) <= 240 and "—" not in note["tells"], f"{key}.tells: one sentence")

    def _validate_research(self) -> None:
        """Each sentence has a kind and an explanation; reference rows name the sentences they serve."""
        for key, comparison in self._comparisons.items():
            seen = set()
            for row in comparison.get("elsewhere", []):
                event = self._events_by_id.get(row["event_id"])
                require(event is not None, f"{key}: outside statement cites an unknown event")
                index = row.get("source_index", 0)
                require(type(index) is int and 0 <= index < len(event["sources"]),
                        f"{key}: outside statement source_index is outside event's sources")
                address = (row["event_id"], index, row["edition"])
                require(address not in seen, f"{key}: duplicate outside citation on the same side")
                seen.add(address)
            # What a company has said on the question outside an essay that doesn’t say it. It is dated from
            # the source it cites. `answer` stands beside "Not in this essay" in the picture.
            for edition, said in comparison.get("said_elsewhere", {}).items():
                where = f"{key}: what {edition} said elsewhere"
                require(edition in self._editions and {"text", "event_id"} <= said.keys() <= {"text", "event_id", "source_index", "answer"},
                        f"{where} has unknown or missing fields")
                event = self._events_by_id.get(said["event_id"])
                index = said.get("source_index", 0)
                require(event is not None and type(index) is int and 0 <= index < len(event["sources"]), f"{where} cites an unknown source")
                _nonempty_text(said["text"], where)
                require(len(said["text"]) <= 150 and "—" not in said["text"] and len(said.get("answer", "")) <= 8, f"{where} is too long, or has an em dash")
        if not self._research:
            return
        require(self._research_source == {key: edition["snapshot"]["sha256"] for key, edition in self._editions.items()},
                "research is for different essay snapshots")
        require(self._research.keys() == self._sentences.keys(), "research does not cover every sentence once")
        for sid, row in self._research.items():
            require(row["kind"] in SENTENCE_KINDS, f"{sid}: unknown sentence kind")
            _nonempty_text(row["explains"], f"{sid}.explains")
            require("—" not in row["explains"], f"{sid}: em dash")
            for field in ("open", "searched"):
                for item in row[field]:
                    _nonempty_text(item, f"{sid}.{field}")
            other = row["other_essay"]
            edition = self._blocks[self._sentences[sid]["anchor"]]["edition"]
            known(other["sentence_ids"], self._sentences, sid, empty=True)
            require(other["relation"] in ("addresses", "does_not_mention")
                    and (other["relation"] == "addresses") == bool(other["sentence_ids"])
                    and all(self._blocks[self._sentences[peer]["anchor"]]["edition"] != edition for peer in other["sentence_ids"]),
                    f"{sid}: invalid link to the other essay")
            if "bullets" in other:
                # One bullet for each essay, the other essay first, each named in bold.
                _bullets(other["bullets"], f"{sid}.other_essay.bullets", most=2, point_words=1)
                there = next(key for key in self._editions if key != edition)
                require([row["point"] for row in other["bullets"]] == [ESSAY_NAMES[there], ESSAY_NAMES[edition]],
                        f"{sid}.other_essay.bullets: expected one bullet for each essay, the other essay first")
        require(self._reference.keys() == REFERENCE.keys(), "reference lists differ")
        for field, (name, body) in REFERENCE.items():
            for row in self._reference[field]:
                _nonempty_text(row[name], f"reference {field}")
                _nonempty_text(row[body], f"reference {field}: {row[name]}")
                known(row["sentence_ids"], self._sentences, f"reference {row[name]}")
                if "url" in row:
                    _https(row["url"], f"reference {row[name]}")
                for sid in row["sentence_ids"]:
                    self._reference_by_sentence.setdefault(sid, {key: [] for key in REFERENCE})[field].append(row)
        for key, source in self._research_sources.items():
            _https(source["url"], key)
            _nonempty_text(source["title"], key)
            require(source["party"] in PARTIES, f"{key}: unknown party")

    def _validate_in_short(self) -> None:
        """Each essay's main points in this site's words, each pointing at the sentence it comes from."""
        for key, edition in self._editions.items():
            if "in_short" not in edition:
                continue
            _bullets(edition["in_short"], f"{key}.in_short")
            for index, row in enumerate(edition["in_short"]):
                sid = row.get("sentence_id")
                require(sid in self._sentences and self._blocks[self._sentences[sid]["anchor"]]["edition"] == key,
                        f"{key}.in_short[{index}]: expected a sentence of this essay")

    def _validate_leads(self) -> None:
        """Up to three questions to show first at a sentence, by their number in the stored order."""
        for sid, numbers in self._leads.items():
            count = len(self._commentary.get(sid, {}).get("questions", []))
            require(isinstance(numbers, list) and 1 <= len(numbers) <= 3 and len(set(numbers)) == len(numbers)
                    and all(type(n) is int and 1 <= n <= count for n in numbers),
                    f"leads.{sid}: expected one to three different questions numbered 1 to {count}")

    def _validate_wording(self) -> None:
        """How far a claim's title and text stand from the essay, and the author's words that carry it."""
        nodes = self._argument["nodes"]
        require(not self._wording or self._wording.keys() == nodes.keys(), "wording must cover every claim once")
        for key, row in self._wording.items():
            require(row.keys() <= {"grade", "phrases", "note"} and row.get("grade") in WORDING, f"wording.{key}: unknown grade or field")
            phrases = row.get("phrases")
            require(isinstance(phrases, list) and 1 <= len(phrases) <= 4, f"wording.{key}: expected one to four phrases")
            for phrase in phrases:
                sid = phrase["sentence_id"]
                require(sid in nodes[key]["sentence_ids"], f"wording.{key}: {sid} is not a sentence of the claim")
                require(bool(phrase["text"].strip()) and phrase["text"] in self._sentences[sid]["original_text"],
                        f"wording.{key}: {phrase['text']!r} is not in {sid}")
            require(row["grade"] != "gathered" or len({phrase["sentence_id"] for phrase in phrases}) > 1,
                    f"wording.{key}: a claim put together from the essay needs two sentences")
            if row["grade"] == "supplied" or "note" in row:
                _nonempty_text(row.get("note"), f"wording.{key}.note")

    def _validate_commentary(self) -> None:
        """Each sentence has the paragraph a reader sees first, questions with answers, and links to other sentences."""
        if not self._commentary:
            return
        require(self._commentary_source == {key: edition["snapshot"]["sha256"] for key, edition in self._editions.items()},
                "commentary is for different essay snapshots")
        require(self._commentary.keys() == self._sentences.keys(), "commentary does not cover every sentence once")
        for sid, row in self._commentary.items():
            _nonempty_text(row["commentary"], f"{sid}.commentary")
            require("—" not in row["commentary"] + row["caveat"], f"{sid}: em dash")
            if "bullets" in row:
                _bullets(row["bullets"], f"{sid}.bullets", most=4)
                marks = [index for bullet in row["bullets"] for index in bullet.get("cites", [])]
                require(all(isinstance(index, int) and 0 <= index < len(row.get("cites", [])) for index in marks),
                        f"{sid}.bullets: a source mark names no source of the paragraph")
            questions = [item["q"].casefold().strip() for item in row["questions"]]
            require(len(set(questions)) == len(questions), f"{sid}: duplicate question")
            for index, item in enumerate(row["questions"]):
                label = f"{sid}.questions[{index}]"
                _nonempty_text(item["q"], label)
                _nonempty_text(item["a"], label)
                require(item["for"] in QUESTION_READERS, f"{label}: unknown kind of reader")
                source = self._cited_sources.get(item["source_id"])
                require(source is not None if item["source_id"] else not item.get("locator") and "clip" not in item and "pdf_page" not in item,
                        f"{label}: cites an unknown source, or gives a place with no source")
                if source:
                    _passage_fields(item, source, label)
                also = item.get("also", [])
                require(isinstance(also, list) and (not also or bool(source)),
                        f"{label}: additional citations need a primary source and a list")
                seen = set()
                for passage in [item, *also] if source else []:
                    require(isinstance(passage, dict) and (passage is item or
                            set(passage) <= {"source_id", "locator", "pdf_page", "clip"}),
                            f"{label}: invalid additional citation")
                    key = passage.get("source_id")
                    require(isinstance(key, str) and key in self._cited_sources, f"{label}: unknown source")
                    citation = self._citation(passage)
                    if passage is not item:
                        _nonempty_text(citation["locator"], f"{label}.also.locator")
                    address = (citation["source"]["url"], citation["locator"])
                    require(address not in seen, f"{label}: duplicate answer citation")
                    seen.add(address)
            for link in row["connects"]:
                require(link["sentence_id"] in self._sentences and link["sentence_id"] != sid, f"{sid}: links to an unknown sentence")
                _nonempty_text(link["how"], f"{sid}.connects")
            last = (0, 0)
            for index, cite in enumerate(row.get("cites", [])):
                # A cited phrase is a span of the paragraph. The spans are listed in the order they end.
                start, end = cite["start"], cite["end"]
                require(0 <= start < end <= len(row["commentary"]) and row["commentary"][start:end] == cite["quote"] and (end, start) >= last,
                        f"{sid}.cites[{index}]: the phrase is not at its place in the paragraph, or out of order")
                label = f"{sid}.cites[{index}]"
                source = self._cited_sources.get(cite["source_id"])
                require(source is not None, f"{label}: unknown source")
                if not _passage_fields(cite, source, label):
                    _nonempty_text(cite.get("locator"), f"{label}.locator")
                last = end, start
            mine = {note["id"] for note in self._notes.get(sid, [])}
            if "check" in row:
                check = row["check"]
                require(isinstance(check, dict) and check.keys() == {"q", "a", "note_ids"},
                        f"{sid}: expected a question, a reading and its research notes")
                _nonempty_text(check["q"], f"{sid}.check.q")
                _nonempty_text(check["a"], f"{sid}.check.a")
                require(check["q"].rstrip().endswith("?") and check["q"].casefold().strip() not in questions,
                        f"{sid}: expected a distinct question about the evidence")
                refs = check["note_ids"]
                require(isinstance(refs, list) and refs and all(isinstance(ref, str) and ref in mine for ref in refs)
                        and len(set(refs)) == len(refs), f"{sid}: cite distinct research notes on this sentence")
            first, aside = row["notes_first"], row["notes_drop"]
            require(set(first) | set(aside) <= mine and not set(first) & set(aside), f"{sid}: note order names a note of another sentence")
        for key, source in self._cited_sources.items():
            _https(source["url"], key)
            _nonempty_text(source["title"], key)
            require(source["party"] in PARTIES, f"{key}: unknown party")

    def _validate_revision(self) -> None:
        """The glossary and the pages of background the latest round wrote."""
        if not self._revision:
            return
        require(self._revision["snapshots"] == {key: edition["snapshot"]["sha256"] for key, edition in self._editions.items()},
                "the revision is for different essay snapshots")
        # "Only one author proposes this" means the other's line says it is not mentioned, and the other way round.
        for key, comparison in self._comparisons.items():
            for edition, other in (("amodei", "openai"), ("openai", "amodei")):
                absent = "doesn’t mention" in comparison["short"][other]
                require((comparison["stance"] == f"{edition}_only") == absent,
                        f"{key}: the stance and the one-line positions disagree about who proposes this")
        places = set(self._texts())
        for key, entry in self._revision["glossary"].items():
            require(bool(ID.fullmatch(key)), f"glossary {key}: invalid ID")
            _nonempty_text(entry["label"], f"glossary {key}")
            require(20 <= len(entry["definition"]) <= 260 and "—" not in entry["definition"] + entry.get("more", ""), f"glossary {key}: a definition of one or two sentences")
            require(entry.get("kind", "term") in TERM_KINDS and bool(entry["forms"]) and set(entry.get("careful", [])) <= set(entry["forms"]),
                    f"glossary {key}: invalid kind or forms")
            require(set(entry.get("local", {})) | set(entry.get("ok", [])) <= places, f"glossary {key}: a definition for a text the site does not have")
            if entry.get("source"):
                _https(entry["source"]["url"], f"glossary {key}")
        for index, piece in enumerate(self._primer):
            label = f"primer[{index}]"
            _nonempty_text(piece["title"], label)
            _nonempty_text(piece["text"], label)
            require(piece["for"] in PRIMER_READERS and "—" not in piece["text"], f"{label}: unknown kind of reader, or an em dash")
            known(piece["sentence_ids"], self._sentences, label)
            require((piece["source_id"] in self._cited_sources) if piece["source_id"] else not piece["locator"], f"{label}: unknown source")
            for sid in piece["sentence_ids"]:
                self._primer_by_sentence[sid].append(index)

    def _texts(self) -> dict[str, str]:
        """Every text a term can be defined in, by place: a sentence, its paragraph (`/c`) and each answer (`/a1`, …)."""
        out = {}
        for sid, row in self._sentences.items():
            out[sid] = row["original_text"]
            lead = self._commentary.get(sid)
            if lead:
                out[f"{sid}/c"] = lead["commentary"]
                for index, item in enumerate(lead["questions"]):
                    out[f"{sid}/a{index + 1}"] = item["a"]
        return out

    def _source_view(self, key: str) -> dict:
        source = self._cited_sources[key]
        return {"id": key, **{field: source[field] for field in ("url", "title", "publisher", "date", "party")}}

    def _citation(self, ref: dict) -> dict:
        key = ref["source_id"]
        source = self._source_view(key) if key else None
        if key and (place := _passage_fields(ref, self._cited_sources[key], key)):
            return {"source": {**source, "url": place.pop("url")}, **place}
        return {"source": source, "locator": ref.get("locator", "")}

    def primer(self) -> dict:
        """What to know before reading: short pieces of background, each with the sentences where it matters."""
        rows = []
        for piece in self._primer:
            rows.append({**{field: piece[field] for field in ("title", "text", "for", "locator")},
                         "source": self._source_view(piece["source_id"]) if piece["source_id"] else None,
                         "sentences": [{"id": sid, "edition_id": self._blocks[self._sentences[sid]["anchor"]]["edition"]} for sid in piece["sentence_ids"]]})
        return {"readers": list(PRIMER_READERS), "pieces": rows, "in_ten": self._revision.get("in_ten", {})}

    def _ordered_notes(self, key: str) -> list[dict]:
        """A sentence's notes in reading order: those chosen to come first, the rest, then those put aside."""
        notes = self._notes.get(key, [])
        row = self._commentary.get(key)
        if row is None:
            return notes
        first, aside = row["notes_first"], set(row["notes_drop"])
        by_id = {note["id"]: note for note in notes}
        ahead = [by_id[each] for each in first]
        rest = [note for note in notes if note["id"] not in aside and note["id"] not in first]
        return ahead + rest + [{**note, "aside": True} for note in notes if note["id"] in aside]

    def catalog(self) -> dict:
        """Return the small edition, topic and resource inventory."""
        editions = []
        for key, value in self._editions.items():
            editions.append({
                "id": key, "title": value["title"], "authors": value["authors"],
                "display_date": value["display_date"], "published": value["published"],
                "public_by": value["public_by"], "url": self._sources[value["source_id"]]["url"],
                "snapshot_sha256": value["snapshot"]["sha256"], "in_short": value.get("in_short", []),
                "sections": [{k: s[k] for k in ("id", "title", "title_by", "source_url")}
                             for s in value["sections"]],
            })
        return {"schema": SCHEMA, "as_of": self._data["as_of"], "editions": editions,
                "topics": self._topics, "families": self._families,
                "counts": {"editions": len(editions), "statements": len(self._sentences),
                           "sources": len(self.source_ids), "findings": len(self._findings),
                           "notes": sum(len(notes) for notes in self._notes.values()),
                           "questions": sum(len(row["questions"]) for row in self._commentary.values()),
                           "cited_phrases": sum(len(row.get("cites", [])) for row in self._commentary.values()),
                           "terms": len(self._revision["glossary"]) if self._revision else len(self.glossary()),
                           "background": len(self._primer),
                           "events": len(self._events),
                           "claims": len(self._argument["nodes"]), "comparisons": len(self._comparisons)}}

    def mentions(self, text: str) -> list[dict]:
        """Find the first place a note names each source: whole words, longest names first, no overlaps."""
        taken: list[tuple[int, int]] = []
        found: dict[str, tuple[int, int]] = {}
        for name, key in self._names:
            if key in found:
                continue
            at = text.find(name)
            while at >= 0:
                end = at + len(name)
                whole = (at == 0 or not text[at - 1].isalnum()) and (end == len(text) or not text[end].isalnum())
                if whole and all(end <= lo or at >= hi for lo, hi in taken):
                    taken.append((at, end))
                    found[key] = at, end
                    break
                at = text.find(name, at + 1)
        return [{"start": lo, "end": hi, "source_id": key, "title": self._sources[key]["title"],
                 "url": self._sources[key]["url"]}
                for key, (lo, hi) in sorted(found.items(), key=lambda row: row[1])]

    def _note_mentions(self, key: str) -> dict:
        note = self._sentences[key]["annotation"]
        return {field: self.mentions(note[field]) for field in ("plain_language", "reader_context")}

    def _named(self, key: str) -> list[str]:
        """Sources a sentence's note names that its author does not link in the sentence itself."""
        linked = {ref["target"] for ref in self._sentences[key]["references"] if ref["kind"] == "source"}
        named = dict.fromkeys(row["source_id"] for rows in self._note_mentions(key).values() for row in rows)
        return [source for source in named if source not in linked]

    def _block_view(self, key: str) -> dict:
        block = self._blocks[key]
        return {"id": key, **block}

    def _marks(self, key: str) -> dict:
        """Summarize what a sentence opens, so a page can mark it before its detail is requested."""
        sentence = self._sentences[key]
        checks = self._checks_by_sentence.get(key, [])
        return {"block": sentence["anchor"], "start": sentence["start"], "end": sentence["end"],
                "topic_ids": sentence["topic_ids"],
                "kind": self._research[key]["kind"] if key in self._research else sentence["annotation"]["kind"],
                "finding_statuses": list(dict.fromkeys(self._findings[check]["status"] for check in checks)),
                "findings": len(checks),
                "notes": len(self._notes.get(key, [])) - len(self._commentary.get(key, {}).get("notes_drop", [])),
                "questions": len(self._commentary.get(key, {}).get("questions", [])),
                "events": len(self._events_by_sentence.get(key, {}).get("direct", [])),
                "links": sum(1 for ref in sentence["references"] if ref["kind"] == "source"),
                "named": len(self._named(key)),
                "comparison_ids": self._comparisons_by_sentence.get(key, []),
                "comparison_stance": min((self._comparisons[peer]["stance"] for peer in self._comparisons_by_sentence.get(key, [])),
                                         key=COMPARISON_STANCES.index, default=None),
                "claim_ids": self._claims_by_sentence.get(key, [])}

    def section(self, edition_id: str, section_id: str) -> dict:
        """Read one section in source order with the exact author segments and note IDs."""
        section = self._sections[edition_id, section_id]
        notes = dict.fromkeys(segment["reference"]["target"] for key in section["blocks"]
                              for segment in self._blocks[key]["segments"]
                              if segment.get("reference", {}).get("kind") == "footnote")
        blocks = [*section["blocks"], *notes]
        return {"edition_id": edition_id, "id": section_id, "title": section["title"],
                "title_by": section["title_by"], "source_url": section["source_url"],
                "blocks": [self._block_view(key) for key in section["blocks"]],
                "footnotes": {key: self._block_view(key) for key in notes},
                "sentences": {sid: self._marks(sid) for key in blocks
                              for sid in self._blocks[key]["sentence_ids"]}}

    def source(self, key: str) -> dict:
        """Return a shared source and the passages or findings where it is used."""
        key = self._source_aliases.get(key, key)
        # Editorial citations can name an older source ID for the same document.
        # Resolve that name without publishing duplicate catalogue entries.
        if key not in self._sources and key not in self._supplemental_sources and key in self._cited_sources:
            key = self._catalog_ids.get(_same_page(self._cited_sources[key]["url"]), key)
        if key in self._additional_sources:
            return {"id": key, **self._additional_sources[key], "citations": [], "finding_ids": []}
        source = self._sources[key] if key in self._sources else self._supplemental_sources[key]
        citations = self._citations_by_source.get(key, [])
        findings = self._findings_by_source.get(key, [])
        usage = self._source_usage(_same_page(source["url"]))
        sentences = dict.fromkeys([ref["sentence_id"] for ref in citations]
                                  + [sid for finding in findings for sid in self._findings[finding]["sentence_ids"]]
                                  + usage["sentence_ids"])
        return {"id": key, **source, **usage, "sentence_ids": list(sentences),
                "citations": citations, "finding_ids": findings}

    def _prepare_cases(self, assessments: dict) -> None:
        """A publication can support and qualify the same claim. Keep both uses."""
        nodes = self._argument["nodes"]
        require(assessments.keys() <= nodes.keys(), "assessment of an unknown claim")
        self._case_uses: dict[str, list[dict]] = defaultdict(list)
        self._cases: dict[str, dict] = {}
        for key, node in nodes.items():
            # IDs survive unrelated edits and reordering of the published arguments.
            entry = self._cases[key] = {}
            voices = set()
            for field in ("case_for", "case_against"):
                if field not in node:
                    continue
                items = entry[field] = []
                for voice in node[field]:
                    source_id = voice["source_id"]
                    side = field.removeprefix("case_")
                    ref = f"{side}:{source_id}"
                    label = f"{key}:{ref}"
                    require(ref not in voices, f"{label}: duplicate argument citation")
                    voices.add(ref)
                    source = self._cited_sources.get(source_id)
                    if self._cited_sources:
                        require(source and source["url"] == voice["url"], f"{label}: argument source mismatch")
                    clips = []
                    if "clips" in voice:
                        require(source and isinstance(voice["clips"], list) and voice["clips"],
                                f"{label}: expected cited clips")
                        clips = [_passage_fields({"clip": clip}, source, label) for clip in voice["clips"]]
                        require(" and ".join(clip["locator"] for clip in clips) == voice["locator"],
                                f"{label}: clips disagree with the published locator")
                    passages = {"clips": clips} if clips else {}
                    items.append({**voice, "id": label, **passages})
                    self._case_uses[_same_page(voice["url"])].append({
                        "id": label, "claim": key, "title": node["title"], "side": side,
                        "who": voice["who"], "locator": voice["locator"], "source_id": source_id, **passages})
            if key not in assessments:
                continue
            parts = assessments[key]
            require(isinstance(parts, list), f"{key}: expected a list of assessment passages")
            notes = {note["id"] for note in self._evidence_by_claim.get(key, [])}
            cited = set()
            reading = []
            for part in parts:
                require(isinstance(part, dict) and set(part) in ({"text"}, {"text", "note"}, {"text", "voice"}),
                        f"{key}: invalid assessment passage")
                _nonempty_text(part.get("text"), f"{key}: assessment")
                if "voice" in part:
                    require(part["voice"] in voices, f"{key}: assessment needs a published argument on this claim")
                    cited.add(part["voice"])
                    part = {**part, "voice": f"{key}:{part['voice']}"}
                if "note" in part:
                    require(part["note"] in notes, f"{key}: assessment needs evidence on this claim")
                    cited.add(part["note"])
                reading.append(part)
            require(len(cited) >= 2, f"{key}: assessment needs at least two distinct references")
            entry["assessment"] = reading

    def _prepare_source_uses(self) -> None:
        """Index where each canonical source appears, keeping page and time links on individual references."""
        videos = {}
        for key, source in {**self._sources, **self._cited_sources}.items():
            if key in self._editorial_sources:
                require(bool(ID.fullmatch(key)), f"{key}: invalid editorial source ID")
                for field in ("publisher", "kind"):
                    _nonempty_text(source[field], f"{key}.{field}")
                require(isinstance(source["date"], str) and bool(NOTE_DATE.fullmatch(source["date"])),
                        f"{key}: invalid editorial source date")
            if "pdf_pages" in source:
                parsed = urlsplit(source["url"])
                require(type(source["pdf_pages"]) is int and source["pdf_pages"] > 0
                        and parsed.path.lower().endswith(".pdf") and "#" not in source["url"],
                        f"{key}: pdf_pages needs a positive page count and a canonical PDF URL")
            if source.get("kind") == "video":
                url = source["url"]
                require(bool(YOUTUBE_VIDEO.fullmatch(url)), f"{key}: expected a canonical YouTube watch URL for a video")
                require(url not in videos, f"{key}: video is already registered as {videos.get(url)}")
                videos[url] = key
        self._source_uses: dict[str, list[dict]] = {}
        self._events_by_source: dict[str, dict[str, None]] = defaultdict(dict)
        used = set()
        event_sources = {}
        raw_events: dict[str, dict] = {}
        self._event_pages: dict[str, list[str]] = defaultdict(list)
        self._catalog_ids: dict[str, str] = {}

        def add(ref: dict, sid: str, use: str, number: int | None = None) -> None:
            key = ref.get("source_id")
            used.add(key)
            url = self._cited_sources[key]["url"] if "clip" in ref or "pdf_page" in ref else ref["url"]
            self._source_uses.setdefault(_same_page(url), []).append({
                **ref, "sentence_id": sid, "use": use, **({"number": number} if number else {})})

        for sid in self.sentence_ids:
            for note in self._notes.get(sid, []):
                add(note, sid, "note")
            for index, item in enumerate(self._commentary.get(sid, {}).get("questions", [])):
                if item["source_id"]:
                    for ordinal, ref in enumerate([item, *item.get("also", [])], 1):
                        # Older links to the first citation must keep working.
                        occurrence = f"{sid}?{index + 1}" + (f".{ordinal}" if ordinal > 1 else "")
                        add(self._citation_use(ref, occurrence, item["q"]), sid, "question", index + 1)
            for index, cite in enumerate(self._commentary.get(sid, {}).get("cites", [])):
                add(self._citation_use(cite, f"{sid}~{index + 1}", cite["quote"]), sid, "phrase", index + 1)
        for event in self._events:
            for ref in event["sources"]:
                if key := ref.get("source_id"):
                    require(key in self._cited_sources, f"{event['id']}: unknown source {key!r}")
                    used.add(key)
                    page = _same_page(self._cited_sources[key]["url"])
                    event_sources[key] = self._cited_sources[key]
                else:
                    page = _same_page(ref["url"])
                    raw_events.setdefault(page, ref)
                self._event_pages[event["id"]].append(page)
                self._events_by_source[page][event["id"]] = None
        used.update(row["source_id"] for uses in self._case_uses.values() for row in uses)
        require(self._editorial_sources.keys() <= used,
                f"editorial.sources: unused source IDs {', '.join(sorted(self._editorial_sources.keys() - used))}")
        primary_pages = {_same_page(source["url"]) for source in self._sources.values()}
        self._supplemental_sources = {}
        for key in dict.fromkeys([*self._editorial_sources, *videos.values(), *event_sources]):
            if key not in self._sources:
                source = self._cited_sources[key]
                page = _same_page(source["url"])
                if page not in primary_pages:
                    self._supplemental_sources[key] = source
                    primary_pages.add(page)

        # Old timeline entries sometimes give only an address. Join by document,
        # keeping the page or timestamp on the individual occurrence.
        for page, ref in raw_events.items():
            if page not in primary_pages and page not in self._source_uses:
                key = self._address_id(page)
                require(key not in self._sources and key not in self._supplemental_sources, f"duplicate source {key}")
                self._supplemental_sources[key] = {
                    "url": ref["url"].split("#")[0], "title": ref["title"] or _site(ref["url"]),
                    "kind": "timeline_source"}
        # Only add documents unique to the map. A source already cited beside
        # a sentence keeps its address-based bookmark and catalogue position.
        for page, uses in self._case_uses.items():
            key = uses[0]["source_id"]
            if page in primary_pages or page in self._source_uses or key not in self._cited_sources:
                continue
            source = self._cited_sources[key]
            require(key not in self._sources and key not in self._supplemental_sources, f"duplicate source {key}")
            self._supplemental_sources[key] = {k: source[k] for k in ("url", "title", "publisher", "date", "kind", "party")}
        for key, source in {**self._sources, **self._supplemental_sources}.items():
            page = _same_page(source["url"])
            require(page not in self._catalog_ids, f"{key}: duplicate catalogue address")
            self._catalog_ids[page] = key

        self._additional_sources = {}
        for page, refs in self._source_uses.items():
            if page in self._catalog_ids:
                continue
            key = self._address_id(page)
            require(key not in self._sources and key not in self._supplemental_sources
                    and key not in self._additional_sources, f"duplicate source {key}")
            self._catalog_ids[page] = key
            source = self._cited_sources.get(refs[0].get("source_id", ""), {})
            title = next((ref["source_title"] for ref in refs if ref.get("source_title")), "")
            self._additional_sources[key] = {
                "url": refs[0]["url"], "title": title, **self._source_usage(page),
                **{field: source.get(field, "") for field in ("publisher", "date", "kind", "party")}}

        # A document can acquire a name when it moves from a footnote into
        # the registry. Readers may still have its address-based ID saved.
        self._source_aliases: dict[str, str] = {}
        for page, key in self._catalog_ids.items():
            alias = self._address_id(page)
            if alias == key:
                continue
            require(alias not in self._sources and alias not in self._supplemental_sources
                    and alias not in self._additional_sources and alias not in self._source_aliases,
                    f"duplicate source alias {alias}")
            self._source_aliases[alias] = key

    @staticmethod
    def _address_id(page: str) -> str:
        # These documents have no permanent name in the essays. A title,
        # a source-list position or the ID of the first note can change.
        return "ref-" + hashlib.sha256(page.encode()).hexdigest()[:16]

    def _citation_use(self, ref: dict, reference_id: str, heading: str) -> dict:
        citation = self._citation(ref)
        source = citation["source"]
        return {"id": reference_id, "heading": heading, "url": source["url"], "source_title": source["title"],
                "source_id": source["id"], **{field: citation[field] for field in ("clip", "pdf_page", "locator") if field in citation}}

    def _source_note(self, ref: dict) -> dict:
        # Each use has a location, even when several share a URL. A section
        # heading is just as important to a reader as a PDF page or a clip.
        fields = ("id", "heading", "sentence_id", "use", "number", "url", "locator", "clip", "pdf_page")
        item = {field: ref[field] for field in fields if field in ref}
        if claims := self._claims_by_note.get(ref["id"]):
            item["claims"] = claims
        return item

    def _source_locations(self, page: str, notes: list[dict], event_ids: list[str]) -> list[dict]:
        """Group the references that a reader can visit at each cited page or clip start.

        An interview answer may be quoted in overlapping extracts. A timestamp
        is in [start, end), so adjacent extracts do not borrow one another's
        evidence. Keep the original event source slots even on multi-source dates.
        """
        refs = [(row, row["id"]) for row in notes]
        dated = [(self._events_by_id[eid]["sources"][index], {"event_id": eid, "source_index": index})
                 for eid in event_ids for index, url in enumerate(self._event_pages[eid]) if url == page]
        cases = [(clip, use["id"]) for use in self._case_uses.get(page, []) for clip in use.get("clips", [])]
        anchors = {}
        for row, _ in [*refs, *dated, *cases]:
            if "pdf_page" in row:
                anchors[("page", row["pdf_page"])] = row["url"]
            elif "clip" in row:
                anchors[("second", row["clip"]["start"])] = row["url"]

        locations = []
        for (kind, value), url in sorted(anchors.items()):
            def covers(row: dict) -> bool:
                if kind == "page":
                    return row.get("pdf_page") == value
                clip = row.get("clip")
                return bool(clip and clip["start"] <= value < clip["end"])

            arguments = list(dict.fromkeys(key for row, key in cases if covers(row)))
            locations.append({kind: value, "url": url,
                              **({"case_ids": arguments} if arguments else {}),
                              "note_ids": [key for row, key in refs if covers(row)],
                              "events": [ref for row, ref in dated if covers(row)]})
        return locations

    def _source_usage(self, page: str) -> dict:
        notes = self._source_uses.get(page, [])
        event_ids = list(self._events_by_source.get(page, ()))
        sentence_ids = [note["sentence_id"] for note in notes]
        for event_id in event_ids:
            event = self._events_by_id[event_id]
            sentence_ids.extend(event["sentences"])
        locations = self._source_locations(page, notes, event_ids)
        cases = self._case_uses.get(page)
        return {**({"event_ids": event_ids} if event_ids else {}),
                **({"map_uses": cases} if cases else {}),
                **({"locations": locations} if locations else {}),
                "sentence_ids": list(dict.fromkeys(sentence_ids)), "notes": [self._source_note(note) for note in notes]}

    def source_catalog(self) -> dict:
        """List every source once, separating the authors' own links from sources added in review."""
        essays = {edition["source_id"]: key for key, edition in self._editions.items()}
        rows = []
        for key in (*self._sources, *self._supplemental_sources):
            source = self.source(key)
            alias = self._address_id(_same_page(source["url"]))
            if alias != key:
                source["reference_id"] = alias
            linked_by = list(dict.fromkeys(
                self._blocks[self._sentences[row["sentence_id"]]["anchor"]]["edition"] for row in source["citations"]))
            rows.append({**{k: v for k, v in source.items() if k not in ("cited_in_essay", "aliases")},
                         "essay_of": essays.get(key), "linked_by": linked_by,
                         "mentioned_in": self._mentions_by_source.get(key, [])})
        # Neighbouring URLs share long prefixes within the gzip window of each essay’s
        # bibliography. The page orders entries by first use, independent of wire order.
        rows.sort(key=lambda row: row["url"])
        others = [{"id": key, **source} for key, source in self._additional_sources.items()]
        others.sort(key=lambda row: (_site(row["url"]), row["title"].casefold(), row["url"]))
        return {"sources": rows, "cited_in_notes": others}

    def source_bytes(self, edition_id: str) -> bytes:
        """Return the captured original bytes for an edition."""
        return self._snapshots[edition_id]

    def _finding(self, key: str) -> dict:
        finding = self._findings[key]
        return {"id": key, **{k: v for k, v in finding.items() if k != "packet"},
                "mentions": self.mentions(finding["text"]), "sources": [
            {"id": ref["source_id"], "locator": ref["locator"],
             **{field: self._sources[ref["source_id"]][field] for field in ("title", "url", "kind")}}
            for ref in finding["sources"]
        ]}

    def _literal_ref(self, ref: dict) -> dict:
        if ref["kind"] == "source":
            return {**ref, "source": {"id": ref["target"], **self._sources[ref["target"]]}}
        footnote = self._block_view(ref["target"])
        source_ids = [s["reference"]["target"] for s in footnote["segments"]
                      if s.get("reference", {}).get("kind") == "source"]
        note_links = [{"id": key, **self._sources[key]} for key in dict.fromkeys(source_ids)]
        return {**ref, "footnote": footnote, "sources": note_links}

    def _graph_roots(self, statement_id: str) -> tuple[list[str], str]:
        sentence = self._sentences[statement_id]
        anchor = sentence["anchor"]
        edition = self._blocks[anchor]["edition"]
        roots = self._claims_by_sentence.get(statement_id, [])
        root_basis = "literal_sentence"
        if not roots:
            roots = self._claims_by_block.get(anchor, [])
            root_basis = "same_passage"
        if not roots:
            roots = list(dict.fromkeys(
                claim for topic in sentence["topic_ids"]
                for claim in self._claims_by_topic.get((edition, topic), [])[:2]
            ))
            root_basis = "edition_topic"
        return roots, root_basis if roots else "no_claim_context"

    def neighborhood(self, statement_id: str, *, hops: int = 1, limit: int = 12) -> dict:
        """Traverse both directions of the argument, keeping bounded original edge types."""
        if statement_id not in self._sentences:
            raise KeyError(statement_id)
        if not 0 <= hops <= 3 or not 1 <= limit <= 40:
            raise ValueError("graph bounds are 0–3 hops and 1–40 nodes")
        roots, root_basis = self._graph_roots(statement_id)
        distances = dict.fromkeys(roots[:limit], 0)
        queue = list(distances)
        truncated = len(roots) > limit
        for node in queue:
            if distances[node] == hops:
                continue
            for edge in self._edges_by_claim[node]:
                other = edge["to"] if edge["from"] == node else edge["from"]
                if other in distances:
                    continue
                if len(distances) == limit:
                    truncated = True
                    continue
                distances[other] = distances[node] + 1
                queue.append(other)
        return {"roots": roots[:limit], "root_basis": root_basis,
                "nodes": [self._local_node(key, distance) for key, distance in distances.items()],
                "edges": [edge for edge in self._argument["edges"]
                          if edge["from"] in distances and edge["to"] in distances],
                "hops": hops, "limit": limit, "truncated": truncated}

    def _local_node(self, key: str, distance: int) -> dict:
        # Published cases and the selected evidence live only in the shared graph.
        node = self._argument["nodes"][key]
        return {"id": key, "distance": distance,
                **{field: value for field, value in node.items() if not field.startswith("case_")},
                "cases": sum(len(node.get(side, [])) for side in ("case_for", "case_against"))}

    def _statement_graph(self, key: str) -> dict:
        """Include every anchor but expand only the one the sentence pane displays."""
        roots, basis = self._graph_roots(key)
        edges = self._edges_by_claim[roots[0]] if roots else []
        distances = dict.fromkeys(roots, 0)
        for edge in edges:
            distances.setdefault(edge["from"], 1)
            distances.setdefault(edge["to"], 1)
        return {"roots": roots, "root_basis": basis, "edges": edges,
                "nodes": [self._local_node(node, distance) for node, distance in distances.items()],
                "hops": 1, "limit": len(distances), "truncated": False}

    def statement(self, key: str) -> dict:
        """Resolve one sentence into original wording, explanation, checks and its local graph."""
        sentence = self._sentences[key]
        anchor = sentence["anchor"]
        block = self._blocks[anchor]
        edition_id = block["edition"]
        ids = self._edition_sentences[edition_id]
        pos = self._reading_position[key]
        peers = self._comparisons_by_sentence.get(key, [])
        annotation = {k: sentence["annotation"][k] for k in ("plain_language", "reader_context", "kind")}
        annotation["mentions"] = self._note_mentions(key)
        return {"id": key, "edition_id": edition_id, "section_id": block["section"], **sentence,
                "annotation": annotation,
                "source_check": {"kind": "literal_snapshot_match",
                                 "source_id": self._editions[edition_id]["source_id"],
                                 "snapshot_sha256": self._editions[edition_id]["snapshot"]["sha256"],
                                 "source_url": block.get("source_url")
                                 or self._sources[self._editions[edition_id]["source_id"]]["url"]},
                "references": [self._literal_ref(ref) for ref in sentence["references"]],
                "checks": [self._finding(check) for check in self._checks_by_sentence.get(key, [])],
                "notes": self._ordered_notes(key),
                "reading": self._reading(key),
                "reference": self._reference_by_sentence.get(key, {field: [] for field in REFERENCE}),
                "events": self._events_by_sentence.get(key, {"direct": [], "context": []}),
                "terms": [{"id": term, **self._glossary[term]} for term in sentence["term_ids"]],
                "argument": self._statement_graph(key),
                "comparisons": [self._comparison(peer) for peer in peers],
                "previous": ids[pos - 1] if pos else None,
                "next": ids[pos + 1] if pos + 1 < len(ids) else None}

    def _reading(self, key: str) -> dict | None:
        """What kind of statement the sentence is, an explanation of it, and what is left open."""
        row = self._research.get(key)
        if row is None:
            return None
        lead = self._commentary.get(key)
        if lead is None:
            return {field: row[field] for field in ("kind", "explains", "open", "searched", "other_essay")}
        questions = [{**{field: item[field] for field in ("q", "a", "for")}, **self._citation(item),
                      **({"also": [self._citation(ref) for ref in item["also"]]} if item.get("also") else {})}
                     for item in lead["questions"]]
        links = [{**link, "edition_id": self._blocks[self._sentences[link["sentence_id"]]["anchor"]]["edition"]} for link in lead["connects"]]
        # The page counts a string in UTF-16 units, so the spans are given that way.
        cites = [{"start": _prefix_offsets(lead["commentary"], cite["start"])[1], "end": _prefix_offsets(lead["commentary"], cite["end"])[1],
                  **self._citation(cite)} for cite in lead.get("cites", [])]
        background = [{"index": index, "title": self._primer[index]["title"], "text": self._primer[index]["text"], "for": self._primer[index]["for"]}
                      for index in self._primer_by_sentence.get(key, [])]
        return {**{field: row[field] for field in ("kind", "open", "searched", "other_essay")},
                "commentary": lead["commentary"], "cites": cites, "questions": questions, "connects": links, "caveat": lead["caveat"],
                "background": background, "plain": self._sentences[key]["annotation"]["plain_language"],
                **({"leads": self._leads[key]} if key in self._leads else {}),
                **({"check": lead["check"]} if "check" in lead else {}),
                **({"bullets": lead["bullets"]} if "bullets" in lead else {})}

    def _comparison(self, key: str, *, details: bool = False) -> dict:
        row = self._comparisons[key]
        outside = []
        for item in row.get("elsewhere", []):
            event = self._events_by_id[item["event_id"]]
            index = item.get("source_index", 0)
            source = event["sources"][index]
            link = {**item, "start": event["start"], "title": event["title"], "url": source["url"]}
            if details:
                link.update(end=event["end"], source_date=self._event_source_date(event["id"], index),
                            source_title=source["title"], locator=source["locator"], planned=event["planned"],
                            public=event["public"], source_id=self._catalog_ids[self._event_pages[event["id"]][index]])
            outside.append(link)
        result = {"id": key, **row, "elsewhere": outside}
        if "said_elsewhere" in row:
            result["said_elsewhere"] = {
                edition: {**said, "date": self._event_source_date(said["event_id"], said.get("source_index", 0)),
                          "url": self._events_by_id[said["event_id"]]["sources"][said.get("source_index", 0)]["url"]}
                for edition, said in row["said_elsewhere"].items()}
        if details:
            result["pairs"] = self._pairs_by_point.get(key, [])
        return result

    def comparison(self) -> dict:
        """Read curated editorial cross-edition links with reciprocal sentence anchors."""
        return {"editions": list(self._editions), "rows": [self._comparison(key, details=True) for key in self._comparisons]}

    def full_graph(self) -> dict:
        """Return the shared argument graph with distinct comparison relations."""
        nodes = {}
        for key, node in self._argument["nodes"].items():
            result = {**node, **self._cases[key], "evidence": self._evidence_by_claim.get(key, []),
                      **({"wording": self._wording[key]} if key in self._wording else {})}
            for side in ("case_for", "case_against"):
                if side in result:
                    result[side] = [{**v, "catalog_id": self._catalog_ids.get(_same_page(v["url"]))}
                                    for v in result[side]]
            nodes[key] = result
        return {**self._argument, "nodes": nodes, "comparisons": self.comparison()["rows"]}

    def synthesis(self) -> dict:
        """Return the reader-facing essay summaries, comparisons and evidence."""
        overview = {key: value for key, value in self._synthesis.items() if key != "related_material"}
        return {**overview, "findings": {key: self._finding(key) for key in self._findings}}

    def research(self) -> dict:
        """Return the review summaries and provenance for internal editorial use."""
        return {**self.synthesis(), "related_material": self._synthesis["related_material"], "packet_reviews": [
            {"id": key, **value} for key, value in self._packets.items()
        ]}

    def packet(self, key: str) -> dict:
        """Read one return disposition and its scoped findings."""
        review = self._packets[key]
        receipt = next(item for item in self._intake["packets"] if item["packet"] == key)
        return {"id": key, **review, "findings": [self._finding(f) for f in review["finding_ids"]],
                "intake": receipt}

    def glossary(self) -> dict:
        """Every term the site defines, by id, with the forms it takes in running text.

        The curated definitions come first. A term the research defined for one sentence is added
        when no curated entry has its name, and so is an organisation or person the research
        identified, unless the essays name it so often that marking it would mark half the page.

        Once a research round has written the glossary (`revision.json`), that is the glossary:
        each entry has a short definition, a longer one, its source, the definitions that hold in
        one place only (`local`), the forms that are ordinary words elsewhere (`careful`) with the
        places where they do mean the term (`ok`), and every sentence where the term is marked.
        """
        if self._revision:
            return self._researched_glossary()
        out = {key: {"label": row["label"], "definition": row["definition"], "forms": [row["label"]]} for key, row in self._glossary.items()}
        taken = {row["label"].casefold() for row in out.values()}
        texts = [self._sentences[sid]["original_text"].casefold() for sid in self._sentences]

        def add(prefix: str, label: str, definition: str, row: dict) -> None:
            if label.casefold() in taken or len(label) < 3:
                return
            taken.add(label.casefold())
            key = prefix + re.sub(r"[^a-z0-9]+", "-", label.casefold()).strip("-")
            out[key] = {"label": label, "definition": definition, "forms": [label],
                        **({"url": row["url"], "source_title": row.get("source_title", "")} if row.get("url") else {})}

        for row in self._reference.get("terms", []):
            add("t-", row["term"], row["definition"], row)
        # The essays' own authors and companies need no definition beside their own essays.
        authors = {name.casefold() for edition in self._editions.values() for name in edition["authors"]} | {"anthropic"}
        for row in self._reference.get("who", []):
            parts = [part.strip().casefold() for part in re.split(r";|,| and ", row["name"]) if part.strip()]
            if all(part in authors for part in parts) or sum(row["name"].casefold() in text for text in texts) > 6:
                continue
            add("n-", row["name"], row["what"], row)
        return out

    def _researched_glossary(self) -> dict:
        doc = self._revision["glossary"]
        marks = term_marker(doc)
        places: dict[str, dict[str, None]] = defaultdict(dict)
        for where, text in self._texts().items():
            for _start, _end, key in marks(text, where):
                places[key][where.split("/")[0]] = None
        # A research note is text no glossary researcher read, so only the safe forms are marked in it.
        for sid, notes in self._notes.items():
            for note in notes:
                for _start, _end, key in marks(f"{note['text']} {note.get('tells', '')}"):
                    places[key][sid] = None
        order = {sid: index for index, sid in enumerate(self._sentences)}
        return {key: {**entry, "places": sorted(places.get(key, {}), key=order.__getitem__)} for key, entry in doc.items()}

    def _prepare_search(self) -> None:
        self._reading_position = {sid: i for ids in self._edition_sentences.values() for i, sid in enumerate(ids)}
        for key in self.sentence_ids:
            for source in self._named(key):
                self._mentions_by_source[source].append(key)
        # The reverse index already knows every occurrence, including additional
        # references on one answer. Search the cited work without copying its
        # metadata into every sentence record.
        source_terms = defaultdict(set)
        for uses in self._source_uses.values():
            for use in uses:
                ref = self._cited_sources.get(use["source_id"], {})
                source_terms[use["sentence_id"]].update(_words(" ".join([
                    use.get("source_title") or ref.get("title", ""), ref.get("publisher") or use.get("publisher", ""),
                    use.get("locator", "")])))
        self._search_rows = []
        self._search_tokens = []
        for key in self.sentence_ids:
            row = self._sentences[key]
            note = row["annotation"]
            edition_id = self._blocks[row["anchor"]]["edition"]
            terms = [self._glossary[term]["label"] for term in row["term_ids"]]
            lead = self._commentary.get(key, {})
            asked = [{"q": item["q"], "a": item["a"], "for": item["for"]} for item in lead.get("questions", [])]
            # Keep the long text in the on-demand search object. The catalogue
            # owns the locator and map links, joined by the unique occurrence ID.
            evidence = [{"id": item["id"], "text": item["text"], "tells": item.get("tells", "")}
                        for item in self._ordered_notes(key)]
            record = {"id": key, "edition_id": edition_id, "text": row["original_text"], "notes": evidence,
                      "plain_language": note["plain_language"], "commentary": lead.get("commentary", ""), "questions": asked,
                      "topic_ids": row["topic_ids"], "terms": terms}
            if "check" in lead:
                record["check"] = lead["check"]
            self._search_rows.append(record)
            explains = self._research.get(key, {}).get("explains", "")
            answers = [item["a"] for item in lead.get("questions", [])]
            evidence_text = " ".join(item.get(field, "") for item in self._notes.get(key, [])
                                     for field in ("heading", "text", "tells", "locator"))
            text = " ".join([record["text"], record["plain_language"], note["reader_context"], explains,
                             record["commentary"], *(item["q"] for item in asked), *answers, *terms, evidence_text,
                             *(lead["check"][field] for field in ("q", "a") if "check" in lead)])
            self._search_tokens.append(set(_words(text)) | source_terms[key])

    def search_index(self) -> list[dict]:
        """Return the on-demand search payload using stable statement IDs."""
        return self._search_rows

    def search(self, query: str, *, edition_id: str | None = None, limit: int = 12) -> list[dict]:
        """Rank exact article phrases before matches in explanatory notes."""
        if not 1 <= limit <= 40:
            raise ValueError("search limit must be 1–40")
        if edition_id is not None and edition_id not in self._editions:
            raise KeyError(edition_id)
        tokens = set(_words(query))
        if not tokens:
            return []
        normalized = " ".join(_words(query))
        ranked = []
        for i, (row, vocabulary) in enumerate(zip(self._search_rows, self._search_tokens, strict=True)):
            if edition_id is not None and row["edition_id"] != edition_id or not tokens <= vocabulary:
                continue
            author = " ".join(_words(row["text"]))
            note = " ".join(_words(" ".join([row["plain_language"], row["commentary"], *(item[field] for item in row["questions"] for field in ("q", "a")),
                                            *(item[field] for item in row["notes"] for field in ("text", "tells")),
                                            *(row["check"][field] for field in ("q", "a") if "check" in row)])))
            score = 2 if normalized in author else int(normalized in note)
            ranked.append((-score, i, row))
        return [row for _, _, row in sorted(ranked)[:limit]]
