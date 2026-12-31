// Every question answered under a sentence, folded by the part of the essay and then by the paragraph
// that prompted it. A question is a link to its sentence with the answer open. The kinds of reader
// (economics, law, security and so on) are a filter: a question with no kind is one any reader would
// ask. A search shows every match, open.

import { useMemo, type ReactNode } from "react";
import { Disclosure } from "../compare/Disclosure";
import { Fold } from "../compare/Fold";
import { closeRow, useEscape, useFolds } from "../compare/place";
import type { CitedRow, EditionId, ReaderKind, SearchRow, SourceRow } from "../api";
import { useCited, useCorpus, useSearchRows, useSources } from "../corpus";
import { href, navigate, type QuestionKey, type Route } from "../router";
import { LostLine } from "../LostLine";
import { excerpt, includesTerm, words } from "../SearchPalette";
import { OutGlyph } from "../read/glyphs";
import { firstWords, placeLabels, sentenceLabel } from "../sources/where";
import { articleSection, EVIDENCE, INTERVIEWS, passageUrl, type ReadingGuide, QUESTIONS, READER, REPORTS, SEARCH } from "../words";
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
  entry?: { title: string; label: string; position: number };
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
      const url = section ? passageUrl(source.id, source.url, note.locator) : note.url;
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
const position = (ref: Reference) => ref.entry?.position ?? ref.page ?? ref.second ?? ref.section?.position ?? Number.MAX_SAFE_INTEGER;

export function guideIndex(index: Asked[], source: string, appendixId?: string, supplementId?: string) {
  const collection = REPORTS.find((item) => item.source === source)?.collection;
  if (collection) {
    const order = collection.flatMap(([title, entries]) =>
      entries.map(([document, label, sid]) => ({ title, document, label, sid })));
    return index.flatMap((each) => {
      // A secondary citation must not move or duplicate an answer in another group.
      const ref = each.refs.find((item) => item.id === each.sid + "?" + each.n);
      if (!ref?.url) return [];
      const i = order.findIndex(({ document, sid }) => ref.source === document && (!sid || sid === each.sid));
      if (i < 0) return [];
      const { title, label } = order[i];
      return [{ ...each, refs: [{ ...ref, entry: { title, label, position: i } }] }];
    }).sort((a, b) => position(a.refs[0]) - position(b.refs[0]));
  }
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

/** A filter that leaves this many questions or fewer shows them without folds. */
const SHORT = 40;

function GuideLinks({ source, answers }: { source?: string; answers: boolean }) {
  return (
    <nav className="qsp__guides" aria-label={QUESTIONS.guides}>
      {GUIDES.map((item) => (
        <a key={item.source} aria-current={item.source === source ? "page" : undefined}
          href={href({ view: "questions", source: item.source, answers })}>{item.title}</a>
      ))}
    </nav>
  );
}

/** One paragraph's questions. */
interface Paragraph {
  label: string;
  /** Its first sentence, to say which paragraph it is. */
  sid: string;
  rows: ReturnType<typeof filterQuestions>;
}

export function QuestionsPage({ route }: { route: Route }) {
  const corpus = useCorpus();
  const rows = useSearchRows(true);
  const sources = useSources();
  const cited = useCited();
  const asked = route.view === "questions" ? route.source : undefined;
  const answers = route.view === "questions" && !!route.answers;
  const checks = route.view === "questions" && !!route.checks;
  const reader = route.view === "questions" ? route.reader : undefined;
  const only = route.view === "questions" ? route.edition : undefined;
  const query = route.view === "questions" ? route.find ?? "" : "";
  const tokens = useMemo(() => words(query), [query]);
  const documents = useMemo(() => [...(sources ?? []), ...(cited ?? [])], [sources, cited]);
  const guide = GUIDES.find((item) => item.source === asked);
  const every = useMemo(() => questionIndex(rows ?? [], documents, checks), [rows, documents, checks]);
  const guided = useMemo(() => asked ? guideIndex(every, asked, guide?.appendix, guide?.supplement?.source) : [], [every, asked, guide]);
  // A source that isn't here, or that no question draws on, leaves the whole list and says so.
  const known = !rows || !sources || !cited || guided.length > 0;
  const source = known ? asked : undefined;
  const lost = known ? null : documents.some((item) => item.id === asked) ? "questions" : asked ? "source" : null;
  const document = documents.find((item) => item.id === source);
  const article = guide?.article && documents.find((item) => item.id === guide.article);
  const report = !!guide?.article || document?.locations?.some((location) => "page" in location);
  const all = source ? guided : every;
  const hits = useMemo(() => filterQuestions(all, tokens), [all, tokens]);
  const withinEssay = hits.filter((each) => !only || each.edition === only);
  const shown = withinEssay.filter((each) => reader === undefined || each.for === reader);
  const kinds = new Set(withinEssay.map((each) => each.for));
  const loading = !rows || ((!!source || tokens.length > 0) && (!sources || !cited));
  const filtered = !!query || reader !== undefined || !!only;
  const go = (next: { answers?: boolean; checks?: boolean; reader?: ReaderKind; edition?: EditionId; find?: string }) =>
    navigate({ view: "questions", source, answers, checks, reader, edition: only, find: query, ...next }, { replace: true });


  // Each essay's parts in reading order, the footnotes last, and each part's questions by paragraph.
  const essays = SIDES.filter((id) => !source && (!only || only === id)).map((id) => {
    const edition = corpus.editions[id];
    const places = placeLabels(edition);
    const parts = new Map<string, { title: string; paragraphs: Paragraph[] }>();
    for (const each of shown) {
      if (each.edition !== id) continue;
      const section = edition.sectionOf(each.sid);
      const key = `${id}:${section?.id ?? "footnotes"}`;
      const part = parts.get(key) ?? { title: section?.title ?? QUESTIONS.parts, paragraphs: [] };
      parts.set(key, part);
      const label = places.get(each.sid) ?? "";
      const last = part.paragraphs[part.paragraphs.length - 1];
      if (last?.label === label) last.rows.push(each);
      else part.paragraphs.push({ label, sid: edition.blocks.get(edition.marks.get(each.sid)?.block ?? "")?.sentence_ids[0] ?? each.sid, rows: [each] });
    }
    return { id, edition, parts: [...parts] };
  }).filter((each) => each.parts.length > 0);

  const folds = useFolds(checks ? "questions-checks" : "questions");
  const flat = tokens.length > 0 || (filtered && shown.length <= SHORT);
  const lastFold = source || flat ? undefined : folds.last;
  useEscape(lastFold ? () => closeRow(`qf-${lastFold}`, () => folds.set(lastFold, false)) : null);
  const fold = (key: string, title: ReactNode, sample: ReactNode, children: ReactNode, inner = false) => (
    <Fold key={key} id={`qf-${key}`} title={title} sample={sample} inner={inner} className={inner ? "qsp__para" : undefined}
      open={folds.isOpen(key)} onToggle={() => folds.set(key, !folds.isOpen(key))}>
      {children}
    </Fold>
  );
  const questions = (id: EditionId, paragraph: Paragraph) => (
    <ul className="qsp__list">
      {paragraph.rows.map((each) => (
        <li key={`${each.sid}?${each.n}`}>
          <a className="qsp__row" href={href({ view: "read", edition: id, sentence: each.sid, pane: "notes", ask: each.n })} title={corpus.editions[id].text(each.sid)}>
            <span className="qsp__q">
              {tokens.length ? excerpt(each.q, tokens, true) : each.q}
              {each.showAnswer && <span className="qsp__answer"><strong>{SEARCH.answer} </strong>{excerpt(each.a, tokens)}</span>}
            </span>
          </a>
          {each.ref && (
            <a className="qsp__source" title={EVIDENCE.open} href={href({ view: "sources", source: each.ref.source, from: each.ref.id })}>
              <strong>{SEARCH.source} </strong>{excerpt(each.ref.text, tokens)}
            </a>
          )}
        </li>
      ))}
    </ul>
  );

  return (
    <div className="page qsp">
      <LostLine kind={lost} />
      <h1 className="page__title">{source ? guide?.title ?? document?.title ?? QUESTIONS.guide : QUESTIONS.title}</h1>
      <p className="page__lede">
        {source ? <>
          {guide?.intro && guide.intro + " "}
          {guide?.collection ? QUESTIONS.collectionHelp : guide?.post ? QUESTIONS.postHelp[guide.post] : guide?.sections ? QUESTIONS.sectionHelp : report ? QUESTIONS.reportHelp : QUESTIONS.guideHelp}
        </> : checks ? QUESTIONS.checkIntro : QUESTIONS.intro}
      </p>

      <div className="page__tools">
        <label className="qsp__filter">
          <input className="find" type="search" aria-label={QUESTIONS.search} value={query} onChange={(event) => go({ find: event.target.value })} placeholder={QUESTIONS.search} />
        </label>
        <div className="picks" role="group" aria-label={QUESTIONS.mode}>
          {source ? <>
            <button type="button" aria-pressed={!answers} onClick={() => go({ answers: false })}>{QUESTIONS.prompts}</button>
            <button type="button" aria-pressed={answers} onClick={() => go({ answers: true })}>{QUESTIONS.together}</button>
          </> : <>
            <button type="button" aria-pressed={!checks} onClick={() => go({ checks: false })}>{QUESTIONS.answers}</button>
            <button type="button" aria-pressed={checks} onClick={() => go({ checks: true, reader: undefined })}>{QUESTIONS.checks}</button>
          </>}
        </div>
      </div>
      {!source && !checks && kinds.size > 1 && (
        <div className="qsp__kinds">
          <span>{QUESTIONS.reader}</span>
          <div className="picks" role="group" aria-label={QUESTIONS.reader}>
            <button type="button" aria-pressed={reader === undefined} onClick={() => go({ reader: undefined })}>{QUESTIONS.all}</button>
            {KINDS.filter((kind) => kinds.has(kind) || reader === kind).map((kind) => (
              <button key={kind} type="button" aria-pressed={reader === kind} title={kind ? QUESTIONS.for(READER[kind]) : QUESTIONS.generalHint} onClick={() => go({ reader: reader === kind ? undefined : kind })}>
                {kind ? READER[kind] : QUESTIONS.general}
              </button>
            ))}
          </div>
        </div>
      )}
      {(source || filtered || loading) && (
        <div className="qsp__status">
          <span role="status">{loading ? QUESTIONS.loading : shown.length ? QUESTIONS.found(shown.length) + (only ? ` ${QUESTIONS.beside(corpus.short(only))}` : "") : QUESTIONS.empty}</span>
          {document && <>
            <a href={href({ view: "sources", source: document.id })}>{QUESTIONS.sourceLink}</a>
            {article && <a className="out" href={article.url} target="_blank" rel="noopener">{QUESTIONS.article}<OutGlyph /></a>}
            <a className="out" href={document.url} target="_blank" rel="noopener">{guide?.post ? QUESTIONS.post : guide?.sections ? QUESTIONS.article : report ? QUESTIONS.viewReport : QUESTIONS.play}<OutGlyph /></a>
          </>}
          {filtered && <button type="button" className="textlink" onClick={() => go({ reader: undefined, edition: undefined, find: undefined })}>{QUESTIONS.reset}</button>}
          {source && <a href={href({ view: "questions" })}>{QUESTIONS.allQuestions}</a>}
        </div>
      )}
      {source && <Disclosure key={source} label={QUESTIONS.guides}><GuideLinks source={source} answers={answers} /></Disclosure>}

      {!loading && source && <GuideQuestions guide={guide} shown={shown} answers={answers} tokens={tokens} />}
      {!loading && essays.map(({ id, edition, parts }) => (
        <section key={id} className="qsp__essay" aria-labelledby={`qe-${id}`}>
          <p id={`qe-${id}`} className="qsp__name">
            <span className="ev__essay" data-essay={id}>{corpus.short(id)}</span> <cite>{edition.info.title}</cite>
          </p>
          {parts.map(([key, { title, paragraphs }]) => flat ? (
            <section key={key} className="qsp__group">
              <h2 className="qsp__part">{title}</h2>
              {paragraphs.map((paragraph) => (
                <div key={paragraph.label} className="qsp__place-group">
                  <span className="qsp__place num">{paragraph.label}</span>
                  {questions(id, paragraph)}
                </div>
              ))}
            </section>
          ) : fold(key, title,
            QUESTIONS.such(paragraphs.reduce((n, each) => n + each.rows.length, 0), (paragraphs[0].rows.find((each) => !each.for) ?? paragraphs[0].rows[0]).q),
            paragraphs.map((paragraph) => fold(`${key}:${paragraph.label}`, paragraph.label, <q>{firstWords(edition.text(paragraph.sid), 16)}</q>, questions(id, paragraph), true))))}
        </section>
      ))}
      {!loading && !source && !flat && !only && (
        <div className="qsp__essay">
          {fold("guides", QUESTIONS.guides, GUIDES.slice(0, 5).map((item) => item.title).join(" · "), <GuideLinks answers={false} />)}
        </div>
      )}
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
    const part = ref.entry ? ref.entry.title : ref.source === guide?.supplement?.source ? guide.supplement.title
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
          const label = ref.entry ? ref.entry.label : ref.section ? (guide?.post === "principles" ? QUESTIONS.point : QUESTIONS.section)(ref.section.number)
            : supplement ? supplement.label : ref.page ? QUESTIONS.page(ref.page) : EVIDENCE.time(position(ref));
          const accessible = ref.entry || supplement || ref.section ? ref.text : ref.page ? EVIDENCE.page(ref.page) : EVIDENCE.playTime(label);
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
