"""Command-line entry points for the corpus, immutable build and local server."""

from __future__ import annotations

import argparse
import json
import sys
from pathlib import Path

from .bundle import export_bundle, verify_bundle
from .corpus import Corpus
from .report import render_report, render_timeline
from .serve import make_server


def _parser() -> argparse.ArgumentParser:
    parser = argparse.ArgumentParser(prog="frontier-reader", description=__doc__)
    parser.add_argument("--data-dir", type=Path, help="read a selected local corpus directory")
    commands = parser.add_subparsers(dest="command", required=True)
    for command, help_text in (
        ("catalog", "list editions, sections, topics and counts"),
        ("validate", "verify corpus integrity and editorial joins"),
        ("compare", "read anchored links between the two essays"),
        ("synthesis", "show the reader-facing synthesis and evidence"),
        ("research", "inspect internal reviews and round-specific summaries"),
        ("glossary", "list definitions for newcomers"),
        ("timeline", "show dated evidence and conditional milestones"),
        ("report", "write the research synthesis as Markdown"),
    ):
        commands.add_parser(command, help=help_text)
    statement = commands.add_parser("statement", help="read one exact sentence, annotation, evidence and context graph")
    statement.add_argument("id")
    source = commands.add_parser("source", help="read a source and its return links")
    source.add_argument("id")
    packet = commands.add_parser("packet", help="read one Round 7 summary, evidence and intake receipt")
    packet.add_argument("id")
    section = commands.add_parser("section", help="read one section with author text and footnotes")
    section.add_argument("edition")
    section.add_argument("id")
    graph = commands.add_parser("graph", help="read the full argument graph or a bounded neighborhood")
    graph.add_argument("id", nargs="?")
    graph.add_argument("--hops", type=int, default=1)
    graph.add_argument("--limit", type=int, default=12)
    search = commands.add_parser("search", help="search exact words, explanations and terms")
    search.add_argument("query")
    search.add_argument("--edition")
    search.add_argument("--limit", type=int, default=12)
    for command, help_text in (
        ("build", "write a deterministic directory of reader JSON"),
        ("verify", "verify a built bundle by reading every referenced object"),
        ("serve", "serve a verified bundle on 127.0.0.1"),
    ):
        sub = commands.add_parser(command, help=help_text)
        sub.add_argument("directory", type=Path)
        if command == "serve":
            sub.add_argument("--port", type=int, default=8765)
    return parser


def _query(corpus: Corpus, args: argparse.Namespace) -> dict | list:
    match args.command:
        case "catalog":
            return corpus.catalog()
        case "validate":
            return {"valid": True, **corpus.catalog()["counts"],
                    "reviewed_packets": len(corpus.research()["packet_reviews"])}
        case "statement":
            return corpus.statement(args.id)
        case "section":
            return corpus.section(args.edition, args.id)
        case "source":
            return corpus.source(args.id)
        case "packet":
            return corpus.packet(args.id.zfill(2))
        case "graph":
            if args.id:
                return corpus.neighborhood(args.id, hops=args.hops, limit=args.limit)
            return corpus.full_graph()
        case "compare":
            return corpus.comparison()
        case "synthesis":
            return corpus.synthesis()
        case "research":
            return corpus.research()
        case "glossary":
            return corpus.glossary()
        case "timeline":
            return render_timeline(corpus)
        case "search":
            return corpus.search(args.query, edition_id=args.edition, limit=args.limit)
        case "build":
            export_bundle(corpus, args.directory)
            return verify_bundle(args.directory)
    raise ValueError(f"unrecognized command {args.command}")


def main(argv: list[str] | None = None) -> int:
    """Run a backend command and emit JSON, Markdown, or a local HTTP endpoint."""
    parser = _parser()
    args = parser.parse_args(argv)
    try:
        if args.command == "serve":
            with make_server(args.directory, args.port) as server:
                print(f"Reader manifest at http://127.0.0.1:{server.server_port}/manifest.json", flush=True)
                try:
                    server.serve_forever()
                except KeyboardInterrupt:
                    pass
            return 0
        if args.command == "verify":
            response = verify_bundle(args.directory)
        else:
            corpus = Corpus.load(args.data_dir)
            if args.command == "report":
                sys.stdout.write(render_report(corpus))
                return 0
            response = _query(corpus, args)
        json.dump(response, sys.stdout, ensure_ascii=False, indent=2)
        print()
        return 0
    except (OSError, ValueError, KeyError) as error:
        parser.exit(1, f"frontier-reader: {error}\n")


if __name__ == "__main__":
    raise SystemExit(main())
