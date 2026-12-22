// An Argdown file of the reader's own, on the reader's map. The page has two states. With no file it
// offers three ways to give one: choose, drop or paste. With a file it is the map page with one tree
// and its own panel (FilePanel.tsx): the drawing, folding and lit links are map/FacingMap.tsx.
//
// The file is read in this window by a worker (file.ts, worker.ts) and is sent nowhere. The address
// holds the selected claim and never the file.

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { FacingMap, type Away, type Glow } from "../map/FacingMap";
import type { Hand, Terms } from "../map/facing";
import { useCorpus } from "../corpus";
import { navigate, type Route } from "../router";
import { ARGDOWN } from "../words";
import { FilePanel, type FileTab } from "./FilePanel";
import { MapDownload } from "./Links";
import { closeFile, openFile, openText, useFile, type State } from "./file";
import { fileModel } from "./model";
import type { ArgdownFile } from "./shape";
import "../map/map.css";
import "./argdown.css";

export function ArgdownPage({ route }: { route: Route }) {
  const state = useFile();
  // A file may be dropped anywhere on the page, with a map open or not.
  const [over, setOver] = useState(false);
  useEffect(() => {
    const has = (event: DragEvent) => !!event.dataTransfer?.types.includes("Files");
    const drag = (event: DragEvent) => {
      if (!has(event)) return;
      event.preventDefault();
      setOver(true);
    };
    const leave = (event: DragEvent) => !event.relatedTarget && setOver(false);
    const drop = (event: DragEvent) => {
      if (!has(event)) return;
      event.preventDefault();
      setOver(false);
      const file = event.dataTransfer!.files[0];
      if (file) begin(() => void openFile(file));
    };
    window.addEventListener("dragover", drag);
    window.addEventListener("dragleave", leave);
    window.addEventListener("drop", drop);
    return () => {
      window.removeEventListener("dragover", drag);
      window.removeEventListener("dragleave", leave);
      window.removeEventListener("drop", drop);
    };
  }, []);
  if (state.at === "reading" && state.again) return <p className="app-state">{ARGDOWN.reading(state.name)}</p>;
  return state.at === "open"
    ? <Opened key={state.name} file={state.file} name={state.name} claim={route.view === "argdown" ? route.claim : undefined} />
    : <Chooser state={state} over={over} />;
}

/** Start on a new file: a claim selected in the last one is let go. */
function begin(open: () => void) {
  navigate({ view: "argdown" }, { replace: true });
  open();
}

function Chooser({ state, over }: { state: Exclude<State, { at: "open" }>; over: boolean }) {
  const corpus = useCorpus();
  const input = useRef<HTMLInputElement>(null);
  const [text, setText] = useState(state.at === "failed" ? state.text : "");
  const failed = state.at === "failed" ? state : null;
  useEffect(() => {
    if (failed) setText(failed.text);
  }, [failed]);
  const lines = useMemo(() => failed?.text.split(/\r\n?|\n/) ?? [], [failed]);
  return (
    <div className="page argdown">
      <h1 className="page__title">{ARGDOWN.title}</h1>
      <p className="argdown__lead">
        {ARGDOWN.lead} {ARGDOWN.stays} <a className="textlink" href={ARGDOWN.home} target="_blank" rel="noopener">{ARGDOWN.what}</a>
      </p>
      {failed && (
        <section className="argdown__failed" role="alert">
          <h2>{ARGDOWN.failed(failed.name)}</h2>
          <ul>
            {failed.problems.map((problem, i) => {
              const at = "line" in problem ? problem.line : undefined;
              const raw = at ? lines[at - 1] ?? "" : "";
              // The spaces before a line are the point where its indent is at fault.
              const line = "kind" in problem && problem.kind === "indent" ? raw.trimEnd() : raw.trim();
              return (
                <li key={i}>
                  {at !== undefined && <strong>{ARGDOWN.line(at)}. </strong>}
                  {"kind" in problem ? ARGDOWN.problem[problem.kind] : problem.says}
                  {line && <code>{line.length > 160 ? `${line.slice(0, 160)}…` : line}</code>}
                </li>
              );
            })}
          </ul>
        </section>
      )}
      <div className="argdown__drop" data-over={over ? "" : undefined}>
        <input ref={input} type="file" accept=".argdown,.ad,.txt,.md,text/plain" className="sr-only" tabIndex={-1} aria-hidden="true"
          onChange={(event) => {
            const file = event.target.files?.[0];
            event.target.value = "";
            if (file) begin(() => void openFile(file));
          }} />
        <button type="button" className="control argdown__choose" onClick={() => input.current?.click()}>{ARGDOWN.choose}</button>
        <span>{state.at === "reading" ? ARGDOWN.reading(state.name) : ARGDOWN.drop}</span>
      </div>
      <form className="argdown__paste" onSubmit={(event) => {
        event.preventDefault();
        begin(() => openText(text, ARGDOWN.pasted));
      }}>
        <label htmlFor="argdown-text">{ARGDOWN.paste}</label>
        <textarea id="argdown-text" value={text} onChange={(event) => setText(event.target.value)} rows={9} spellCheck={false} autoComplete="off" />
        <button type="submit" className="control" disabled={!text.trim()}>{ARGDOWN.show}</button>
      </form>
      {corpus.manifest.argdown && (
        <p className="argdown__downloads">
          {ARGDOWN.downloads} <MapDownload edition="amodei" /> <MapDownload edition="openai" />
          <span>{ARGDOWN.elsewhere}</span>
        </p>
      )}
    </div>
  );
}

function Switch({ on, tip, onChange, children }: { on: boolean; tip: string; onChange(on: boolean): void; children: string }) {
  return (
    <button type="button" role="switch" aria-checked={on} className="map-switch" title={tip} onClick={() => onChange(!on)}>
      <span className="map-switch__track" aria-hidden="true"><span className="map-switch__knob" /></span>
      {children}
    </button>
  );
}

function Opened({ file, name, claim }: { file: ArgdownFile; name: string; claim?: string }) {
  const corpus = useCorpus();
  const model = useMemo(
    () => fileModel(file, corpus.topicGroups.flatMap((group) => group.topics).map((id) => ({ id, label: corpus.topic(id).label }))),
    [file, corpus],
  );
  const { map } = model;
  const selected = claim && map.claims.has(claim) ? claim : null;
  const [about, setAbout] = useState(false);
  const [tab, setTab] = useState<FileTab | null>(null);
  const [hot, setHot] = useState<string | null>(null);
  const [tagsOpen, setTagsOpen] = useState(false);
  const [hoverTag, setHoverTag] = useState<string | null>(null);
  const [away, setAway] = useState<readonly Away[]>([]);
  useEffect(() => {
    setHot(null);
    if (selected) setAbout(false);
  }, [selected]);

  // A file whose claims all fit the page opens with every one of them on show.
  const [all, setAll] = useState(false);
  const [whole, setWhole] = useState(false);
  const onFits = useCallback((fits: boolean) => {
    setAll(fits);
    setWhole(fits);
  }, []);
  const hand = useMemo<Hand>(() => ({ selected, pairs: [], all }), [selected, all]);
  const leave = () => selected && navigate({ view: "argdown" });
  const select = (id: string) => navigate({ view: "argdown", claim: id });
  /** Close one thing: the claim, then the file's details, then every claim. */
  const close = () => {
    if (selected) leave();
    else if (about) setAbout(false);
    else if (all !== whole) setAll(whole);
  };
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape" && !event.defaultPrevented && !document.querySelector("dialog[open]")) close();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  const glow = useMemo<Glow | null>(() => hoverTag ? { ids: new Set([...model.cards.values()].filter((card) => card.tags.includes(hoverTag)).map((card) => card.id)), compared: false } : null, [hoverTag, model]);
  const terms = useMemo<Terms>(() => ({ heading: (rel) => model.heading[rel], phrase: (rel, out) => model.relation[rel][out ? "outgoing" : "incoming"], plain: (rel) => !!model.relation[rel].plain, tree: (edge) => edge.label ?? "", also: ARGDOWN.alsoLinked }), [model]);
  const tags = useMemo(() => [...new Set(file.cards.flatMap((card) => card.tags))], [file]);
  const details = file.front.length + file.unseen.length > 0;
  // What a dashed line means, for a file that says which links its author states.
  const dashes = map.edges.some((e) => e.basis === "reconstructed");

  return (
    <div className="map argdown-map">
      <div className="map-head">
        <h1 className="argdown-map__title">{file.title ?? name}</h1>
        <button type="button" className="control control--plain map-head__btn" onClick={() => {
          leave();
          closeFile();
        }}>{ARGDOWN.another}</button>
        {details && (
          <button type="button" className="control control--plain map-head__btn" aria-expanded={about && !selected} title={ARGDOWN.aboutTip} onClick={() => {
            setAbout(selected ? true : !about);
            leave();
          }}>{ARGDOWN.about}</button>
        )}
        {dashes && <span className="map-key">{ARGDOWN.dashed}</span>}
        {away.length > 0 && <span className="map-head__at">{away[0].title}</span>}
        <div className="map-head__tools">
          {tags.length > 0 && <Switch on={tagsOpen} tip={ARGDOWN.tagsTip} onChange={(on) => {
            setTagsOpen(on);
            setHoverTag(null);
          }}>{ARGDOWN.tags}</Switch>}
          <Switch on={all} tip={ARGDOWN.allTip} onChange={setAll}>{ARGDOWN.all}</Switch>
        </div>
        {tagsOpen && (
          <div className="map-topics" role="group" aria-label={ARGDOWN.tags}>
            {tags.map((tag) => (
              <button key={tag} type="button" className="topic map-topics__topic" data-tone={model.tones.get(tag)} data-on={hoverTag === tag ? "" : undefined}
                onPointerEnter={() => setHoverTag(tag)} onPointerLeave={() => setHoverTag(null)} onFocus={() => setHoverTag(tag)} onBlur={() => setHoverTag(null)}>
                <span className="topic__dot" />
                {tag}
              </button>
            ))}
          </div>
        )}
      </div>
      <div className="map-body">
        <FacingMap model={map} hand={hand} panel={!!selected || about} side="amodei" glow={glow} topics={tagsOpen} hot={hot} onHot={setHot} onSelect={select} onAway={setAway}
          onAsk={select} onBackground={leave} onLink={() => setTab("links")} named={false} onFits={onFits} label={ARGDOWN.canvas} terms={terms} />
        {(selected || about) && (
          <FilePanel model={model} file={file} card={selected ? model.cards.get(selected)! : null} tab={tab} onTab={setTab} hot={hot} onHot={setHot} onClose={close} />
        )}
      </div>
    </div>
  );
}
