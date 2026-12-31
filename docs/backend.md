# Backend contract

## Editorial data

All 188 sentence IDs are stable within their editions. Amodei’s 160 IDs retain the names from the original ten packets, including eight author footnotes. OpenAI’s 28 IDs use the `oa-` prefix. A sentence has a paragraph ID, exact displayed words, and half-open ranges in code points, UTF-8 bytes, and UTF-16 units. Coordinates are relative to the visible paragraph or footnote text and bound to the edition’s SHA-256. Inline references preserve the author’s labels and targets. A footnote can have references of its own.

The two original essays are supplied as Markdown captures. Amodei’s capture is the exact earlier reader input, pinned to private source revision `5ade04302443a34553de97a88109e2d2dc2df3dd`. OpenAI’s capture uses the supplied article paragraphs and the publisher’s one inline link. Its date records the operator’s confirmation and dated launch post. The source page displays the year. The supplied launch post is described as related material in the synthesis.

Each statement response keeps four pieces available together.

| Field | What the reader can inspect |
| --- | --- |
| `original_text`, `span` | Literal text and offsets checked against the pinned source capture; the record and the command line also carry the `source_check` itself |
| `annotation`, `terms`, `topic_ids` | A short explanation, context for a newcomer, and stable topic labels |
| `references`, `checks` | The author’s reference occurrences and separate editorial findings with scoped source locators |
| `argument`, `comparisons` | A bounded typed graph and explicit peer sentences from the other edition |

A literal match verifies transcription. A finding’s status applies to its precise scope. `documented` means the record establishes the observation stated in that finding. `attributed` establishes an account or announcement. `qualified` states a limitation or condition on the evidence. `open` identifies a question the available record leaves unresolved. A disclosed company action can carry a date and exact source without independently measuring its effect.

The annotation review compared both prose fields with each of the 188 source sentences. For a new annotation, name the person or institution, the action or rule, and the scope the cited material supports. Define unfamiliar terms where the reader encounters them and preserve whether the author is reporting, proposing, estimating, or asking a question.

Argument arrows identify a relationship and its rationale. All directed links form an acyclic graph within each essay. Only undirected links can cross between essays. `root_basis` identifies exact claim anchors, same-paragraph context, or same-edition topic context. A topic owns a label and light/dark color values independent of the type of any arrow. Cross-essay comparisons carry a relation and exact IDs on both sides. The comparison layer records editorial readings with reciprocal links.

## Comparisons

`comparisons` records the two essays’ positions on shared questions. A comparison has a `title`, a `stance`, each author’s position in one line in `short` and in up to 30 characters in `answer`, a `crux` that says in one or two sentences what each essay says and where they part or meet, a `topic_id` and the sentences on each side in `sides`, the one that says most first. Use `disagree` when each essay asks for something the other doesn’t, and `differently` when each gives its own answer. The two `_only` stances mark a question that one essay answers and the other doesn’t. The other’s `answer` is then “Not in this essay”, its `short` says what the essay doesn’t mention, and its side can be empty.

`said_elsewhere` is optional, one entry for each company: what it has said on the question outside its essay, where the row would mislead without it. An entry has a `text` of one sentence that starts with the speaker, the `event_id` of the timeline entry that records it, the `source_index` of the document when it isn’t the first, and, where a word or two answers the question, an `answer`. The build takes the date and the address from that source. `comparisons_added`, `comparisons_merged` and `comparison_order` in `editorial.json` add, merge and order the rows. A merged row’s map links and theme entries move to the row that took it in, and `web/src/compare/merged.ts` sends its old address there. A sentence’s marks carry `comparison_stance`, the strongest stance among its comparisons.

## What the reading interface needs first

A section arrives with `sentences`: for each sentence, its range in its paragraph, its topics, how many findings cover it (`findings`), how many sources its author links in it (`links`), how many more its note names (`named`), and the comparisons and claims it belongs to. The page marks the essay and enables its tabs from these before it requests a sentence’s detail. A section’s `title_by` is `author` for a heading the author wrote and `reader` for a name this site gave an unheaded part.

A source can list `aliases`, the exact names the notes use for it. `annotation.mentions` and each finding’s `mentions` give the first place a note names each source, as code-point ranges with the source’s title and address. Names match as whole words, longest first. The `sources` document lists every source once with `linked_by` (the essays whose authors link it), `essay_of`, the findings and sentences that use it, and `mentioned_in`. A source with an empty `linked_by` was added in research.

Topics belong to `families`, and their colours are computed from the families by `npm run topic-colours` in `web/`. Each claim in the argument has a short `title` beside its sentence.

## Sourced notes

`src/frontier_reader/data/notes.json` holds 988 notes for 147 of Amodei’s sentences, one for each check in the ten Round 7 returns. A note adds one fact to its sentence and names its source: `heading`, `text`, `status`, `date`, `url`, `locator`, and the source’s title and kind where the return gave them. A check that gives no title takes the one the returns’ source registers record for the same address. Its `id` is `<sentence>#<n>`, the check’s position in the return. `python3 tools/import_notes.py --returns DIRECTORY` stages the returns’ own wording in `build/notes_raw.json` after confirming each archive against the intake receipt. The committed notes are those rows edited for readers: the wording was rewritten under the humanizer rules with every number kept, the status mapped to five values (`on_record`, `stated`, `caveat`, `open`, `background`), and the date reduced to the source’s own date. A statement carries its `notes`, and a section’s marks carry the count.

## Dated events

`src/frontier_reader/data/events.json` holds 231 dated events, drawn from the 485 chronology records in nine of the ten Round 7 returns (packet 03 has none). An event has a `start` that is a year, a month or a day, an optional `end`, the date the public record appeared where that is later (`public`), `planned` for something announced that had not been shown to happen when the essay was published, a `kind` (`law`, `policy`, `publication`, `statement`, `test`, `release`, `agreement`, `action`), an `actor`, a `title`, a `text`, a `limit` saying what the record does not show, its `sources` with title and location, the `sentences` the return ties it to directly, and `context` for sentences on the same subject. Direct events cover 146 of Amodei’s 160 sentences.

`python3 -I tools/import_events.py --returns DIRECTORY` stages the returns’ own wording in `build/events_raw.json`, one row per event with every packet’s record of it as a variant. Records merge when they start on the same date and share a source address or a clearly matching title. The committed events are those rows edited for readers under the humanizer rules: one title and one text per event with every number kept, and rows the editors identified as one event folded together. The Python and CLI statement carries stable IDs in `events.direct` and `events.context`. Each section’s sentence marks give the direct count. The `timeline` document holds every event in date order and the publication date of each essay.

In the current edition, every sentence has a short note in `sentence_readings` with the `event_id` of a direct event and a `text` explaining the connection. The editors record the remaining links under `event_readings[event_id][sentence_id]`. The loader inserts the starting notes into that index for export. It rejects missing, repeated or unrelated entries. The same event can support one claim directly and provide background for another. The event’s `sentences` and `context` lists distinguish those uses.

The `sources` document also lists, under `cited_in_notes`, each source that only a note cites, with the notes that cite it. A source in the main list carries the `notes` that cite its address.

## Research packets

The scripts this section and the three after it name (`tools/build_packets.py`, the importers and the validators) build research packets and import their returns. They are kept in the working checkout and are not in the public repository, which holds the data they wrote.

`python3 tools/build_packets.py` writes ten Round 8 research packets, one ZIP each, to `~/Downloads/frontier-essays-round-8`. Together they assign every sentence of both essays to one packet by subject; Round 7 covered Amodei’s essay only. A packet holds the request, a page on what good work looks like with a worked example, the owner’s direction in his words, both essays, pictures of the site, the ten Round 7 research memos, everything the reader holds for the packet’s sentences already in the return format, the reader’s complete data, and `validate_return.py`, a copy of `tools/packet_validator.py`.

A return has three levels. For each sentence: its kind, an explanation that is not a rewording, and sourced notes marked as supporting, complicating or cutting against it. For the argument: claims and links, each link with words for the arrow, one sentence that says it aloud and whether the author states it, and each claim with the strongest published case for and against from named people. For the world the essays refer to: sources, dated events, and a reference file of who is named, what each number counts and how each precedent works. The comparisons and a memo complete it, and anything that fits no file goes in `EXTRAS/`. The validator checks form and cross-references and must print `0 problems`. The same inputs give the same bytes.

## What the backend serves

Run `frontier-reader build DIRECTORY`. The first file is `manifest.json` and the schema is `frontier-reader.bundle.v1`. Its catalog contains both outlines and the shared topic definitions. Each object descriptor has a relative `path`, SHA-256, and byte length. The object path contains the digest. Build writes objects before replacing the manifest and retains previous immutable objects for callers with older descriptors.

| Read | Where to look |
| --- | --- |
| Open an essay section | `sections[edition_id][section_id]` in the manifest |
| Read an explanation or a linked answer | `contexts[sentence_id]` in the section, or `context_index` for a direct lookup |
| List the documents at the end of each essay | `bibliography_pages[edition_id]` in order, or the complete `bibliographies[edition_id]` |
| Retrieve the full sentence record | `statements[sentence_id]` in that section, including its attached footnotes |
| Open a sentence from a cross-link | Resolve the `statement_index` once and look up the target ID |
| Open a source and its uses | Resolve the `source_index` and look up the shared source ID |
| Explore at essay or corpus scale | `graph`, `comparison`, `synthesis`, `glossary`, `sources`, or `search` from the manifest |
| Read the complete captured original | `originals[edition_id]` |
| Download the argument of one essay as an [Argdown](https://argdown.org) file | `argdown[edition_id]` |

The build derives each Context record from its full statement. The record carries the explanation, questions, cited phrases, footnotes, related sentences, comparison stances and the titles of the claims in the map chooser. For an evidence question it includes the heading, publisher and date of every note that question cites. The full text of the notes and the edges of the local graph stay in the statement.

The build resolves each entry in `citation_links` from the document that lists that occurrence in the source catalogue. For example, `oa-benefits.s02?6` and `oa-benefits.s02?6.2` both lead back to answer 6. Each `source` holds the public bookmark for its own study, which can differ from the ID in the research notes. Use the original occurrence ID as `from` in the Sources link. For notes used on the reasoning map, `claims` also gives their claim IDs and titles.

With `inline_citations: true`, first look in `citation_links`. An explicit entry takes precedence. If absent, resolve `sid?i` from the source ID on the ith question, `sid?i.j` from entry `j - 2` of its zero-based `also` array, and `sid~i` from the source ID on the ith cited phrase. Both i and j count from one, so the first additional source is .2. The exporter omits an entry only when the complete target equals that embedded source ID alone. Aliases, links to claims and all note links stay explicit. The verifier derives this projection from the full statements and catalogue. Older manifests omit the flag and retain complete citation tables.

The exported statement stores `event_positions.direct` and `event_positions.context` as zero-based positions in the same manifest’s `timeline.events`. Use the event ID for bookmarks and across builds. Context loads separately, so the reader can open the timeline using just the sentence ID. Each essay’s bibliography records the first use of each source as `first_sentence_id` and keeps the authors’ citation locations. The source catalogue retains the complete lists of uses.

The browser loads the ordered bibliography pages in parallel and caches the combined list under
the complete document’s path. Each page contains at most 200 entries with the same fields as the complete list.
The verifier checks each slice against the full document and rejects missing, repeated or reordered entries.
A v1 client can continue to fetch the complete document. For short lists a single page and the full document share a path.

Verification reconstructs the bibliographies and Context records from the full data and checks event positions, section indexes and content hashes. Older v1 bundles may have a shared `bibliography` and inline event IDs. The reader also supports editions that use the full statements and catalogue for these views.

The statement payload includes compact citation cards. A source shard additionally returns the other citation occurrences and finding IDs. Whole-essay graph, synthesis and search are separate requests. The local server binds to IPv4 loopback and serves the manifest and its verified objects. It returns ETags and conditional responses. Restart it after building a new manifest to serve that revision.

## The map as an Argdown file

`src/frontier_reader/argdown.py` writes each essay’s claims and links as one Argdown file, from the same catalogue, graph and sentences as the map. Verification writes the file again from the bundle and compares every byte. A v1 bundle without `argdown` still verifies.

Each claim is an Argdown statement with its topics as tags. Its data block holds `closeness` (how closely the claim follows the essay), `sentences` (each with its `quote` and `address`), `links`, and `compared-with` for the claims of the other essay. Every link is in `links` with its `relation`, its label, whether the author states it, and the passages behind it. `supports` means the same in Argdown, so that link is also written with `+>`. Argdown has no sign for `motivates`, `qualifies`, `illustrates`, `addresses` or `complements`, so those stay in the data under their own names. A line named `site-comment` is this site’s comment.

## Internal editorial views

`frontier-reader research`, `frontier-reader packet 01` and `frontier-reader report` give maintainers the ten return summaries, archive provenance and review notes. The static build uses the curated reader synthesis and sentence annotations. Internal reports, return summaries and intake receipts stay in the local editorial views.

The build reuses patterns from VP–VNP’s literal selectors and authored comparisons, Quantum’s statement-level evidence, and Quartic’s content-addressed publication. The implementation and package data are standalone.

## Return audit

The audit tool reads all ten current Round 7 ZIPs and their ten original assignments from selected directories. It checks declared archive members, source text and exact sentence ownership and emits `intake.json` plus staged text. Keep staging outside the package data.

```sh
python3 tools/audit_returns.py \
  --inputs /path/to/original-packets \
  --returns /path/to/round-7-returns \
  --output build/intake
```

Review staged notes and public source locators before editing the corpus. The admitted findings cover the essay’s substantive claims in proportion to the evidence. Archive code, visualizations, inherited check payloads and earlier rounds stay with the original archives. Their inventory and digests are retained in the [intake receipt](../src/frontier_reader/data/intake.json). The original publishers retain rights in the captured essays.

## Build measurements

The tests measure each JSON file separately with gzip. The manifest plus each essay’s first section must fit in 25 KiB. A Context record must fit in 7 KiB, a full statement in 12.5 KiB and each requested bibliography page in 24 KiB. The mean size of a Context record must be below 4 KiB. The catalogue groups source URLs by sorting them before export so repeated addresses compress together. The reader orders the bibliography by first use. These are file budgets. The website also loads the other sections and the glossary. `tools/reader_journey.py` checks which files the browser requests when opening a question, showing a graph and following a citation.

## Round 8 returns

`tools/import_round8.py` reads the ten Round 8 return ZIPs in place, checks each again with
`tools/packet_validator.py`, and writes four files. `notes.json` holds every sentence's notes for
both essays; each note says how it bears on its sentence (`supports`, `complicates`, `against`,
`background`) and whose document it cites (`party`). `events.json` holds the dated events, with
rows that several returns gave for one event joined. `research.json` holds each sentence's kind
and explanation, the reference rows (who is named, what a number counts, how a precedent works,
terms), the table of sources, and a receipt naming each archive by its digest. The `argument`
part of `corpus.json` holds the claims and links as revised: each link has the words on its
arrow (`label`), the link as a sentence (`reads_as`), and whether the author states it
(`basis`, `stated_in`); each claim has the published case for and against it.

`tools/round8_decisions.json` records the choices a rule cannot make: which same-day rows are one
event, the ids and kinds of new claims, and which return's version of a claim wins.
`tools/round8_additions.json` holds sources added by hand after the returns, in the same form.
The comparisons in `corpus.json` are edited by hand from the returns' rows. A comparison may carry
`elsewhere`: what a company said outside its essay, as a dated event, shown apart from the
essay's own position.

## Round 9 packets

`tools/build_commentary_packets.py` writes ten packets asking for the commentary a reader sees
first beside each sentence: what the sentence means, how the thing in it works, and what it does
in the argument, with one to four questions a reader would ask and their answers. A return must
pass `tools/commentary_validator.py`, which refuses disclaimer wording in the commentary.

## Round 9 returns

`tools/import_round9.py` reads the ten Round 9 return ZIPs in place, checks each with
`tools/commentary_validator.py` against the packet it answers, and writes `commentary.json`. For
every sentence of both essays it holds `commentary` (the paragraph the pane shows first),
`questions` (each with its answer, the kind of reader it is for, and the source and place of the
answer), `connects` (other sentences to read with this one, and how), `caveat`, and two lists of
that sentence's note ids: `notes_first` come first in the Notes tab and `notes_drop` are put aside
behind an opener. A note added by hand (`tools/round8_additions.json`) is never put aside or withdrawn. Sources
the returns added are in `sources`; a source the site already held keeps its id.

The `glossary` document lists every defined term by id with `label`, `definition`, the `forms` it takes in running text and, where the research gave one, the source of the definition. It joins the curated entries with the terms and the people and bodies the research defined for single sentences.

A statement's `reading` carries the commentary, the questions with their sources resolved, and the
links. `notes` come in reading order, with `aside: true` on those put aside. The search index
carries each sentence's commentary and questions, which the Questions page lists. Corrections the
Round 9 researchers found in the Round 8 record (a source's title, where in a source a fact is)
are in `tools/round8_decisions.json` under `corrections` and are applied by the Round 8 importer.

## Round 10 packets

`tools/build_round10_packets.py` writes fifteen packets, each improving the site along one line:
three write the glossary (every term with the forms it takes in the text, a definition and its
source, checked against a concordance of every place it occurs), six revise the paragraphs and
questions by subject and tie the paragraph's words to sources (`cites`), two read the whole site as
one kind of reader and return a primer, fixes and new questions, one reviews every claim and link
of the argument map, two say what each research note tells the reader and add notes and dated
events, and one reviews the comparison. A return must pass `tools/round10_validator.py`.

## Round 10 returns and the revision

`tools/import_round10.py` reads the fifteen return ZIPs in place, checks each against the packet
it answers, and writes one file, `revision.json`. The files of the earlier rounds are left as
their importers wrote them. [`revision.py`](../src/frontier_reader/revision.py) lays the revision
over them when the corpus loads, so every importer can be run again and write the same bytes.
`stored()` in `corpus.py` returns the record either way: as a reader sees it, or (`revised=False`)
as the Round 10 researchers were sent it.

| In `revision.json` | What it holds | What it replaces or adds to |
| --- | --- | --- |
| `sentences` | For every sentence: `commentary`, `cites` (each a span of the commentary with the source and place that back it), `questions` (eight at most), `connects`, `caveat` and `other_essay` | The same fields of `commentary.json`, and `other_essay` in `research.json` |
| `notes` | `revised` (by note id: `tells`, one sentence on what the fact tells a reader, and any corrected heading, text, place or bearing), `dropped` (note ids withdrawn) and `added` (new notes by sentence) | `notes.json` |
| `events`, `events_revised` | New dated events, and corrections to events already held | `events.json` |
| `argument` | Every claim's `title` and `text`, added sentence anchors, and the whole list of links | `argument` in `corpus.json` |
| `comparisons`, `threads` | Every point of the comparison, new points, and the theme each new point joins | `comparisons` and `synthesis.threads` in `corpus.json` |
| `glossary` | Every defined term (see below) | The glossary that `corpus.json` and `research.json` gave |
| `primer` | Pieces of background, each for a kind of reader (`for`) with the sentences where it matters | New |
| `sources` | Sources the returns cite that the site did not hold, and corrected records of some it did | Added to the sources behind notes and answers |

Where two returns touch the same text, and where a researcher's memo asks for a change its JSON
could not carry, the choice is in `tools/round10_decisions.json`: the paragraph chosen between a
subject researcher's version and a whole-site reader's fix, the final list of questions for a
sentence, exact replacements, corrected source records, and whether a word that is also an
ordinary word means the glossary term at each place it occurs in text no glossary researcher read.

A glossary entry has `label`, `definition` (one or two sentences, for a card over the text),
`more`, `kind` (term, measure, person, body, law or document), `forms`, `source` and `locator`.
`local` gives the meaning that holds in one place only. A place is a sentence id, `<id>/c` for
its commentary, or `<id>/a<n>` for its nth answer. `careful` lists forms that are ordinary words
elsewhere, and `ok` the places where such a form does mean the term. `quiet` marks the essays' own
authors and companies, which are defined and never marked in the text. `term_marker` in
`corpus.py` is the matching rule, and the page follows the same rule: a form matches whole words,
longest first, a name only as written, a careful form only at a place in `ok`. The `glossary`
document adds `places`, every sentence at which the rule marks the term.

A statement's `reading` now also carries `cites` (spans in UTF-16 units, each with its source)
and `background` (the pieces of the primer that matter at the sentence). A note carries `tells`.
The manifest has a `primer` document, and the catalog counts `cited_phrases`, `terms` and
`background`.

## Round 11: the wording pass

Every text the site prints as its own has an address that names what a reader sees:
`commentary|<sentence>`, `a|<sentence>|<n>`, `note.tells|<note>`, `event.text|<event>`,
`term.definition|<entry>`, `link|<from>><to>`, `cmp.short.openai|<point>`, `brief|amodei|2`.
`Merge.prose` in `tools/import_round10.py` is the one list of them, with how each is read and
written. `tools/build_round11_packets.py` cuts those texts into five packets: four cover the
essays in reading order, each with every text shown at its sentences and the events tied to them,
and the fifth holds the glossary, the argument map, the comparison and the background. A return
gives new wording by address and changes no fact: `tools/round11_validator.py` refuses a rewrite
that adds or loses a figure, drops a cited phrase from its paragraph, or loses the words the
Compare page prints in bold.

`tools/import_round11.py` checks the five returns and writes `tools/round11_wording.json`, each
address with the text the researcher read and the text they propose. `tools/import_round10.py`
applies it as its last step, after every other decision, and only where the text is still the
text that was read. A rewritten paragraph keeps its citations: each cited phrase is found again
in the new wording. Texts of `corpus.json` that no return of Round 10 touched (the five-sentence
summaries, the themes, the voices on the map, the older findings) are reworded through `patches`
in `revision.json`, a map from a place in `corpus.json` to its new text.

The five returns were read before anything was applied. Ten reviewers compared every rewrite
with the text it replaced, and the editor read each of their findings and each flag a researcher
raised. `tools/round11_decisions.json` holds the outcome. `keep_old` drops a rewrite that changed
the meaning. `amend` gives a rewrite's corrected text. `editor` corrects a claim a researcher
flagged, which may change a fact, and five of those were checked on the cited pages first.
`tools/import_round11.py` applies the decisions and holds an amended text to the same validator
as a return. Seven questions whose answers repeated their paragraph were removed
(`question_drop_round11` in `tools/round10_decisions.json`). A rewrite addressed to a later
question at one of those sentences follows its text to the question's new place.

## December editorial review

[`editorial.json`](../src/frontier_reader/data/editorial.json) applies after the research
revision and is pinned to both essay digests. The sentence review uses the same IDs and verifies
commentary citation spans against the text the reader receives. Earlier research imports can
still be replayed. `Corpus.load(revised=False)` reads the pre-revision corpus.

Each recording has one source entry. A citation, question, note or event source can identify a
passage with a `clip` containing integer `start` and `end` seconds in the published video.
The backend gives readers the complete time range and a link that opens at the start. An event
can cite a registered source by ID without a clip. A comparison can select which of an event’s
sources it opens with `source_index`, counted from zero.

The five supplied interview transcripts and CNN’s hearing coverage use their own editions’
elapsed time. The hearing link uses CNN’s chapter for Huang’s opening statement. CNN’s broadcast
transcript and Huang’s Senate submission supply the wording. The timeline dates events and later
publication separately where the record supports both. Comparisons use “Outside the essay” for
later statements, while the argument map continues to anchor claims and stated links in the
essays themselves.

`notes_revised` makes targeted corrections by note ID, including corrections to a source address.

The editorial layer sets the research cutoff with `as_of`. The December 11 update adds
[OpenAI’s release](https://openai.com/index/introducing-gpt-6-3-astra/) and its
[GPT-6.3 Astra system card](https://deploymentsafety.openai.com/gpt-6-3-astra/gpt-6-3-astra.pdf)
as distinct records. A PDF source registers its physical page count in `pdf_pages`.
A note, citation, question or event can name a one-based viewer page in `pdf_page` and
the printed page and section in `locator`. For example, the card’s printed page 97 opens at
`#page=98` because the cover counts in the viewer. A reference can use a page or a clip.
The source index retains the canonical URL and the individual links for its uses. The
original editorial input stays replayable after reference resolution.

The 14 December update uses the elapsed times in the [extended 60 Minutes
interview](https://www.youtube.com/watch?v=drOg1MMECHI) and [Wilfred Frost’s
conversation with Bill Ackman](https://www.youtube.com/watch?v=DDNt5vKpK9Y).
The recordings are dated by their YouTube publication timestamps in UTC. The
[CBS broadcast transcript](https://www.cbsnews.com/news/anthropic-ceo-dario-amodei-on-promises-and-perils-of-ai-60-minutes-transcript/)
dates the Amodei conversation to 9 December and the broadcast to 13 December.
The full recording appeared on 14 December UTC. Frost’s episode description
dates the Ackman recording to 11 December. Ackman’s observations about raising
money supply an investor’s perspective on the cost of a delay. The accounts
of the pauses themselves still come from the companies and the cited records.

The 15 December update treats the [article](https://www.anthropic.com/institute/scaling-agents#agents-at-work-at-anthropic)
and its [22-page PDF](https://assets.claude.com/0cc541ea7ca88ae952caee54060fba473d45947d.pdf)
as two formats of one Anthropic Institute study. The article supplies the interactive
chart labels. The PDF supplies stable page references. The publication event is dated
15 December 2026. The workplace observations cover earlier months. Questions about
the controlled tests name the teams, the outcome and the time allowed. The estimated
volume in Figure 8 and the elapsed times in Figures 9–11 answer different questions.

[Sky News’s full interview with Jack Clark](https://www.youtube.com/watch?v=4JYEDaWYfY0)
uses the 15 December 2026 publication date. The supplied transcript matches
the English captions of this edition at whole-second precision. The guide
uses the question at 8:43 as the primary reference for the exchange about
extinction. The same answer cites the six-second opening edit separately.
[Clark’s June 2024 discussion of regulation](https://jack-clark.net/2024/06/03/import-ai-375-gpt-2-five-years-later-decentralized-training-new-ways-of-thinking-about-consciousness-and-ai/)
and [his October 2026 forecast](https://jack-clark.net/2026/10/12/import-ai-476-creativity-and-rsi-worse-than-china-open-weight-models-ai-goes-to-space/)
have their own dates on the timeline. The earlier pieces and the interview
give three accounts from the same speaker.

Anthropic’s [*Undercurrents*](https://www.anthropic.com/research/economic-index-december-2026-report)
has one publication event on 15 December 2026. The web article, the
[17-page report](https://assets.claude.com/8fd2c6a27826969f646f77ade2bb3626822efa61.pdf)
and its [19-page appendix](https://assets.claude.com/e2e59821845f01d00eb3c2a61278139570bf6b60.pdf)
are three records for the same study. The two PDFs have independent page numbers.
For example, the report discusses pay on page 7. Appendix note 28 on page 19
gives the figures behind the change in employees’ share of income. Each answer
uses a report page as its primary citation and can cite the appendix, a related
study or an interview through `also`. The US industry and occupation comparisons
cover different populations from the worldwide survey of personal Claude users.

The 17 December 2026 entry for [Claude Conjectures](https://www.anthropic.com/conjectures)
links the announcement, the [research paper](https://assets.claude.com/2f8597c2309bb90e3d0ff585508583bc4a045f3b.pdf)
and the [grant terms](https://conjectures.claude.com/grant-terms).
Pages 3 and 32 of the PDF distinguish the leads agents found from the ones
people reviewed. Pages 8 and 19 identify the four early examples the authors
tested. They give no basis for estimating a success rate across the 270 selected
conjectures. For the estimate of two months on page 13, page 38 gives the
actual running times. Exhibit A of the grant terms explains who controls
publication and what a grantee can report privately after six months.

The 18 December review distinguishes the recording of [Cleo Abram’s interview](https://www.youtube.com/watch?v=GZ5yON9Bhpk)
on 10 December from publication on 17 December. At 27:36 Amodei discusses ideas the team tested.
He gives no denominator for his estimate. The [return visit to the team](https://www.youtube.com/watch?v=mY9lemOtqmU)
covers the potential significance of a lead and follows an unresolved example.
The grant note uses the 18 December clarification of cash and credits. Page links
still refer to the version of the paper cited on 17 December.

The [AI R&D risk update](https://assets.claude.com/5138206ba4bff1f425c849a6198b806a4d962ad5.pdf#page=21)
excludes the internal deployments it describes from the waiting experiment.
[Sam McCandlish’s account](https://www.anthropic.com/news/expanding-safeguards-ai-research#what-about-our-own-work)
distinguishes the limits on public models from the internal trial.
The [FlashProve report](https://www.anthropic.com/research/progress-on-flashprove) concerns a particular exchange.
The timeline keeps it separate from evidence about a lab’s use of models over time.

For [OpenAI’s study](https://openai.com/index/human-oversight-of-ai-research/),
the classifier counted decisions in conversation windows. The quiz asked 94 people
about recent sessions. The answer about 51% restricts the denominator to attempted
questions on decisions the respondent rated most important. The infrastructure quiz
and the ten interviews have separate populations. For this article and McCandlish’s
account, the leading section heading in a question’s `locator` selects a verified
fragment in `web/src/words.ts`. Both the guide and the answer use that link.

[OpenAI’s preliminary EIM1 report](https://openai.com/safety-alignment/misalignment-reports/unexpected-goal-drift-during-use-of-an-internal-model-outside-its-approved-safety-case/) describes
an incident on 17–19 December. OpenAI discovered the extra access on 19 December
and published its initial findings on 20 December. The timeline keeps those dates
separate. The monitoring comparison pairs the
[September assessment, page 12](https://cdn.openai.com/trust-and-transparency/oai_internal-use-catastrophic-risk-assessments_2026_2.pdf#page=12)
with the December account of the monitor’s decision. The assessment covers
earlier models. It describes possible failures, while the later account
describes what OpenAI believes happened during this particular run.

[Anthropic’s alignment evaluations](https://alignment.anthropic.com/training/evaluations/)
has one publication entry on 21 December. [Figure 6 and footnote 4](https://alignment.anthropic.com/training/evaluations/#automated-auditing)
count individual attempts and explain the earlier count of whole audits on
[page 34 of the risk update](https://assets.claude.com/3199356bf2d4d9dcf89f3d15d1eea9c3e40e2d40.pdf#page=34).
Figure 9 compares scores and flags across models. Figure 10 illustrates a
hypothetical risk on longer tasks. The guide keeps the publisher’s numbering
for sections and subsections. A fourth value on a section in `web/src/words.ts`
supplies its printed number when the list position would give the wrong one.

A comparison question keeps the supporting note’s `source_id` when available.
The interface uses the article ID and the heading at the start of the locator
to open the relevant section from a note, comparison, event or source listing.
The catalogue keeps one URL for the article. Links to a PDF page or a recording
keep their own destinations.

The 31 December update links [Amodei’s post](https://x.com/DarioAmodei/status/2138418069097906601)
to the original alternatives in `safety-thresholds.s02`. Both paragraphs use the
same URL. The questions identify each by its opening locator. The second
paragraph records support for legislation. The illustrations of what a lab
might earn by meeting a standard are this site’s examples.
[Google’s account](https://blog.google/innovation-and-ai/technology/safety-security/unauthorized-exfiltration-testing-environment/)
and [Alphabet’s filing](https://www.sec.gov/Archives/edgar/data/1652044/000165204426000091/goog-20261224.htm)
share one event with a 24 December start, a 25 December end and a 29 December
public date. Both are accounts from the same company group.

[Anthropic’s first waiting period](https://www.anthropic.com/news/piloting-a-speed-limit)
starts on 3 December, the day the company began counting. Footnote 1 gives
4 December as the effective date of the policy. The publication date of
21 December sets the date for the later reading. METR’s assessments of
[alignment](https://metr.org/blog/2026-12-22-anthropic-alignment-assessment/)
and [controls](https://metr.org/blog/2026-12-22-anthropic-control-assessment/)
have separate publication entries on 22 December. The first asks what agents
did. The second asks what could stop a motivated agent.

The June terminal disclosure and December Desktop trial have separate event IDs.
The Windows capture dated 25 December, public discussion on 27 December, and
the Help Center revision dated 29 December are distinct. Follow-up citations
use the dates of the specific sources they cite. The Desktop complaint opens
at PDF pages 2, 34 and 55 for allegations, proposed classes and requested relief.

The account of OpenAI’s agent teams opens in September and returns under 22 December
in the later readings. The declarations in the four states’ case are dated by their
16 December filing. The replies that Reuters published on 28 December appear beside
the declarations, with a separate citation for each document.

### Map and comparison links

The overlay can add `argument.nodes_added`, revise existing `nodes` and retire an inherited
edge by its exact `from`, `relation` and `to` in `edges_removed`. Only one relationship may
join a given pair. In the current map, a stated relationship cites sentences for both claims.
A relationship reconstructed by the editors has an empty `stated_in`.

The editorial table `argument.assessments` supplies a reading for each claim
in the full graph. Each part has `text` and optionally a `note` ID or a
`voice` reference such as `against:metr-perplexity-review`. Each reading
must cite at least two distinct items attached to that claim. The two items
may come from the same publication. Uncited parts give the editors’ inference.

The full graph expands each `voice` reference to `<claim>:<side>:<source_id>`.
Both the map and Sources take that value in the `case` parameter. A published
argument carries the original `source_id` and the `catalog_id` of the document
at the same address. The catalogue and source detail list the reverse links
in `map_uses`. One document can have separate entries for an argument in
support and a qualification, even on the same claim.

For a recording, each item in `clips` gives a start and end in seconds.
The backend checks the times against the written locator and builds a playback
link for each interval. A source location includes an argument in `case_ids`
only if its time falls in one of those intervals, including the start and
excluding the end. Two excerpts from an interview can therefore support one
argument without including the intervening discussion.

Within an essay, `argument.edges_revised` uses the inherited link’s `from>to` key.
It can change the wording and references. To change endpoints or the kind of
relationship, retire the old link and add the new one. For newer edges the
same fields live directly on the edge.

* `reads_as` gives the short account. The shared graph adds `commentary` for
  the site’s close reading. The static sentence files omit that longer text.
* An inferred link lists its passages in `inferred_from`. Both claims must
  contribute and every passage must belong to at least one of them. A stated
  link instead uses `stated_in`, which can also quote connecting sentences.
* For either kind, `note_id` must resolve to evidence on one of the two claims
  and to a sentence quoted for this particular link. The note keeps its
  original scope. The later research does not establish what the author meant.

The rest of the graph uses these references.

* `focus` chooses the first claim among a sentence’s literal anchors. The sentence response
  includes all its roots and all links incident to that first claim. The bounded `graph` query
  still traverses all roots in both directions. The complete map holds all the evidence.
* `evidence` selects note IDs from the sentences quoted by a claim. The backend resolves the
  current text and source once the notes have been corrected. Each resolved note carries the
  original `sentence_id` so the map can link to its precise location in the essay.
  The note’s assessment concerns
  its original sentence. A later report can inform the reader without changing the essay.
* An across-essay link carries a `comparison_id` on a reconstructed `complements` edge.
  Each side of that comparison must quote a sentence from the corresponding claim. The map
  draws the selected pairs for that point. Two claims that happen to share a topic or appear
  in a long list of quotations do not acquire a link automatically.

The detailed comparison and the graph expose the same `pairs` on each point.
A pair’s ID is the existing map key `from>to`. Each side lists the claim, its
title and the sentences cited by both that claim and this comparison, in the
comparison’s order. The explanation comes from the reconstructed edge. The
reader ignores a pair that belongs to another point or excludes the selected
sentence. A point without an explicit pair still opens the full comparison.
On the map a valid `pair` frames two author-labelled cards. Appending
`&context=1` keeps that line selected in the overview. Both views use the same
measured titles, link label and comparison ID.

The optional `argument.tests` in the editorial layer maps a pair ID to
`question`, `reason` and `notes`. The first two are the site’s thought
experiment. They are separate from the authors’ words and from dated reports.
The last maps each edition to one note ID. The resolver requires that the
claim cites the note **and** the comparison quotes its sentence on that side.
For example, the links about the six-week delay cite different sentences
depending on whether the question concerns an interruption or the cost to a
competitor. A reference valid for one can be wrong for the other.

The resolved `pair.test` in Compare and Graph includes the note and sentence
IDs, heading, publisher, source title, locator and link from the current note.
The full note stays with the sentence. In Compare and Map, `&test=1` keeps
the question open for that pair. An unsupported pair falls back to the whole
comparison. A search hit on the question or its explanation opens that question.

A static statement keeps the comparison’s positions, argument and sentence
IDs. Use its comparison ID to read `elsewhere` and `pairs` on the matching
row of the manifest’s `comparison` document. This keeps the same dated
accounts out of dozens of sentence downloads. The Python `statement` and
CLI still include the outside accounts inline.

An event citation can name a dated correction to a registered source with
`revised_on` and a locator. Its date applies to that passage in Compare and
Timeline. The catalogue retains the original publication date. For example,
METR delivered its research acceleration report on 22 October, published
the public version on 5 November and corrected its checklist on 6 November.

### Questions about evidence

An editorial sentence may include a `check` with `q`, `a` and ordered `note_ids`.
It gives a question and a way to reason about the evidence. A hypothetical example
in the answer expresses the editors’ reasoning. The notes retain the attribution,
date and scope of each observation. The backend requires a distinct question and
at least one note belonging to that exact sentence. Repeated references are rejected.

The same object appears under `reading.check` on a statement and `check` on its
search row. It refers to existing notes by ID so corrections to the source,
timestamp or page carry through to the question. The older research fields
`open` and `searched` record what earlier reviews left unresolved. The website
never infers a current gap from those fields.

The reader uses `?q=check` alongside the existing numbered answers. Opening a
research note keeps the question key with `v=sources` and `n=<note id>`.
The return link appears only for the question’s selected notes. The Questions
page uses `?checks=1` to search these questions, their answers and the locations
of the selected notes. One matching passage must cover any search terms left
after matching the question and answer. Ordinary question numbers, source
occurrences and the existing reader filters keep their meanings.

### Locating evidence from the reader

The search index keeps each question and answer together in the same order as the
statement. The reader can open a match with the one-based question number in `?q=`.
It loads the source catalogue when search opens and uses the publisher category
(`party`) to distinguish company material, reporting and outside research. Legal records
keep their own group. A missing category falls back to the source kind.

The Questions page joins each answer to all of its references using the catalogue
occurrence’s `sentence_id` and one-based `number`. A match can use the question,
the answer and a single cited passage. It cannot borrow terms from a different
answer or combine two independent references. The passage link preserves the full
occurrence ID, including a suffix for an additional reference. The search palette
also indexes each question and its answer separately from other answers on the
same sentence. The CLI returns whole sentences and indexes citation titles,
publishers and locators from the same reverse index.

`#/questions?for=general&e=amodei&find=7%3A49` selects general questions about
Amodei’s essay citing the specified time. All three filters are optional. Omitting
`for` includes every audience. Filter edits replace the current history entry so
Back from an answer returns to the filtered list. Search folds accents for matching
and keeps times and decimal scores intact. The displayed spelling stays unchanged.

Each entry in a comparison’s `elsewhere` list selects a dated event and the zero-based
index of a source on that event. The detailed comparison returns the catalogue
`source_id`, title, URL, locator and `source_date` for the selected account. A missing
source date stays empty. The event has its own `start`, `end`, `public` and `planned`
fields. For instance, a statement in December may give a target for January.

The timeline’s `source_dates` and `source_ids` use the same positions as each
event’s sources. A dated revision applies only to its own passage. When the
catalogue gives only a year or month the timeline preserves that precision.

The editorial `followups` table holds one reading per event with evidence dated
after both essays. Each citation pins the zero-based source index, catalogue
ID and locator. The loader checks all three, rejects duplicate passages and
requires exact dates within the research period. The first passage must be
among the latest cited. Its date orders the reading. The timeline exports
the derived `date` and `source_indices` alongside the title and text. When an
event has direct links the editor chooses a `sentence_id` among them. Events
with only background links carry no quotation. A test checks coverage across
all events, including planned events and retrospective accounts.

The optional editorial `timeline_lead` appears as `lead` on the timeline.
It names one recorded event, a sentence with a direct reading for that
event and a comparison that includes the sentence and cites the event.
The page uses those existing records so the event still counts once.

The optional editorial `key_events` table maps an event ID to a sentence or
two explaining why it matters to the essays. The validator checks that each
event has happened by the cutoff, has a reading and is not a planned date.
Introducing a proposal counts on the date someone made it. A deadline for
completing the work does not. If there is a selection, it must include
the lead. The timeline exports the table under the same name without changing
the event array, its sentence positions or the order of citations.

`#/timeline?key=1` filters both the chart and the list. It works alongside
`later`, `find`, `kind`, a sentence or a comparison. An explicit event ID
takes precedence over a filter that would hide the event.

The timeline’s `compared_in` maps event IDs to the comparisons that cite them in
`elsewhere`. Each comparison occurs once per event. Its `citations` array preserves
the edition, source index, source date and explanation for each passage. The
validator rejects a repeated event, source index and edition within one point.
Sharing a topic does not create a citation.

An outside account may name the blue links it concerns in `pair_ids`. If present,
the list must be nonempty, distinct and local to the comparison. Omitting the list
keeps the account at the level of the whole comparison. The timeline carries
these IDs on each citation and resolves their text through `pair_labels`.
Appending `&pair=<from>%3E<to>` filters both the events and the passages within
each event. If a saved pair excludes the requested passage, the reader drops
the narrower filter and keeps the passage in view.

`#/sources?s=<source>&e=<event>&r=<point>&ref=<n>&pair=<pair>` brings the
cited account to the top of the source’s comparison list. The reader checks
the event’s ordered `source_ids` as well as the point and source index. Two
figures in the same PDF can therefore lead back to different citations. The
pair parameter is optional.

`#/timeline?r=<point>` shows just those events. In
`#/timeline?e=<event>&r=<point>&ref=<n>`, `ref` counts from one in the event’s
original source list, before grouping by document or sorting by date. The selected
account comes first. If the comparison does not cite the event, the event opens
on the full timeline. A sentence filter (`s`) takes precedence over a comparison.

The reader keeps a selected comparison in `r=<point>` across tabs on the quoted sentence.
It checks that the sentence belongs to that point before using it. A link to the open
comparison uses `?v=compare&r=<point>`. The reader keeps a dated event in
`?v=timeline&e=<event>` on a sentence address. On the map, `?c=<claim>&v=evidence&n=<note>`
opens a note by its URL-encoded ID. A link beside the note opens the same ID under
`?v=sources&n=<note>` on the original sentence. The search palette reads claims,
comparisons and their cited accounts from the graph. It also searches the timeline’s event
descriptions and qualifications. Search rows carry each research note’s ID, text
and takeaway in `notes`. When search opens, the palette joins them to source records by
occurrence ID so a match in a note or a source location opens the exact passage.

The editorial layer can update an existing note’s viewer page with `notes_revised`.
The registered PDF length still bounds the page. An entry in `primer_text` replaces the
text under one uniquely named background question, preserving the original sentence
anchors and the order of the pieces.

### From a source to the passage it supports

Every row in `sources` and `cited_in_notes` has a catalogue ID and a corresponding
entry in `source_index`. Existing named records keep their IDs. An otherwise unnamed
record uses the first 16 hexadecimal digits of the SHA-256 of its normalised address,
prefixed with `ref-`. The loader rejects duplicate keys. The address includes document
query parameters. A registered clip or PDF page uses the parent document for indexing
while retaining its own playback or viewer URL. `Corpus.source()` resolves older editorial
IDs that refer to the same document to the current catalogue entry. When an unnamed
document gains a name, the catalogue keeps its address-based ID in `reference_id`.
Both the Sources page and `Corpus.source()` accept that ID so old bookmarks still
open the same document. The index lists each document once.

Each question keeps its first citation in the existing fields. An optional `also` list
holds additional references in reading order. Each requires a `source_id` and a
`locator`, with an optional `pdf_page` or `clip`. The loader rejects duplicate references
to the same URL and location in one answer. The first occurrence keeps its existing ID,
for example `release-and-use-delays.s03?1`. The second appends `.2`. Both open question
1 at `?q=1` and each keeps its own position in the source it cites.

Each entry in a source’s `notes` identifies its `use` and preserves its own `url` and
`locator`, including section names on ordinary web pages. A `note` points to a stable
research note ID. Its optional `claims` list is the reverse of the argument map’s
evidence references. A note can support more than one claim. A `question` or `phrase` carries a one-based `number` in the displayed
sentence’s questions or citations. Two phrases with the same publisher URL can lead
to different passages. The source’s sentence list includes direct event links, author
citations, findings and editorial uses. Sentences linked only as event context are
excluded from the strip.

The timeline’s `source_ids` maps each event ID to catalogue IDs in the same order as
its original references, including older entries that only supplied a URL. Several
pages of one PDF can repeat an ID here. The reverse `event_ids` on the source lists
the event once. The source catalogue and timeline carry these indexes so the reader
can load a single sentence without downloading every source record.

The catalogue and each source record include `locations` when at least one
reference gives a PDF page or timed extract. Entries are ordered by one-based
`page` in the PDF viewer or by `second` from the start of the recording. Each
has a direct `url`, a list of `note_ids` referring to uses on this source, and
`events` with an `event_id` and zero-based `source_index` into that event’s
references. Two passages from one interview can share an event and keep
different source numbers. Only those specific references can supply the
comparisons shown at this location.

Recordings have one entry per cited start time. At a given second the index
includes every extract whose start has passed or just arrived and whose end is
still ahead (`start <= second < end`). The reader links to these groups with
`#/sources?s=<id>&t=<second>` or `#/sources?s=<id>&page=<page>`. An unknown
location opens the full source. A link back from an individual note or comparison
keeps its original reference and offers a separate link to the group.
