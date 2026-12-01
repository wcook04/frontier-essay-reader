#!/usr/bin/env python3
"""Check maintained backend and interface paths and entry links in the worktree or Git index."""

from __future__ import annotations

import argparse
import posixpath
import re
import subprocess
import tomllib
from pathlib import Path
from urllib.parse import unquote, urlsplit


ROOT = Path(__file__).resolve().parents[1]
ROOT_FILES = {"README.md", "AGENTS.md", "LICENSE", "pyproject.toml", ".gitignore"}
DIRECTORIES = {"src", "tests", "tools", "docs", "web"}
REQUIRED = ROOT_FILES | {
    "docs/backend.md",
    "src/frontier_reader/data/corpus.json", "src/frontier_reader/data/intake.json",
    "src/frontier_reader/data/notes.json", "src/frontier_reader/data/events.json",
    "src/frontier_reader/data/research.json", "src/frontier_reader/data/commentary.json",
    "src/frontier_reader/data/revision.json", "src/frontier_reader/revision.py",
    "src/frontier_reader/data/amodei.md", "src/frontier_reader/data/openai.md",
    "src/frontier_reader/cli.py", "tests/test_reader.py", "tests/test_reading.py",
    "docs/reader.md", "tools/site.py", "web/package.json", "web/package-lock.json",
    "web/index.html", "web/src/main.tsx", "web/src/words.ts", "web/scripts/topic-colours.ts",
}
# The scripts that built the research packets and imported the returns. The public repository
# holds the data they wrote and not the scripts; the working checkout must hold all of them.
RESEARCH = {
    "docs/RESEARCH.md", "tools/audit_returns.py", "tools/import_notes.py", "tools/import_events.py",
    "tools/import_round8.py", "tools/round8_decisions.json", "tools/round8_additions.json",
    "tools/build_commentary_packets.py", "tools/commentary_validator.py", "tools/import_round9.py",
    "tools/build_packets.py", "tools/packet_validator.py", "tools/publish.py",
    "tools/build_round10_packets.py", "tools/round10_validator.py", "tools/import_round10.py", "tools/round10_decisions.json",
    "tests/test_round10_packets.py", "tests/test_round10_import.py",
    "tools/build_round11_packets.py", "tools/round11_validator.py", "tools/import_round11.py", "tests/test_round11.py",
    "tools/round11_wording.json", "tools/round11_flags.json", "tools/round11_decisions.json",
}


def git(*args: str) -> bytes:
    """Read Git tracking or index data without modifying the checkout."""
    return subprocess.check_output(["git", "-C", str(ROOT), *args])


def candidate_paths(index: bool) -> set[str]:
    """Inventory just the maintained files relevant to this layout."""
    args = ["--cached"] if index else ["--cached", "--others", "--exclude-standard"]
    return {path.decode() for path in git("ls-files", "-z", *args).split(b"\0") if path}


def local_targets(path: str, text: str) -> set[str]:
    """Resolve the ordinary local links used in the entry documents."""
    targets = set()
    for link in re.findall(r"\]\(([^)\s]+)\)", text):
        parsed = urlsplit(link)
        if not parsed.scheme and not parsed.netloc and parsed.path:
            target = posixpath.normpath(posixpath.join(posixpath.dirname(path), unquote(parsed.path)))
            if target.startswith(("/", "../")) or target == "..":
                raise ValueError(f"{path}: link outside the repository")
            targets.add(target)
    return targets


def check(index: bool) -> None:
    """Verify the layout and ensure the build ships the four owned data files."""
    paths = candidate_paths(index)
    unknown = [path for path in sorted(paths)
               if path not in ROOT_FILES and path.partition("/")[0] not in DIRECTORIES]
    missing = (REQUIRED | (RESEARCH if RESEARCH & paths else set())) - paths
    if unknown or missing:
        raise ValueError(f"unexpected paths {unknown!r}; missing paths {sorted(missing)!r}")
    if index:
        for row in git("ls-files", "--stage", "-z").split(b"\0"):
            if row:
                fields, name = row.split(b"\t", 1)
                mode, _, stage = fields.split()
                if mode not in {b"100644", b"100755"} or stage != b"0":
                    raise ValueError(f"nonregular or unresolved Git entry {name.decode()}")

        def read(path: str) -> str:
            return git("show", f":{path}").decode("utf-8")
    else:
        def read(path: str) -> str:
            return (ROOT / path).read_text(encoding="utf-8")
    for path in ("README.md", "AGENTS.md", "docs/backend.md", "docs/reader.md"):
        unresolved = local_targets(path, read(path)) - paths
        if unresolved:
            raise ValueError(f"{path}: unresolved links {sorted(unresolved)!r}")
    metadata = tomllib.loads(read("pyproject.toml"))
    packaged = metadata["tool"]["setuptools"]["package-data"]["frontier_reader"]
    if set(packaged) != {"data/*.json", "data/*.md"}:
        raise ValueError("package metadata must include the JSON corpus and Markdown snapshots")
    print(f"Repository layout verified ({len(paths)} files).")


def main() -> int:
    """Check the selected view and return a concise diagnostic on failure."""
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--index", action="store_true")
    args = parser.parse_args()
    try:
        check(args.index)
    except (OSError, ValueError, KeyError, subprocess.CalledProcessError) as error:
        parser.exit(1, f"layout: {error}\n")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
