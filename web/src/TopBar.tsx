// One line across the top: Will Cook's plait and name (his home page), a short rule and the site's name, the two essays as a switch, four views (Read, Compare,
// Reasoning map, Timeline), and a "More" menu that holds the other four views, search, what the site is and the
// reading library. At the end: the "?" that starts the guided tour and the scheme.

import { useEffect, useLayoutEffect, useRef, useState } from "react";
import type { EditionId } from "./api";
import { useCorpus } from "./corpus";
import { href, type Route } from "./router";
import { setScheme, useScheme } from "./theme";
import { place, usePeer } from "./read/place";
import { SiteMark } from "./SiteMark";
import { HOW_TO, MAP_SHORT } from "./words";
import { tour, useTour } from "./tourState";
import { warmTour } from "./tour/preload";
import { swallowTap, usePhone } from "./phone";
import { useLayer } from "./way/layers";
import { WayBack } from "./way/WayBack";

/** Will Cook's home page and his reading library, as every one of his reader sites links them. */
const HOME = "https://wcook04.github.io/";
const LIBRARY = "https://wcook04.github.io/library/";

interface View {
  view: Route["view"];
  label: string;
  title: string;
}

/** The views on the bar itself. */
const VIEWS: View[] = [
  { view: "read", label: "Read", title: "Read an essay with its notes" },
  { view: "compare", label: "Compare", title: "Where the two essays disagree and agree, point by point" },
  { view: "map", label: "Reasoning map", title: "Each essay’s claims and how one claim supports another" },
  { view: "timeline", label: "Timeline", title: "The dated events behind the two essays, each with its source" },
];

/** The views under "More", each with a line on what it holds. */
const MORE: View[] = [
  { view: "questions", label: "Questions", title: "Every question the notes answer, beside its sentence" },
  { view: "glossary", label: "Glossary", title: "Every term, person, organisation and law the site defines" },
  { view: "background", label: "Background", title: "What the two essays assume you already know, in short pieces" },
  { view: "sources", label: "Sources", title: "Every source the authors link and this site cites" },
];

const Chevron = () => (
  <svg viewBox="0 0 12 12" width="11" height="11" aria-hidden="true">
    <path d="M2.5 4.5 6 8l3.5-3.5" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
  </svg>
);

/**
 * The menu at the end of the views. Closed, it reads "More", or the name of the view in hand when
 * that view is one of its own. It is placed from its button's box and fixed to the window, so it
 * opens whole even where the views scroll sideways on a phone.
 */
function More({ route, to, onSearch, onAbout }: { route: Route; to(view: Route["view"]): string; onSearch(): void; onAbout(): void }) {
  const [open, setOpen] = useState(false);
  const small = usePhone();
  const scheme = useScheme();
  const [at, setAt] = useState<{ top: number; left: number } | null>(null);
  const button = useRef<HTMLButtonElement>(null);
  const menu = useRef<HTMLDivElement>(null);
  useLayer(open, () => setOpen(false), { modal: true });
  const here = MORE.find((each) => each.view === route.view);

  useLayoutEffect(() => {
    if (!open || !button.current || !menu.current) return;
    const box = button.current.getBoundingClientRect();
    setAt({ top: Math.round(box.bottom + 6), left: Math.round(Math.max(8, Math.min(box.left, window.innerWidth - menu.current.offsetWidth - 8))) });
    menu.current.querySelector<HTMLElement>("[role=menuitem]")?.focus({ preventScroll: true });
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const close = () => setOpen(false);
    const outside = (event: PointerEvent) => {
      if (menu.current?.contains(event.target as Node) || button.current?.contains(event.target as Node)) return;
      close();
      // The tour's own card goes on with the tour.
      if (event.pointerType === "touch" && !(event.target as Element).closest?.(".tour, .tour-dim")) swallowTap();
    };
    const key = (event: KeyboardEvent) => {
      const items = [...(menu.current?.querySelectorAll<HTMLElement>("[role=menuitem]") ?? [])];
      const index = items.indexOf(document.activeElement as HTMLElement);
      if (event.key === "Escape") {
        close();
        button.current?.focus();
      } else if (event.key === "ArrowDown") items[(index + 1) % items.length]?.focus();
      else if (event.key === "ArrowUp") items[(index - 1 + items.length) % items.length]?.focus();
      else if (event.key === "Tab") return close();
      else return;
      event.preventDefault();
      event.stopPropagation();
    };
    document.addEventListener("pointerdown", outside);
    window.addEventListener("keydown", key, true);
    window.addEventListener("hashchange", close);
    window.addEventListener("resize", close);
    return () => {
      document.removeEventListener("pointerdown", outside);
      window.removeEventListener("keydown", key, true);
      window.removeEventListener("hashchange", close);
      window.removeEventListener("resize", close);
    };
  }, [open]);

  // The button takes the focus back first, so the sheet that opens returns it there when it closes.
  const run = (action: () => void) => () => {
    button.current?.focus({ preventScroll: true });
    setOpen(false);
    action();
  };
  return (
    <>
      <button ref={button} type="button" className="topbar__view topbar__more" aria-haspopup="menu" aria-expanded={open} data-here={here ? "" : undefined} title="More views, search and what this site is" onClick={() => setOpen(!open)}>
        {here ? here.label : "More"}
        <Chevron />
      </button>
      {open && (
        // Until it has its place it is clear, not hidden: nothing inside a hidden menu can take the focus.
        <div ref={menu} className="topbar-menu" role="menu" aria-label="More" style={at ? { top: at.top, left: at.left } : { opacity: 0 }}>
          {MORE.map(({ view, label, title }) => (
            <a key={view} role="menuitem" className="topbar-menu__item" href={to(view)} aria-current={route.view === view ? "page" : undefined} onClick={() => setOpen(false)}>
              <span className="topbar-menu__label">{label}</span>
              <span className="topbar-menu__says">{title}</span>
            </a>
          ))}
          <hr className="topbar-menu__rule" />
          <button type="button" role="menuitem" className="topbar-menu__item topbar-menu__item--row" onClick={run(onSearch)} aria-keyshortcuts="/">
            <span className="topbar-menu__label">Search</span>
            <span className="kbd">/</span>
          </button>
          <button type="button" role="menuitem" className="topbar-menu__item" onClick={run(onAbout)}>
            <span className="topbar-menu__label">About this site</span>
            <span className="topbar-menu__says">Who wrote what, and how the notes were made</span>
          </button>
          {/* On an essay a phone's bar has no room for the two buttons that do this elsewhere. */}
          {small && route.view === "read" && (
            <>
              <button type="button" role="menuitem" className="topbar-menu__item" onClick={run(tour.start)}>
                <span className="topbar-menu__label">{HOW_TO}</span>
              </button>
              <button type="button" role="menuitem" className="topbar-menu__item" onClick={run(() => setScheme(scheme === "dark" ? "light" : "dark"))}>
                <span className="topbar-menu__label">{scheme === "dark" ? "Day scheme" : "Night scheme"}</span>
              </button>
            </>
          )}
          <a role="menuitem" className="topbar-menu__item" href={LIBRARY} onClick={() => setOpen(false)}>
            <span className="topbar-menu__label">Reading library</span>
            <span className="topbar-menu__says">Every paper and essay of Will Cook’s that has a reader like this one</span>
          </a>
        </div>
      )}
    </>
  );
}

export function TopBar({ route, onSearch, onAbout }: { route: Route; onSearch(): void; onAbout(): void }) {
  const corpus = useCorpus();
  const scheme = useScheme();
  const matching = usePeer();
  const { done, running: touring } = useTour();
  // Pointer on the "?" or focus there: fetch everything the tour shows, so no step waits to load.
  const { manifest } = useCorpus();
  const warm = () => warmTour(manifest);
  const reading: EditionId = route.view === "read" ? route.edition : place.edition;
  const to = (view: Route["view"]): string =>
    view === "read" ? href({ view: "read", edition: reading, pane: "notes" }) : href({ view } as Route);
  return (
    <header className="topbar">
      <span className="fam-lockup">
        <a className="fam-lockup__home topbar__owner" href={HOME} rel="author" aria-label="Will Cook, home page" title="All of Will Cook’s projects and videos">
          <img src={`${import.meta.env.BASE_URL}plectis.svg`} alt="" width={24} height={24} />
          <span className="fam-lockup__owner" translate="no">Will Cook</span>
        </a>
        <span className="fam-lockup__rule topbar__rule" aria-hidden="true" />
        <a className="fam-lockup__site topbar__mark" href={href({ view: "compare" })} translate="no" aria-label="Frontier Essay Reader">
          <SiteMark />
          <span className="fam-lockup__name topbar__name">Frontier Essay Reader</span>
        </a>
      </span>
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
              href={href(peer && route.view === "read"
                ? { view: "read", edition: id, sentence: peer, pane: route.pane, row: route.row, pair: route.pair }
                : { view: "read", edition: id, pane: "notes" })}
            >
              {corpus.short(id)}
            </a>
          );
        })}
      </nav>
      <nav className="topbar__views" aria-label="Views">
        {VIEWS.map(({ view, label, title }) => (
          <a key={view} className="topbar__view" data-view={view} href={to(view)} title={title} aria-current={route.view === view ? "page" : undefined}>
            {view === "map" ? (
              <>
                <span className="topbar__long">{label}</span>
                <span className="topbar__short">{MAP_SHORT}</span>
              </>
            ) : label}
          </a>
        ))}
        <More route={route} to={to} onSearch={onSearch} onAbout={onAbout} />
      </nav>
      {/* After the views, so a press on one never moves the others. */}
      {!touring && <WayBack />}
      <div className="topbar__tools">
        {/* Until this browser has been through the tour its button stands out; afterwards it is one quiet mark. */}
        <button type="button" className="control control--plain topbar__tour" data-new={done ? undefined : ""} onClick={tour.start} onPointerEnter={warm} onFocus={warm} aria-label="How to use this site: a short tour" title="How to use this site: a short tour (?)" aria-keyshortcuts="?">
          <svg width="21" height="21" viewBox="0 0 16 16" aria-hidden="true">
            <g fill="none" stroke="currentColor" strokeWidth="1.35" strokeLinecap="round" strokeLinejoin="round">
              <circle cx="8" cy="8" r="6.6" />
              <path d="M6.2 6.4a1.85 1.85 0 1 1 2.75 1.6c-.6.36-.95.72-.95 1.35" />
            </g>
            <circle cx="8" cy="11.45" r="0.8" fill="currentColor" />
          </svg>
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
      </div>
    </header>
  );
}
