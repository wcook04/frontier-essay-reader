// The address names the view and what is selected in it, so every state can be linked and Back works.
//   (no address, or #/)               the two essays compared: the same page as #/compare
//   #/read/amodei                     an essay, following the reading position
//   #/read/amodei/<sentence>          a selected sentence (?v=graph|timeline|sources|compare)
//                                     (?v=graph&c=<claim> opens a claim in the graph; a c= with no v opens the graph too)
//                                     (?q=<n> for an answer, ?v=sources&n=<id> for a note or &cite=<n> for a phrase)
//                                     (?v=compare&r=<point> or ?v=timeline&e=<event> to keep a specific result open)
//   #/compare   #/map?c=<claim>   #/map?r=<comparison>   #/sources?s=<source>   #/timeline?e=<event>&s=<sentence>
//   #/map?c=<claim>&v=evidence&case=<argument>    the same case can be selected under #/sources?s=<source>
//   #/map?c=<claim>&v=links&link=<neighbour>  one link within an essay, optionally &n=<note>
//   &pair=<from>%3E<to>              the two claims behind a blue link in Compare, Map or Read
//   #/timeline?later=1&e=<event>     a reading by source date, with optional sentence and filters
//   #/timeline?key=1                 key events only, combinable with the other timeline filters
//   #/timeline?r=<comparison>&pair=<link>   events cited for these two claims
//   #/sources?s=<source>&page=<pdf page> or &t=<seconds>  references at that location
//   #/sources?s=<source>&e=<event>&r=<comparison>&ref=<n>   return to this dated citation
//   #/timeline?e=<event>&r=<comparison>&ref=<n>  the nth source of that event
//   #/read/<essay>/<sentence>?q=check  the evidence question, also retained on its source notes
//   #/read/<essay>/<sentence>?q=plain  the sentence in simpler words, over its explanation
//   #/questions?s=<source>&answers=1  follow the questions by page or playback time
//   #/questions?checks=1              questions about weighing the evidence
//   #/questions?for=<kind of reader>&e=<essay>&find=<words>
//   #/background?p=<piece>            what to know before reading; p opens one piece
//   #/glossary?t=<term>               every defined term; t opens one
//   #/argdown?c=<claim>               an Argdown file the reader opened; the file itself is never in the address

import { nowIn } from "./compare/merged";
import { useSyncExternalStore } from "react";
import { phone } from "./phone";
import { overPage } from "./way/layers";
import { wayState } from "./way/way";
import type { EditionId, EventKind, NoteRef, ReaderKind } from "./api";
import { EVENT_KIND, READER } from "./words";

/** The pane's views of a sentence, in the order of its tabs. "notes" is the context, the one every sentence has. */
export type PaneView = "notes" | "graph" | "timeline" | "sources" | "compare";
export const PANES: readonly PaneView[] = ["notes", "graph", "timeline", "sources", "compare"];

/** "check" is the question on weighing the evidence; "plain" is the sentence in simpler words. */
export type QuestionKey = number | "check" | "plain";

export type Route =
  | { view: "read"; edition: EditionId; sentence?: string; pane: PaneView; claim?: string; ask?: QuestionKey; note?: string; cite?: number; row?: string; pair?: string; event?: string }
  | { view: "questions"; source?: string; answers?: boolean; reader?: ReaderKind; checks?: boolean; edition?: EditionId; find?: string }
  | { view: "background"; piece?: number }
  | { view: "glossary"; term?: string }
  | { view: "argdown"; claim?: string }
  | { view: "compare"; row?: string; pair?: string; test?: boolean }
  | { view: "map"; claim?: string; row?: string; pair?: string; test?: boolean; context?: boolean; panel?: "links" | "evidence"; voice?: string; link?: string; note?: string }
  | { view: "sources"; voice?: string; source?: string; page?: number; second?: number; from?: string; event?: string; row?: string; ref?: number; pair?: string }
  | { view: "timeline"; keyOnly?: boolean; later?: boolean; find?: string; kind?: EventKind; event?: string; sentence?: string; row?: string; ref?: number; pair?: string };

/** A catalogue occurrence names a specific note, answer or quoted phrase. */
export function evidenceRoute(edition: EditionId, ref: NoteRef): Route {
  const target = { view: "read" as const, edition, sentence: ref.sentence_id };
  if (ref.use === "question") return { ...target, pane: "notes", ask: ref.number };
  if (ref.use === "phrase") return { ...target, pane: "sources", cite: ref.number };
  return { ...target, pane: "sources", note: ref.id };
}

function ordinal(value: string | null) {
  return value && /^[1-9]\d*$/.test(value) && Number.isSafeInteger(Number(value)) ? Number(value) : undefined;
}

export function parse(hash: string): Route {
  const [path, query = ""] = hash.replace(/^#\/?/, "").split("?");
  const parts = path.split("/").filter(Boolean).map((part) => {
    try { return decodeURIComponent(part); } catch { return ""; }
  });
  const params = new URLSearchParams(query);
  const voice = params.get("case") || undefined;
  // A question that was merged into another opens the one that took it in.
  const asked = params.get("r") || undefined;
  const point = asked && nowIn(asked);
  const pair = point ? params.get("pair") || undefined : undefined;
  const test = pair && params.get("test") === "1" ? true : undefined;
  if (!parts[0] || parts[0] === "compare") return { view: "compare", row: point, pair, test };
  if (parts[0] === "map") {
    const claim = params.get("c") || undefined;
    const panel = claim && params.get("v");
    const link = panel === "links" ? params.get("link") || undefined : undefined;
    return { view: "map", claim, row: claim ? undefined : point, pair: claim ? undefined : pair,
      test: claim ? undefined : test,
      context: !claim && pair && params.get("context") === "1" ? true : undefined,
      panel: panel === "links" || panel === "evidence" ? panel : undefined,
      voice: panel === "evidence" && !params.get("n") ? voice : undefined,
      link, note: panel === "evidence" || link ? params.get("n") || undefined : undefined };
  }
  if (parts[0] === "argdown") return { view: "argdown", claim: params.get("c") || undefined };
  if (parts[0] === "glossary") return { view: "glossary", term: params.get("t") ?? undefined };
  // The glossary was once the foot of the Background page: an older link to a term there opens the glossary.
  if (parts[0] === "background" && params.get("t")) return { view: "glossary", term: params.get("t")! };
  if (parts[0] === "background") return { view: "background", piece: params.get("p") !== null && /^\d+$/.test(params.get("p")!) ? Number(params.get("p")) : undefined };
  if (parts[0] === "sources") {
    const source = params.get("s") || undefined;
    const from = params.get("from") || undefined;
    const event = params.get("e") || undefined;
    const ref = ordinal(params.get("ref"));
    const page = ordinal(params.get("page"));
    const t = params.get("t");
    const second = t === "0" ? 0 : ordinal(t);
    if (source && (page || second !== undefined))
      return { view: "sources", source, ...(page ? { page } : { second }) };
    if (source && !from && event && ref && point) return { view: "sources", source, event, ref, row: point, pair };
    if (source && !from && voice) return { view: "sources", source, voice };
    return { view: "sources", source, from };
  }
  if (parts[0] === "questions") {
    const reader = params.get("for");
    const edition = params.get("e");
    const checks = params.get("checks") === "1";
    const source = checks ? undefined : params.get("s") || undefined;
    return { view: "questions", ...(source ? { source, answers: params.get("answers") === "1" } : {}), ...(checks ? { checks: true } : {}), reader: checks || source ? undefined : reader === "general" ? "" : reader && Object.hasOwn(READER, reader) ? reader as ReaderKind : undefined,
      edition: edition === "amodei" || edition === "openai" ? edition : undefined,
      find: params.get("find") || undefined };
  }
  if (parts[0] === "timeline") {
    const event = params.get("e") || undefined;
    const sentence = params.get("s") || undefined;
    const row = sentence ? undefined : point;
    const kind = params.get("kind");
    return { view: "timeline", event, sentence, row,
      keyOnly: params.get("key") === "1" ? true : undefined,
      later: !row && params.get("later") === "1" ? true : undefined,
      kind: kind && Object.hasOwn(EVENT_KIND, kind) ? kind as EventKind : undefined,
      find: params.get("find") || undefined,
      pair: row ? pair : undefined, ref: event && row ? ordinal(params.get("ref")) : undefined };
  }
  return {
    view: "read",
    edition: parts[1] === "openai" ? "openai" : "amodei",
    sentence: parts[2],
    // An older link to the research notes opens Sources, which now holds them. The graph was once
    // under every tab, so a link to a claim with no tab named opens the Graph tab, which shows it.
    pane: PANES.find((pane) => pane === params.get("v")) ?? (params.get("v") === "evidence" ? "sources" : params.get("c") ? "graph" : "notes"),
    claim: params.get("c") ?? undefined,
    ask: params.get("q") === "check" || params.get("q") === "plain" ? params.get("q") as QuestionKey : ordinal(params.get("q")),
    note: params.get("n") || undefined,
    cite: ordinal(params.get("cite")),
    // A question belongs to the sentence, including while its sources are open.
    row: parts[2] ? point : undefined, pair: parts[2] ? pair : undefined,
    event: params.get("v") === "timeline" ? params.get("e") || undefined : undefined,
  };
}

export function href(route: Route): string {
  const params = new URLSearchParams();
  let path: string;
  if (route.view === "read") {
    path = `read/${route.edition}${route.sentence ? `/${encodeURIComponent(route.sentence)}` : ""}`;
    // A claim belongs to the graph, and a claim with no tab named opens the graph: so an opened claim
    // keeps the address it always had, and under another tab the claim is left out.
    const claim = route.pane === "graph" ? route.claim : undefined;
    if (route.pane !== "notes" && !claim) params.set("v", route.pane);
    if (claim) params.set("c", claim);
    if (route.ask) params.set("q", String(route.ask));
    if (route.note) params.set("n", route.note);
    if (route.cite) params.set("cite", String(route.cite));
    if (route.sentence && route.row) params.set("r", route.row);
    if (route.pane === "timeline" && route.event) params.set("e", route.event);
  } else {
    path = route.view;
    if ((route.view === "compare" || route.view === "map") && route.row) params.set("r", route.row);
    if (route.view === "map" && route.claim) {
      params.set("c", route.claim);
      if (route.panel) params.set("v", route.panel);
      const link = route.panel === "links" && route.link;
      if (link) params.set("link", link);
      if ((route.panel === "evidence" || link) && route.note) params.set("n", route.note);
      else if (route.panel === "evidence" && route.voice) params.set("case", route.voice);
    }
    if (route.view === "sources" && route.source) {
      params.set("s", route.source);
      if (route.page) params.set("page", String(route.page));
      else if (route.second !== undefined) params.set("t", String(route.second));
      else if (route.from) params.set("from", route.from);
      else if (route.event && route.row && route.ref) {
        params.set("e", route.event);
        params.set("r", route.row);
        params.set("ref", String(route.ref));
      } else if (route.voice) params.set("case", route.voice);
    }
    if (route.view === "timeline" && route.keyOnly) params.set("key", "1");
    if (route.view === "timeline" && route.find) params.set("find", route.find);
    if (route.view === "timeline" && route.kind) params.set("kind", route.kind);
    if (route.view === "timeline" && route.later && (!route.row || route.sentence)) params.set("later", "1");
    if (route.view === "timeline" && route.event) params.set("e", route.event);
    if (route.view === "timeline" && route.sentence) params.set("s", route.sentence);
    if (route.view === "timeline" && !route.sentence && route.row) {
      params.set("r", route.row);
      if (route.event && route.ref) params.set("ref", String(route.ref));
    }
    if (route.view === "background" && route.piece !== undefined) params.set("p", String(route.piece));
    if (route.view === "argdown" && route.claim) params.set("c", route.claim);
    if (route.view === "glossary" && route.term) params.set("t", route.term);
    if (route.view === "questions" && route.source && !route.checks) {
      params.set("s", route.source);
      if (route.answers) params.set("answers", "1");
    }
    if (route.view === "questions" && route.checks) params.set("checks", "1");
    else if (route.view === "questions" && route.reader !== undefined) params.set("for", route.reader || "general");
    if (route.view === "questions" && route.edition) params.set("e", route.edition);
    if (route.view === "questions" && route.find) params.set("find", route.find);
  }
  if ("pair" in route && params.has("r") && route.pair)
    params.set("pair", route.pair);
  if (route.view === "map" && route.context && params.has("pair")) params.set("context", "1");
  if ((route.view === "compare" || route.view === "map") && route.test && params.has("pair")) params.set("test", "1");
  const query = params.toString();
  return `#/${path}${query ? `?${query}` : ""}`;
}

/** The page an address is on, without what is selected in it. */
export function pageOf(hash: string): string {
  const route = parse(hash);
  return route.view === "read" ? `read:${route.edition}` : route.view;
}

/** On a phone, what is chosen on a page changes the entry in hand, and what is open there has an entry of its own (way/layers.ts). */
export function navigate(route: Route, options: { replace?: boolean; fromQuestion?: boolean } = {}): void {
  const next = href(route);
  if (next === window.location.hash) return;
  const same = phone() && pageOf(next) === pageOf(window.location.hash);
  if (options.replace || same) window.history.replaceState(wayState(), "", next);
  else if (overPage()) window.history.replaceState(null, "", next);
  else window.history.pushState(options.fromQuestion ? { questionOrigin: window.location.hash } : null, "", next);
  window.dispatchEvent(new HashChangeEvent("hashchange"));
}

const subscribe = (listener: () => void) => {
  window.addEventListener("hashchange", listener);
  window.addEventListener("popstate", listener);
  return () => {
    window.removeEventListener("hashchange", listener);
    window.removeEventListener("popstate", listener);
  };
};

let lastHash = "";
let lastRoute: Route = parse("");

export function useRoute(): Route {
  return useSyncExternalStore(subscribe, () => {
    const hash = window.location.hash;
    if (hash !== lastHash) {
      lastHash = hash;
      lastRoute = parse(hash);
    }
    return lastRoute;
  });
}
