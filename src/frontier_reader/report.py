"""Render the research review as a local, reader-friendly Markdown document."""

from .corpus import Corpus


def _links(corpus: Corpus, findings: list[dict], *, limit: int = 3) -> str:
    seen = {}
    for finding in findings:
        for source in finding["sources"]:
            if source["id"] not in {"amodei-part-2", "openai-human-control"}:
                seen.setdefault(source["id"], None)
    links = []
    for key in list(seen)[:limit]:
        source = corpus.source(key)
        links.append(f"[{source['title']}]({source['url']})")
    return " · ".join(links)


def render_report(corpus: Corpus) -> str:
    """Produce the same summaries and links exposed by the synthesis API."""
    catalog = corpus.catalog()
    synthesis = corpus.research()
    all_findings = synthesis["findings"]
    lines = [
        "# Research synthesis", "",
        f"Research edition {catalog['as_of']}. The annotation layer explains the essays for newcomers. Each finding gives its scope and a locator in the cited source.", "",
        "## The essays in five sentences", "",
    ]
    for edition in catalog["editions"]:
        key = edition["id"]
        lines.extend([f"### [{edition['title']}]({edition['url']})", ""])
        lines.extend(f"{i}. {row['text']}" for i, row in enumerate(synthesis["in_brief"][key], 1))
        lines.append("")
    lines.extend(["## Across the essays and the returns", ""])
    for thread in synthesis["threads"]:
        links = _links(corpus, [all_findings[key] for key in thread["finding_ids"]])
        lines.extend([f"### {thread['title']}", "", thread["text"], "", thread["open_question"], ""])
        if links:
            lines.extend([links, ""])
    lines.extend([
        "## Round 7 returns", "",
        "Each summary records what that packet contributes to the reader. Run `frontier-reader packet 01` through `frontier-reader packet 10` for provenance, the assigned sentence IDs and the admitted findings.", "",
    ])
    for review in synthesis["packet_reviews"]:
        findings = [all_findings[key] for key in review["finding_ids"]]
        links = _links(corpus, findings)
        lines.extend([
            f"### {review['id']} · {review['title']}", "", review["summary"], "",
            f"{len(review['sentence_ids'])} sentence annotations · {len(findings)} curated findings · "
            f"{review['raw_checks']} returned check entries recorded in intake.", "",
        ])
        if links:
            lines.extend([links, ""])
    return "\n".join(lines)


def render_timeline(corpus: Corpus) -> list[dict]:
    """Join each dated observation to its evidence finding."""
    synthesis = corpus.synthesis()
    return [{**row, "finding": synthesis["findings"][row["finding_id"]]}
            for row in synthesis["timeline"]]
