#!/usr/bin/env python3
"""Build the reading website as one static folder: the verified JSON bundle and the compiled interface."""

from __future__ import annotations

import argparse
import shutil
import subprocess
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
WEB = ROOT / "web"
sys.path.insert(0, str(ROOT / "src"))

from frontier_reader import Corpus  # noqa: E402
from frontier_reader.bundle import export_bundle, verify_bundle  # noqa: E402


def build(output: Path) -> None:
    """Write the bundle where the interface reads it, compile the interface, and copy the result."""
    data = WEB / "public" / "data"
    # A site holds one revision of the bundle. The new revision is built beside the old one and
    # then copied over it file by file, and files from earlier builds are removed one at a time.
    # Deleting the whole folder would make a running `npm run dev` stop serving the files written
    # back into it, and the page would then load nothing.
    fresh = ROOT / "build" / "bundle"
    shutil.rmtree(fresh, ignore_errors=True)
    export_bundle(Corpus.load(), fresh)
    verify_bundle(fresh)
    wanted = {path.relative_to(fresh) for path in fresh.rglob("*") if path.is_file()}
    for name in sorted(wanted):
        target = data / name
        if not target.is_file() or target.read_bytes() != (fresh / name).read_bytes():
            target.parent.mkdir(parents=True, exist_ok=True)
            shutil.copyfile(fresh / name, target)
    for path in [path for path in data.rglob("*") if path.is_file()]:
        if path.relative_to(data) not in wanted:
            path.unlink()
    verify_bundle(data)
    if not (WEB / "node_modules").is_dir():
        subprocess.run(["npm", "ci", "--no-audit", "--no-fund"], cwd=WEB, check=True)
    subprocess.run(["npm", "run", "build"], cwd=WEB, check=True)
    shutil.rmtree(output, ignore_errors=True)
    shutil.copytree(WEB / "dist", output)
    verify_bundle(output / "data")
    files = [path for path in output.rglob("*") if path.is_file()]
    print(f"Site written to {output} ({len(files)} files, {sum(path.stat().st_size for path in files) // 1024} KiB).")
    print(f"Preview: python3 -m http.server 8770 --bind 127.0.0.1 --directory {output}")


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("output", nargs="?", type=Path, default=ROOT / "build" / "site")
    args = parser.parse_args()
    try:
        build(args.output.resolve())
    except (OSError, ValueError, subprocess.CalledProcessError) as error:
        parser.exit(1, f"site: {error}\n")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
