import { lazy, Suspense, useEffect, useLayoutEffect, useState } from "react";
import { ReadPage } from "./read/ReadPage";
import { useRoute } from "./router";
import { SearchPalette } from "./SearchPalette";
import { TopBar } from "./TopBar";
import { loadTour } from "./tour/preload";
import { tour, useTour } from "./tourState";
import { AboutSheet } from "./AboutSheet";
import { TermTip } from "./glossary/TermTip";
import { TopicTip } from "./TopicTip";

const Tour = lazy(() => loadTour().then((m) => ({ default: m.Tour })));
const ComparePage = lazy(() => import("./compare/ComparePage").then((m) => ({ default: m.ComparePage })));
const MapPage = lazy(() => import("./map/MapPage").then((m) => ({ default: m.MapPage })));
const TimelinePage = lazy(() => import("./timeline/TimelinePage").then((m) => ({ default: m.TimelinePage })));
const QuestionsPage = lazy(() => import("./questions/QuestionsPage").then((m) => ({ default: m.QuestionsPage })));
const BackgroundPage = lazy(() => import("./background/BackgroundPage").then((m) => ({ default: m.BackgroundPage })));
const GlossaryPage = lazy(() => import("./glossary/GlossaryPage").then((m) => ({ default: m.GlossaryPage })));
const SourcesPage = lazy(() => import("./sources/SourcesPage").then((m) => ({ default: m.SourcesPage })));

const editable = (target: EventTarget | null) => target instanceof HTMLElement && (target.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(target.tagName));

export function App() {
  const route = useRoute();
  const [search, setSearch] = useState(false);
  const touring = useTour().running;
  const [about, setAbout] = useState(false);

  // The map sizes its scrolling panel against the viewport. Apply that
  // layout before child effects scroll to a citation from Search or Sources.
  useLayoutEffect(() => {
    document.documentElement.dataset.view = route.view;
  }, [route.view]);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "k") {
        event.preventDefault();
        setSearch(true);
        return;
      }
      if (event.metaKey || event.ctrlKey || event.altKey || editable(event.target)) return;
      if (event.key === "/") {
        event.preventDefault();
        setSearch(true);
      } else if (event.key === "?") tour.start();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  return (
    <div className="app">
      <a className="skip-link" href="#main">
        Skip to the text
      </a>
      <TopBar route={route} onSearch={() => setSearch(true)} onAbout={() => setAbout(true)} />
      <main id="main" tabIndex={-1}>
        <Suspense fallback={<p className="app-state">Loading</p>}>
          {route.view === "read" && <ReadPage route={route} />}
          {route.view === "compare" && <ComparePage route={route} />}
          {route.view === "map" && <MapPage route={route} />}
          {route.view === "sources" && <SourcesPage route={route} />}
          {route.view === "timeline" && <TimelinePage key={JSON.stringify([route.sentence, route.row])} route={route} />}
          {route.view === "questions" && <QuestionsPage route={route} />}
          {route.view === "background" && <BackgroundPage route={route} />}
          {route.view === "glossary" && <GlossaryPage route={route} />}
        </Suspense>
      </main>
      {search && <SearchPalette onClose={() => setSearch(false)} />}
      {touring && (
        <Suspense fallback={null}>
          <Tour />
        </Suspense>
      )}
      {about && <AboutSheet onClose={() => setAbout(false)} />}
      <TermTip />
      <TopicTip />
    </div>
  );
}
