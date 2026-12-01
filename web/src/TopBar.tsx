// One line across the top: the two essays as a switch, the seven views, what the site is, search and the scheme.

import type { EditionId } from "./api";
import { useCorpus } from "./corpus";
import { href, type Route } from "./router";
import { setScheme, useScheme } from "./theme";
import { place, usePeer } from "./read/place";
import { SiteMark } from "./SiteMark";

/** Will Cook's home page and his reading library, as every one of his reader sites links them. */
const HOME = "https://wcook04.github.io/";
const LIBRARY = "https://wcook04.github.io/library/";

const VIEWS: { view: Route["view"]; label: string; title: string }[] = [
  { view: "read", label: "Read", title: "Read an essay with its notes" },
  { view: "compare", label: "Compare", title: "Where the two essays disagree and agree, point by point" },
  { view: "map", label: "Reasoning map", title: "Each essay’s claims and how one claim supports another" },
  { view: "questions", label: "Questions", title: "Questions about the essays, each answered beside its sentence" },
  { view: "background", label: "Background", title: "What to know before you read, and every term the site defines" },
  { view: "timeline", label: "Timeline", title: "The dated events behind the two essays, each with its source" },
  { view: "sources", label: "Sources", title: "Every source: the ones the authors link and the ones added for this site" },
];

export function TopBar({ route, onSearch, onAbout }: { route: Route; onSearch(): void; onAbout(): void }) {
  const corpus = useCorpus();
  const scheme = useScheme();
  const matching = usePeer();
  const reading: EditionId = route.view === "read" ? route.edition : place.edition;
  const to = (view: Route["view"]): string =>
    view === "read" ? href({ view: "read", edition: reading, pane: "notes" }) : href({ view } as Route);
  return (
    <header className="topbar">
      <a className="topbar__library" href={LIBRARY} title="Will Cook’s reading library: every paper and essay that has a reader like this one">
        <span className="topbar__library-long">Reading library</span>
        <span className="topbar__library-short">Library</span>
      </a>
      <span className="topbar__rule" aria-hidden="true" />
      <a className="topbar__mark" href={href({ view: "read", edition: reading, pane: "notes" })} translate="no" aria-label="Frontier Essay Reader">
        <SiteMark />
        <span className="topbar__name">Frontier Essay Reader</span>
      </a>
      <nav className="essay-switch" aria-label="Essay">
        {(["amodei", "openai"] as const).map((id) => {
          const on = route.view === "read" && route.edition === id;
          const info = corpus.editions[id].info;
          const peer = route.view === "read" && !on ? matching : null;
          return on ? (
            <span key={id} className="essay-switch__option" data-essay={id} aria-current="page" title={info.title}>
              {corpus.short(id)}
            </span>
          ) : (
            <a
              key={id}
              className="essay-switch__option"
              data-essay={id}
              data-peer={peer ? "" : undefined}
              title={peer ? `Read the matching passage in ${corpus.short(id)}’s essay` : info.title}
              href={href({ view: "read", edition: id, sentence: peer ?? undefined, pane: peer && route.view === "read" ? route.pane : "notes" })}
            >
              {corpus.short(id)}
            </a>
          );
        })}
      </nav>
      <nav className="topbar__views" aria-label="Views">
        {VIEWS.map(({ view, label, title }) => (
          <a key={view} className="topbar__view" href={to(view)} title={title} aria-current={route.view === view ? "page" : undefined}>
            {label}
          </a>
        ))}
      </nav>
      <div className="topbar__tools">
        <button type="button" className="topbar__about" onClick={onAbout} title="What this site is, who wrote what, and how the notes were made">
          About
        </button>
        <button type="button" className="control topbar__search" onClick={onSearch} aria-keyshortcuts="/">
          Search <span className="kbd">/</span>
        </button>
        <button
          type="button"
          className="control control--plain"
          onClick={() => setScheme(scheme === "dark" ? "light" : "dark")}
          aria-label={scheme === "dark" ? "Switch to the day scheme" : "Switch to the night scheme"}
          title={scheme === "dark" ? "Day scheme" : "Night scheme"}
        >
          <svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true">
            {scheme === "dark" ? (
              <g fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round">
                <circle cx="8" cy="8" r="3" />
                <path d="M8 1.5v1.6M8 12.9v1.6M1.5 8h1.6M12.9 8h1.6M3.4 3.4l1.1 1.1M11.5 11.5l1.1 1.1M3.4 12.6l1.1-1.1M11.5 4.5l1.1-1.1" />
              </g>
            ) : (
              <path d="M13 9.6A5.6 5.6 0 0 1 6.4 3a5.6 5.6 0 1 0 6.6 6.6z" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinejoin="round" />
            )}
          </svg>
        </button>
        <a className="topbar__owner" href={HOME} rel="author" title="All of Will Cook’s projects and videos">
          <img src={`${import.meta.env.BASE_URL}plectis.svg`} alt="" width={24} height={24} />
          <span translate="no">Will Cook</span>
        </a>
      </div>
    </header>
  );
}
