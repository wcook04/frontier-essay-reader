# The reading interface

The interface in [`web/`](../web/src/main.tsx) shows the two essays word for word and puts this site’s notes beside them. It is a static page that reads the JSON bundle described in the [backend contract](backend.md). This file records what each part shows and the rules the page follows, so a later change starts from them.

## What a reader can do

| Place | What it shows | Where the data comes from |
| --- | --- | --- |
| Top bar | Will Cook’s reading library and this site’s mark at the start, a switch between Amodei’s essay and OpenAI’s, seven pages (Read, Compare, Reasoning map, Questions, Background, Timeline, Sources), About, search, and Will Cook’s name at the end, which opens his home page | `catalog.editions` |
| Contents column | The essay’s parts, one tick per sentence in its topic’s colour, and the topics as a key that also fades the other topics | `sections[...].sentences` |
| Essay | The author’s text, one selectable span per sentence. A paragraph number sits on the left and “OpenAI” or “Amodei” on the right of a sentence the other essay also addresses | `sections[...].blocks`, `sentences` |
| Pane, **Context** | One paragraph and one list. The paragraph explains the sentence: what it means, the background it assumes and how the thing it describes works. A small number follows each phrase a source backs: pointing at it washes the words it covers, and selecting it opens that source under Sources. The list is questions about the sentence, the ones anyone would ask first, each opening to its answer and the answer’s source. Then in grey: a piece of background that matters here, the author’s footnote, and the sentences to read with this one. What the other essay says on the point is one plain paragraph under the list, in grey where it does not take the point up. A term the site defines is marked with a dotted rule where it first occurs, here and in the essay, and the pointer or the keyboard opens its definition | `statement.reading`, `references`, `glossary` |
| Pane, **Timeline** | The dated events the research ties to the sentence, oldest first under year headings, with the essay’s own publication marked in its place. A row opens to its text, what the record does not show, and its sources | `statement.events`, `timeline` |
| Pane, **Sources** | The author’s own links in the sentence. Then the sources behind the explanation, numbered as the paragraph numbers them, each with the phrases it backs and where in it to look. Then what the research found, one fact a row: a short heading, one sentence on what the fact tells you about this sentence, and a word for how it bears on it. A row opens to the fact and its source. Then any source behind an answer. In grey at the foot: facts put aside as repeating a neighbour, what the sources leave open, and what was looked for and not found | `statement.references`, `notes`, `reading.cites`, `reading.questions`, `reading.open`, `reading.searched` |
| Pane, **OpenAI on this** | How the essays stand on the point (the tab reads “OpenAI disagrees” when they conflict), each author’s position in one line, how they differ, and the other author’s sentences | `statement.comparisons` |
| Pane, **Graph** | Across the pane’s width and as tall as its drawing: the claim the sentence makes, what backs it on the left and what it leads to on the right, three claims a group at most. One line under the drawing says the claim in a sentence, or how the claim under the pointer is linked to it | `statement.argument` |
| Compare page | Eighteen points, one row each: the point and each author’s position in a line, grouped with disagreements first. A row opens to how the two differ and the authors’ sentences. Each essay in five sentences, the points by theme and the dated events open from headings at the foot | `comparison`, `synthesis` |
| Reasoning map page | Every claim of both essays and the arrows between them | `graph` |
| Questions page | Every question answered under a sentence, by essay and part, with a filter by kind of reader. A question opens its sentence with the answer open | `search` |
| Background page | What the essays assume you know: fourteen short pieces to read first and eight for people who know one field, each with the sentences where it matters. Then the glossary: every defined term on one row with its definition, opening to the longer account, the source, any meaning that holds at one place only, and every sentence where the term is marked | `primer`, `glossary` |
| Timeline page | Every dated event in order, a bar per month that jumps to it, a filter by kind, and for each event its sources and the sentences it bears on | `timeline` |
| Sources page | All sources, split into the ones an author links and the ones found in research, with a strip showing which sentences each is used for. Sources that only a note cites come last, by site, each opening its notes | `sources` |

**Auto select** follows the sentence on the reading line as the essay scrolls. Selecting a sentence switches to **Manual** and puts the sentence in the address, so a link opens on it. Escape returns to Auto select. The left and right arrow keys step one sentence, `1` to `4` choose a pane tab, and `e` switches essay and lands on the matching passage when there is one.

## Rules the page follows

1. **The essays are printed exactly.** Every character in the essay column comes from the captured source. A section name this site gave an unheaded part (`title_by: "reader"`) appears in the contents column and never inside the essay.
2. **The authors’ words are serif and this site’s words are sans.** A quotation in the pane or on another page keeps the serif face and a rule in its topic’s colour.
3. **The short version first.** A list shows one line per item and opens to the detail. The Compare page, the notes, the events and the sources that only a note cites all work this way.
4. **The pane explains the sentence and never restates it.** The reader is looking at the sentence in the essay. The pane leads with a paragraph written the way an expert would explain the sentence to a smart reader from outside the field: what a term is, how the thing works, what the sentence does in the argument. It is not a list of what the sentence leaves out. A limit that matters is one line under it. Every note names its source, and so does every answer that gives a figure or a date.
5. **A source is never mistaken for one the author cited.** The pane and the Sources page say “Linked by Amodei”, “Linked by OpenAI” or “Added for this site”. A source named in a note is a link to that source and is listed under Sources.
6. **A label is something a person would say.** A stored code never reaches the page: [`web/src/words.ts`](../web/src/words.ts) holds every label. The pane says “On the record”, “Stated by the source”, “With a caveat” and “Unresolved” for the four finding statuses, and “Supported by”, “Examples”, “Caveats”, “Answers” for relations between claims.
7. **One channel per meaning.** Hue is a topic. Amber is the sentence or claim in hand. A finding’s status is a shape and a word. A relation between claims is a group heading in the small graph and a line pattern with a word on the map.
8. **A graph card is a title.** The claim in two sentences, and the reason for each link, are written under the drawing. Lines do not cross cards, and the graph pans and zooms and never scrolls.
9. **A date is as precise as its record.** An event known to the month is printed as a month. An event that was announced and not shown to have happened by the essay’s publication says “Planned”.
10. **A disagreement is called one.** Every comparison has a stance: “They disagree”, “Only Amodei proposes this”, “Only OpenAI proposes this”, “They put it differently” or “They agree”. The two essays are treated the same way: a position is stated by what its author wrote, and where an author does not mention a subject the row says “OpenAI doesn’t mention it” or “Amodei doesn’t mention one”, in grey. A disagreement is filled in ink on the Compare page, in the pane and in the essay’s margin, and comes first wherever comparisons are listed. Neither author argues against the other by name, so each position is stated from that author’s own sentences, which are shown beside it.
11. **The site names who wrote what.** The essays are their authors’. The notes, findings, comparisons and claims were written for this site with AI assistance, and the page says so where they appear.

## Checking a change

```sh
cd web
npm ci
npm run typecheck
npm run dev -- --port 5190
```

Rebuild the data the page reads with `frontier-reader build web/public/data`. Judge the page at 1440×790 and 2560×1313 in both colour schemes, and check a sentence with a footnote and four findings, a sentence with no sources, and the claim with the most neighbours (`#/read/amodei/case-for-pacing.s04`). `npm run topic-colours -- --check` fails when the stored topic colours differ from the computed ones. With Playwright for Python installed, `python3 tools/reader_journey.py http://127.0.0.1:5190` drives the reading view through a reader’s steps and prints the state after each.

12. **Few controls, quiet ones.** The pane is a switch, a stepper, four tabs, one paragraph and one list. A tab carries no count, a list carries no heading that only names it, and nothing is a pill unless it is a control with two states. What is secondary is the same row as what is primary, in grey.
13. **The page talks to the person reading it.** The interface says “you” (“questions you might have”), never “a reader”.
14. **A term is defined where it is used, in the sense it has there.** The glossary lists each term with the forms it takes in running text. Each is marked once a paragraph, in the essays and in this site’s own text, and its definition opens above the word, over text already read. A name is matched only as it is written. A word that is also an ordinary word (“training”, “agency”, “House”) is marked only where it was checked to mean the term. Where a term means something particular in one sentence, the card gives that meaning first. The essays’ own authors and companies are defined on the Background page and never marked.
15. **A claim in an explanation shows its source.** A phrase of the paragraph that states a fact carries a number, and the number leads to the source and the place in it. A sentence that makes two claims has two numbers. The same holds for a research fact: it says what it tells you about the sentence before you open it.
16. **Depth is opened, never added to the first view.** A new kind of material (background, the longer definition, a specialist’s question) joins an existing list as a row in grey or opens from a card. It does not get a tab, a heading or a count of its own.
