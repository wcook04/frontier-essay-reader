"""Lay the latest research round over the record the earlier rounds wrote.

`revision.json` holds what that round changed, in one file: the paragraph and questions beside each
sentence with the source for each cited phrase, what each research note tells the reader, notes
corrected, withdrawn and added, new dated events, the argument map's claims and links, the
comparison, the glossary and the pages of background. The earlier files (`notes.json`,
`events.json`, `research.json`, `commentary.json`, the map and comparison in `corpus.json`) stay as
their own importers wrote them, so each importer can be run again and write the same bytes.

`apply` returns the record a reader sees: the earlier files with the revision laid over them. It
changes none of its arguments.
"""

from __future__ import annotations

import copy

SCHEMA = "frontier-reader.revision.v1"
EDITORIAL_SCHEMA = "frontier-reader.editorial.v1"
NOTE_FIELDS = ("heading", "text", "locator", "bears", "tells", "source_id", "url", "source_title", "publisher", "party", "date")
EDITORIAL_FIELDS = {
    "timeline_lead", "key_events",
    "schema", "snapshots", "as_of", "sources", "sentences", "notes", "notes_revised", "events", "events_revised", "argument",
    "comparisons", "comparisons_added", "comparisons_merged", "comparison_order", "threads", "primer_text", "followups", "in_short", "sentence_readings", "event_readings", "moved",
}
READING_FIELDS = {"commentary", "cites", "questions", "questions_add", "connects", "caveat", "other_essay", "notes_first", "check", "bullets"}
CITE_FIELDS = {"start", "end", "quote", "source_id", "locator", "clip", "pdf_page"}
QUESTION_FIELDS = {"q", "a", "for", "also", "source_id", "locator", "clip", "pdf_page"}
READING_LISTS = {"cites": CITE_FIELDS, "questions": QUESTION_FIELDS, "questions_add": QUESTION_FIELDS,
                 "connects": {"sentence_id", "how"}, "bullets": {"point", "text", "cites"}}
SOURCE_FIELDS = {"url", "title", "publisher", "date", "kind", "party"}

# The points the essays are compared on, most important first inside each group: where they differ,
# what only Amodei proposes, where they agree. The first in each group is the one the others turn on.
# Whether a common rule binds a company that refuses it leads, because the limits, the thresholds and
# the waiting period all depend on who can enforce them.
COMPARISON_ORDER = (
    "law-or-shared-standards", "who-decides-the-limits", "safe-or-capped", "when-to-stop", "monitoring-control",
    "company-pauses", "applying-safety-rules", "what-companies-publish", "perplexity-as-input",
    "competition-with-leaders", "competition-and-safety",
    "waiting-versus-capability", "outside-checkers", "national-and-shared",
    "conditioning-progress", "cautious-companies", "benefit-and-control", "compete-and-coordinate",
)
EVENT_FIELDS = {"start", "end", "public", "planned", "kind", "actor", "title", "text", "limit", "sources", "sentences", "context", "essay"}
NODE_FIELDS = {"title", "text", "sentence_ids", "topic_ids", "case_for", "case_against", "case_searched", "kind"}
COMPARISON_FIELDS = {"title", "stance", "answer", "short", "crux", "sides", "topic_id", "key", "elsewhere", "said_elsewhere"}


def _day_key(day: str) -> str:
    return day + "-00-00"[len(day) - 4:]


def apply(payload: dict, notes: dict, events: dict, research: dict, commentary: dict, revision: dict) -> tuple[dict, dict, dict, dict, dict]:
    """The corpus, notes, events, research and commentary with one revision applied."""
    if revision.get("schema") != SCHEMA:
        raise ValueError("unknown revision schema")
    payload, notes, events, research, commentary = (copy.deepcopy(each) for each in (payload, notes, events, research, commentary))

    commentary["sources"] = {**commentary.get("sources", {}), **revision["sources"]}
    for sid, row in revision["sentences"].items():
        lead = commentary["sentences"][sid]
        for field in ("commentary", "cites", "questions", "connects", "caveat"):
            lead[field] = row[field]
        if "other_essay" in row:
            research["sentences"][sid]["other_essay"] = row["other_essay"]
        for field in ("open", "searched"):
            if field in row:
                research["sentences"][sid][field] = row[field]
        if "notes_first" in row:
            lead["notes_first"] = row["notes_first"]

    change = revision["notes"]
    withdrawn = set(change["dropped"])
    kept: dict[str, list[dict]] = {}
    for sid in dict.fromkeys([*notes["sentences"], *change["added"]]):
        rows = []
        for note in notes["sentences"].get(sid, []):
            if note["id"] in withdrawn:
                continue
            rows.append({**note, **{field: value for field, value in change["revised"].get(note["id"], {}).items() if field in NOTE_FIELDS}})
        rows += change["added"].get(sid, [])
        if rows:
            kept[sid] = rows
    notes["sentences"] = kept
    for lead in commentary["sentences"].values():
        for field in ("notes_first", "notes_drop"):
            lead[field] = [each for each in lead[field] if each not in withdrawn]

    # Python's sort is stable, so events of one day stay in the order they were recorded.
    corrected = revision.get("events_revised", {})
    events["events"] = sorted([*({**event, **corrected.get(event["id"], {})} for event in events["events"]), *revision["events"]],
                              key=lambda event: _day_key(event["start"]))

    argument = payload["argument"]
    for key, node in revision["argument"]["nodes"].items():
        argument["nodes"][key].update(node)
    argument["edges"] = revision["argument"]["edges"]
    for key, row in revision["comparisons"].items():
        payload["comparisons"][key] = {**payload["comparisons"].get(key, {}), **row}
    if set(COMPARISON_ORDER) != set(payload["comparisons"]) or len(COMPARISON_ORDER) != len(payload["comparisons"]):
        raise ValueError("COMPARISON_ORDER must name every comparison once: "
                         f"{sorted(set(COMPARISON_ORDER) ^ set(payload['comparisons']))}")
    payload["comparisons"] = {key: payload["comparisons"][key] for key in COMPARISON_ORDER}
    # A point added to the comparison joins the theme it belongs to.
    for thread in payload["synthesis"]["threads"]:
        thread["comparison_ids"] = [*thread["comparison_ids"], *revision.get("threads", {}).get(thread["id"], [])]
    # Texts of the earlier record reworded since, by their place in corpus.json ("synthesis.threads.2.text").
    for path, text in revision.get("patches", {}).items():
        *parents, last = [int(part) if part.isdigit() else part for part in path.split(".")]
        holder = payload
        for part in parents:
            holder = holder[part]
        holder[last] = text
    return payload, notes, events, research, commentary


def _fields(row: object, fields: set[str], path: str) -> None:
    if not isinstance(row, dict):
        raise ValueError(f"{path}: expected an object")
    if unknown := row.keys() - fields:
        raise ValueError(f"{path}: unknown fields {', '.join(sorted(unknown))}")


def _updates(rows: dict, changes: dict, fields: set[str], path: str) -> None:
    for key, row in changes.items():
        if key not in rows:
            raise ValueError(f"{path}: unknown ID {key}")
        _fields(row, fields, f"{path}.{key}")
        rows[key].update(row)


def _follow(rows: object, moved: dict[str, dict]) -> None:
    """Give a page that moved its working address wherever the record cites it, keeping any place inside the page."""
    if isinstance(rows, dict):
        page, mark, place = rows["url"].partition("#") if isinstance(rows.get("url"), str) else ("", "", "")
        if page in moved:
            rows["url"] = moved[page]["url"] + mark + place
            if "locator" in moved[page] and "locator" in rows:
                rows["locator"] = moved[page]["locator"]
        for row in rows.values():
            _follow(row, moved)
    elif isinstance(rows, list):
        for row in rows:
            _follow(row, moved)


def _comparisons(payload: dict, editorial: dict) -> None:
    """The questions as they now stand: reworded, added, merged into a neighbour and put in order.

    A question merged into another keeps its links between claims and its place under a theme, both
    of which now name the question that took it in. The page sends an old address there too
    (web/src/compare/merged.ts).
    """
    rows, merged = payload["comparisons"], editorial.get("comparisons_merged", {})
    for old, into in merged.items():
        if old not in rows:
            raise ValueError(f"editorial.comparisons_merged: unknown ID {old}")
        if into in merged:
            raise ValueError(f"editorial.comparisons_merged.{old}: {into} is itself merged")
        del rows[old]
    for key, row in editorial.get("comparisons_added", {}).items():
        _fields(row, COMPARISON_FIELDS, f"editorial.comparisons_added.{key}")
        if key in rows or key in merged:
            raise ValueError(f"editorial.comparisons_added.{key}: comparison already exists")
        if missing := COMPARISON_FIELDS - {"key", "elsewhere", "said_elsewhere"} - row.keys():
            raise ValueError(f"editorial.comparisons_added.{key}: missing fields {', '.join(sorted(missing))}")
        rows[key] = row
    _updates(rows, editorial.get("comparisons", {}), COMPARISON_FIELDS, "editorial.comparisons")
    if unknown := set(merged.values()) - rows.keys():
        raise ValueError(f"editorial.comparisons_merged: unknown ID {', '.join(sorted(unknown))}")
    for edge in payload["argument"]["edges"]:
        if edge.get("comparison_id") in merged:
            edge["comparison_id"] = merged[edge["comparison_id"]]
    added = editorial.get("threads", {})
    for thread in payload["synthesis"]["threads"]:
        ids = [merged.get(key, key) for key in thread["comparison_ids"]] + added.get(thread["id"], [])
        thread["comparison_ids"] = list(dict.fromkeys(ids))
    order = editorial.get("comparison_order", list(rows))
    if sorted(order) != sorted(rows):
        raise ValueError(f"editorial.comparison_order must name every comparison once: {sorted(set(order) ^ set(rows))}")
    payload["comparisons"] = {key: rows[key] for key in order}
    # The paragraph on each position said again what the short answer and the author's sentence say.
    for row in rows.values():
        row.pop("positions", None)


def apply_editorial(payload: dict, notes: dict, events: dict, research: dict, commentary: dict,
                    editorial: dict) -> tuple[dict, dict, dict, dict, dict]:
    """Lay the optional, snapshot-pinned editorial changes over the generated revision."""
    _fields(editorial, EDITORIAL_FIELDS, "editorial")
    if editorial.get("schema") != EDITORIAL_SCHEMA:
        raise ValueError("unknown editorial schema")
    if editorial.get("snapshots") != {key: row["snapshot"]["sha256"] for key, row in payload["editions"].items()}:
        raise ValueError("editorial is for different essay snapshots")
    # Resolving locators later replaces entries inside the event and note lists.
    # Keep the pinned input replayable, even after a reader has loaded the record.
    payload, notes, events, research, commentary, editorial = copy.deepcopy(
        (payload, notes, events, research, commentary, editorial))

    if "as_of" in editorial:
        payload["as_of"] = editorial["as_of"]

    # The few points of each essay, in this site's words, that stand under its title.
    for key, rows in editorial.get("in_short", {}).items():
        if key not in payload["editions"] or not isinstance(rows, list):
            raise ValueError(f"editorial.in_short.{key}: expected an array for a known essay")
        for index, row in enumerate(rows):
            _fields(row, {"point", "text", "sentence_id"}, f"editorial.in_short.{key}[{index}]")
        payload["editions"][key]["in_short"] = rows

    sources = commentary.setdefault("sources", {})
    for key, row in editorial.get("sources", {}).items():
        _fields(row, SOURCE_FIELDS | {"pdf_pages"}, f"editorial.sources.{key}")
        merged = {**research.get("sources", {}).get(key, {}), **sources.get(key, {}), **row}
        if missing := SOURCE_FIELDS - merged.keys():
            raise ValueError(f"editorial.sources.{key}: missing fields {', '.join(sorted(missing))}")
        sources[key] = merged

    for sid, row in editorial.get("sentences", {}).items():
        if sid not in commentary["sentences"]:
            raise ValueError(f"editorial.sentences: unknown ID {sid}")
        path = f"editorial.sentences.{sid}"
        _fields(row, READING_FIELDS, path)
        for field, fields in READING_LISTS.items():
            if field not in row:
                continue
            if not isinstance(row[field], list):
                raise ValueError(f"{path}.{field}: expected an array")
            for index, entry in enumerate(row[field]):
                _fields(entry, fields, f"{path}.{field}[{index}]")
        lead = commentary["sentences"][sid]
        lead.update({field: value for field, value in row.items() if field not in {"questions_add", "other_essay"}})
        if "questions_add" in row:
            lead["questions"] = [*lead["questions"], *row["questions_add"]]
        if "other_essay" in row:
            research["sentences"][sid]["other_essay"] = row["other_essay"]

    for sid, rows in editorial.get("notes", {}).items():
        if sid not in payload["sentences"]:
            raise ValueError(f"editorial.notes: unknown ID {sid}")
        if not isinstance(rows, list) or not rows:
            raise ValueError(f"editorial.notes.{sid}: expected an array of notes")
        for row in rows:
            _fields(row, {*NOTE_FIELDS, "id", "status", "lens", "source_kind", "clip", "pdf_page"}, f"editorial.notes.{sid}")
        notes["sentences"].setdefault(sid, []).extend(rows)

    if "notes_revised" in editorial:
        note_rows = {row["id"]: row for rows in notes["sentences"].values() for row in rows}
        _updates(note_rows, editorial["notes_revised"], {*NOTE_FIELDS, "pdf_page"}, "editorial.notes_revised")

    event_rows = {row["id"]: row for row in events["events"]}
    _updates(event_rows, editorial.get("events_revised", {}), EVENT_FIELDS, "editorial.events_revised")
    added = editorial.get("events", [])
    for row in added:
        _fields(row, EVENT_FIELDS | {"id"}, "editorial.events")
    events["events"] = sorted([*events["events"], *added], key=lambda row: _day_key(row["start"]))

    changes = editorial.get("argument", {})
    _fields(changes, {"nodes", "nodes_added", "edges", "edges_removed", "edges_revised", "focus", "evidence", "tests", "assessments"}, "editorial.argument")
    for field in ("focus", "evidence", "nodes_added", "tests", "edges_revised", "assessments"):
        if not isinstance(changes.get(field, {}), dict):
            raise ValueError(f"editorial.argument.{field}: expected an object")
    argument = payload["argument"]
    _updates(argument["nodes"], changes.get("nodes", {}), NODE_FIELDS, "editorial.argument.nodes")
    for key, node in changes.get("nodes_added", {}).items():
        path = f"editorial.argument.nodes_added.{key}"
        _fields(node, NODE_FIELDS, path)
        if key in argument["nodes"]:
            raise ValueError(f"{path}: claim already exists")
        if missing := {"title", "text", "kind", "topic_ids", "sentence_ids"} - node.keys():
            raise ValueError(f"{path}: missing fields {', '.join(sorted(missing))}")
        argument["nodes"][key] = node
    # Retire an inherited relation only if the exact arrow still exists. Replaying
    # the earlier imports should never silently remove a different argument.
    for old in changes.get("edges_removed", []):
        _fields(old, {"from", "to", "relation"}, "editorial.argument.edges_removed")
        if old.keys() != {"from", "to", "relation"}:
            raise ValueError("editorial.argument.edges_removed: incomplete edge")
        matches = [edge for edge in argument["edges"] if all(edge[k] == old[k] for k in ("from", "to", "relation"))]
        if len(matches) != 1:
            raise ValueError(f"editorial.argument.edges_removed: expected one inherited edge for {old}")
        argument["edges"].remove(matches[0])
    # The endpoint IDs of an inherited link are stable across edits and reordering.
    # Only its reading and references can change here. A change of direction or
    # relation still needs an explicit retirement and replacement.
    inherited = {f"{edge['from']}>{edge['to']}": edge for edge in argument["edges"]}
    _updates(inherited, changes.get("edges_revised", {}),
             {"label", "reads_as", "why", "commentary", "stated_in", "basis", "inferred_from", "note_id"},
             "editorial.argument.edges_revised")
    # A field set to null is taken off the inherited link.
    for edge in argument["edges"]:
        for field in [name for name, value in edge.items() if value is None]:
            del edge[field]
    argument["edges"].extend(changes.get("edges", []))
    _comparisons(payload, editorial)

    # The record names many pages in several places, and each place keeps its own copy of the address.
    moved = editorial.get("moved", {})
    for page, row in moved.items():
        _fields(row, {"url", "locator"}, f"editorial.moved.{page}")
        if "#" in page or not str(row.get("url", "")).startswith("https://"):
            raise ValueError(f"editorial.moved.{page}: expected a page and its working https address")
    if moved:
        for part in (payload, notes, events, research, commentary):
            _follow(part, moved)
    return payload, notes, events, research, commentary
