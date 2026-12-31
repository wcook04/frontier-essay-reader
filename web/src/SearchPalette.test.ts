import { describe, expect, it } from "vitest";
import { contextCitation } from "./corpus";
import { evidenceRoute, href, parse } from "./router";
import type { CitedRow, DatedEvent, Graph, NoteRef, SearchRow, SourceRow } from "./api";
import { buildSearchIndex, findMatches, words, marked, worthMarking } from "./SearchPalette";
import { questionIndex, filterQuestions, guideIndex } from "./questions/QuestionsPage";
import { passageUrl, SEARCH, sourceGroup } from "./words";

const row: SearchRow = {
  id: "a", edition_id: "amodei", topic_ids: ["control"], terms: ["audit"],
  text: "What does the test cover?", plain_language: "",
  commentary: "The launch came first. The GPT‑6.3 Astra report followed.",
  questions: [
    { q: "Who asked?", a: "The evaluator.", for: "" },
    { q: "Which part?", a: "Look at the scoring rubric.", for: "technical" },
  ],
};

const source = (date: string): SourceRow => ({
  id: date, title: "Astra System Card", date, kind: "system_card", party: "company",
  url: "https://example.com/", essay_of: null, linked_by: [], notes: [], citations: [],
  finding_ids: [], sentence_ids: [], mentioned_in: [],
});

describe("finding questions and their evidence", () => {
  const interview = { ...source("2026"), title: "Buçinca on decisions", notes: [
    { id: "a?2.2", use: "question" as const, sentence_id: "a", number: 2, heading: "Which part?", locator: "7:49–8:18 · scoring" },
    { id: "a?2", use: "question" as const, sentence_id: "a", number: 2, heading: "Which part?", locator: "37:49 · survey" },
  ] };
  const entries = questionIndex([row], [interview]);
  it("orders a post by principle and keeps the original URL for every point", () => {
    const post = { ...source("altman-federal-agency"), notes: [
      { ...interview.notes[0], locator: "Principle 2, safety cases" },
      { ...interview.notes[1], locator: "Principle 3, limits relative to people" },
      { ...interview.notes[1], id: "a?1", number: 1, locator: "Opening, the slowdown" },
    ] };
    const guide = guideIndex(questionIndex([row], [post]), post.id);
    expect(guide.map((each) => each.refs[0].section?.number)).toEqual([0, 3]);
    const [hit] = filterQuestions(guide, words("safety cases"));
    expect(hit.ref?.section?.number).toBe(2);
    expect(guide.flatMap((q) => q.refs.map((r) => r.url))).toEqual([post.url, post.url, post.url]);
    expect(passageUrl(post.id, post.url, "Principle 3")).toBe(post.url);
  });
  it("uses the primary evidence to place an answer in a collection and keeps the exact URL", () => {
    const primary = { ...source("spacex-grok-report"), notes: [
      { ...interview.notes[1], id: "fn-5.s01?2", sentence_id: "fn-5.s01", url: "https://example.com/report" },
    ] };
    const reply = { ...source("musk-grok-reply"), notes: [
      { ...interview.notes[0], id: "fn-5.s01?2.2", sentence_id: "fn-5.s01", url: "https://example.com/reply" },
    ] };
    const all = questionIndex([{ ...row, id: "fn-5.s01" }], [reply, primary]);
    const found = guideIndex(all, "spacex-and-claude");
    expect(found).toHaveLength(1);
    expect(found[0].refs[0]).toMatchObject({ url: primary.notes[0].url, entry: { label: "NYT" } });
    expect(guideIndex(all, "december-2026")).toHaveLength(0);
  });

  it("reads embedded question, supporting and phrase IDs while preferring catalogue overrides", () => {
    const item = { id: "primary", url: "https://example.org/", date: "2026-12-30", title: "Report", publisher: "Publisher", party: "press" as const };
    const context = {
      id: "a", citation_links: { "a?1.3": { source: "alias" }, "a#1": { source: "note" } },
      reading: {
        kind: "fact" as const, other_essay: { relation: "does_not_mention" as const, sentence_ids: [], text: "" },
        questions: [{ q: "Why?", a: "Because.", for: "" as const, locator: "", source: item,
          also: [{ source: { ...item, id: "other" }, locator: "" }, { source: item, locator: "" }] }],
        cites: [{ source: { ...item, id: "phrase" }, start: 0, end: 1, locator: "" }],
      },
    };
    const lookup = (key: string) => contextCitation(context, key)?.source;
    expect(["a?1", "a?1.2", "a?1.3", "a~1", "a#1"].map(lookup))
      .toEqual(["primary", "other", "alias", "phrase", "note"]);
    expect(["b?1", "a~1.1", "a?1.1", "a?1.4", "a?0"].map(lookup)).toEqual(Array(5).fill(undefined));
  });

  it("separates the Desktop FAQ from the earlier Claude Code investigation", () => {
    const desktop = { ...source("claude-umber-finch"), notes: [
      { ...interview.notes[1], locator: "What this means for you, device settings" },
      { ...interview.notes[0], locator: "About this update, account abuse" },
    ] };
    const terminal = { ...source("claude-code-markers"), url: "https://example.com/june", notes: [
      { ...interview.notes[1], id: "a?1", number: 1, locator: "Opening", url: "https://example.com/june" },
    ] };
    const guide = guideIndex(questionIndex([row], [terminal, desktop]), desktop.id, undefined, terminal.id);
    expect(guide.map((each) => each.refs[0].url)).toEqual([desktop.url + "#h_d7cbb09671", terminal.url]);
    expect(filterQuestions(guide, words("account abuse"))[0].ref?.url).toBe(desktop.url + "#h_51ea3572a2");
    expect(passageUrl("openai-safety-cases-december", desktop.url, "Pausing experiments with large teams of agents, dates"))
      .toBe(desktop.url + "#pausing-experiments-with-large-teams-of-agents");
  });
  it("uses paragraph numbers for Amodei and preserves the pilot’s own section links", () => {
    const post = { ...source("amodei-security"), notes: [
      { ...interview.notes[1], locator: "Paragraph 2, security milestones" },
      { ...interview.notes[0], locator: "Paragraph 1, staff transfers" },
      { ...interview.notes[1], id: "a?1", number: 1, locator: "Paragraph 1, the attacks" },
    ] };
    const guide = guideIndex(questionIndex([row], [post]), post.id);
    expect(guide.map((q) => q.refs[0].section?.number)).toEqual(["¶ 1", "¶ 2"]);
    expect(filterQuestions(guide, words("staff transfers"))[0].ref?.url).toBe(post.url);
    expect(passageUrl("anthropic-model-8-pilot", post.url, "Results from the pilot, footnote 3"))
      .toBe(post.url + "#results-from-the-pilot");
  });
  it("links a named article section once per answer and keeps the second passage searchable", () => {
    const article = { ...source("anthropic-expanding-safeguards"), notes: [
      { ...interview.notes[0], locator: "Overview, exceptions" },
      { ...interview.notes[1], locator: "What we’re doing, Figures 1 and 2" },
      { ...interview.notes[1], id: "a?1", number: 1, locator: "Overview, the change in June" },
    ] };
    const guide = guideIndex(questionIndex([row], [article]), article.id);
    expect(guide.map((each) => each.refs[0].section?.number)).toEqual([1, 3]);
    expect(guide[1].refs[0].url).toBe(article.url + "#what-were-doing");
    expect(filterQuestions(guide, words("exceptions"))[0].ref?.url).toBe(article.url + "#overview");
    const other = { ...article, id: "unrelated" };
    expect(guideIndex(questionIndex([row], [other]), other.id)).toEqual([]);
  });
  it("orders nested section labels by the report and distinguishes the dated update", () => {
    const article = { ...source("openai-eim1-sonnet"), notes: [
      { ...interview.notes[1], locator: "§3.1, who decides" },
      { ...interview.notes[1], id: "a?1", number: 1, locator: "§2.5.1.3, replay" },
    ] };
    const guide = guideIndex(questionIndex([row], [article]), article.id);
    expect(guide.map((each) => each.refs[0].section?.number)).toEqual(["§ 2.5.1.3", 3.1]);
    expect(guide[0].refs[0].url).toBe(article.url + "#513-replaying-creative-and-social-exchanges-from-the-incident");
    expect(passageUrl(article.id, article.url, "§2.5.1.30, unknown section")).toBe(article.url);
    expect(passageUrl("openai-eim1", article.url, "Update (December 23, 2026), automatic review"))
      .toBe(article.url + "#update-december-23-2026");
  });
  it("only deep-links a verified heading for its own article and preserves page links", () => {
    const url = "https://example.org/report/";
    const location = "Internet access and safeguards, monitor response";
    expect(passageUrl("openai-eim1", url, location)).toBe(url + "#internet-access-and-safeguards");
    expect(passageUrl("openai-eim1", url, "Unexpected model behaviors")).toBe(url + "#unexpected-model-behaviors");
    expect(passageUrl("openai-eim1", url, "Summary of a different report")).toBe(url);
    expect(passageUrl("openai-eim1", url + "#page=12", location)).toBe(url + "#page=12");
    expect(passageUrl("other", url, location)).toBe(url);
    expect(passageUrl(undefined, url, location)).toBe(url);
  });
  it("keeps Anthropic’s subsection numbers and follows the cited passage when filtering", () => {
    const id = "anthropic-alignment-evaluations";
    const article = { ...source(id), notes: [
      { ...interview.notes[0], locator: "Do our evaluations overstate progress? · Figure 10" },
      { ...interview.notes[1], locator: "Automated auditing, Figure 6" },
      { ...interview.notes[1], id: "a?1", number: 1, locator: "Potential sources of bias in replay evaluations, Figure 3" },
    ] };
    const guide = guideIndex(questionIndex([row], [article]), id);
    expect(guide.map((each) => each.refs[0].section?.number)).toEqual([2.2, 3]);
    const [hit] = filterQuestions(guide, words("Figure 10"));
    expect(hit.ref?.section?.number).toBe(6.1);
    expect(hit.ref?.url).toBe(article.url + "#do-our-evaluations-overstate-progress");
    expect(passageUrl(id, article.url, "Held-out alignment training tasks, Figure 8"))
      .toBe(article.url + "#heldout-alignment-training-tasks");
  });
  it("orders each answer by its own recording and keeps secondary times searchable", () => {
    const timed = { ...interview, notes: [
      ...interview.notes.map((n, i) => ({ ...n, clip: { start: i ? 2269 : 469, end: 2300 }, url: interview.url })),
      { ...interview.notes[0], id: "a?1", number: 1, clip: { start: 0, end: 100 }, url: interview.url, locator: "0:00" },
    ] };
    const other = { ...timed, id: "other", title: "Another speaker" };
    const index = questionIndex([row], [other, timed]);
    const recording = guideIndex(index, timed.id);
    expect(recording.map((each) => each.refs[0].second)).toEqual([0, 2269]);
    expect(filterQuestions(recording, words("7:49"))[0].ref?.id).toBe("a?2.2");
    expect(filterQuestions(recording, words("another speaker"))).toEqual([]);
    expect(guideIndex(index, "unknown")).toEqual([]);
    expect(guideIndex(entries, interview.id)).toEqual([]);
    const path = "#/questions?s=2026&answers=1&e=amodei&find=7%3A49";
    expect(href(parse(path))).toBe(path);
    expect(href(parse("#/questions?s=2026&answers=1&checks=1"))).toBe("#/questions?checks=1");
  });
  it("keeps a PDF answer on its main page while a searched supporting page opens directly", () => {
    const report = { ...source("report"), notes: [
      { ...interview.notes[0], pdf_page: 12, locator: "p. 12, search time", url: "https://example.com/report.pdf#page=12" },
      { ...interview.notes[1], pdf_page: 15, locator: "p. 15, equal budgets", url: "https://example.com/report.pdf#page=15" },
    ] };
    const index = guideIndex(questionIndex([row], [interview, report]), report.id);
    expect(index).toHaveLength(1);
    expect(index[0].refs[0].page).toBe(15);
    expect(filterQuestions(index, words("12"))[0].ref?.url).toBe(report.notes[0].url);
    expect(filterQuestions(index, words("7:49"))).toEqual([]);
  });
  it("keeps unnumbered terms after the paper and can find them on a shared answer", () => {
    const report = { ...source("paper"), notes: [
      { ...interview.notes[1], pdf_page: 20, locator: "p. 20", url: "https://example.com/paper.pdf#page=20" },
    ] };
    const terms = { ...source("terms"), notes: [
      { ...interview.notes[0], id: "a?1", number: 1, locator: "Eligibility", url: "https://example.com/terms" },
      { ...interview.notes[0], locator: "Ownership", url: "https://example.com/terms" },
    ] };
    const all = questionIndex([row], [terms, report]);
    const guide = guideIndex(all, report.id, undefined, terms.id);
    expect(guide.map((q) => q.refs[0].source)).toEqual([report.id, terms.id]);
    expect(filterQuestions(guide, words("ownership"))[0].ref?.source).toBe(terms.id);
    expect(guideIndex(all, report.id)).toHaveLength(1);
  });
  it("links a separate appendix without borrowing its page order or its questions", () => {
    const report = { ...source("report"), notes: [
      { ...interview.notes[1], pdf_page: 7, locator: "p. 7, wages", url: "https://example.com/report.pdf#page=7" },
    ] };
    const appendix = { ...source("methods"), notes: [
      { ...interview.notes[0], pdf_page: 3, locator: "p. 3, controls", url: "https://example.com/methods.pdf#page=3" },
      { ...interview.notes[0], id: "a?1", number: 1, pdf_page: 2, url: "https://example.com/methods.pdf#page=2" },
    ] };
    const all = questionIndex([row], [appendix, report]);
    const guide = guideIndex(all, report.id, appendix.id);
    expect(guide).toHaveLength(1);
    expect(guide[0].refs[0].page).toBe(7);
    expect(guide[0].appendix?.url).toBe(appendix.notes[0].url);
    expect(guideIndex(all, appendix.id).map((entry) => entry.refs[0].page)).toEqual([2, 3]);
    expect(guideIndex(all, report.id)[0].appendix).toBeUndefined();
  });
  it("opens a distinct evidence question without changing numbered questions", () => {
    const check = { q: "Who chose the sample?", a: "Follow the selection procedure.", note_ids: ["a#sample"] };
    const checked = { ...row, check };
    const refs = { ...interview, notes: [...interview.notes,
      { id: "a#sample", sentence_id: "a", use: "note" as const, heading: "Training tasks", locator: "p. 49" },
      { id: "a#other", sentence_id: "a", use: "note" as const, heading: "Separate study", locator: "p. 75" },
    ] };
    expect(questionIndex([checked], [refs])).toEqual(entries);
    const checks = questionIndex([checked], [refs], true);
    expect(filterQuestions(checks, words("sample procedure training 49"))[0]).toMatchObject({ n: "check", ref: { id: "a#sample" } });
    expect(filterQuestions(checks, words("sample study 75"))).toEqual([]);
    const index = buildSearchIndex([checked]);
    expect(findMatches(index, words("sample procedure"))[0].ask).toBe("check");
    expect(findMatches(index, words("sample rubric"))).toEqual([]);
    for (const path of ["#/questions?checks=1&e=openai&find=task", "#/read/amodei/a?q=check",
      "#/read/amodei/a?v=sources&q=check&n=a%23sample"]) expect(href(parse(path))).toBe(path);
  });
  it("keeps the selected answer and its second source", () => {
    const found = filterQuestions(entries, words("Bucinca part rubric 7:49"));
    expect(found).toHaveLength(1);
    expect(found[0]).toMatchObject({ n: 2, showAnswer: true, ref: { id: "a?2.2" } });
    expect(filterQuestions(entries, words("7:49 survey"))).toEqual([]);
    expect(filterQuestions(entries, words("7:49 8:18"))[0].ref?.id).toBe("a?2.2");
    expect(filterQuestions(entries, words("7:49"))[0].ref?.id).toBe("a?2.2");
  });
  it("never borrows a word from a different question", () => {
    expect(findMatches(buildSearchIndex([row]), words("evaluator rubric"))).toEqual([]);
    expect(filterQuestions(entries, words("evaluator rubric"))).toEqual([]);
  });
  it("distinguishes decimal scores and keeps repeated terms in their original order", () => {
    expect(words("12× 12x 90.04%")).toEqual(["12x", "12x", "90.04"]);
    expect(findMatches(buildSearchIndex([{ ...row, text: "190.04 and 90 or 04" }]), words("90.04"))).toEqual([]);
  });
  it("keeps the search and essay in the address and ignores unknown kinds", () => {
    for (const url of ["#/questions?e=openai&find=82.89", "#/questions?for=general&find=7%3A49", "#/questions?for=policy&e=amodei&find=A+%26+B"])
      expect(href(parse(url))).toBe(url);
    expect(href(parse("#/questions?for=constructor&e=unknown"))).toBe("#/questions");
  });
});

describe("locations within a source", () => {
  it("preserves PDF pages and clip starts, including the start of a recording", () => {
    for (const key of ["page=85", "t=469", "t=0"]) {
      const path = "#/sources?s=doc&" + key;
      expect(href(parse(path))).toBe(path);
      expect(href(parse(path + "&from=note&e=day&r=row&ref=2"))).toBe(path);
    }
    expect(href(parse("#/sources?s=doc&page=85&t=0"))).toBe("#/sources?s=doc&page=85");
    expect(href(parse("#/sources?page=7"))).toBe("#/sources");
    for (const key of ["page=0", "t=-1", "t=1.2", "page=5pages", "t="])
      expect(href(parse("#/sources?s=doc&" + key))).toBe("#/sources?s=doc");
  });
});

describe("questions on a comparison", () => {
  it("keeps a question attached to one blue link", () => {
    for (const view of ["compare", "map"]) {
      const path = "#/" + view + "?r=limits&pair=cap%3Epolicy&test=1";
      expect(href(parse(path))).toBe(path);
      expect(href(parse("#/" + view + "?r=limits&test=1"))).toBe("#/" + view + "?r=limits");
    }
    expect(href(parse("#/map?c=cap&r=limits&pair=cap%3Epolicy&test=1"))).toBe("#/map?c=cap");
  });
});

describe("following a link within one essay", () => {
  it("reserves the neighbour and its evidence for the Links tab", () => {
    const path = "#/map?c=first&v=links&link=second&n=example%231";
    expect(href(parse(path))).toEqual(path);
    expect(href(parse("#/map?c=first&v=links&n=orphan"))).toBe("#/map?c=first&v=links");
    expect(href(parse("#/map?c=first&v=evidence&link=other&n=note"))).toBe("#/map?c=first&v=evidence&n=note");
    expect(href(parse("#/map?r=test&link=other"))).toBe("#/map?r=test");
  });
  it("matches a link and the comment on it together and opens that link", () => {
    const claim = { title: "Review", text: "Staff check the report.", kind: "proposal", topic_ids: [], sentence_ids: ["s"] };
    const graph: Graph = { theses: ["second"], nodes: { first: claim, second: claim }, comparisons: [],
      edges: [{ from: "first", to: "second", relation: "supports", note_id: "s#1",
        reads_as: "The wait helps.", why: "The wait helps.", commentary: "When did the evaluator get access?",
        basis: "reconstructed", stated_in: [], inferred_from: ["s"] }] };
    const hits = findMatches(buildSearchIndex([], [], [], graph), words("wait evaluator"));
    expect(hits).toHaveLength(1);
    expect(hits[0].entry).toMatchObject({ target: { view: "map", claim: "first", panel: "links", link: "second" } });
  });
});

describe("arguments on the map", () => {
  it("distinguishes two positions by the same authors on the same claim", () => {
    const voice = { catalog_id: "paper", who: "Pat", source_title: "Study", locator: "Section 3", date: "2026",
      url: "https://example.com/", role: "Author" };
    const index = buildSearchIndex([], [], [], { edges: [], theses: [], comparisons: [], nodes: {
      scores: { title: "Scores", kind: "premise", text: "Progress", sentence_ids: ["s"], topic_ids: ["t"],
        case_for: [{ ...voice, id: "scores:for:paper", says: "Sharing helps." }],
        case_against: [{ ...voice, id: "scores:against:paper", says: "Overfitting matters." }],
        assessment: [{ text: "The results diverge." }] },
    } });
    const first = (s: string) => findMatches(index, words(s))[0].entry;
    expect(first("Pat sharing")).toHaveProperty("target.voice", "scores:for:paper");
    expect(first("Pat overfitting")).toHaveProperty("target.voice", "scores:against:paper");
    expect(first("results diverge")).toHaveProperty("target.panel", "evidence");
    expect(findMatches(index, words("sharing overfitting"))).toHaveLength(0);
    for (const path of ["#/map?c=scores&v=evidence&case=scores%3Afor%3Apaper",
      "#/sources?s=paper&case=scores%3Aagainst%3Apaper"]) expect(href(parse(path))).toBe(path);
    expect(href(parse("#/map?c=x&v=evidence&n=note&case=other"))).toBe("#/map?c=x&v=evidence&n=note");
    expect(href(parse("#/sources?s=paper&t=0&case=other"))).toBe("#/sources?s=paper&t=0");
  });
});

describe("timeline citations", () => {
  it("keeps earlier EIM1 searches working with the published model name", () => {
    const event = { id: "day", title: "OpenAI pauses EIM-1", text: "The incident.", limit: "" } as DatedEvent;
    const index = buildSearchIndex([], [], [event]);
    expect(words("eim1")).toEqual(words("EIM-1"));
    expect(findMatches(index, words("EIM1"))[0].entry).toHaveProperty("event.id", "day");
  });

  it("round trips the key selection with dates, searches, sentences and cited passages", () => {
    for (const path of ["#/timeline?key=1", "#/timeline?key=1&find=two+dates&kind=action&later=1&e=wait&s=sentence",
      "#/timeline?key=1&e=september&r=pauses&ref=5&pair=a%3Eb"]) {
      expect(parse(path)).toHaveProperty("keyOnly", true);
      expect(href(parse(path))).toBe(path);
    }
    expect(href(parse("#/timeline?key=0"))).toBe("#/timeline");
  });

  it("finds the reason for selecting an event without adding a second result", () => {
    const event = { id: "day", title: "A lab pauses", text: "The reason.", limit: "" } as DatedEvent;
    const index = buildSearchIndex([], [], [event], undefined, {}, { day: "A lab paused before release." });
    expect(findMatches(index, words("lab"))).toHaveLength(1);
    expect(findMatches(index, words("before release"))[0].entry).toHaveProperty("event.id", "day");
  });

  it("keeps later evidence separate from comparison passages and remembers filters", () => {
    const path = "#/timeline?find=two+dates&kind=action&later=1&e=wait&s=sentence";
    expect(href(parse(path))).toBe(path);
    expect(href(parse("#/timeline?later=1&r=wait&kind=constructor"))).toBe("#/timeline?r=wait");
    const index = buildSearchIndex([], [], [], undefined, {
      wait: { date: "2026-12-10", title: "Did the wait apply?", text: "Look for two dates.", source_indices: [1] },
    });
    for (const phrase of ["wait apply", "two dates"]) {
      expect(findMatches(index, words(phrase))[0].entry).toHaveProperty("target", {
        view: "timeline", later: true, event: "wait",
      });
    }
  });

  it("keeps the source number within the event and comparison", () => {
    const path = "#/timeline?e=september&r=pauses&ref=5";
    expect(href(parse(path))).toBe(path);
    expect(href(parse("#/timeline?r=pauses&ref=5"))).toBe("#/timeline?r=pauses");
    expect(href(parse("#/timeline?e=day&r=point&ref=0"))).toBe("#/timeline?e=day&r=point");
    expect(href(parse("#/timeline?e=day&s=text&r=point&ref=4"))).toBe("#/timeline?e=day&s=text");
  });
});

describe("finding a passage", () => {
  const index = buildSearchIndex([row, { ...row, id: "b", text: "Astra" }], [source("2025"), source("2026")]);
  it("orders exact essay matches before source titles and explanations", () => {
    const hits = findMatches(index, words("Astra"));
    expect(hits.map((hit) => hit.fields[0].label)).toEqual([SEARCH.author, SEARCH.source, SEARCH.source, SEARCH.commentary]);
    expect(hits[1].entry).toHaveProperty("source.id", "2026");
  });
  it("keeps the matching passage across punctuation and case changes", () => {
    const match = findMatches(index, words("GPT-6.3 astra"))[0];
    expect(match.fields[0].text).toBe(row.commentary);
  });
  it("opens the correct answer, even when the query also needs its question", () => {
    const [match] = findMatches(index, words("part rubric"));
    expect(match.ask).toBe(2);
    expect(match.fields.map((field) => field.label)).toEqual([SEARCH.question, SEARCH.answer]);
    expect(findMatches(index, words("scoring rubric"))[0].ask).toBe(2);
    expect(findMatches(index, words("rubric missing"))).toEqual([]);
    expect(findMatches(index, words("..."))).toEqual([]);
  });
});

it("groups publications by issuer and keeps bills under law", () => {
  expect(sourceGroup("system_card", "company").id).toBe("company");
  expect(sourceGroup("research_report", "company").id).toBe("company");
  expect(sourceGroup("research_report", "academic").id).toBe("independent");
  expect(sourceGroup("video", "press").id).toBe("press");
  expect(sourceGroup("legislation", "government").id).toBe("law");
  expect(sourceGroup("unknown").id).toBe("other");
});

describe("following a source", () => {
  const note: NoteRef = { use: "note", sentence_id: "a", heading: "Checking who owns a process", id: "a#check" };
  const secondary: CitedRow = {
    id: "entry", title: "An external review", url: "https://example.com/report", publisher: "Lab",
    kind: "report", party: "academic", date: "2026", sentence_ids: ["a"], notes: [note],
  };
  it("resolves the three types of citation and preserves fragment characters", () => {
    const question: NoteRef = { ...note, use: "question", number: 5, id: "a?5" };
    const phrase: NoteRef = { ...note, use: "phrase", number: 2, id: "a~2" };
    expect(href(evidenceRoute("amodei", note))).toBe("#/read/amodei/a?v=sources&n=a%23check");
    expect(href(evidenceRoute("openai", question))).toBe("#/read/openai/a?q=5");
    expect(href(evidenceRoute("openai", phrase))).toBe("#/read/openai/a?v=sources&cite=2");
    for (const ref of [note, question, phrase]) {
      const route = evidenceRoute("amodei", ref);
      expect(parse(href(route))).toMatchObject(route);
      const back = { view: "sources" as const, source: secondary.id, from: ref.id };
      expect(parse(href(back))).toEqual(back);
    }
  });
  it("opens secondary records, research notes and timeline titles", () => {
    const event: DatedEvent = {
      id: "update", title: "An assessment is published", start: "2026-12", end: "", actor: "Lab",
      public: "", kind: "publication", planned: false, text: "", limit: "", sources: [], sentences: ["a"], context: [],
    };
    const entries = buildSearchIndex([row], [secondary], [event]);
    expect(findMatches(entries, words("external review"))[0].entry).toHaveProperty("source.id", secondary.id);
    expect(findMatches(entries, words("owns a process"))[0].entry).toHaveProperty("note.id", note.id);
    expect(findMatches(entries, words("assessment is published"))[0].entry).toHaveProperty("event.id", event.id);
  });
  it("finds evidence by its contents and opens the answer for an additional locator", () => {
    const item = { ...row, notes: [{ id: note.id, text: "The assistant closed Excel", tells: "Check permission first" }] };
    const other: NoteRef = { ...note, use: "question", id: "a?2.2", number: 2, locator: "Appendix on reviewer error" };
    const index = buildSearchIndex([item], [{ ...secondary, notes: [note, other] }]);
    for (const query of ["closed Excel", "permission first", "process Excel"])
      expect(findMatches(index, words(query))[0].entry).toHaveProperty("note.id", note.id);
    const [match] = findMatches(index, words("reviewer error"));
    expect(match.fields[0].label).toBe(SEARCH.locator);
    expect(match.entry).toHaveProperty("note.id", "a?2.2");
    expect(href(evidenceRoute("amodei", other))).toBe("#/read/amodei/a?q=2");
  });
  it("ignores malformed links and invalid citation numbers", () => {
    expect(parse("#/read/amodei/%ef?q=-1&cite=2.5")).toMatchObject({ view: "read", ask: undefined, cite: undefined });
  });
});

describe("following an argument", () => {
  it("keeps the comparison, event or selected map note across refreshes", () => {
    for (const url of ["#/read/openai/a?v=compare&r=wait", "#/read/amodei/b?v=timeline&e=trial",
      "#/read/openai/a?v=sources&r=wait", "#/read/amodei/b?c=safeguards&r=wait",
      "#/map?c=duration&v=evidence&n=b%23first", "#/map?c=duration&v=links"]) {
      expect(href(parse(url))).toBe(url);
    }
    expect(href(parse("#/read/openai/a?r=wait&e=trial"))).toBe("#/read/openai/a?r=wait");
    expect(href(parse("#/read/openai?r=wait"))).toBe("#/read/openai");
    expect(href(parse("#/map?c=duration&v=links&n=wrong"))).toBe("#/map?c=duration&v=links");
  });

  it("carries a cited passage through a source and back to the same pair", () => {
    for (const url of [
      "#/timeline?r=pauses&pair=small%3Epause",
      "#/timeline?e=day&r=pauses&ref=3&pair=small%3Epause",
      "#/sources?s=report&e=day&r=pauses&ref=3&pair=small%3Epause",
      "#/map?r=pauses&pair=small%3Epause&context=1",
    ]) expect(href(parse(url))).toBe(url);
    expect(href(parse("#/map?r=pauses&context=1"))).toBe("#/map?r=pauses");
    expect(href(parse("#/sources?s=report&r=pauses&ref=2"))).toBe("#/sources?s=report");
    expect(href(parse("#/sources?s=report&from=a&e=day&r=pauses&ref=2"))).toBe("#/sources?s=report&from=a");
    expect(href(parse("#/timeline?s=text&r=wait&pair=a%3Eb"))).toBe("#/timeline?s=text");
  });

  it("keeps a selected pair inside its comparison only", () => {
    for (const route of ["compare?r=wait", "read/amodei/a?v=compare&r=wait", "map?r=wait"]) {
      const url = "#/" + route + "&pair=delay%3Epause";
      expect(href(parse(url))).toBe(url);
    }
    expect(href(parse("#/map?c=a&r=wait&pair=delay%3Epause"))).toBe("#/map?c=a");
    expect(href(parse("#/compare?pair=delay%3Epause"))).toBe("#/compare");
    expect(href(parse("#/read/openai?r=wait&pair=delay%3Epause"))).toBe("#/read/openai");
  });

  it("distinguishes a claim, an editorial comparison and a dated record", () => {
    const note = { id: "a#1", sentence_id: "a", heading: "Research", publisher: "Lab", url: "https://example.com/", locator: "p. 1" };
    const index = buildSearchIndex([], [], [{
      id: "rollout", start: "2026", title: "A report", text: "The experiment began", limit: "No date for staff access",
      actor: "Lab", public: "", end: "", planned: false, sentences: [], context: [], sources: [], kind: "publication",
    }], {
      nodes: { timing: { title: "Deciding when to start", text: "A lab waits for a review", kind: "proposal",
        sentence_ids: ["a"], topic_ids: ["wait"] } }, edges: [], theses: [],
      comparisons: [{ id: "wait", title: "How long should a lab wait?", topic_id: "wait", crux: "A threshold could be met immediately",
        sides: { amodei: ["a"], openai: ["b"] }, short: { amodei: "Wait", openai: "Check" },
        pairs: [{ id: "delay>pause", label: "Which experiment", reading: "A smaller project continued.",
          test: { question: "What marked the restart?", reason: "Look at the first job.", notes: { amodei: note, openai: { ...note, id: "b#1", sentence_id: "b" } } },
          titles: { amodei: "Delay", openai: "Pause" }, sides: { amodei: ["a"], openai: ["b"] }, claims: { amodei: "delay", openai: "pause" } }],
        stance: "differently", answer: { amodei: "Fixed time", openai: "Check safeguards" },
        elsewhere: [{ edition: "amodei", event_id: "rollout", title: "A report", start: "2026", url: "https://example.com/",
          text: "The rule excluded earlier deployments", pair_ids: ["delay>pause"], source_index: 2, locator: "Figure 23" },
          { edition: "openai", event_id: "rollout", title: "A report", start: "2026", url: "https://example.com/",
            text: "Approved larger batches", locator: "Figure 48" }] }],
    });
    const first = (s: string) => findMatches(index, words(s))[0].entry;
    expect(first("deciding when")).toHaveProperty("target.claim", "timing");
    expect(first("met immediately")).toHaveProperty("target.row", "wait");
    expect(first("which experiment")).toHaveProperty("target.pair", "delay>pause");
    expect(first("smaller project")).toHaveProperty("target.row", "wait");
    expect(first("restart first job")).toHaveProperty("target", {
      view: "compare", row: "wait", pair: "delay>pause", test: true,
    });
    expect(first("earlier deployments")).toHaveProperty("target", {
      view: "timeline", row: "wait", event: "rollout", ref: 3, pair: "delay>pause",
    });
    expect(first("earlier figure 23")).toHaveProperty("target.ref", 3);
    expect(findMatches(index, words("earlier batches"))).toHaveLength(0);
    expect(first("staff access")).toHaveProperty("event.id", "rollout");
  });
});

describe("the Graph tab beside the essay", () => {
  it("opens for a claim named in the address and keeps old claim addresses as they were", () => {
    expect(parse("#/read/amodei/b?c=safeguards")).toMatchObject({ pane: "graph", claim: "safeguards" });
    expect(href(parse("#/read/amodei/b?c=safeguards"))).toBe("#/read/amodei/b?c=safeguards");
    expect(href(parse("#/read/amodei/b?v=graph"))).toBe("#/read/amodei/b?v=graph");
    expect(parse("#/read/amodei/b")).toMatchObject({ pane: "notes" });
  });
  it("drops a claim under another tab", () => {
    expect(href(parse("#/read/amodei/b?v=sources&c=safeguards"))).toBe("#/read/amodei/b?v=sources");
  });
});

describe("searching for an author's phrase", () => {
  const claim = { title: "Good practice spreads", text: "Rivals copy it.", kind: "premise" as const, topic_ids: ["t"], sentence_ids: ["a"] };
  const graph = { theses: [], edges: [], comparisons: [], nodes: { spread: claim } } as unknown as Graph;
  it("finds the claim made in the sentence, under its own title", () => {
    const index = buildSearchIndex([{ ...row, text: "We call this a Race to the Top." }], [], [], graph);
    const hits = findMatches(index, words("race to the top"));
    const hit = hits.find((each) => "target" in each.entry)!;
    expect(hit.entry).toMatchObject({ title: "Good practice spreads", target: { view: "map", claim: "spread" } });
    expect(hit.fields[0]).toMatchObject({ essay: true, text: "We call this a Race to the Top." });
  });
  it("leaves the claim findable by its title before the sentences have loaded", () => {
    expect(findMatches(buildSearchIndex([], [], [], graph), words("practice spreads"))).toHaveLength(1);
  });
  it("marks the telling words of a phrase, at the start of a word where it can", () => {
    expect(worthMarking(words("race to the top"))).toEqual(["race", "top"]);
    expect(worthMarking(words("to the"))).toEqual(["to", "the"]);
    const parts = ["", "Stop", " the ", "race", " to the ", "top", ""];
    expect(marked(parts, words("race to the top"))).toEqual([false, false, false, true, false, true, false]);
    expect(marked(["", "Stop", ""], ["top"])).toEqual([false, true, false]);
  });
});
