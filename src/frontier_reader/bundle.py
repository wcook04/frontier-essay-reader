"""Write and verify immutable, content-addressed reader exports."""

from __future__ import annotations

import hashlib
import json
import os
import re
import stat
import uuid
from contextlib import contextmanager
from pathlib import Path
from typing import Any, Iterator, Protocol, TypedDict

from .argdown import essay_map, quotation

SCHEMA = "frontier-reader.bundle.v1"
MANIFEST_NAME = "manifest.json"
_OBJECT_PATH = re.compile(r"objects/([0-9a-f]{64})\.(json|md|argdown)")
_DOCUMENTS = ("graph", "comparison", "synthesis", "glossary", "primer", "search", "sources", "timeline")


class BundleError(ValueError):
    """The bundle could not be read or failed validation."""


class Descriptor(TypedDict):
    """Relative path, SHA-256 hex digest, and exact length of an object."""

    path: str
    sha256: str
    bytes: int


class ReaderCorpus(Protocol):
    """Corpus operations needed to construct the static export."""

    @property
    def sentence_ids(self) -> tuple[str, ...]: ...
    @property
    def source_ids(self) -> tuple[str, ...]: ...
    def catalog(self) -> dict[str, Any]: ...
    def section(self, edition_id: str, section_id: str) -> dict[str, Any]: ...
    def statement(self, sentence_id: str) -> dict[str, Any]: ...
    def source(self, source_id: str) -> dict[str, Any]: ...
    def full_graph(self) -> dict[str, Any]: ...
    def comparison(self) -> dict[str, Any]: ...
    def synthesis(self) -> dict[str, Any]: ...
    def glossary(self) -> dict[str, Any]: ...
    def primer(self) -> dict[str, Any]: ...
    def search_index(self) -> list[dict[str, Any]]: ...
    def source_catalog(self) -> dict[str, Any]: ...
    def timeline(self) -> dict[str, Any]: ...
    def source_bytes(self, edition_id: str) -> bytes: ...


def _json_bytes(value: Any) -> bytes:
    return json.dumps(
        value, ensure_ascii=False, allow_nan=False, sort_keys=True, separators=(",", ":")
    ).encode("utf-8")


def _unique_object(pairs: list[tuple[str, Any]]) -> dict[str, Any]:
    result = {}
    for key, value in pairs:
        if key in result:
            raise ValueError(f"Duplicate JSON key {key!r}")
        result[key] = value
    return result


def _reject_constant(value: str) -> None:
    raise ValueError(f"Invalid JSON constant {value}")


def _json_mapping(data: bytes, label: str) -> dict[str, Any]:
    try:
        value = json.loads(
            data.decode("utf-8"),
            object_pairs_hook=_unique_object,
            parse_constant=_reject_constant,
        )
    except ValueError as exc:
        raise BundleError(f"{label} is not valid UTF-8 JSON: {exc}") from exc
    return _mapping(value, label)


def _mapping(value: Any, label: str) -> dict[str, Any]:
    if not isinstance(value, dict):
        raise BundleError(f"{label} must be an object")
    return value


def _ids(items: Any, label: str) -> tuple[str, ...]:
    if not isinstance(items, (tuple, list)):
        raise BundleError(f"{label} must be an array")
    if any(not isinstance(item, str) or not item for item in items):
        raise BundleError(f"{label} must contain nonempty string IDs")
    return tuple(items)


def _catalog_sections(catalog: Any) -> dict[str, tuple[str, ...]]:
    editions = _mapping(catalog, "catalog").get("editions")
    if not isinstance(editions, list):
        raise BundleError("catalog.editions must be an array")
    result = {}
    for edition in editions:
        edition = _mapping(edition, "catalog edition")
        edition_id, = _ids([edition.get("id")], "catalog edition ID")
        sections = edition.get("sections")
        if not isinstance(sections, list):
            raise BundleError(f"catalog sections for {edition_id} must be an array")
        section_ids = _ids(
            [_mapping(section, "catalog section").get("id") for section in sections],
            f"catalog section IDs for {edition_id}",
        )
        if edition_id in result or len(set(section_ids)) != len(section_ids):
            raise BundleError(f"Duplicate edition or section ID for {edition_id}")
        result[edition_id] = section_ids
    return result


def _section_sentence_ids(section: dict[str, Any]) -> set[str]:
    blocks = section.get("blocks")
    if not isinstance(blocks, list):
        raise BundleError("section.blocks must be an array")
    sentence_ids = set()
    for block in blocks:
        sentence_ids.update(
            _ids(_mapping(block, "section block").get("sentence_ids", ()), "sentence IDs")
        )
    for note in _mapping(section.get("footnotes", {}), "section footnotes").values():
        sentence_ids.update(_ids(_mapping(note, "footnote").get("sentence_ids", ()), "footnote sentence IDs"))
    return sentence_ids


@contextmanager
def _directory(path: Path | str, parent: int | None = None) -> Iterator[int]:
    # Directory-relative, no-follow operations keep bundle access anchored even
    # if a file or directory name is replaced while verification is running.
    try:
        directory = os.open(path, os.O_RDONLY | os.O_DIRECTORY | os.O_NOFOLLOW, dir_fd=parent)
    except OSError as exc:
        raise BundleError(f"Cannot open bundle directory {path}: {exc.strerror}") from exc
    try:
        yield directory
    finally:
        os.close(directory)


def _read_file(directory: int, filename: str, size: int | None = None) -> bytes:
    flags = os.O_RDONLY | os.O_NOFOLLOW | os.O_NONBLOCK
    with os.fdopen(os.open(filename, flags, dir_fd=directory), "rb") as file:
        info = os.fstat(file.fileno())
        if not stat.S_ISREG(info.st_mode):
            raise BundleError(f"{filename} must be a regular file")
        if size is not None and info.st_size != size:
            raise BundleError(f"Byte length mismatch for {filename}")
        data = file.read() if size is None else file.read(size + 1)
    if size is not None and len(data) != size:
        raise BundleError(f"Byte length mismatch for {filename}")
    return data


def _publish_bytes(directory: int, filename: str, data: bytes, *, replace: bool) -> None:
    if not replace:
        try:
            existing = _read_file(directory, filename, len(data))
        except FileNotFoundError:
            pass
        else:
            if existing != data:
                raise BundleError(f"Existing immutable object has different bytes: {filename}")
            return

    temp_name = f".{uuid.uuid4().hex}.tmp"
    flags = os.O_WRONLY | os.O_CREAT | os.O_EXCL
    temp_fd = os.open(temp_name, flags, 0o644, dir_fd=directory)
    try:
        with os.fdopen(temp_fd, "wb") as temp:
            temp.write(data)
        if replace:
            os.replace(temp_name, filename, src_dir_fd=directory, dst_dir_fd=directory)
        else:
            try:
                os.link(
                    temp_name, filename, src_dir_fd=directory, dst_dir_fd=directory,
                    follow_symlinks=False,
                )
            except FileExistsError:
                if _read_file(directory, filename, len(data)) != data:
                    raise BundleError(f"Existing immutable object has different bytes: {filename}")
    finally:
        try:
            os.unlink(temp_name, dir_fd=directory)
        except FileNotFoundError:
            pass


def _put_object(directory: int, data: bytes, suffix: str) -> Descriptor:
    digest = hashlib.sha256(data).hexdigest()
    filename = f"{digest}.{suffix}"
    _publish_bytes(directory, filename, data, replace=False)
    return {"path": f"objects/{filename}", "sha256": digest, "bytes": len(data)}


def _context(statement: dict[str, Any], links: dict[str, Any], *, inline: bool = True) -> dict[str, Any]:
    """Project the explanation and its controls without copying the panel's other tabs."""
    reading = statement["reading"]
    check = (reading or {}).get("check", {})
    roots = statement["argument"]["roots"]
    if inline and reading:
        # Answers and phrases already carry source IDs. Preserve overrides for
        # aliases and map claims, and all note links (the full notes load later).
        embedded = {}
        for i, answer in enumerate(reading.get("questions", ()), 1):
            for j, ref in enumerate([answer, *answer.get("also", ())], 1):
                if ref.get("source"):
                    key = f"{statement['id']}?{i}" + (f".{j}" if j > 1 else "")
                    embedded[key] = {"source": ref["source"]["id"]}
        for i, cite in enumerate(reading.get("cites", ()), 1):
            embedded[f"{statement['id']}~{i}"] = {"source": cite["source"]["id"]}
        links = {key: value for key, value in links.items() if embedded.get(key) != value}
    return {
        "id": statement["id"],
        "citation_links": links,
        "reading": {k: v for k, v in reading.items() if k not in ("searched", "open")} if reading else None,
        **({} if reading and reading.get("commentary") else {"annotation": statement["annotation"]}),
        "references": [ref for ref in statement["references"] if ref["kind"] == "footnote"],
        "notes": [{k: note[k] for k in ("id", "heading", "date", "publisher")}
                  for note in statement["notes"] if note["id"] in check.get("note_ids", ())],
        "comparisons": [{"id": row["id"], "stance": row["stance"]} for row in statement["comparisons"]],
        "argument": {"roots": roots, "nodes": [
            {"id": node["id"], "title": node["title"]}
            for node in statement["argument"]["nodes"] if node["id"] in roots
        ]},
    }


def _essay_order(sections: list[dict]) -> list[str]:
    """The sentences of one essay as they come on the page, with its footnotes after the text."""
    blocks = [block for section in sections for block in section["blocks"]]
    notes = {k: v for section in sections for k, v in section["footnotes"].items()}
    blocks.extend(sorted(notes.values(), key=lambda note: note["number"]))
    return list(dict.fromkeys(sid for block in blocks for sid in block["sentence_ids"]))


def _bibliography(catalog: dict[str, Any], sections: list[dict] | None = None) -> dict[str, Any]:
    """Keep the author's links and the first place each added source appears in this essay."""
    fields = ("id", "title", "url", "kind", "party", "essay_of", "linked_by")
    order = {} if sections is None else {sid: i for i, sid in enumerate(_essay_order(sections))}
    sources = []
    for row in catalog["sources"]:
        entry = {k: row[k] for k in fields if k in row}
        if sections is None:  # Previous exports used one shared list with every occurrence.
            entry["sentence_ids"] = row["sentence_ids"]
        else:
            first = min((sid for sid in row["sentence_ids"] if sid in order), key=order.get, default=None)
            if first is None:
                continue
            entry["first_sentence_id"] = first
        entry["citations"] = [{"sentence_id": ref["sentence_id"]} for ref in row["citations"]]
        sources.append(entry)
    return {"sources": sources}


def _citation_index(catalog: dict[str, Any]) -> dict[str, Any]:
    """Resolve occurrences to public bookmarks, including sources known only by address."""
    by_sentence = {}
    seen = set()
    for group in ("sources", "cited_in_notes"):
        for source in catalog[group]:
            for ref in source["notes"]:
                key = ref["id"]
                if re.split(r"[?#~]", key, maxsplit=1)[0] != ref["sentence_id"]:
                    raise BundleError(f"Citation occurrence belongs to another sentence: {key}")
                if key in seen:
                    raise BundleError(f"Duplicate citation occurrence {key}")
                target = {"source": source["id"]}
                if ref.get("claims"):
                    target["claims"] = ref["claims"]
                seen.add(key)
                by_sentence.setdefault(ref["sentence_id"], {})[key] = target
    return by_sentence


def _statement_bytes(statement: dict[str, Any], positions: dict[str, int]) -> bytes:
    """Keep both positions and the quotations here. Dated accounts live once per comparison."""
    # A position names a row in this manifest's immutable timeline. URLs still use stable IDs.
    # The essay's entry in the manifest carries the hash and address every sentence was checked against.
    statement = {k: v for k, v in statement.items() if k not in ("source_check", "source_line")}
    statement["event_positions"] = {kind: [positions[key] for key in ids]
                                    for kind, ids in statement.pop("events").items()}
    if statement.get("comparisons"):
        points = [{k: v for k, v in row.items() if k not in ("elsewhere", "answer")} for row in statement["comparisons"]]
        statement = {**statement, "comparisons": points}
    # The map and search load the shared graph. The small graph beside the
    # essay needs only the short reading and the references, once per edge.
    if graph := statement.get("argument"):
        links = [{k: v for k, v in edge.items() if k != "commentary"} for edge in graph["edges"]]
        statement = {**statement, "argument": {**graph, "edges": links}}
    return _json_bytes(statement)


def export_bundle(corpus: ReaderCorpus, output: Path) -> dict[str, Any]:
    """Export corpus objects and atomically publish manifest.json after them."""

    catalog = corpus.catalog()
    editions = _catalog_sections(catalog)
    output = Path(output)
    output.mkdir(parents=True, exist_ok=True)
    with _directory(output) as root:
        try:
            os.mkdir("objects", dir_fd=root)
        except FileExistsError:
            pass
        with _directory("objects", root) as objects:
            source_catalog = corpus.source_catalog()
            links = _citation_index(source_catalog)
            timeline = corpus.timeline()
            positions = {event["id"]: i for i, event in enumerate(timeline["events"])}
            statements = {}
            contexts = {}
            for sentence_id in corpus.sentence_ids:
                statement = corpus.statement(sentence_id)
                statements[sentence_id] = _put_object(objects, _statement_bytes(statement, positions), "json")
                context = _context(statement, links.get(sentence_id, {}))
                contexts[sentence_id] = _put_object(objects, _json_bytes(context), "json")
            sources = {
                source_id: _put_object(objects, _json_bytes(corpus.source(source_id)), "json")
                for source_id in corpus.source_ids
            }
            sections = {}
            bibliographies = {}
            bibliography_pages = {}
            originals = {}
            argdown = {}
            graph = corpus.full_graph()
            for edition_id, section_ids in editions.items():
                shards = {}
                edition_shards = []
                for section_id in section_ids:
                    section = corpus.section(edition_id, section_id)
                    statement_ids = _section_sentence_ids(section)
                    edition_shards.append(section)
                    missing = statement_ids - statements.keys()
                    if missing:
                        raise BundleError(
                            f"{edition_id}/{section_id} has unknown sentences: {sorted(missing)}"
                        )
                    shard = {
                        **section,
                        "contexts": {sid: contexts[sid] for sid in statement_ids},
                        "statements": {
                            sentence_id: statements[sentence_id] for sentence_id in statement_ids
                        },
                    }
                    shards[section_id] = _put_object(objects, _json_bytes(shard), "json")
                sections[edition_id] = shards
                bibliography = _bibliography(source_catalog, edition_shards)
                bibliographies[edition_id] = _put_object(objects, _json_bytes(bibliography), "json")
                # Keep the complete v1 document available for older readers and offline tools.
                # Each browser request covers a bounded slice in the same catalogue order.
                rows = bibliography["sources"]
                bibliography_pages[edition_id] = [
                    _put_object(objects, _json_bytes({"sources": rows[start:start + 200]}), "json")
                    for start in range(0, len(rows), 200)
                ] or [bibliographies[edition_id]]
                originals[edition_id] = _put_object(objects, corpus.source_bytes(edition_id), "md")
                # The record beneath the revision doesn't say who states a link, so it has no map to download.
                if all("basis" in edge for edge in graph["edges"]):
                    texts = {sid: quotation(corpus.statement(sid)) for sid in _essay_order(edition_shards)}
                    argdown[edition_id] = _put_object(
                        objects, essay_map(catalog, graph, texts, edition_id).encode("utf-8"), "argdown")

            documents = {
                "graph": lambda: graph,
                "comparison": corpus.comparison,
                "synthesis": corpus.synthesis,
                "glossary": corpus.glossary,
                "primer": corpus.primer,
                "search": corpus.search_index,
                "sources": lambda: source_catalog,
                "timeline": lambda: timeline,
            }
            manifest = {
                "schema": SCHEMA,
                "catalog": catalog,
                "sections": sections,
                "bibliographies": bibliographies,
                "bibliography_pages": bibliography_pages,
                "inline_citations": True,
                "context_index": _put_object(objects, _json_bytes(contexts), "json"),
                "statement_index": _put_object(objects, _json_bytes(statements), "json"),
                "source_index": _put_object(objects, _json_bytes(sources), "json"),
                "originals": originals,
                "argdown": argdown,
                **{
                    name: _put_object(objects, _json_bytes(read_document()), "json")
                    for name, read_document in documents.items()
                },
            }
        _publish_bytes(root, MANIFEST_NAME, _json_bytes(manifest), replace=True)
    return manifest


def _descriptor(value: Any, suffix: str, label: str) -> Descriptor:
    descriptor = _mapping(value, label)
    if descriptor.keys() != {"path", "sha256", "bytes"}:
        raise BundleError(f"{label} must contain path, sha256, and bytes")
    path = descriptor["path"]
    match = _OBJECT_PATH.fullmatch(path) if isinstance(path, str) else None
    if match is None or match.groups() != (descriptor["sha256"], suffix):
        raise BundleError(f"Invalid {suffix} object path or digest for {label}")
    size = descriptor["bytes"]
    if type(size) is not int or size < 0:
        raise BundleError(f"Invalid byte length for {label}")
    return {"path": path, "sha256": match[1], "bytes": size}


def _verified_bytes(objects: int, descriptor: Descriptor) -> bytes:
    filename = descriptor["path"].removeprefix("objects/")
    try:
        data = _read_file(objects, filename, descriptor["bytes"])
    except OSError as exc:
        raise BundleError(f"Cannot read {descriptor['path']}: {exc.strerror}") from exc
    if hashlib.sha256(data).hexdigest() != descriptor["sha256"]:
        raise BundleError(f"SHA-256 mismatch for {descriptor['path']}")
    return data


def _bundle_snapshot(output: Path) -> tuple[dict[str, Any], bytes, dict[str, Descriptor]]:
    allowed: dict[str, Descriptor] = {}
    with _directory(output) as root:
        try:
            manifest_bytes = _read_file(root, MANIFEST_NAME)
        except OSError as exc:
            raise BundleError(f"Cannot read {MANIFEST_NAME}: {exc.strerror}") from exc
        manifest = _json_mapping(manifest_bytes, MANIFEST_NAME)
        if manifest.get("schema") != SCHEMA:
            raise BundleError(f"Unknown schema in {MANIFEST_NAME}")
        editions = _catalog_sections(manifest.get("catalog"))
        catalog_editions = {row["id"]: row for row in manifest["catalog"]["editions"]}
        sections = _mapping(manifest.get("sections"), "sections")
        originals = _mapping(manifest.get("originals"), "originals")
        if sections.keys() != editions.keys() or originals.keys() != editions.keys():
            raise BundleError("Manifest editions differ between catalog, sections, and originals")

        with _directory("objects", root) as objects:
            def read_object(descriptor: Descriptor) -> bytes:
                data = _verified_bytes(objects, descriptor)
                allowed[descriptor["path"]] = descriptor
                return data

            def read_json(value: Any, label: str) -> dict[str, Any]:
                return _json_mapping(read_object(_descriptor(value, "json", label)), label)

            def admit(value: Any, suffix: str, label: str) -> Descriptor:
                descriptor = _descriptor(value, suffix, label)
                if allowed.get(descriptor["path"]) != descriptor:
                    read_object(descriptor)
                return descriptor

            # Previous v1 exports only have full statements. In a compact export
            # each context must be the exact projection of its matching statement.
            contexts = {}
            links = {}
            inline = manifest.get("inline_citations", False)
            if not isinstance(inline, bool) or (inline and "context_index" not in manifest):
                raise BundleError("Invalid inline citation setting")
            split = "bibliographies" in manifest
            pages = None
            if "bibliography_pages" in manifest:
                pages = _mapping(manifest["bibliography_pages"], "bibliography_pages")
                if not split or pages.keys() != editions.keys():
                    raise BundleError("Bibliography pages differ from catalogue editions")
            if split or "context_index" in manifest or "bibliography" in manifest:
                catalog = read_json(manifest.get("sources"), "sources")
                try:
                    links = _citation_index(catalog)
                    bibliography = None if split else _bibliography(catalog)
                except (KeyError, TypeError, AttributeError) as exc:
                    raise BundleError("Invalid citation data in the source catalogue") from exc
                if split:
                    bibliographies = _mapping(manifest["bibliographies"], "bibliographies")
                    if "bibliography" in manifest or bibliographies.keys() != editions.keys():
                        raise BundleError("Bibliographies differ from catalogue editions")
                    by_sentence = {}
                    timeline = read_json(manifest.get("timeline"), "timeline")
                    for i, event in enumerate(timeline["events"]):
                        for kind, field in (("direct", "sentences"), ("context", "context")):
                            for sid in event[field]:
                                by_sentence.setdefault(sid, {"direct": [], "context": []})[kind].append(i)
                elif read_json(manifest.get("bibliography"), "bibliography") != bibliography:
                    raise BundleError("Bibliography differs from the source catalogue")
                for sid, ref in read_json(manifest.get("context_index"), "context index").items():
                    contexts[sid] = admit(ref, "json", f"context {sid}")
            statement_index = {}
            texts = {}
            for key, value in read_json(manifest.get("statement_index"), "statement index").items():
                descriptor = _descriptor(value, "json", f"statement {key}")
                row = _json_mapping(read_object(descriptor), f"statement {key}")
                if row.get("id") != key or row.get("edition_id") not in editions:
                    raise BundleError(f"Statement object identity mismatch for {key}")
                if split and row.get("event_positions") != by_sentence.get(key, {"direct": [], "context": []}):
                    raise BundleError(f"Timeline differs from statement for {key}")
                if key in contexts:
                    try:
                        context = _context(row, links.get(key, {}), inline=inline)
                        # Older compact bundles carried the event IDs in each Context as well.
                        if not split:
                            context["events"] = row["events"]
                        expected = _json_bytes(context)
                    except (KeyError, TypeError, AttributeError) as exc:
                        raise BundleError(f"Invalid context fields for {key}") from exc
                    if hashlib.sha256(expected).hexdigest() != contexts[key]["sha256"]:
                        raise BundleError(f"Context differs from statement or citations for {key}")
                statement_index[key] = descriptor
                if "argdown" in manifest:
                    try:
                        texts[key] = quotation(row)
                    except (KeyError, TypeError) as exc:
                        raise BundleError(f"Invalid text or footnote marks for {key}") from exc
            if not links.keys() <= statement_index.keys():
                raise BundleError("Citation refers to an unknown sentence")
            if "context_index" in manifest and contexts.keys() != statement_index.keys():
                raise BundleError("Context IDs differ from the statement index")
            for key, value in read_json(manifest.get("source_index"), "source index").items():
                if read_json(value, f"source {key}").get("id") != key:
                    raise BundleError(f"Source object identity mismatch for {key}")
            for name in _DOCUMENTS:
                admit(manifest.get(name), "json", name)
            # Exports made before the map could be downloaded have no Argdown files.
            maps = _mapping(manifest.get("argdown", {}), "argdown")
            if maps and maps.keys() != editions.keys():
                raise BundleError("Argdown files differ from catalogue editions")
            graph = read_json(manifest["graph"], "graph") if maps else {}

            for edition_id, section_ids in editions.items():
                descriptor = admit(originals[edition_id], "md", f"original {edition_id}")
                edition_shards = {}
                if descriptor["sha256"] != catalog_editions[edition_id].get("snapshot_sha256"):
                    raise BundleError(f"Original snapshot mismatch for {edition_id}")
                edition_sections = _mapping(sections[edition_id], f"sections for {edition_id}")
                if edition_sections.keys() != set(section_ids):
                    raise BundleError(f"Catalog and shard sections differ for {edition_id}")
                for section_id, descriptor in edition_sections.items():
                    label = f"section {edition_id}/{section_id}"
                    shard = read_json(descriptor, label)
                    if (shard.get("edition_id"), shard.get("id")) != (edition_id, section_id):
                        raise BundleError(f"Section object identity mismatch for {label}")
                    embedded = _mapping(shard.get("statements"), f"statements for {label}")
                    edition_shards[section_id] = shard
                    if embedded.keys() != _section_sentence_ids(shard):
                        raise BundleError(f"Statement IDs differ between blocks and {label}")
                    if "context_index" in manifest or "contexts" in shard:
                        refs = _mapping(shard.get("contexts"), f"contexts for {label}")
                        if refs.keys() != embedded.keys() or any(refs[sid] != contexts.get(sid) for sid in refs):
                            raise BundleError(f"Context descriptor mismatch in {label}")
                    for sentence_id, value in embedded.items():
                        if _descriptor(value, "json", label) != statement_index.get(sentence_id):
                            raise BundleError(f"Statement descriptor mismatch in {label}: {sentence_id}")
                if split:
                    actual = read_json(bibliographies[edition_id], f"bibliography for {edition_id}")
                    if actual != _bibliography(catalog, [edition_shards[key] for key in section_ids]):
                        raise BundleError(f"Bibliography differs from the source catalogue for {edition_id}")
                    if pages is not None:
                        refs = pages[edition_id]
                        if not isinstance(refs, list) or not refs:
                            raise BundleError(f"Missing bibliography pages for {edition_id}")
                        offset = 0
                        for index, ref in enumerate(refs):
                            page = read_json(ref, f"bibliography page {index} for {edition_id}")
                            rows = page.get("sources")
                            if (not isinstance(rows, list) or (not rows and len(refs) > 1)
                                    or rows != actual["sources"][offset:offset + len(rows)]):
                                raise BundleError(f"Wrong bibliography page for {edition_id}")
                            offset += len(rows)
                        if offset != len(actual["sources"]):
                            raise BundleError(f"Incomplete bibliography pages for {edition_id}")
                if maps:
                    order = _essay_order([edition_shards[key] for key in section_ids])
                    written = essay_map(manifest["catalog"], graph, {sid: texts[sid] for sid in order}, edition_id)
                    if read_object(_descriptor(maps[edition_id], "argdown", f"map of {edition_id}")) != written.encode("utf-8"):
                        raise BundleError(f"Argdown file differs from the map for {edition_id}")

    return manifest, manifest_bytes, allowed


def verify_bundle(output: Path) -> dict[str, Any]:
    """Verify the manifest and every reachable object's path, size, and SHA-256."""

    manifest, _, _ = _bundle_snapshot(Path(output))
    return manifest


def _read_bundle_object(output: Path, descriptor: Descriptor) -> bytes:
    """Read a validated descriptor while guarding against files changed since startup."""

    with _directory(output) as root, _directory("objects", root) as objects:
        return _verified_bytes(objects, descriptor)
