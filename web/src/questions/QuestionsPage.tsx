// Every question answered under a sentence, in reading order. A question is a link to its
// sentence with the answer open. The kinds of reader (economics, law, security and so on) are a
// filter: a question with no kind is one any reader would ask.

import { useMemo, useSyncExternalStore } from "react";
import { Disclosure } from "../compare/Disclosure";
import type { CitedRow, EditionId, ReaderKind, SearchRow, SourceRow } from "../api";
import { useCited, useCorpus, useSearchRows, useSources } from "../corpus";
import { href, navigate, type QuestionKey, type Route } from "../router";
import { excerpt, includesTerm, words } from "../SearchPalette";
import { OutGlyph } from "../read/glyphs";
import { placeLabels, sentenceLabel } from "../sources/where";
import { articleSection, EVIDENCE, INTERVIEWS, type ReadingGuide, QUESTIONS, READER, REPORTS, SEARCH } from "../words";
import "./questions.css";

const KINDS: ReaderKind[] = ["", ...Object.keys(READER) as ReaderKind[]];
const GUIDES: ReadingGuide[] = [...Object.values(INTERVIEWS), ...REPORTS];
const SIDES: EditionId[] = ["amodei", "openai"];

interface Reference {
  id: string;
  source: string;
  text: string;
  terms: string;
  second?: number;
  page?: number;
  section?: ReturnType<typeof articleSection>;
  url?: string;
}

interface Asked {
  sid: string;
  edition: EditionId;
  n: QuestionKey;
  q: string;
  a: string;
  for: ReaderKind;
  topic: string;
  question: string;
  answer: string;
  refs: Reference[];
  appendix?: Reference;
}

export function questionIndex(rows: SearchRow[], sources: (SourceRow | CitedRow)[], checks = false): Asked[] {
  const refs = new Map<string, Reference[]>();
  for (const source of sources) {
    for (const note of source.notes) {
      if (checks ? note.use !== "note" : note.use !== "question" || !note.number) continue;
      const key = checks ? note.id : `${note.sentence_id}?${note.number}`;
      const text = ["publisher" in source && source.publisher, source.title, checks && note.heading, note.locator].filter(Boolean).join(" · ");
      const list = refs.get(key) ?? [];
      const section = articleSection(source.id, note.locator);
      const url = section ? source.url + "#" + section.fragment : note.url;
      list.push({ id: note.id, source: source.id, second: note.clip?.start, page: note.pdf_page, section, url, text, terms: words(text).join(" ") });
      refs.set(key, list);
    }
  }
  if (checks) return rows.flatMap((row): Asked[] => {
    const item = row.check;
    if (!item) return [];
    return [{
      sid: row.id, edition: row.edition_id, n: "check", topic: row.topic_ids[0], for: "",
      q: item.q, a: item.a, question: words(item.q).join(" "), answer: words(item.a).join(" "),
      refs: item.note_ids.flatMap((id) => refs.get(id) ?? []),
    }];
  });
  return rows.flatMap((row) => row.questions.map((item, i) => ({
    ...item, sid: row.id, edition: row.edition_id, n: i + 1, topic: row.topic_ids[0],
    question: words(item.q).join(" "), answer: words(item.a).join(" "),
    refs: refs.get(`${row.id}?${i + 1}`) ?? [],
  })));
}

// Count each answer once per document. Its primary citation sets the order,
// even when an earlier page or clip supplies supporting evidence.
// A linked document without pages or timestamps follows the numbered passages.
const position = (ref: Reference) => ref.page ?? ref.second ?? ref.section?.number ?? Number.MAX_SAFE_INTEGER;

export function guideIndex(index: Asked[], source: string, appendixId?: string, supplementId?: string) {
  return index.flatMap((each) => {
    const refs = each.refs.filter((r) => r.url && (
      (r.source === source && (r.page !== undefined || r.second !== undefined || r.section)) || r.source === supplementId
    ));
    if (!refs.length) return [];
    const primary = refs.findIndex((r) => r.id === each.sid + "?" + each.n);
    if (primary > 0) refs.unshift(...refs.splice(primary, 1));
    // The appendix is a separate PDF. Its page numbers must never reorder the report.
    const appendix = appendixId ? each.refs.find((r) => r.source === appendixId && r.page && r.url) : undefined;
    return [{ ...each, refs, appendix }];
  }).sort((a, b) => position(a.refs[0]) - position(b.refs[0]));
}

function matches(terms: string, word: string) {
  return /^\d+$/.test(word) ? ` ${terms} `.includes(` ${word} `) : includesTerm(terms, word);
}

// A match can span one question, its answer and one cited passage.
export function filterQuestions(index: Asked[], tokens: string[]) {
  return index.flatMap((each) => {
    const rest = tokens.filter((word) => !matches(each.question, word));
    const fromSource = rest.filter((word) => !matches(each.answer, word));
    const ref = fromSource.length ? each.refs.find((r) => fromSource.every((word) => matches(r.terms, word))) : undefined;
    if (fromSource.length && !ref) return [];
    return [{ ...each, showAnswer: rest.length > fromSource.length, ref }];
  });
}

const narrow = () => window.matchMedia("(max-width: 42em)");
function watchWidth(change: () => void) {
  const query = narrow();
  query.addEventListener("change", change);
  return () => query.removeEventListener("change", change);
}

function GuideLinks({ source, answers }: { source?: string; answers: boolean }) {
  const compact = useSyncExternalStore(watchWidth, () => narrow().matches);
  const links = (
    <nav className="qsp__guides" aria-label={QUESTIONS.guide}>
      <a aria-current={!source ? "page" : undefined} href={href({ view: "questions" })}>{QUESTIONS.allQuestions}</a>
      {GUIDES.map((item) => (
        <a key={item.source} aria-current={item.source === source ? "page" : undefined}
          href={href({ view: "questions", source: item.source, answers })}>{item.title}</a>
      ))}
    </nav>
  );
  return compact ? <Disclosure key={source} label={QUESTIONS.guide}>{links}</Disclosure> : links;
}

export function QuestionsPage({ route }: { route: Route }) {
  const corpus = useCorpus();
  const rows = useSearchRows(true);
  const sources = useSources();
  const cited = useCited();
  const source = route.view === "questions" ? route.source : undefined;
  const answers = route.view === "questions" && !!route.answers;
  const checks = route.view === "questions" && !!route.checks;
  const reader = route.view === "questions" ? route.reader : undefined;
  const only = route.view === "questions" ? route.edition : undefined;
  const query = route.view === "questions" ? route.find ?? "" : "";
  const tokens = useMemo(() => words(query), [query]);
  const documents = useMemo(() => [...(sources ?? []), ...(cited ?? [])], [sources, cited]);
  const document = documents.find((item) => item.id === source);
  const guide = GUIDES.find((item) => item.source === source);
  const article = guide?.article && documents.find((item) => item.id === guide.article);
  const report = !!guide?.article || document?.locations?.some((location) => "page" in location);
  const all = useMemo(() => {
    const index = questionIndex(rows ?? [], documents, checks);
    return source ? guideIndex(index, source, guide?.appendix, guide?.supplement?.source) : index;
  }, [rows, documents, checks, source, guide]);
  const hits = useMemo(() => filterQuestions(all, tokens), [all, tokens]);
  // Counts show how many questions each button would reveal with the
  // other filter and search term left in place.
  const withinEssay = hits.filter((each) => !only || each.edition === only);
  const withinKind = hits.filter((each) => reader === undefined || each.for === reader);
  const shown = withinKind.filter((each) => !only || each.edition === only);
  const counts = new Map<ReaderKind, number>();
  for (const each of withinEssay) counts.set(each.for, (counts.get(each.for) ?? 0) + 1);
  const loading = !rows || ((!!source || tokens.length > 0) && (!sources || !cited));
  const filtered = !!query || reader !== undefined || !!only;
  const go = (next: { answers?: boolean; checks?: boolean; reader?: ReaderKind; edition?: EditionId; find?: string }) =>
    navigate({ view: "questions", source, answers, checks, reader, edition: only, find: query, ...next }, { replace: true });

  return (
    <div className="page qsp">
      <h1 className="page__title">{source ? guide?.title ?? document?.title ?? QUESTIONS.guide : QUESTIONS.title}</h1>
      {source ? (
        <p className="page__lede">
          {guide?.intro && guide.intro + " "}
          {guide?.sections ? QUESTIONS.sectionHelp : report ? QUESTIONS.reportHelp : QUESTIONS.guideHelp}
        </p>
      ) : rows && <p className="page__lede">{checks ? QUESTIONS.checkIntro(all.length) : QUESTIONS.intro(all.length)}</p>}
      <GuideLinks source={source} answers={answers} />

      <div className="qsp__tools">
        <label className="qsp__filter">
          <span>{QUESTIONS.search}</span>
          <input type="search" value={query} onChange={(event) => go({ find: event.target.value })} placeholder={QUESTIONS.hint} />
        </label>
        <div className="seg" role="group" aria-label={QUESTIONS.essay}>
          <button type="button" className="seg__side" aria-pressed={!only} onClick={() => go({ edition: undefined })}>
            {QUESTIONS.both} <span className="count">{withinKind.length}</span>
          </button>
          {SIDES.map((id) => (
            <button key={id} type="button" className="seg__side" aria-pressed={only === id} onClick={() => go({ edition: only === id ? undefined : id })}>
              {corpus.short(id)} <span className="count">{withinKind.filter((q) => q.edition === id).length}</span>
            </button>
          ))}
        </div>
        <div className="seg" role="group" aria-label={QUESTIONS.mode}>
          {source ? <>
            <button type="button" className="seg__side" aria-pressed={!answers} onClick={() => go({ answers: false })}>
              {QUESTIONS.prompts}
            </button>
            <button type="button" className="seg__side" aria-pressed={answers} onClick={() => go({ answers: true })}>
              {QUESTIONS.together}
            </button>
          </> : <>
            <button type="button" className="seg__side" aria-pressed={!checks} onClick={() => go({ checks: false })}>
              {QUESTIONS.answers}
            </button>
            <button type="button" className="seg__side" aria-pressed={checks} onClick={() => go({ checks: true, reader: undefined })}>
              {QUESTIONS.checks}
            </button>
          </>}
        </div>
        {!source && !checks && <div className="seg" role="group" aria-label={QUESTIONS.reader}>
          <button type="button" className="seg__side" aria-pressed={reader === undefined} onClick={() => go({ reader: undefined })}>
            {QUESTIONS.all} <span className="count">{withinEssay.length}</span>
          </button>
          {KINDS.filter((kind) => counts.has(kind) || reader === kind).map((kind) => (
            <button key={kind} type="button" className="seg__side" aria-pressed={reader === kind} title={kind ? QUESTIONS.for(READER[kind]) : QUESTIONS.generalHint} onClick={() => go({ reader: reader === kind ? undefined : kind })}>
              {kind ? READER[kind] : QUESTIONS.general} <span className="count">{counts.get(kind) ?? 0}</span>
            </button>
          ))}
        </div>}
      </div>
      {(source || filtered || loading) && (
        <div className="qsp__status">
          <span role="status">{loading ? QUESTIONS.loading : shown.length ? QUESTIONS.found(shown.length) : QUESTIONS.empty}</span>
          {document && <>
            <a href={href({ view: "sources", source: document.id })}>{QUESTIONS.sourceLink}</a>
            {article && <a className="out" href={article.url} target="_blank" rel="noopener">{QUESTIONS.article}<OutGlyph /></a>}
            <a className="out" href={document.url} target="_blank" rel="noopener">{guide?.sections ? QUESTIONS.article : report ? QUESTIONS.viewReport : QUESTIONS.play}<OutGlyph /></a>
          </>}
          {filtered && <button type="button" className="textlink" onClick={() => go({ reader: undefined, edition: undefined, find: undefined })}>{QUESTIONS.reset}</button>}
        </div>
      )}

      {!loading && source && <GuideQuestions guide={guide} shown={shown} answers={answers} tokens={tokens} />}
      {!loading && !source && SIDES.filter((id) => !only || only === id).map((id) => {
        const edition = corpus.editions[id];
        const mine = shown.filter((each) => each.edition === id);
        if (!mine.length) return null;
        const places = placeLabels(edition);
        // Group by the essay's parts, in reading order; the footnotes come last.
        const groups = new Map<string, { title: string; rows: typeof shown }>();
        for (const each of mine) {
          const section = edition.sectionOf(each.sid);
          const key = section?.id ?? "footnotes";
          if (!groups.has(key)) groups.set(key, { title: section?.title ?? QUESTIONS.parts, rows: [] });
          groups.get(key)!.rows.push(each);
        }
        return (
          <section key={id} className="qsp__essay">
            <h2 className="page__h2">
              {edition.info.title} <span className="qsp__by">{corpus.short(id)}</span> <span className="count num">{mine.length}</span>
            </h2>
            {[...groups].map(([key, group]) => (
              <div key={key} className="qsp__group">
                <h3 className="qsp__part">{group.title}</h3>
                <ul className="qsp__list">
                  {group.rows.map((each) => (
                    <li key={`${each.sid}?${each.n}`}>
                      <a className="qsp__row" href={href({ view: "read", edition: id, sentence: each.sid, pane: "notes", ask: each.n })} title={edition.text(each.sid)}>
                        <span className="qsp__place num">
                          <span className="topic__dot" data-tone={each.topic} />
                          {places.get(each.sid)}
                        </span>
                        <span className="qsp__q">
                          {tokens.length ? excerpt(each.q, tokens, true) : each.q}
                          {each.showAnswer && <span className="qsp__answer"><strong>{SEARCH.answer} </strong>{excerpt(each.a, tokens)}</span>}
                        </span>
                        {each.for && <span className="qsp__for">{READER[each.for]}</span>}
                      </a>
                      {each.ref && (
                        <a className="qsp__source" title={EVIDENCE.open} href={href({ view: "sources", source: each.ref.source, from: each.ref.id })}>
                          <strong>{SEARCH.source} </strong>{excerpt(each.ref.text, tokens)}
                        </a>
                      )}
                    </li>
                  ))}
                </ul>
              </div>
            ))}
          </section>
        );
      })}
    </div>
  );
}

function GuideQuestions({ guide, shown, answers, tokens }: {
  guide?: ReadingGuide; shown: ReturnType<typeof filterQuestions>; answers: boolean; tokens: string[];
}) {
  const corpus = useCorpus();
  const parts = guide?.parts ? [...guide.parts].reverse() : [];
  const groups = new Map<string, typeof shown>();
  // A search may pick out a supporting passage. Show its actual location.
  const passage = (each: typeof shown[number]) => each.ref ?? each.refs[0];
  for (const each of [...shown].sort((a, b) => position(passage(a)) - position(passage(b)))) {
    const ref = passage(each);
    const part = ref.source === guide?.supplement?.source ? guide.supplement.title
      : ref.section?.title ?? parts.find(([start]) => start <= position(ref))?.[1] ?? (ref.page ? QUESTIONS.pageOrder : QUESTIONS.inOrder);
    if (!groups.has(part)) groups.set(part, []);
    groups.get(part)!.push(each);
  }
  return Array.from(groups, ([part, items]) => (
    <section key={part} className="qsp__group qsp__recording">
      <h2 className="qsp__part">{part}</h2>
      <ul className="qsp__list">
        {items.map((each) => {
          const ref = passage(each);
          const supplement = ref.source === guide?.supplement?.source ? guide.supplement : undefined;
          const label = ref.section ? QUESTIONS.section(ref.section.number)
            : supplement ? supplement.label : ref.page ? QUESTIONS.page(ref.page) : EVIDENCE.time(position(ref));
          const accessible = supplement || ref.section ? ref.text : ref.page ? EVIDENCE.page(ref.page) : EVIDENCE.playTime(label);
          const edition = corpus.editions[each.edition];
          return (
            <li key={each.sid + "?" + each.n} className="qsp__clip">
              <a className="qsp__place num out" href={ref.url} aria-label={accessible}
                title={ref.text} target="_blank" rel="noopener">{label}<OutGlyph /></a>
              <div>
                <a className="qsp__row" href={href({ view: "read", edition: each.edition, sentence: each.sid, pane: "notes", ask: each.n })}
                  title={edition.text(each.sid)}>
                  <span className="qsp__q">{tokens.length ? excerpt(each.q, tokens, true) : each.q}</span>
                  <span className="qsp__place">
                    <span className="topic__dot" data-tone={each.topic} />
                    {corpus.short(each.edition)} {sentenceLabel(edition, each.sid)}
                  </span>
                </a>
                {(answers || each.showAnswer) && <p className="qsp__answer">
                  {tokens.length ? excerpt(each.a, tokens, answers) : each.a}
                  {each.appendix?.page && <>{" "}
                    <a className="qsp__place out" href={each.appendix.url} title={each.appendix.text} target="_blank" rel="noopener">
                      {QUESTIONS.appendixPage(each.appendix.page)}<OutGlyph />
                    </a>
                  </>}
                </p>}
              </div>
            </li>
          );
        })}
      </ul>
    </section>
  ));
}
