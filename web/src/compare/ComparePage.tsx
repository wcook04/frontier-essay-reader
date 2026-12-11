// The two essays compared point by point. Each point is one row: what it is about and each
// author's position in a line. Selecting a row opens how they differ and the authors' own
// sentences. The points where they differ come first. What a company has said outside its essay
// is shown apart from the essay's position. The essay summaries and the themes wait behind
// openers at the foot.

import { useEffect, useMemo, useState, type ReactNode } from "react";
import type { Comparison, EditionId } from "../api";
import { useComparisons, useCorpus, useSynthesis } from "../corpus";
import { Words } from "../read/Words";
import { href, navigate, type Route } from "../router";
import { numberWord } from "../sources/where";
import { OutGlyph } from "../read/glyphs";
import { COMPARISON, MAP_COMPARE, STANCE, STANCE_ORDER, dayWords, host } from "../words";
import { StanceMark } from "./StanceMark";
import "./compare.css";

const SIDES: EditionId[] = ["amodei", "openai"];

const reduced = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;


export function ComparePage({ route }: { route: Route }) {
  const corpus = useCorpus();
  const synthesis = useSynthesis();
  const rows = useComparisons();
  const open = route.view === "compare" ? route.row : undefined;
  // A topic chosen in the key: only its points are shown, so they stand together at the top. The
  // rest come back when the topic is selected again, on Escape, or on a click anywhere that is not
  // a topic or a point.
  const [only, setOnly] = useState<string | null>(null);

  const groups = useMemo(
    () =>
      STANCE_ORDER.map((stance) => ({ stance, rows: (rows ?? []).filter((r) => r.stance === stance && (only === null || r.topic_id === only)) })).filter(
        (group) => group.rows.length > 0,
      ),
    [rows, only],
  );

  useEffect(() => {
    if (only === null) return;
    const key = (event: KeyboardEvent) => {
      if (event.key !== "Escape" || event.defaultPrevented || document.querySelector("dialog[open], .tour")) return;
      setOnly(null);
      event.preventDefault();
    };
    const away = (event: PointerEvent) => {
      if (!(event.target as HTMLElement).closest(".cmp__key, .pts, .topbar, .topbar-menu, dialog, .tour, a, button")) setOnly(null);
    };
    window.addEventListener("keydown", key);
    document.addEventListener("pointerdown", away);
    return () => {
      window.removeEventListener("keydown", key);
      document.removeEventListener("pointerdown", away);
    };
  }, [only]);

  // A point opened from elsewhere on the page (the themes at the foot) is shown even if a topic is chosen.
  useEffect(() => {
    const row = open ? rows?.find((each) => each.id === open) : undefined;
    if (row && only !== null && row.topic_id !== only) setOnly(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  // A link can arrive before either of the two data requests completes.
  const loaded = !!rows && !!synthesis;
  useEffect(() => {
    if (!open || !loaded) return;
    const node = document.getElementById(`cmp-${open}`);
    if (!node) return;
    const box = node.getBoundingClientRect();
    if (box.top < (document.querySelector(".topbar")?.clientHeight ?? 70) || box.top > window.innerHeight * 0.6) node.scrollIntoView({ block: "start", behavior: reduced() ? "auto" : "smooth" });
  }, [loaded, open, only]);

  if (!synthesis || !rows) return <p className="app-state">Loading the comparisons</p>;

  const byId = new Map(rows.map((r) => [r.id, r]));
  const count = (...stances: Comparison["stance"][]) => rows.filter((r) => stances.includes(r.stance)).length;
  const disagreements = count("disagree");
  const oneSided = count("amodei_only", "openai_only");
  const toggle = (id: string) => navigate({ view: "compare", row: open === id ? undefined : id }, { replace: true });

  return (
    <div className="page cmp">
      <h1 className="page__title">Where the essays differ and where they agree</h1>
      <p className="page__lede">
        {COMPARISON.intro(numberWord(count("agree")), numberWord(count("differently")), numberWord(oneSided), disagreements ? numberWord(disagreements) : null)}
      </p>

      {/* Each point carries its topic's colour on its left edge. The key names the colours and picks one topic out. */}
      <div className="cmp__key" role="group" aria-label="Topics of the points">
        {Object.keys(corpus.catalog.topics)
          .filter((id) => rows.some((row) => row.topic_id === id))
          .sort((a, b) => corpus.topic(a).order - corpus.topic(b).order)
          .map((id) => (
            <button key={id} type="button" className="cmp__topic" data-tone={id} aria-pressed={only === id} onClick={() => setOnly(only === id ? null : id)}>
              <span className="topic__dot" />
              {corpus.topic(id).label}
            </button>
          ))}
        {only && (
          <button type="button" className="cmp__all" onClick={() => setOnly(null)} title="Show every point again (Escape)">
            Show all {numberWord(rows.length)} points
          </button>
        )}
      </div>

      <div className="pts" data-only={only ?? undefined}>
        <div className="pts__head" aria-hidden="true">
          <span />
          <span data-essay="amodei">Amodei</span>
          <span data-essay="openai">OpenAI</span>
        </div>
        {groups.map(({ stance, rows: list }) => (
          <section key={stance} className="pts__group" data-stance={stance} aria-labelledby={`st-${stance}`}>
            <h2 id={`st-${stance}`} className="pts__stance">
              <StanceMark stance={stance} /> {STANCE[stance].heading} <span className="count">{list.length}</span>
            </h2>
            {list.map((comparison) => (
              <Point key={comparison.id} comparison={comparison} open={comparison.id === open} onToggle={() => toggle(comparison.id)} />
            ))}
          </section>
        ))}
      </div>

      <More label="Each essay in five sentences">
        <div className="cmp__brief">
          {SIDES.map((edition) => {
            const info = corpus.editions[edition].info;
            return (
              <article key={edition} className="brief">
                <h3 className="brief__title">
                  <a href={href({ view: "read", edition, pane: "notes" })}>{info.title}</a>
                </h3>
                <p className="brief__by">
                  {info.authors.join(", ").replace(/, ([^,]*)$/, " and $1")}, {info.display_date}
                </p>
                <ol className="brief__list">
                  {synthesis.in_brief[edition].map((line) => (
                    <li key={line.text}>
                      <a href={href({ view: "read", edition, sentence: line.sentence_ids[0], pane: "notes" })}>{line.text}</a>
                    </li>
                  ))}
                </ol>
              </article>
            );
          })}
        </div>
      </More>

      <More label="The points by theme">
        <div className="themes">
          {synthesis.threads.map((thread) => (
            <article key={thread.id} className="theme">
              <h3 className="theme__title">{thread.title}</h3>
              <p className="theme__text">{thread.text}</p>
              <ul className="theme__points">
                {thread.comparison_ids
                  .filter((id) => byId.has(id))
                  .map((id) => (
                    <li key={id}>
                      <StanceMark stance={byId.get(id)!.stance} /> <a href={href({ view: "compare", row: id })}>{byId.get(id)!.title}</a>
                    </li>
                  ))}
              </ul>
              {thread.open_question && (
                <p className="theme__open">
                  <strong>Left open.</strong> {thread.open_question}
                </p>
              )}
            </article>
          ))}
        </div>
      </More>

      <p className="cmp__note">The one-line positions and the comparisons were written for this site with AI assistance. The quotations are the authors’ words.</p>
    </div>
  );
}

/** One point: a row that is always shown, and what opens under it. */
/** A one-line position with the words that carry it in bold, so a column can be read down at a glance. */
function Short({ text, mark }: { text: string; mark?: string }) {
  const at = mark ? text.indexOf(mark) : -1;
  if (at < 0) return <>{text}</>;
  return (
    <>
      {text.slice(0, at)}
      <strong>{mark}</strong>
      {text.slice(at + mark!.length)}
    </>
  );
}

function Point({ comparison, open, onToggle }: { comparison: Comparison; open: boolean; onToggle(): void }) {
  const corpus = useCorpus();
  const tone = (sid: string) => corpus.editions[corpus.editionOf(sid) ?? "amodei"].marks.get(sid)?.topic_ids[0];
  return (
    <article id={`cmp-${comparison.id}`} className="pt" data-stance={comparison.stance} data-tone={comparison.topic_id} data-open={open ? "" : undefined}>
      <button type="button" className="pt__row" aria-expanded={open} onClick={onToggle}>
        <span className="pt__title">{comparison.title}</span>
        {SIDES.map((edition) => (
          <span key={edition} className="pt__short" data-absent={/doesn’t mention/.test(comparison.short[edition]) ? "" : undefined}>
            {!comparison.short[edition].startsWith(corpus.short(edition)) && <span className="pt__who">{corpus.short(edition)}</span>}
            <Short text={comparison.short[edition]} mark={comparison.key?.[edition]} />
          </span>
        ))}
      </button>
      {open && (
        <div className="pt__more">
          <p className="pt__crux">
            {comparison.crux}{" "}
            <a className="textlink comparison-link" href={href({ view: "map", row: comparison.id })}>{MAP_COMPARE.map}</a>
          </p>
          {SIDES.map((edition) => (
              <div key={edition} className="pt__side">
                <p className="pt__position">{!comparison.positions[edition].startsWith(corpus.short(edition)) && <span className="pt__who">{corpus.short(edition)}</span>}{comparison.positions[edition]}</p>
                {comparison.elsewhere.some((each) => each.edition === edition) && (
                  <ul className="elsewhere">
                    {comparison.elsewhere
                      .filter((each) => each.edition === edition)
                      .map((each) => (
                        <li key={each.url + each.event_id}>
                          <a className="elsewhere__lead" href={href({ view: "timeline", event: each.event_id })} title={COMPARISON.timeline}>
                            {COMPARISON.record} · {each.planned && COMPARISON.planned + " "}{dayWords(each.start)}
                          </a>{" "}{each.text}{" "}
                          <a className="out" href={each.url} target="_blank" rel="noopener" title={each.source_title ?? each.title}>
                            {host(each.url)}{each.locator && ` · ${each.locator}`}
                            <OutGlyph />
                          </a>
                        </li>
                      ))}
                  </ul>
                )}
                <details className="pt__passages" open={comparison.sides[edition].length <= 3}>
                  <summary>{COMPARISON.quotes(corpus.short(edition), comparison.sides[edition].length)}</summary>
                  <ul className="pt__quotes">
                    {comparison.sides[edition].map((sid) => (
                      <li key={sid}>
                        <a className="quote" data-tone={tone(sid)} href={href({ view: "read", edition, sentence: sid, pane: "compare" })}>
                          <Words edition={corpus.editions[edition]} sentence={sid} />
                        </a>
                      </li>
                    ))}
                  </ul>
                </details>
              </div>
            ))}
        </div>
      )}
    </article>
  );
}

/** A heading that opens what is under it. Closed, the content is not rendered. */
function More({ label, children }: { label: string; children: ReactNode }) {
  const [open, setOpen] = useState(false);
  return (
    <section className="more" data-open={open ? "" : undefined}>
      <button type="button" className="more__head" aria-expanded={open} onClick={() => setOpen(!open)}>
        <svg viewBox="0 0 12 12" width="12" height="12" aria-hidden="true">
          <path d="M4.5 2.5 8 6 4.5 9.5" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
        {label}
      </button>
      {open && <div className="more__body">{children}</div>}
    </section>
  );
}
