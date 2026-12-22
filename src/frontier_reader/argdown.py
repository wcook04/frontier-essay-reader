"""Write one essay's argument map as a single Argdown file (https://argdown.org).

The file is made from the catalogue, the shared graph and the sentences that the bundle already
holds, so the bundle check can write it again and compare the two byte for byte.

A claim is an Argdown statement: its title in brackets, its text, and its topics as tags. Under it a
data block holds the author's sentences and the claim's links, each under the name it has on the map.

Argdown has three signs that fit here: support, attack and undercut. Every link with a direction is
also written with the closest one that is true (`sign`), so any Argdown tool draws it. The page that
opens these files here reads the exact link from the data and draws that instead. A link between two
claims that go together has no direction and no sign, so it stands only in the data.
"""

from __future__ import annotations

import json
import re
from typing import Any, Mapping

SITE = "https://wcook04.github.io/frontier-essay-reader/"
SHORT = {"amodei": "Amodei", "openai": "OpenAI"}
# Each link is listed under the claim it starts from, so "this claim" is the one that holds the data.
RELATIONS = {
    "supports": "This claim is a reason to believe the one it links to. Written +>.",
    "motivates": "This claim is why the author wants what the other one proposes. Written +>.",
    "carries_out": "This claim is a way of doing what the other one calls for. Written <+, because the other claim is a reason for this one.",
    "part_of": "This claim is one part of what the other one proposes or names. Written <+, because accepting the other claim means accepting this one.",
    "qualifies": "This claim limits the other one or adds a condition to it. The author holds both. Written _>, or -> where it is an objection the author reports.",
    "illustrates": "This claim is an example of the other one. Written +>.",
    "addresses": "This claim answers a concern that the other one raises. Written -> where the concern is itself a caveat or an objection. Elsewhere it is written <+, because the concern is a reason for the answer.",
    "complements": "The two claims go together, and the link has no direction. Argdown has no sign for it.",
}
SIGNS = {"supports": "+>", "motivates": "+>", "illustrates": "+>", "carries_out": "<+", "part_of": "<+"}
WORDING = {
    "stated": "{who} says this almost word for word.",
    "reworded": "The site’s wording of one passage in {who}’s essay.",
    "gathered": "The site’s summary of several passages in {who}’s essay.",
    "supplied": "Partly the site’s own reading of {who}’s essay.",
}
STANCE = {
    "disagree": "They want different things", "differently": "Each gives its own answer", "agree": "They agree",
}
# Argdown gives these characters a meaning inside a claim's text.
_SPECIAL = re.compile(r"[\\\[\]<>{}#*_@/]")
_TITLE = re.compile(r"[\[\]\r\n]")


def edition_of(claim: Mapping[str, Any]) -> str:
    """The essay a claim belongs to, from the first sentence it quotes."""
    return "openai" if claim["sentence_ids"][0].startswith("oa-") else "amodei"


def quotation(statement: Mapping[str, Any]) -> str:
    """The author's sentence without the raised numbers that point to the essay's footnotes."""
    text = statement["original_text"]
    marks = [ref for ref in statement["references"] if ref["kind"] == "footnote"]
    for ref in sorted(marks, key=lambda ref: ref["start"], reverse=True):
        text = text[:ref["start"]] + text[ref["end"]:]
    return text


def _text(value: str) -> str:
    return _SPECIAL.sub(r"\\\g<0>", " ".join(value.split()))


def _string(value: str) -> str:
    """A double-quoted YAML string. Argdown ends a data block at a brace and front matter at ===."""
    quoted = json.dumps(value, ensure_ascii=False)
    for mark, escape in (("{", "\\x7B"), ("}", "\\x7D"), ("===", "\\x3D\\x3D\\x3D"),
                         ("\u2028", "\\u2028"), ("\u2029", "\\u2029"), ("\x85", "\\x85")):
        quoted = quoted.replace(mark, escape)
    return quoted


def _yaml(value: Any, indent: int = 0) -> list[str]:
    """Write nested mappings and lists of strings and booleans as block YAML."""
    pad = "  " * indent
    lines: list[str] = []
    rows = value.items() if isinstance(value, dict) else ((None, item) for item in value)
    for key, item in rows:
        lead = f"{pad}{key}:" if key is not None else f"{pad}-"
        if isinstance(item, bool):
            lines.append(f"{lead} {'true' if item else 'false'}")
        elif isinstance(item, str):
            lines.append(f"{lead} {_string(item)}")
        elif key is None and isinstance(item, dict):
            inner = _yaml(item, indent + 1)
            lines.append(f"{pad}- {inner[0].lstrip()}")
            lines.extend(inner[1:])
        else:
            lines.append(lead)
            lines.extend(_yaml(item, indent + 1))
    return lines


def sign(edge: Mapping[str, Any], graph: Mapping[str, Any]) -> str | None:
    """Argdown's closest true sign for a link, written under the claim the link starts from."""
    if edge["relation"] == "qualifies":
        return "->" if graph["nodes"][edge["from"]]["kind"] == "objection" else "_>"
    if edge["relation"] == "addresses":
        return "->" if any(e["from"] == edge["to"] and e["relation"] == "qualifies" for e in graph["edges"]) else "<+"
    return SIGNS.get(edge["relation"])


def _address(edition: str, sentence_id: str) -> str:
    return f"{SITE}#/read/{edition}/{sentence_id}"


def essay_map(catalog: Mapping[str, Any], graph: Mapping[str, Any], texts: Mapping[str, str], edition: str) -> str:
    """The whole argument of one essay: every claim once, in the essay's order after its main claim."""
    info = next(row for row in catalog["editions"] if row["id"] == edition)
    who = SHORT[edition]
    nodes = graph["nodes"]
    order = {sid: i for i, sid in enumerate(texts)}
    claims = [key for key in sorted(nodes) if edition_of(nodes[key]) == edition]
    within = [e for e in graph["edges"] if not e.get("comparison_id") and e["from"] in claims]
    # The main claim is the essay's first thesis, as on the map.
    main = next(key for key in (*graph["theses"], *claims) if key in claims)
    claims.sort(key=lambda key: (key != main, min(order[sid] for sid in nodes[key]["sentence_ids"]), nodes[key]["title"]))
    titles = [nodes[key]["title"] for key in claims]
    if len(set(titles)) != len(titles) or any(_TITLE.search(title) for title in titles):
        raise ValueError(f"{edition}: a claim's title is used twice or cannot be written in brackets")
    stances = {row["id"]: row["stance"] for row in graph["comparisons"]}

    front = {
        "title": f"The argument of “{info['title']}”",
        "source": {
            "essay": info["title"],
            "authors": list(info["authors"]),
            "published": info["published"],
            "address": info["url"],
        },
        "made-by": {
            "site": "Frontier Essay Reader",
            "address": f"{SITE}#/map",
            "date": catalog["as_of"],
            "claims-and-arrows": "The claims, their titles and the arrows were written for this site with AI assistance.",
            "sentences": "Every line marked quote is copied word for word from the essay, without the raised footnote numbers.",
            "comments": "Every line marked site-comment is the site’s own comment and is not in the essay.",
        },
        "main-claim": nodes[main]["title"],
        "relations": {name: RELATIONS[name] for name in RELATIONS if any(e["relation"] == name for e in within)},
        "model": {"removeTagsFromText": True},
        "selection": {"excludeDisconnected": False},
    }
    parts = ["===\n" + "\n".join(_yaml(front)) + "\n==="]
    for key in claims:
        node = nodes[key]
        tags = "".join(f" #({catalog['topics'][topic]['label']})" for topic in node["topic_ids"])
        data: dict[str, Any] = {}
        if wording := node.get("wording"):
            data["closeness"] = WORDING[wording["grade"]].format(who=who)
            if note := wording.get("note"):
                data["site-comment"] = note
        data["sentences"] = [{"quote": texts[sid], "address": _address(edition, sid)} for sid in node["sentence_ids"]]
        links = []
        lines = []
        for edge in within:
            if edge["from"] != key:
                continue
            target = nodes[edge["to"]]["title"]
            link: dict[str, Any] = {"relation": edge["relation"], "to": target}
            stated = edge["basis"] == "stated"
            link["stated-by-author"] = stated
            link["reads"] = edge["reads_as"]
            if comment := edge.get("commentary"):
                link["site-comment"] = comment
            link["passages"] = [_address(edition, sid) for sid in (edge["stated_in"] if stated else edge["inferred_from"])]
            links.append(link)
            if mark := sign(edge, graph):
                lines.append(f"  {mark} [{target}]")
        if links:
            data["links"] = links
        other = []
        for edge in graph["edges"]:
            if not edge.get("comparison_id") or key not in (edge["from"], edge["to"]):
                continue
            there = nodes[edge["to"] if edge["from"] == key else edge["from"]]
            other.append({
                "essay": SHORT[edition_of(there)],
                "claim": there["title"],
                "how": edge["label"] if stances[edge["comparison_id"]].endswith("_only") else f"{STANCE[stances[edge['comparison_id']]]}: {edge['label']}",
                "address": f"{SITE}#/map?r={edge['comparison_id']}&pair={edge['from']}%3E{edge['to']}",
            })
        if other:
            data["compared-with"] = other
        parts.append("\n".join([
            f"[{node['title']}]: {_text(node['text'])}{tags}", "{", *_yaml(data), "}", *lines,
        ]))
    return "\n\n".join(parts) + "\n"
