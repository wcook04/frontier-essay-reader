// The page the site opens on: the picture of both essays and the questions they answer
// (face/Picture.tsx). The address names the open question and, inside it, one link between the
// essays. Under the picture, this site's summary of each essay and the questions by theme wait
// behind openers.

import { flushSync } from "react-dom";
import type { EditionId } from "../api";
import { useComparisons, useCorpus, useSynthesis } from "../corpus";
import { Picture, rowId } from "../face/Picture";
import { keysLead, moveFocus } from "../keys";
import { href, navigate, type Route } from "../router";
import { placeName, sentenceLabel } from "../sources/where";
import { usePhone } from "../phone";
import { COMPARISON, HOME_SAYS } from "../words";
import { Fold } from "./Fold";
import { closeRow, useEscape, useFolds } from "./place";
import { StanceMark } from "./StanceMark";
import "./disclosure.css";
import "./compare.css";

const SIDES: EditionId[] = ["amodei", "openai"];

export function ComparePage({ route }: { route: Route }) {
  const corpus = useCorpus();
  const synthesis = useSynthesis();
  const rows = useComparisons();
  const at = route.view === "compare" ? route : undefined;
  const open = at?.row;
  const small = usePhone();
  const folds = useFolds("compare");
  const lastFold = folds.last;
  useEscape(lastFold ? () => closeRow(`cmp-${lastFold}`, () => folds.set(lastFold, false)) : null);

  if (!synthesis || !rows) return <p className="app-state">Loading the comparisons</p>;

  const byId = new Map(rows.map((r) => [r.id, r]));

  return (
    <>
    {small && <p className="home-says">{HOME_SAYS}</p>}
    <Picture rows={rows} chosen={open && byId.has(open) ? open : null} pairId={at?.pair} testing={at?.test}
      onChoose={(row) => navigate({ view: "compare", row: row ?? undefined }, { replace: true })}
      onSummary={(edition) => {
        flushSync(() => folds.set("brief", true));
        const summary = document.getElementById(`brief-${edition}`)!;
        summary.scrollIntoView({ block: "start", behavior: "instant" });
        if (keysLead()) moveFocus(summary.querySelector("a")!);
      }} />
    <div className="page cmp">
      <Fold id="cmp-brief" title={COMPARISON.brief} sample={SIDES.map((edition) => corpus.editions[edition].info.title).join(" · ")}
        open={folds.isOpen("brief")} onToggle={() => folds.set("brief", !folds.isOpen("brief"))}>
        <div className="cmp__brief">
          {SIDES.map((edition) => {
            const info = corpus.editions[edition].info;
            return (
              <article key={edition} id={`brief-${edition}`} className="brief">
                <h3 className="brief__title">
                  <a href={href({ view: "read", edition, pane: "notes" })}>{info.title}</a>
                </h3>
                <p className="brief__by">
                  {info.authors.join(", ").replace(/, ([^,]*)$/, " and $1")}, {info.display_date}
                </p>
                <ol className="brief__list">
                  {synthesis.in_brief[edition].map((line) => (
                    <li key={line.text}>
                      {line.text}
                      <span className="brief__places">
                        {line.sentence_ids.map((sid) => (
                          <a key={sid} className="textlink num" aria-label={placeName(corpus.short(edition), corpus.editions[edition], sid)} title={corpus.editions[edition].text(sid)}
                            href={href({ view: "read", edition, sentence: sid, pane: "notes" })}>
                            {sentenceLabel(corpus.editions[edition], sid)}
                          </a>
                        ))}
                      </span>
                    </li>
                  ))}
                </ol>
              </article>
            );
          })}
        </div>
      </Fold>

      <Fold id="cmp-themes" title={COMPARISON.themes} sample={synthesis.threads.map((thread) => thread.title).join(" · ")}
        open={folds.isOpen("themes")} onToggle={() => folds.set("themes", !folds.isOpen("themes"))}>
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
                      <StanceMark stance={byId.get(id)!.stance} /> <a href={href({ view: "compare", row: id })} onClick={() => open === id && document.getElementById(rowId(id))?.scrollIntoView({ block: "start", behavior: "instant" })}>{byId.get(id)!.title}</a>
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
      </Fold>
    </div>
    </>
  );
}
