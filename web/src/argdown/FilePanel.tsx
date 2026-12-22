// The panel beside an opened file's map: the selected claim with its text, its argument or its
// quotations, its links and its data; or the file's own details with what the map does not show.
// Every word from the file is set as text. A link is made only from an http or https address.

import { useLayoutEffect, useRef, type ReactNode } from "react";
import { edgeKey } from "../map/model";
import { useCorpus } from "../corpus";
import { href, parse } from "../router";
import { sentenceLabel } from "../sources/where";
import { ARGDOWN } from "../words";
import { tieLabel, type FileModel } from "./model";
import { inSite, web, type ArgdownFile, type Card, type Datum, type Field, type Run, type Tie } from "./shape";

export type FileTab = "steps" | "quotes" | "links" | "data";

const claimHref = (id: string) => href({ view: "argdown", claim: id });

/** An address from the file: one on this site opens here, any other in a new window. */
function Address({ to, className, children }: { to: string; className?: string; children: ReactNode }) {
  const here = inSite(to);
  return here ? <a className={className ?? "argdown-link"} href={here}>{children}</a>
    : <a className={className ?? "argdown-link"} href={to} target="_blank" rel="noopener noreferrer">{children}</a>;
}

function Text({ runs, cards }: { runs: readonly Run[]; cards: FileModel["cards"] }) {
  return runs.map((run, i) => {
    let out: ReactNode = run.text;
    if (run.claim && cards.has(run.claim)) out = <a className="textlink" href={claimHref(run.claim)}>{run.text}</a>;
    else if (run.url) out = <Address to={run.url} className="textlink">{run.text}</Address>;
    if (run.italic) out = <em>{out}</em>;
    if (run.bold) out = <strong>{out}</strong>;
    return <span key={i}>{out}</span>;
  });
}

function Value({ value }: { value: Datum }) {
  if (typeof value === "string") {
    const to = /\s/.test(value) ? undefined : web(value);
    return to ? <Address to={to} className="textlink argdown-data__address">{value}</Address> : value;
  }
  if (value.length && value.every((each) => typeof each === "object" && !Array.isArray(each) && "key" in each)) return <Fields fields={value as Field[]} />;
  return <ul className="argdown-data__list">{(value as Datum[]).map((each, i) => <li key={i}><Value value={each} /></li>)}</ul>;
}

function Fields({ fields }: { fields: readonly Field[] }) {
  return (
    <dl className="argdown-data">
      {fields.map((each, i) => (
        <div key={i}>
          <dt>{each.key}</dt>
          <dd><Value value={each.value} /></dd>
        </div>
      ))}
    </dl>
  );
}

interface Props {
  model: FileModel;
  file: ArgdownFile;
  card: Card | null;
  tab: FileTab | null;
  onTab(tab: FileTab): void;
  hot: string | null;
  onHot(key: string | null): void;
  onClose(): void;
}

export function FilePanel({ model, file, card, tab, onTab, hot, onHot, onClose }: Props) {
  const corpus = useCorpus();
  const panel = useRef<HTMLElement>(null);
  useLayoutEffect(() => {
    if (panel.current) panel.current.scrollTop = 0;
  }, [card?.id, tab]);
  const close = (
    <div className="map-panel__top">
      <button type="button" className="control control--plain map-panel__close" onClick={onClose} title="Close (Escape)">Close</button>
    </div>
  );
  /** Where a sentence of the essays stands, when the address is one of theirs. */
  const place = (address: string): string | undefined => {
    const route = inSite(address) ? parse(inSite(address)!) : null;
    if (route?.view !== "read" || !route.sentence) return undefined;
    const edition = corpus.editions[route.edition];
    return edition.marks.has(route.sentence) ? sentenceLabel(edition, route.sentence) : undefined;
  };

  if (!card)
    return (
      <aside ref={panel} className="map-panel map-panel--claim" aria-label={ARGDOWN.about}>
        {close}
        <h2 className="map-panel__title">{ARGDOWN.about}</h2>
        {file.front.length > 0 && <div className="map-panel__body"><Fields fields={file.front} /></div>}
        {file.unseen.length > 0 && (
          <section className="map-panel__sub">
            <h3 className="map-panel__h">{ARGDOWN.unseen}</h3>
            <ul className="argdown-data__list">
              {file.unseen.map((each) => <li key={each.what}>{ARGDOWN.missing(each.what, each.lines, each.names ?? [])}</li>)}
            </ul>
          </section>
        )}
      </aside>
    );

  // Every link of the claim under the words that name it: the claims that bear on this one first.
  const order = model.map.file!.kinds;
  const rows = model.ties.filter((tie) => tie.from === card.id || tie.to === card.id).map((tie) => {
    const out = tie.from === card.id;
    const words = model.relation[tie.kind];
    return { tie, other: out ? tie.to : tie.from, words: out ? words.outgoing : words.incoming, at: order.indexOf(tie.kind) + (words.plain ? 200 : out ? 100 : 0) };
  }).sort((a, b) => a.at - b.at);
  const groups: { words: string; rows: typeof rows }[] = [];
  for (const row of rows) {
    if (groups[groups.length - 1]?.words !== row.words) groups.push({ words: row.words, rows: [] });
    groups[groups.length - 1].rows.push(row);
  }
  const tabs = ([["steps", card.steps.length], ["quotes", card.quotes.length + card.compared.length], ["links", rows.length], ["data", card.data.length]] as [FileTab, number][])
    .filter(([, count]) => count > 0).map(([id]) => id);
  const shown = tab && tabs.includes(tab) ? tab : tabs[0];
  const says = (tie: Tie) => tie.reads ?? tieLabel(tie);

  return (
    <aside ref={panel} className="map-panel map-panel--claim" aria-label={ARGDOWN.selected}>
      {close}
      <h2 className="map-panel__title">{card.named ? card.title : <Text runs={card.text} cards={model.cards} />}</h2>
      <p className="map-panel__whose">{ARGDOWN.place(card.line, card.group)}</p>
      {card.tags.length > 0 && (
        <p className="map-panel__topics">
          {card.tags.map((tag) => (
            <span key={tag} className="topic" data-tone={model.tones.get(tag)}>
              <span className="topic__dot" />
              {tag}
            </span>
          ))}
        </p>
      )}
      {card.named && card.text.length > 0 && <p className="map-panel__text"><Text runs={card.text} cards={model.cards} /></p>}
      {card.also.map((runs, i) => (
        <p key={i} className="map-panel__whose"><strong>{ARGDOWN.also}.</strong> <Text runs={runs} cards={model.cards} /></p>
      ))}
      {card.closeness && <p className="map-panel__whose">{card.closeness}</p>}
      {card.comment && <p className="map-panel__whose"><strong>{ARGDOWN.comment}.</strong> {card.comment}</p>}
      {tabs.length > 0 && (
        <div className="map-tabs" role="tablist" aria-label="About this claim">
          {tabs.map((id) => (
            <button key={id} type="button" role="tab" className="map-tabs__tab" aria-selected={shown === id} onClick={() => onTab(id)}>{ARGDOWN.tabs[id]}</button>
          ))}
        </div>
      )}
      <div className="map-panel__body" key={shown} role="tabpanel">
        {shown === "steps" && (
          <ol className="argdown-steps">
            {card.steps.map((step) => (
              <li key={step.n} data-role={step.role}>
                {step.rules && step.rules.length > 0 && <p className="argdown-steps__rule">{ARGDOWN.by(step.rules)}</p>}
                <h3 className="map-panel__h">{ARGDOWN.role[step.role]} {step.n}</h3>
                {step.title && (
                  <p className="argdown-steps__title">
                    {step.claim ? <a className="argdown-link" href={claimHref(step.claim)}>{step.title}</a> : step.title}
                  </p>
                )}
                <p><Text runs={step.text} cards={model.cards} /></p>
              </li>
            ))}
          </ol>
        )}
        {shown === "quotes" && (
          <>
            <ul className="map-panel__quotes">
              {card.quotes.map((quote, i) => {
                const at = quote.address && place(quote.address);
                const here = quote.address && inSite(quote.address);
                return (
                  <li key={i} data-place={at ? "" : undefined}>
                    {at && <span className="map-panel__place num">{at}</span>}
                    {here ? <a className="quote map-panel__quote" href={here}>{quote.text}</a> : <blockquote className="quote map-panel__quote">{quote.text}</blockquote>}
                    {quote.address && !here && <Address to={quote.address}>{ARGDOWN.outside}</Address>}
                  </li>
                );
              })}
            </ul>
            {card.compared.length > 0 && (
              <section className="map-panel__sub">
                <h3 className="map-panel__h">{ARGDOWN.compared(card.compared[0].essay)}</h3>
                {card.compared.map((row, i) => (
                  <div key={i} className="map-conn argdown-compared">
                    {row.address ? <Address to={row.address} className="map-conn__title">{row.claim}</Address> : <span className="map-conn__title">{row.claim}</span>}
                    <span className="map-conn__says">{row.how}</span>
                  </div>
                ))}
              </section>
            )}
          </>
        )}
        {shown === "links" && groups.map((group) => (
          <section key={group.words} className="map-conns">
            <h3 className="map-panel__h">{group.words}</h3>
            {group.rows.map(({ tie, other }) => {
              const key = edgeKey(tie);
              const to = model.cards.get(other)!;
              const read = tie.passages.map((address) => ({ address, at: place(address) }));
              return (
                <div key={`${key} ${tie.kind}`} className="map-conn" data-tone={model.map.claims.get(other)!.topic_ids[0]} data-hot={hot === key ? "" : undefined}
                  onPointerEnter={() => onHot(key)} onPointerLeave={() => onHot(null)} onFocus={() => onHot(key)} onBlur={() => onHot(null)}>
                  <a className="map-conn__target" href={claimHref(other)}>
                    <span className="map-conn__title">{to.title}</span>
                    {says(tie) && <span className="map-conn__says">{says(tie)}</span>}
                  </a>
                  {tie.comment && <span className="map-conn__says"><strong>{ARGDOWN.comment}.</strong> {tie.comment}</span>}
                  {(tie.stated !== undefined || read.length > 0) && (
                    <span className="map-conn__basis" data-basis={tie.stated === undefined ? undefined : tie.stated ? "stated" : "reconstructed"}>
                      {tie.stated !== undefined && ARGDOWN.basis[tie.stated ? "stated" : "reconstructed"]}{" "}
                      {read.map((each, i) => <span key={i}>{i > 0 && ", "}<Address to={each.address}>{each.at ?? ARGDOWN.passage(i + 1)}</Address></span>)}
                    </span>
                  )}
                </div>
              );
            })}
          </section>
        ))}
        {shown === "data" && <Fields fields={card.data} />}
      </div>
    </aside>
  );
}
