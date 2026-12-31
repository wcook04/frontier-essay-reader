// The reader bundle as the page reads it. `frontier-reader build` writes `manifest.json` and
// content-addressed objects (docs/backend.md); every object is fetched once and kept, because a
// path that contains its own SHA-256 can never change.

export interface Descriptor {
  path: string;
  sha256: string;
  bytes: number;
}

export type EditionId = "amodei" | "openai";
export type Status = "documented" | "attributed" | "qualified" | "open";
export type Relation = "supports" | "motivates" | "carries_out" | "part_of" | "addresses" | "qualifies" | "illustrates" | "complements";
/** How the two essays stand on a point, strongest difference first. */
export type Stance = "disagree" | "amodei_only" | "openai_only" | "differently" | "agree";

export interface Topic {
  label: string;
  /** What the topic is about, in one sentence. */
  says: string;
  family: string;
  order: number;
  color: { light: string; dark: string };
}

export interface Family {
  id: string;
  name: string;
}

export interface EditionInfo {
  id: EditionId;
  title: string;
  authors: string[];
  display_date: string;
  url: string;
  snapshot_sha256: string;
  /** The essay's main points in this site's words, each from one sentence, shown under the title. */
  in_short?: { point: string; text: string; sentence_id: string }[];
  sections: { id: string; title: string; title_by: "author" | "reader"; source_url: string }[];
}

export interface Catalog {
  as_of: string;
  editions: EditionInfo[];
  topics: Record<string, Topic>;
  families: Family[];
  counts: Record<string, number>;
}

export interface Manifest {
  schema: string;
  catalog: Catalog;
  sections: Record<EditionId, Record<string, Descriptor>>;
  context_index?: Descriptor;
  inline_citations?: boolean;
  bibliography?: Descriptor;
  bibliographies?: Record<EditionId, Descriptor>;
  bibliography_pages?: Record<EditionId, Descriptor[]>;
  statement_index: Descriptor;
  source_index: Descriptor;
  originals: Record<EditionId, Descriptor>;
  /** Each essay's map as an Argdown file. A bundle built before there was one has none. */
  argdown?: Record<EditionId, Descriptor>;
  graph: Descriptor;
  comparison: Descriptor;
  synthesis: Descriptor;
  glossary: Descriptor;
  primer: Descriptor;
  search: Descriptor;
  sources: Descriptor;
  timeline: Descriptor;
}

export interface Reference {
  id: string;
  kind: "source" | "footnote";
  target: string;
}

export interface Segment {
  text: string;
  reference?: Reference;
}

export interface Block {
  id: string;
  edition: EditionId;
  kind: "paragraph" | "list_item" | "footnote";
  section: string | null;
  segments: Segment[];
  sentence_ids: string[];
  marker?: string;
  list_label?: string;
  depth?: number;
  number?: number;
  source_url?: string;
}

/** What a sentence opens, known before its detail is fetched. */
export interface Marks {
  block: string;
  start: number;
  end: number;
  topic_ids: string[];
  kind: string;
  finding_statuses: Status[];
  /** How many findings cover the sentence, and how many sources its author links in it. */
  findings: number;
  /** How many sourced notes add to the sentence, and how many questions a reader would ask are answered under it. */
  notes: number;
  questions: number;
  /** How many dated events the research ties to the sentence. */
  events: number;
  links: number;
  /** Sources the note names that the author does not link in the sentence. */
  named: number;
  comparison_ids: string[];
  /** The strongest stance among those comparisons, so the page can mark a disagreement in the margin. */
  comparison_stance: Stance | null;
  claim_ids: string[];
}

export interface SectionShard {
  edition_id: EditionId;
  id: string;
  title: string;
  /** "reader": a label this reader gave an unheaded part, never printed inside the essay. */
  title_by: "author" | "reader";
  source_url: string;
  blocks: Block[];
  footnotes: Record<string, Block>;
  sentences: Record<string, Marks>;
  contexts?: Record<string, Descriptor>;
  statements: Record<string, Descriptor>;
}

export interface SourceCard {
  id: string;
  title: string;
  url: string;
  kind: string;
  locator?: string;
  note?: string;
  status?: string;
  evidence_url?: string;
}

/**
 * One fact that adds to a sentence, with the source it comes from. `status` says how far the
 * source goes: a public record, the account of the party concerned, support within a stated
 * limit, an unresolved question, or background.
 */
export interface Note {
  id: string;
  heading: string;
  text: string;
  status: "on_record" | "stated" | "caveat" | "open" | "background";
  /** The source's own date: a year, a month or a day, or empty when it gives none. */
  date: string;
  url: string;
  locator: string;
  source_title?: string;
  source_id?: string;
  source_type?: string;
  /** How the fact bears on the sentence: it supports it, complicates it, cuts against it, or is background. */
  bears: Bears;
  /** Whose document the note cites: a company's own, a government's, an independent body's, and so on. */
  party: Party;
  publisher: string;
  lens: string[];
  /** Put aside by the commentary's author as repeating a nearby note or straying from the sentence. Still a sourced fact. */
  aside?: boolean;
  /** One sentence on what the fact tells you about this sentence of the essay. */
  tells?: string;
}

export type Bears = "supports" | "complicates" | "against" | "background";
export type Party = "author" | "company" | "government" | "independent" | "academic" | "press";
/** What a sentence is doing: stating a fact, reporting the author's own company, forecasting, proposing, and so on. */
export type SentenceKind = "fact" | "own_report" | "forecast" | "proposal" | "argument" | "value" | "definition" | "transition";

/** A way to test a reading against one or more notes on the same sentence. */
export interface EvidenceQuestion {
  q: string;
  a: string;
  note_ids: string[];
}

/** What the research adds to a sentence as a whole. */
export interface Reading {
  check?: EvidenceQuestion;
  kind: SentenceKind;
  /** The paragraph a reader sees first: what the sentence means, the background it assumes and how the thing it describes works. */
  commentary?: string;
  /** Questions a reader would ask at this sentence, each with its answer and the source of the answer. */
  questions?: Question[];
  /** Up to three of them to show first, counted from one in the order above. */
  leads?: number[];
  /** The sentence in simpler words, shown when a reader asks for it. */
  plain?: string;
  /** Other sentences of either essay that this one leads to or depends on, and how. */
  connects?: { sentence_id: string; edition_id: EditionId; how: string }[];
  /** One limit on the commentary a reader should know, or empty. */
  caveat?: string;
  /** The phrases of the commentary that a source backs, in the order they end. Offsets are UTF-16 units. */
  cites?: Cite[];
  /** The commentary as a few points to take in at a glance, each led by its point and carrying the source marks (indices into cites) of what it states. */
  bullets?: { point: string; text: string; cites: number[] }[];
  /** Pieces of background that matter at this sentence. */
  background?: { index: number; title: string; text: string; for: PrimerReader }[];
  /** The earlier explanation, shown only where there is no commentary. */
  explains?: string;
  /** Questions the sources leave open. */
  open: string[];
  /** What was looked for and not found. */
  searched: string[];
  other_essay: {
    relation: "addresses" | "does_not_mention";
    sentence_ids: string[];
    text: string;
    /** The same as two short bullets, the other essay first, each named by its essay. */
    bullets?: { point: string; text: string }[];
  };
}

/** A phrase of the paragraph beside a sentence, and the place in a source that backs it. */
export interface Cite {
  start: number;
  end: number;
  locator: string;
  source: { id: string; url: string; title: string; publisher: string; date: string; party: Party };
}

export type TermKind = "term" | "body" | "person" | "law" | "document" | "measure";
export interface GlossaryEntry {
  label: string;
  /** One or two sentences, short enough for a card over the text. */
  definition: string;
  /** A longer account, opened from the card. */
  more?: string;
  kind?: TermKind;
  /** The forms the term takes in running text. A name is matched as written; a term in either case. */
  forms: string[];
  /** Forms that are ordinary words elsewhere. They are marked only in the places listed in `ok`. */
  careful?: string[];
  ok?: string[];
  /** What the term means in one place only, by place: a sentence id, `<id>/c` its paragraph, `<id>/a<n>` its nth answer. */
  local?: Record<string, string>;
  source?: { url: string; title: string } | null;
  locator?: string;
  /** Every sentence at which the term is marked, in reading order. */
  places?: string[];
  /** Named in most paragraphs (an essay's own author or company): defined on the Glossary page, never marked in the text. */
  quiet?: boolean;
}
/** Every term the site defines, by id. */
export type GlossaryDoc = Record<string, GlossaryEntry>;

/** Who a piece of background is written for. */
export type PrimerReader = "newcomer" | "technical" | "security" | "law" | "economics";
export interface PrimerDoc {
  readers: PrimerReader[];
  /** Each essay's argument in ten sentences. */
  in_ten: Partial<Record<EditionId, string[]>>;
  pieces: { title: string; text: string; for: PrimerReader; locator: string; source: Cite["source"] | null; sentences: { id: string; edition_id: EditionId }[] }[];
}

/** The kind of reader a question is for; empty is any reader. */
export type ReaderKind = "" | "economics" | "law" | "technical" | "security" | "history" | "policy" | "international" | "business";
export interface Question {
  also?: Pick<Cite, "source" | "locator">[];
  q: string;
  a: string;
  for: ReaderKind;
  /** Where in the source the answer is. */
  locator: string;
  source: { id: string; url: string; title: string; publisher: string; date: string; party: Party } | null;
}

interface Cited {
  sentence_ids: string[];
  url?: string;
  source_title?: string;
  locator?: string;
}
/** Who a sentence names, what its numbers count, how its precedents work, and what its terms mean. */
export interface Reference {
  who: (Cited & { name: string; what: string })[];
  numbers: (Cited & { quantity: string; counts: string; context: string })[];
  precedents: (Cited & { name: string; how_it_works: string })[];
  terms: (Cited & { term: string; definition: string })[];
}

export interface CaseClip {
  clip: { start: number; end: number };
  locator: string;
  url: string;
}

export interface MapUse {
  id: string;
  claim: string;
  title: string;
  side: "for" | "against";
  who: string;
  locator: string;
  clips?: CaseClip[];
}

/** A named person or group making the case for or against a claim, in a published source. */
export interface Voice {
  id: string;
  catalog_id: string;
  clips?: CaseClip[];
  who: string;
  role: string;
  says: string;
  date: string;
  url: string;
  source_title: string;
  locator: string;
}

/** A place where a note names a source, in code points of the note's text. */
export interface Mention {
  start: number;
  end: number;
  source_id: string;
  title: string;
  url: string;
}

export interface Finding {
  id: string;
  mentions: Mention[];
  status: Status;
  basis: string;
  text: string;
  reviewed_as_of: string;
  sentence_ids: string[];
  sources: SourceCard[];
}

export interface ClaimNode {
  id: string;
  title: string;
  text: string;
  kind: string;
  sentence_ids: string[];
  topic_ids: string[];
  distance?: number;
  /** The published case for and against the claim. Only the whole graph carries these. */
  evidence?: (Note & { sentence_id: string })[];
  assessment?: { text: string; note?: string; voice?: string }[];
  case_for?: Voice[];
  case_against?: Voice[];
  /** What was looked for when no named case was found. */
  case_searched?: string[];
  /** How far this site's title and text stand from the essay, and the author's words that carry them. */
  wording?: { grade: "stated" | "reworded" | "gathered" | "supplied"; phrases: { sentence_id: string; text: string }[]; note?: string };
  /** Beside a sentence: how many named cases the whole graph holds for this claim. */
  cases?: number;
}

export interface ClaimEdge {
  /** An editorial, undirected link to one point on the Compare page. */
  comparison_id?: string;
  from: string;
  to: string;
  relation: Relation;
  why: string;
  /** What a comparison finds, in a few words. A link inside an essay has only its sentence. */
  label?: string;
  /** The link as one sentence. */
  reads_as: string;
  /** "stated": the author makes the link in the sentences named. "reconstructed": the link is this site's reading. */
  basis: "stated" | "reconstructed";
  stated_in: string[];
  /** Passages we read together when the author does not draw the link. */
  inferred_from?: string[];
  /** The site’s explanation of the connection, in the shared graph. */
  commentary?: string;
  /** One note on a passage at either end, resolved from that claim's evidence. */
  note_id?: string;
}

/** A blue line identifies two claims. Its words are an editorial reading of the quoted evidence. */
export interface ComparisonPair {
  /** An editorial question with one note on each of the two quotations. */
  test?: {
    question: string;
    reason: string;
    notes: Record<EditionId, Pick<Note, "id" | "heading" | "publisher" | "source_title" | "source_id" | "locator" | "url"> & { sentence_id: string }>;
  };
  id: string;
  label: string;
  reading: string;
  claims: Record<EditionId, string>;
  titles: Record<EditionId, string>;
  sides: Record<EditionId, string[]>;
}

export const edgeKey = (e: Pick<ClaimEdge, "from" | "to">) => `${e.from}>${e.to}`;

export interface Comparison {
  /** Available in the comparison and graph bundles. */
  pairs?: ComparisonPair[];
  id: string;
  stance: Stance;
  topic_id: string;
  /** The point at issue, as a short question or label. */
  title: string;
  /** Each author's answer in a few words, set beside the question in the picture of the two essays. */
  answer: Record<EditionId, string>;
  /** Each author's position in one line, for a list. */
  short: Record<EditionId, string>;
  /** The words of each one-line position that carry it, printed in bold. */
  key?: Partial<Record<EditionId, string>>;
  /** What separates the two positions, or what they share. */
  crux: string;
  /** The authors' sentences on the point, the one that says most first. Empty where an essay has none near it. */
  sides: Record<EditionId, string[]>;
  /** One dated thing a company said on the question outside an essay that doesn't say it. `answer` is short enough for the picture. */
  said_elsewhere?: Partial<Record<EditionId, { text: string; answer?: string; event_id: string; source_index?: number; date: string; url: string }>>;
  /** What a company has said outside its essay, as a dated event. Never part of the essay's position. */
  elsewhere: { pair_ids?: string[]; edition: EditionId; text: string; event_id: string; source_index?: number; source_date?: string; start: string; end?: string; title: string; url: string; source_id?: string; source_title?: string; locator?: string; planned?: boolean; public?: string }[];
}

export interface StatementRef {
  id: string;
  kind: "source" | "footnote";
  label: string;
  start: number;
  end: number;
  target: string;
  source?: SourceCard;
  footnote?: Block;
  sources?: SourceCard[];
}

export interface Statement {
  id: string;
  edition_id: EditionId;
  section_id: string | null;
  anchor: string;
  original_text: string;
  annotation: { kind: string; plain_language: string; reader_context: string; mentions: { plain_language: Mention[]; reader_context: Mention[] } };
  topic_ids: string[];
  terms: { id: string; label: string; definition: string }[];
  references: StatementRef[];
  checks: Finding[];
  notes: Note[];
  reading: Reading | null;
  reference: Reference;
  /** Zero-based rows in this bundle's timeline. Older exports carried event IDs. */
  event_positions?: { direct: number[]; context: number[] };
  events?: { direct: string[]; context: string[] };
  argument: {
    roots: string[];
    root_basis: "literal_sentence" | "same_passage" | "edition_topic" | "no_claim_context";
    nodes: ClaimNode[];
    edges: ClaimEdge[];
    truncated: boolean;
  };
  /** Dated records and individual claim pairs arrive in the shared comparison document. */
  comparisons: Omit<Comparison, "elsewhere" | "pairs" | "answer">[];
  previous: string | null;
  next: string | null;
}

/** Fields the explanation, its evidence question and the map chooser actually use. */
export interface ReadingContext {
  id: string;
  annotation?: Statement["annotation"];
  reading: Omit<Reading, "searched" | "open"> | null;
  references: StatementRef[];
  notes: Pick<Note, "id" | "heading" | "publisher" | "date">[];
  comparisons: Pick<Comparison, "id" | "stance">[];
  argument: { roots: string[]; nodes: Pick<ClaimNode, "id" | "title">[] };
  citation_links: Record<string, { source: string; claims?: NoteRef["claims"] }>;
}

export interface Graph {
  nodes: Record<string, Omit<ClaimNode, "id">>;
  edges: ClaimEdge[];
  theses: string[];
  comparisons: Comparison[];
}

export interface Thread {
  id: string;
  title: string;
  text: string;
  open_question: string;
  sentence_ids: string[];
  finding_ids: string[];
  comparison_ids: string[];
}

export interface TimelineEvent {
  date: string;
  precision: "day" | "month";
  kind: string;
  text: string;
  finding_id: string;
}

export interface Synthesis {
  in_brief: Record<EditionId, { text: string; sentence_ids: string[] }[]>;
  threads: Thread[];
  timeline: TimelineEvent[];
  findings: Record<string, Finding>;
  finding_explanations: Record<Status, string>;
}

export type EventKind = "law" | "policy" | "publication" | "statement" | "test" | "release" | "agreement" | "action";

/** Something that happened or is planned, with when, who, and the sources that record it. */
export interface DatedEvent {
  id: string;
  /** A year, a month or a day, as precisely as the record gives it. */
  start: string;
  end: string;
  /** When the public record appeared, where that is later than the event. */
  public: string;
  /** Announced or scheduled, and not shown to have happened when the essay was published. */
  planned: boolean;
  kind: EventKind;
  actor: string;
  title: string;
  text: string;
  /** What the record does not show. */
  limit: string;
  sources: { url: string; title: string; locator: string; revised_on?: string; pdf_page?: number; clip?: { start: number; end: number } }[];
  /** Sentences of either essay the event bears on. */
  sentences: string[];
  /** Set on the event that is an essay's own publication. */
  essay?: EditionId;
  /** Sentences on the same subject that it is not tied to. */
  context: string[];
}

export interface EventPoint {
  id: string;
  title: string;
  citations: { pair_ids: string[]; source_index: number; source_date: string; edition: EditionId; text: string }[];
}

export interface Followup {
  date: string;
  title: string;
  text: string;
  source_indices: number[];
  sentence_id?: string;
}

export interface TimelineDoc {
  /** Event ID to the editorial reason for including it in the short timeline. */
  key_events?: Record<string, string>;
  /** The event highlighted on the full timeline, with its existing reading and comparison. */
  lead?: { event_id: string; sentence_id: string; comparison_id: string };
  /** The direct event that best explains each sentence, with a note written for this site. */
  sentence_readings?: Record<string, { event_id: string; text: string }>;
  /** Event ID, then sentence ID. Includes direct evidence and related context. */
  event_readings?: Record<string, Record<string, string>>;
  /** The document or revision date for each passage. Empty means unknown. */
  source_dates: Record<string, string[]>;
  followups: Record<string, Followup>;
  /** Only a cited passage can connect a dated account to a particular blue line. */
  pair_labels: Record<string, string>;
  /** Only comparisons which explicitly cite this event, once per point. */
  compared_in: Record<string, EventPoint[]>;
  /** Catalogue IDs in the order of the sources listed on each event. */
  source_ids: Record<string, string[]>;
  as_of: string;
  /** The day each essay was published. */
  essays: Record<EditionId, string>;
  events: DatedEvent[];
}

/** A research note as a list names it: its heading and the sentence it sits beside. */
export interface NoteRef {
  pdf_page?: number;
  clip?: { start: number; end: number };
  claims?: { id: string; title: string }[];
  use: "note" | "question" | "phrase";
  number?: number;
  url?: string;
  locator?: string;
  id: string;
  heading: string;
  sentence_id: string;
}

/** Each cited PDF page or clip start, including overlapping interview extracts. */
export type SourceLocation = ({ page: number } | { second: number }) & {
  url: string;
  note_ids: string[];
  case_ids?: string[];
  events: { event_id: string; source_index: number }[];
};

/** A source that only the notes beside single sentences cite. */
export interface CitedRow {
  map_uses?: MapUse[];
  id: string;
  event_ids?: string[];
  locations?: SourceLocation[];
  url: string;
  /** The source's title where the research recorded one; otherwise empty. */
  title: string;
  publisher: string;
  date: string;
  kind: string;
  party: Party | "";
  sentence_ids: string[];
  notes: NoteRef[];
}

export interface SourceRow extends SourceCard {
  map_uses?: MapUse[];
  /** Address-based bookmark used before the document had a catalogue name. */
  reference_id?: string;
  event_ids?: string[];
  locations?: SourceLocation[];
  party?: Party;
  date?: string;
  /** The edition this source is the text of, when it is one of the two essays. */
  essay_of: EditionId | null;
  /** The essays whose authors link this source in their own text. Empty: added in review. */
  linked_by: EditionId[];
  citations: { sentence_id: string; reference_id: string }[];
  finding_ids: string[];
  /** Every sentence that links it or that one of its findings covers. */
  sentence_ids: string[];
  /** Sentences whose note names it without the author linking it there. */
  mentioned_in: string[];
  /** Research notes that cite this source. */
  notes: NoteRef[];
  published?: string;
}

export interface SearchRow {
  notes?: { id: string; text: string; tells: string }[];
  id: string;
  edition_id: EditionId;
  text: string;
  plain_language: string;
  /** The paragraph beside the sentence, and the questions answered under it. */
  commentary: string;
  questions: { q: string; a: string; for: ReaderKind }[];
  check?: EvidenceQuestion;
  topic_ids: string[];
  terms: string[];
}

const DATA = `${import.meta.env.BASE_URL}data/`;
/** The address of a file in the bundle, for a link that downloads it. */
export const fileAddress = (descriptor: Descriptor) => DATA + descriptor.path;
const kept = new Map<string, Promise<unknown>>();

async function get(path: string, immutable: boolean): Promise<unknown> {
  const response = await fetch(DATA + path, immutable ? undefined : { cache: "no-cache" });
  if (!response.ok) throw new Error(`${path}: ${response.status}`);
  return response.json();
}

/** One immutable object, fetched at most once. */
export function object<T>(descriptor: Descriptor): Promise<T> {
  let hit = kept.get(descriptor.path);
  if (!hit) {
    hit = get(descriptor.path, true);
    kept.set(descriptor.path, hit);
    hit.catch(() => kept.delete(descriptor.path));
  }
  return hit as Promise<T>;
}

export function loadManifest(): Promise<Manifest> {
  return get("manifest.json", false) as Promise<Manifest>;
}

/** An essay as the page lays it out: every section, its footnotes and each sentence's marks. */
export interface Edition {
  info: EditionInfo;
  sections: SectionShard[];
  blocks: Map<string, Block>;
  footnotes: Block[];
  marks: Map<string, Marks>;
  /** Reading order: the body, then the footnotes. */
  order: string[];
  position: Map<string, number>;
  contexts: Map<string, Descriptor>;
  statements: Map<string, Descriptor>;
  text(sentenceId: string): string;
  sectionOf(sentenceId: string): SectionShard | null;
}

export async function loadEdition(manifest: Manifest, id: EditionId): Promise<Edition> {
  const info = manifest.catalog.editions.find((edition) => edition.id === id)!;
  const sections = await Promise.all(info.sections.map((section) => object<SectionShard>(manifest.sections[id][section.id])));
  const blocks = new Map<string, Block>();
  const marks = new Map<string, Marks>();
  const contexts = new Map<string, Descriptor>();
  const statements = new Map<string, Descriptor>();
  const notes = new Map<string, Block>();
  const order: string[] = [];
  const home = new Map<string, SectionShard>();
  for (const section of sections) {
    for (const block of section.blocks) {
      blocks.set(block.id, block);
      for (const sid of block.sentence_ids) {
        order.push(sid);
        home.set(sid, section);
      }
    }
    for (const note of Object.values(section.footnotes)) {
      blocks.set(note.id, note);
      notes.set(note.id, note);
    }
    for (const [sid, row] of Object.entries(section.sentences)) marks.set(sid, row);
    for (const [sid, descriptor] of Object.entries(section.contexts ?? {})) contexts.set(sid, descriptor);
    for (const [sid, descriptor] of Object.entries(section.statements)) statements.set(sid, descriptor);
  }
  const footnotes = [...notes.values()].sort((a, b) => (a.number ?? 0) - (b.number ?? 0));
  for (const note of footnotes) order.push(...note.sentence_ids);
  const plain = new Map<string, string>();
  const blockText = (blockId: string) => {
    let text = plain.get(blockId);
    if (text === undefined) {
      text = blocks.get(blockId)!.segments.map((segment) => segment.text).join("");
      plain.set(blockId, text);
    }
    return text;
  };
  return {
    info,
    sections,
    blocks,
    footnotes,
    marks,
    order,
    position: new Map(order.map((sid, index) => [sid, index])),
    contexts,
    statements,
    text(sentenceId) {
      const row = marks.get(sentenceId);
      // Offsets are Unicode code points (docs/backend.md), so slice by code point.
      return row ? [...blockText(row.block)].slice(row.start, row.end).join("") : "";
    },
    sectionOf: (sentenceId) => home.get(sentenceId) ?? null,
  };
}

export const editionOf = (sentenceId: string): EditionId => (sentenceId.startsWith("oa-") ? "openai" : "amodei");
