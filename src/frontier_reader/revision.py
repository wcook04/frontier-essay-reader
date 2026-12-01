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
NOTE_FIELDS = ("heading", "text", "locator", "bears", "tells", "source_id", "url", "source_title", "publisher", "party", "date")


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
