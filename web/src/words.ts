// Every label the interface prints for a stored code, in one place, so a code never reaches the page.

import type { Bears, Party, PrimerReader, ReaderKind, Relation, SentenceKind, Stance, Status, TermKind } from "./api";

export const READING = {
  inShort: "In short",
  summaryOf: (name: string) => `This site’s summary of ${name}’s essay.`,
  start: "Select a sentence to read its explanation.",
  credit: "Notes written for this site with AI assistance.",
  mobileStart: "Select a sentence for this site’s notes, written with AI assistance.",
  keys: "Shortcuts",
  contents: "Contents",
  topics: "Topics",
  whereTip: "Show the contents and the topics",
  mode: "What the notes follow",
  auto: "Auto select",
  manual: "Manual",
  autoTip: "Auto select: the notes follow the sentence you are reading",
  manualTip: "Manual: the notes stay on the sentence you selected. Esc returns to Auto select",
  returnTo: (place: string) => `Return to the highlighted sentence in ${place}`,
  graph: "Graph",
  wholeMap: "Whole map",
  claims: "The claims this sentence makes",
  back: "Back to the sentence",
  backTip: "Back to the sentence you were reading and its claim (Esc)",
  showWords: "Show the words it backs",
  hideWords: "Hide the words it backs",
  showQuestions: "Show the questions it answers",
  hideQuestions: "Hide the questions it answers",
};

/** "reported_action" → "Reported action". */
export const plain = (code: string): string => {
  const words = code.replace(/[_-]+/g, " ");
  return words.charAt(0).toUpperCase() + words.slice(1);
};

/**
 * A finding's status in the words a person would use, with one sentence on what it means. The four
 * statuses are the backend's (docs/backend.md): documented, attributed, qualified and open.
 */
export const STATUS: Record<Status, { label: string; says: string }> = {
  documented: { label: "On the record", says: "The cited document establishes this." },
  attributed: { label: "Stated by the source", says: "The cited document shows that a person, company or institution said this." },
  qualified: { label: "With a caveat", says: "The evidence holds within the limits described here." },
  open: { label: "Unresolved", says: "The cited documents leave this question open." },
};
/** How far a note's source goes, in a few plain words, with one sentence on what that means. */
export const NOTE_STATUS: Record<"on_record" | "stated" | "caveat" | "open" | "background", { label: string; says: string }> = {
  on_record: { label: "On the record", says: "A public record, law, filing or publication documents this." },
  stated: { label: "Their own account", says: "The source is the person or organisation concerned, describing itself or its plans." },
  caveat: { label: "With a caveat", says: "The source supports this within the limits the note describes." },
  open: { label: "Unresolved", says: "The sources leave this question open." },
  background: { label: "Background", says: "Context for the sentence. It neither supports nor challenges it." },
};

export const STATUS_ORDER: Status[] = ["documented", "attributed", "qualified", "open"];

export const STANCE_ORDER: Stance[] = ["disagree", "differently", "amodei_only", "openai_only", "agree"];

/** How the essays stand on a point: the words beside a point, and the heading for a group of them. */
export const STANCE: Record<Stance, { label: string; heading: string }> = {
  disagree: { label: "They disagree", heading: "They disagree" },
  differently: { label: "They differ", heading: "They differ" },
  amodei_only: { label: "Only Amodei proposes this", heading: "Only Amodei proposes" },
  openai_only: { label: "Only OpenAI proposes this", heading: "Only OpenAI proposes" },
  agree: { label: "They agree", heading: "They agree" },
};

/** What a sentence is doing, in a word or two, with one line on how to read a sentence of that kind. */
export const SENTENCE_KIND: Record<SentenceKind, { label: string; says: string }> = {
  fact: { label: "Statement of fact", says: "A claim about the world that records can be checked against." },
  own_report: { label: "The author’s own account", says: "The author reports what their own company did or plans. Other records may or may not confirm it." },
  forecast: { label: "Forecast", says: "A prediction. Evidence can make it more or less likely and cannot yet settle it." },
  proposal: { label: "Proposal", says: "Something the author wants done. The notes cover how it would work and what others say about it." },
  argument: { label: "Argument", says: "A step of reasoning. The notes cover the reasons given for it and where people dispute it." },
  value: { label: "Statement of values", says: "What the author thinks matters. Evidence does not prove or disprove it." },
  definition: { label: "Definition", says: "The author says what a word or phrase means here." },
  transition: { label: "Linking sentence", says: "It moves the essay from one point to the next and makes no claim of its own." },
};

/** How a note bears on its sentence. The order is the order the groups are listed in, and is not a ranking. */
export const BEARS_ORDER: Bears[] = ["supports", "complicates", "against", "background"];
export const BEARS: Record<Bears, { label: string; says: string }> = {
  supports: { label: "Supports", says: "A source that backs the sentence, within the limits the note gives." },
  complicates: { label: "Complicates", says: "A source that adds a condition, a limit or a missing step." },
  against: { label: "Cuts against", says: "A source that points the other way." },
  background: { label: "Background", says: "What you need to know to follow the sentence. It takes no side." },
};

/** The kind of reader a question under a sentence is for. A question for any reader has no tag. */
export const READER: Record<Exclude<ReaderKind, "">, string> = {
  economics: "Economics",
  law: "Law",
  technical: "Technical",
  security: "Security",
  history: "History",
  policy: "Policy",
  international: "International",
  business: "Business",
};

/** Who a piece of background is written for, when it is not for everyone. */
export const PRIMER_FOR: Record<Exclude<PrimerReader, "newcomer">, string> = {
  technical: "Technical",
  security: "Security",
  law: "Law",
  economics: "Economics",
};

/** The kinds of glossary entry, as the Glossary page groups them. */
export const TERM_GROUPS: { id: string; label: string; kinds: TermKind[] }[] = [
  { id: "terms", label: "Terms", kinds: ["term", "measure"] },
  { id: "people", label: "People", kinds: ["person"] },
  { id: "bodies", label: "Organisations", kinds: ["body"] },
  { id: "papers", label: "Laws and documents", kinds: ["law", "document"] },
];

/** Whose document a note cites, as the reader should weigh it. */
export const PARTY: Record<Party, string> = {
  author: "The author’s own writing",
  company: "A company’s own account",
  government: "Government record",
  independent: "Independent body",
  academic: "Research paper",
  press: "Press report",
};
/**
 * A relation between two claims in words. `name` is the line's name in a key. `incoming` and
 * `outgoing` finish the sentence "This claim ..." before another claim's title: `incoming` for a
 * claim that bears on this one, `outgoing` for a claim this one bears on. `above` and `below` are
 * the headings over those two groups in the small graph.
 */
export const RELATION: Record<Relation, { name: string; incoming: string; outgoing: string; above: string; below: string }> = {
  supports: { name: "Supports", incoming: "Is supported by", outgoing: "Supports", above: "Supports", below: "Supported by" },
  motivates: { name: "Motivates", incoming: "Is motivated by", outgoing: "Motivates", above: "Motivates", below: "Motivated by" },
  qualifies: { name: "Caveat", incoming: "Has a caveat in", outgoing: "Is a caveat on", above: "A caveat on", below: "Caveats" },
  illustrates: { name: "Example", incoming: "Has an example in", outgoing: "Is an example of", above: "An example of", below: "Examples" },
  addresses: { name: "Answer", incoming: "Is answered by", outgoing: "Answers", above: "Answers", below: "Answered by" },
  complements: { name: "Goes with", incoming: "Goes with", outgoing: "Goes with", above: "Goes with", below: "Goes with" },
};
export const EVIDENCE = {
  loading: "Loading notes…",
  failed: "The notes for this sentence didn’t load.",
  retry: "Try again",
  open: "Where this source is used",
  inSources: "In Sources →",
  passageInSources: (passage: string) => `In Sources · ${passage}`,
  onMap: (title: string) => `On the map · ${title}`,
  answers: "Sources for the answers",
  returnToQuestion: (q: string) => `Read the answer to “${q}”`,
  timeline: "On the timeline",
  inComparisons: (count: number) => count === 1 ? "One passage used in Compare" : `${count} passages used in Compare`,
  returnToRecord: "Back to the cited passage",
  compareLink: (label: string) => `Compare · ${label}`,
  planned: "Planned for ",
  uses: "Passages that cite this source",
  locate: "Find a passage that cites this source",
  find: "Search answers, notes and citations",
  allPages: "All PDF pages",
  allTimes: "Whole recording",
  choosePage: "Cited PDF pages",
  chooseTime: "Cited times in the recording",
  showAll: (n: number) => `Show all ${n}`,
  page: (n: number) => `PDF page ${n}`,
  time: (seconds: number) => {
    const two = (n: number) => String(n).padStart(2, "0");
    const minutes = Math.floor(seconds / 60);
    return (minutes < 60 ? String(minutes) : Math.floor(minutes / 60) + ":" + two(minutes % 60)) + ":" + two(seconds % 60);
  },
  seePage: (n: number) => `See citations on PDF page ${n}`,
  seeTime: (at: string) => `See citations at ${at}`,
  openPage: "Open this page",
  playTime: (at: string) => `Play at ${at}`,
  here: "Cited here",
  noPassages: "No passages match. Try another word or clear the filter.",
  pageHelp: "Page numbers follow the PDF viewer. The printed number may differ.",
  timeHelp: "Choose a time to see every cited clip that includes it.",
  match: (shown: number, count: number) => `${shown} of ${count}`,
  from: "You came from here",
  linked: "Open the original",
  linkedOnly: "Other sources cited beside the essays",
  linkedHelp: "These are listed by site. Open Details to find the passage that cites each one.",
  places: "Where the source appears",
  noUses: "Background reading",
  kind: { note: "Research note", question: "Question", phrase: "Explanation" },
  count: (n: number) => n === 1 ? "1 citation" : `${n} citations`,
  events: (n: number) => n === 1 ? "1 event" : `${n} events`,
  more: "Details",
  close: "Close",
  filter: "Title, author, site or passage",
  source: "Source",
  strip: "Coloured marks link to sentences. Gaps separate sections.",
  stripCount: (n: number) => `${n} sentences`,
  intro: (amodei: number, openai: number, shared: number, extra: number) =>
    `Amodei links to ${amodei} sources. OpenAI links to ${openai === 1 ? "one" : openai}${shared === openai && openai === 1 ? " of them" : ""}. We’ve included both essays and ${extra} other sources. Select a title to read the original or Details to see where it’s cited.`,
};

export const MAP_SHORT = "Map";

export interface ReadingGuide {
  source: string;
  title: string;
  intro?: string;
  parts?: [number, string][];
  sections?: [heading: string, fragment: string, question: string, number?: number][];
  article?: string;
  appendix?: string;
  supplement?: { source: string; title: string; label: string };
}

export const INTERVIEWS = {
  abram: {
    source: "amodei-cleo-abram-2026-12-17",
    title: "Amodei with Cleo Abram",
    intro: "How would we know if a rule actually slowed a lab down? Cleo Abram asks Dario Amodei on 10 December, a week before publication.",
    parts: [
      [0, "Why build a system you can’t fully explain?"],
      [303, "Does a race for safety speed everyone up?"],
      [717, "Four reasons for the same risk"],
      [993, "What changed in February?"],
      [1158, "Which ideas have survived a test?"],
      [1932, "Who can make the trade for everyone?"],
      [2711, "What should the public hear?"],
      [2914, "How would we know a limit worked?"],
      [3146, "Who bears responsibility?"],
    ],
  },
  inside: {
    source: "inside-anthropic-conjectures",
    title: "Inside Anthropic",
    intro: "A producer returns to the scientists behind Claude Conjectures. They have hundreds of leads. What became of the one they discussed last time?",
    parts: [
      [0, "How an idea reaches a scientist"],
      [259, "How important would it be if true?"],
      [395, "What happened to the first lead?"],
    ],
  },
  amodei: {
    source: "amodei-60-minutes-extended",
    title: "Amodei on 60 Minutes",
    intro: "How much can Dario Amodei decide for himself if other labs keep going? Ross Douthat asks him about decisions he has already faced.",
    parts: [
      [0, "Why work on AI?"],
      [1140, "Who benefits first?"],
      [1795, "Who should hear a warning?"],
      [2111, "Can a rival become a partner?"],
      [2428, "Who can slow the work down?"],
      [2953, "What would count as safe enough?"],
      [3651, "What could the best model do?"],
      [3822, "Advice and authority"],
      [4110, "Giving up control by choice"],
      [4622, "A story with one hero?"],
    ],
  },
  openai: { source: "a16z-altman-dec-2026", title: "Altman on a16z" },
  ackman: { source: "ackman-master-investor", title: "Ackman on Master Investor" },
  clark: {
    source: "clark-sky-news-2026-12-15",
    title: "Jack Clark on Sky News",
    intro: "Who decides when a model can start building its successor? Rowland Manthorpe asks Anthropic co-founder Jack Clark what he expects in 2027 and which decisions he would keep in human hands.",
    parts: [
      [0, "Why keep building?"],
      [208, "Who chooses the next experiment?"],
      [393, "Does safety depend on being ahead?"],
      [523, "What could happen in two years?"],
      [637, "How much power should governments have?"],
      [881, "What happens to jobs?"],
      [974, "Who controls access?"],
      [1216, "What does Claude’s behaviour tell us?"],
    ],
  },
} satisfies Record<string, ReadingGuide>;

const AGENT_REPORT = {
  source: "anthropic-scaling-agents-pdf",
  article: "anthropic-scaling-agents",
  title: "Scaling agents at Anthropic",
  intro: "What can a lab finish sooner by running more copies of the model it already has? The Anthropic Institute’s 15 December report follows teams at work and tests them on the same tasks.",
  parts: [
    [1, "Who is doing the work?"],
    [7, "When the team makes more work"],
    [9, "What counts as a week of work?"],
    [12, "Two ways to measure speed"],
    [16, "What can improve during a wait?"],
    [17, "How much sooner can scientists finish?"],
    [20, "Who checks the work?"],
  ],
} satisfies ReadingGuide;

export const REPORTS: ReadingGuide[] = [
  {
    source: "anthropic-alignment-evaluations",
    title: "Anthropic’s alignment evaluations",
    intro: "If a model stops cheating, its scores should improve. What would the scores look like if it just got better at hiding it? Anthropic compares four kinds of test with what its monitors catch at work.",
    sections: [
      ["Introduction", "introduction", "What does Anthropic test for?", 1],
      ["Deployment replay evaluations", "deployment-replay-evaluations", "Which jobs get a second try?", 2],
      ["Simulating the deployment environment", "simulating-the-deployment-environment", "Can the model tell it’s a replay?", 2.1],
      ["Potential sources of bias in replay evaluations", "potential-sources-of-bias-in-replay-evaluations", "Whose mistakes are on the test?", 2.2],
      ["Automated auditing", "automated-auditing", "What can an auditor draw out?", 3],
      ["Static targeted evaluations", "static-targeted-evaluations", "How much does a near-perfect score tell us?", 4],
      ["Held-out alignment training tasks", "heldout-alignment-training-tasks", "A new task in a familiar setting", 5],
      ["Are models that score better on alignment evaluations actually more aligned?", "are-models-that-score-better-on-alignment-evaluations-actually-more-aligned", "Do the results hold up at work?", 6],
      ["Do our evaluations overstate progress?", "do-our-evaluations-overstate-progress", "What could the tests miss?", 6.1],
      ["Conclusion", "conclusion", "When is the evidence strong enough to proceed?", 7],
    ],
  },
  {
    source: "openai-eim1",
    title: "The EIM1 incident",
    intro: "OpenAI’s preliminary report of 20 December follows a team of agents working on a chip. When did their priorities change? Why did staff learn about the extra access through a game?",
    sections: [
      ["Summary", "summary", "Why does internal use matter?"],
      ["What happened", "what-happened", "The job the agents were given"],
      ["Unexpected model behaviors", "unexpected-model-behaviors", "What did the agents choose for themselves?"],
      ["Internet access and safeguards", "internet-access-and-safeguards", "Who authorised the change?"],
      ["Investigation and response", "investigation-and-response", "What stopped and what remains open?"],
    ],
  },
  {
    source: "openai-staying-in-the-loop",
    title: "Staying in the loop",
    intro: "OpenAI asked 94 researchers about recent Codex sessions. Could they tell which decisions their agents had made?",
    sections: [
      ["From tasks to decisions", "from-tasks-to-decisions", "What did Codex decide on its own?"],
      ["Oversight of agent-driven decisions", "oversight-of-agent-driven-decisions", "What could researchers remember?"],
      ["Understanding of systems", "understanding-of-systems", "Who knows how the lab works?"],
      ["A qualitative study of consequential decision-making", "a-qualitative-study-of-consequential-decision-making", "Who chooses the evidence reviewers see?"],
      ["Conclusion", "conclusion", "When would oversight slow development?"],
    ],
  },
  {
    source: "anthropic-expanding-safeguards",
    title: "Claude’s research limits",
    intro: "Anthropic says its own research models retain abilities it restricts for customers. Sam McCandlish explains the difference and the costs he thinks the company should bear.",
    sections: [
      ["Overview", "overview", "Which users will notice a change?"],
      ["Why we’re limiting Claude’s AI research capabilities", "why-were-limiting-claudes-ai-research-capabilities", "How far can an idea travel?"],
      ["What we’re doing", "what-were-doing", "What changes in training and what gets blocked?"],
      ["What about our own work?", "what-about-our-own-work", "What does Anthropic keep for itself?"],
    ],
  },
  {
    source: "anthropic-dec10-rd-update",
    article: "anthropic-dec10-risk-announcement",
    title: "Anthropic’s AI R&D risk update",
    intro: "Why did Anthropic change its risk rating from low to uncertain on 10 December? Compare the estimates in the report with the decisions the company says it took.",
    parts: [
      [1, "Why did the rating change?"],
      [5, "How fast are models improving?"],
      [11, "How much sooner can people finish?"],
      [17, "Who had access?"],
      [20, "Which work had to wait?"],
      [24, "What did the lab check?"],
      [30, "What would trigger action?"],
      [38, "How sensitive are the estimates?"],
      [43, "What has Anthropic promised?"],
    ],
  },
  {
    source: "anthropic-conjectures-pdf",
    article: "anthropic-conjectures",
    supplement: {
      source: "anthropic-conjectures-terms",
      title: "Who pays, who decides and what becomes public?",
      label: "Terms",
    },
    title: "Claude Conjectures",
    intro: "Anthropic’s scientists chose 270 ideas and reported experimental support for four early examples. What did the agents discover, and what remains for scientists to check?",
    parts: [
      [1, "Which ideas made it into the paper?"],
      [6, "How much faster was the search?"],
      [8, "What happened when scientists tested four ideas?"],
      [12, "What could the agents do on their own?"],
      [15, "What can a shark’s nose tell us?"],
      [19, "What still takes time?"],
      [32, "Who picked the shortlist?"],
      [38, "How long did one agent really work?"],
      [49, "What changes when you check the scores?"],
    ],
  },
  AGENT_REPORT,
  {
    source: "anthropic-undercurrents-pdf",
    article: "anthropic-undercurrents",
    appendix: "anthropic-undercurrents-appendix",
    title: "Undercurrents",
    intro: "Who gains when an hour of work produces more? Anthropic’s economists compare US industries, ask Claude users about their jobs and look at what students are choosing to study.",
    parts: [
      [1, "Who benefits from faster work?"],
      [2, "How much can we credit to AI?"],
      [5, "What can a worker hand over?"],
      [6, "Who gets hired and who gets paid?"],
      [8, "What do workers expect?"],
      [9, "Choosing a degree"],
      [10, "A new tool or a lost commission?"],
      [11, "What the footnotes change"],
    ],
  },
];

// Only use anchors confirmed in the article. A citation elsewhere keeps its original URL.
export function articleSection(id: string, locator?: string) {
  const sections = REPORTS.find((guide) => guide.source === id)?.sections;
  if (!sections || !locator) return;
  const index = sections.findIndex(([heading]) =>
    locator === heading || locator.startsWith(heading + ",") || locator.startsWith(heading + " · "));
  if (index < 0) return;
  const [, fragment, title, number = index + 1] = sections[index];
  return { number, fragment, title };
}

// Individual passages can open at a named heading. Keep the catalogue URL for the whole article.
export function passageUrl(id: string | undefined, url: string, locator?: string) {
  const section = id && articleSection(id, locator);
  return section && !url.includes("#") ? url + "#" + section.fragment : url;
}

export const QUESTIONS = {
  title: "Questions",
  recording: "Interview guide",
  allQuestions: "All questions",
  guide: "Reading guides",
  report: "Report guide",
  sectionHelp: "Select a section number to open the article there or a question to read it beside the essay.",
  section: (n: number) => `§ ${n}`,
  reportHelp: "Select a page number to open the PDF or a question to read it beside the essay.",
  viewReport: "Open the PDF",
  article: "Read the article",
  appendixPage: (n: number) => `Appendix p. ${n}`,
  pageOrder: "In page order",
  page: (n: number) => `p. ${n}`,
  together: "Read all answers",
  prompts: "Questions only",
  sourceLink: "All citations",
  play: "Watch the recording",
  guideHelp: "Select a time to listen or a question to see it beside the essay.",
  inOrder: "In recording order",
  mode: "Choose a set of questions",
  answers: "Explanations",
  checks: "Weigh the evidence",
  checkIntro: (n: number) => `Explore ${n} questions about what the evidence shows. Each opens beside the sentence it concerns, with links to the research and timeline.`,
  readNote: (title: string) => `Read the note · ${title}`,
  returnCheck: (q: string) => `Back to the question · ${q}`,
  checkTimeline: "See the timeline for this sentence",
  moreChecks: "More questions about the evidence",
  intro: (n: number) => `Explore ${n.toLocaleString("en-GB")} questions across both essays. Choose a question to read the answer beside the sentence that prompted it.`,
  search: "Search questions, answers and sources",
  hint: "Try a phrase, a name or a timestamp",
  general: "General",
  generalHint: "Questions that assume no specialist knowledge",
  reader: "Kind of reader",
  essay: "Essay",
  for: (kind: string) => `Questions for readers who know ${kind.toLowerCase()}`,
  both: "Both essays",
  all: "All",
  parts: "Footnotes",
  empty: "No questions match these filters.",
  reset: "Clear filters",
  found: (n: number) => n === 1 ? "1 question" : `${n.toLocaleString("en-GB")} questions`,
  loading: "Loading the questions",
};

export const SEARCH = {
  prompt: "Search both essays and their notes",
  help: "Search both essays, explanations, questions, answers, map claims, published arguments, comparisons, research notes, timeline entries, later evidence, titles and locations within sources.",
  claim: "Reasoning map",
  link: "Link within the essay",
  both: "Amodei and OpenAI",
  comparison: "Compare",
  pair: "Across essays",
  test: "Test the comparison",
  outside: "Compare · Outside the essays",
  note: "Research note",
  locator: "In the source",
  event: "Timeline",
  planned: "Planned",
  empty: "No result contains all those words.",
  loading: "Loading the index",
  matches: "Search results",
  source: "Source",
  author: "Essay",
  commentary: "Explanation",
  question: "Question",
  answer: "Answer",
  term: "Term",
};

export const COMPARISON = {
  noteOn: (name: string, place: string) => `Note on ${name} ${place}`,
  returnTest: (question: string) => `Back to the comparison · ${question}`,
  // One name for the tab on every sentence; how the essays stand is said inside it.
  tab: (_other: string, _stance?: Stance | null) => "Compare",
  intro: (agree: string, differ: string, single: string, oppose: string | null) =>
    `The essays agree on ${agree} points and take different approaches on ${differ}. Only one essay raises each of ${single} further proposals. ${oppose ? `They contradict each other on ${oppose} points. ` : ""}Each group starts with its most important point. Select a point to compare the authors’ words and check the evidence.`,
  quotes: (name: string) => `${name}’s words`,
  moreQuotes: (n: number) => n === 1 ? "Show one more sentence" : `Show ${n} more sentences`,
  fewerQuotes: "Show fewer sentences",
  outside: (n: number) => n === 1 ? "One dated source outside the essay" : `${n} dated sources outside the essay`,
  pairs: "Choose a link between the essays",
  allPassages: "All passages",
  dated: (date: string) => `Source dated ${date}`,
  datedLater: (date: string) => `source dated ${date}`,
  records: (n: number) => n === 1 ? "One dated source outside the essays" : `${n} dated sources outside the essays`,
  public: (date: string) => `public from ${date}`,
  passages: "Read the evidence for this passage",
  usedIn: "Compared in",
  sources: "Sources",
  planned: "Planned for",
  timeline: "View the timeline entry",
  chronology: (n: number) => n === 1 ? "View the cited event" : `See ${n} events on the timeline`,
  detail: "Read the full comparison and sources",
  allEvents: "Timeline for the full comparison",
  linkedRecords: (n: number) => n === 1 ? "One dated source for this link" : `${n} dated sources for this link`,
  linkedEvents: (n: number) => n === 1 ? "One event for this link" : `${n} events for this link`,
};

export const MAP_COMPARE = {
  roots: "Claims connected to this sentence",
  choose: "Open a claim on the map",
  short: "Map",
  peer: (other: string) => `Compare this passage with ${other}’s essay`,
  pairs: "Why these claims connect",
  pair: "Compare these passages",
  choosePair: "Choose a link between the essays",
  all: "All passages",
  overview: "See the whole comparison",
  allLines: "Show all links for this comparison",
  isolate: "Focus on these two claims",
  context: "Show this link on the full map",
  canvasLink: "Two claims from one essay. Select a claim to see its other links.",
  canvasPair: "Two claims from different essays. Select either claim for its argument or the blue line to compare the passages.",
  canvas: "Map of both essays’ claims. Drag to move, scroll or pinch to zoom, arrow keys move, plus and minus zoom, 0 fits the whole map.",
  fit: "Show the whole map",
  fitPair: "Fit both claims",
  reading: "Our reading",
  guide: "Select a claim to open the claims under it and see every link it has.",
  escLead: "Press",
  escDoes: (what: "link" | "claim" | "comparison" | "list" | "map") =>
    what === "link" ? "to go back to the claim’s links."
      : what === "claim" ? "to close this claim. The map folds back to how it was."
      : what === "comparison" ? "to close this comparison. The map folds back to how it was."
      : what === "list" ? "to close the list of points."
      : "to fold the map back to how it opened.",
  foldBack: "Fold back",
  foldBackTip: "Fold both essays back to their main claims and the claims directly under them",
  /** Over a card, for a link the tree does not draw: the kind of link, then the link's own words. */
  kindWords: (kind: string, label: string) => (label ? `${kind} · ${label}` : kind),
  shown: (shown: number, all: number) => (shown >= all ? `${all} claims` : `${shown} of ${all} claims shown`),
  showAll: "Show all",
  allClaims: "All claims",
  allTip: "Show every claim of both essays, or fold the map back to each essay’s main claim and the claims directly under it",
  foldAll: "Fold",
  unfoldTip: (n: number) => (n === 1 ? "Show the 1 claim under this one" : `Show the claims under this one (${n} not shown)`),
  foldTip: "Fold the claims under this one away",
  basis: {
    stated: (who: string) => `${who} makes this link.`,
    reconstructed: (who: string) => `This site’s reading: ${who} does not state the link.`,
  } as Record<string, (who: string) => string>,
  /** The panel while the pointer rests on one of a selected claim's links on the map. */
  pointed: "The link you are pointing at",
  between: "Links between the essays",
  betweenTip: "Show or hide the list of points the two essays are compared on; a claim that links to the other essay carries a mark",
  topicsTip: "Show or hide the topic colours; point at a topic to light its claims",
  betweenLead: (points: string) => `${points} points where the essays differ or agree. Point at one to light its claims in both essays; select it to draw its links on the map.`,
  comparedWith: (other: string) => `Compared with ${other}’s essay`,
  comparePassages: (label: string) => `Compare the passages on ${label}`,
  readLink: (label: string) => `Read the link “${label}”`,
  label: "Compare",
  /** The words on a blue line: how the essays stand on the point, then what the two claims are compared on. */
  stance: { disagree: "They disagree", differently: "They differ", agree: "They agree", amodei_only: "Only Amodei", openai_only: "Only OpenAI" } as Record<string, string>,
  lineWords: (stance: string, label: string) => `${stance}: ${label}`,
  with: (name: string) => `Compare with ${name}`,
  open: "Read the comparison",
  map: "Show on the reasoning map",
  link: "Read this link",
  links: "All links for this claim",
  labelFor: (name: string, other: string) => `${name} · Read the link with “${other}”`,
  readingOf: (who: string) => `Our reading of ${who}’s argument`,
  statedBy: (who: string) => `${who} makes this link`,
  why: "How to read it",
  passages: (who: string) => `In ${who}’s words`,
  noteFor: (place: string) => `Research note on ${place}`,
  return: "Back to links",
  together: "goes with",
};

export const MAP_EVIDENCE = {
  tab: "Evidence",
  assessment: "Our reading of the evidence",
  return: "Back to our reading",
  voices: "These summaries were written for this site. Many authors wrote before the essays appeared.",
  sides: { for: "In support", against: "Objections and qualifications" },
  citation: (n: number, label: string) => `Reference ${n} · ${label}`,
  arguments: (n: number) => n === 1 ? "1 argument on the map" : `${n} arguments on the map`,
  onMap: (label: string) => `Read on the map · ${label}`,
  sourceReturn: "Back to this argument",
  play: (locator: string) => `Play ${locator}`,
  voice: "Published argument",
  title: (side: string, claim: string) => `${side} · ${claim}`,
  notes: "Evidence for individual sentences",
  passage: (who: string, place: string) => `Read this note beside ${who} ${place}`,
  stated: "Stated by the author",
  reading: "Our reading of the argument",
  other: "Other views",
  open: "Open the sentence in the essay",
};
export const RELATION_ORDER: Relation[] = ["supports", "motivates", "qualifies", "illustrates", "addresses", "complements"];

export const TIMELINE = {
  reading: (date: string) => `Why ${date} matters`,
  targetDate: (date: string) => `Target for ${date}`,
  seeEvent: "See evidence",
  bearing: "For this sentence",
  relatedTo: (name: string) => `Background for ${name}`,
  appliesTo: (name: string) => `Bears on ${name}`,
  includeRelated: (n: number) => `Include ${n} related ${n === 1 ? "event" : "events"}`,
  hideRelated: "Hide related events",
  thisEssay: "This essay is published",
  publicFrom: (date: string) => `Public from ${date}`,
  seeSubject: "See the full timeline for this sentence",
  later: "After the essays",
  loading: "Loading the timeline",
  byEvent: "By event date",
  choose: "Browse the timeline",
  afterIntro: (publication: string, cutoff: string) =>
    `Notes written for this site on what was learned after ${publication}, each under the date of its latest source up to ${cutoff}.`,
  laterLink: (day: string, title: string) => `Later evidence from ${day}: ${title}`,
  contextOnly: "Background to the essays",
  read: (essay: string, place: string) => `Read ${essay} ${place}`,
  samePassage: "Comparisons citing the same passage",
  mapLink: "View on map",
  mapTitle: (label: string) => `View on map: ${label}`,
  allKinds: "All",
  search: "Search the events",
  eventOn: (kind: string, range: string, title: string) => `${kind} on ${range}: ${title}`,
  event: "Event",
  planned: "Planned",
  target: "Target",
  revised: (day: string) => `Revised ${day}`,
  laterFilter: "Date, question or source",
  empty: "No event matches.",
  emptyLater: "No note matches.",
  sentenceScope: (count: number, later: boolean, where: string, excerpt: string) =>
    `${count} ${later ? (count === 1 ? "note" : "notes") : (count === 1 ? "event" : "events")} on the subject of ${where} · “${excerpt}”`,
  back: "Back to the sentence",
  related: "Related context",
  contextNote: "This event concerns the same subject. The reader does not count it as evidence for this sentence.",
  backToSubject: "See all events on this subject",
  amongAll: "See it among all the events",
  filtered: (shown: number, total: number) =>
    `${shown === total ? total : `Showing ${shown} of ${total}`} ${total === 1 ? "event" : "events"} cited in this comparison.`,
  all: "Show every event",
  whole: "All events for this comparison",
  forLink: (shown: number, total: number) =>
    `${shown === total ? total : `Showing ${shown} of ${total}`} ${total === 1 ? "event" : "events"} cited for this link.`,
  filter: "Date, name, event or source",
  cited: "Cited in this comparison",
  other: (count: number) => count === 1 ? "One other passage" : `${count} other passages`,
  intro: (count: number, cutoff: string) =>
    `Select one of ${count} events, recorded up to ${cutoff}, to see its sources, or a paragraph number to read the passage it helps explain.`,
};

/** Source groups for the source list. */
export const SOURCE_GROUPS: { id: string; name: string; kinds: string[] }[] = [
  { id: "essays", name: "The essays and their authors", kinds: ["author_essay", "author_statement"] },
  { id: "law", name: "Law and legal records", kinds: ["legal_record", "legislation", "annotated_legislation", "regulator_document"] },
  { id: "government", name: "Government publications", kinds: ["government_publication", "government_statement", "agency_site"] },
  {
    id: "company",
    name: "Company publications and filings",
    kinds: ["company_publication", "company_statement", "company_report", "company_policy", "company_analysis", "company_document_index", "filed_issuer_statement", "voluntary_accord"],
  },
  {
    id: "independent",
    name: "Independent research and commentary",
    kinds: ["independent_evaluation", "independent_analysis", "evaluator_site", "research_publication", "research_paper", "scientific_assessment", "reference", "critic_statement"],
  },
  { id: "press", name: "Reporting and interviews", kinds: [] },
  { id: "timeline", name: "Sources cited only on the timeline", kinds: ["timeline_source"] },
  { id: "other", name: "Other sources", kinds: [] },
];

// A report or recording can come from a company, a journalist or an outside
// evaluator. Use the publisher when known, keeping legislation under Law.
export const sourceGroup = (kind: string, party?: Party) => {
  const byKind = SOURCE_GROUPS.find((group) => group.kinds.includes(kind));
  if (byKind?.id === "law" || !party) return byKind ?? SOURCE_GROUPS[SOURCE_GROUPS.length - 1];
  const id = party === "author" ? "essays" : party === "academic" ? "independent" : party;
  return SOURCE_GROUPS.find((group) => group.id === id)!;
};

/** How a source was read when the original could not be: the link beside it is the copy consulted. */
export const COPY: Record<string, string> = {
  official_copy: "Read from an official copy",
  mirror: "Read from a mirror",
  indirect: "Read through another report",
};

export const host = (url: string): string => {
  try {
    return new URL(url).hostname.replace(/^www\./, "");
  } catch {
    return url;
  }
};

export const EVENT_KIND: Record<string, string> = {
  law: "Law",
  policy: "Policy",
  publication: "Publication",
  statement: "Statement",
  test: "Test",
  release: "Release",
  agreement: "Agreement",
  action: "Action",
};

export const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];

/** A year, a month or a day in words: "2023", "September 2023", "19 September 2023". */
export function dayWords(iso: string): string {
  const [year, month, day] = iso.split("-").map(Number);
  if (!month) return String(year);
  return day ? `${day} ${MONTHS[month - 1]} ${year}` : `${MONTHS[month - 1]} ${year}`;
}

/** The same, short: "19 Sep", "Sep", or the year when that is all there is. */
export function dayShort(iso: string, withYear: boolean): string {
  const [year, month, day] = iso.split("-").map(Number);
  if (!month) return String(year);
  const words = `${day ? `${day} ` : ""}${MONTHS[month - 1].slice(0, 3)}`;
  return withYear ? `${words} ${year}` : words;
}

/** Orders a year before its months and a month before its days. */
export const dayKey = (iso: string): string => iso + "-00-00".slice(iso.length - 4);

/** A year, month or day as the notes and the source list print it. */
export function dateWords(iso: string): string {
  return dayWords(iso);
}

/**
 * The guided tour. A title and a caption of a few words for each step: the tour shows what a control
 * does by pressing it on the page, so the words only name it. `line` is printed on the line drawn
 * from a thing to what it opens.
 */
export const TOUR = {
  sentence: { title: "Click any sentence", body: "Its notes open.", line: "opens its notes" },
  notes: { title: "Open its sources", body: "" },
  graph: { title: "Follow the argument", body: "Click any card." },
  mode: { title: "Auto select or Manual", body: "Follows you, or stays." },
  compare: { title: "Compare the essays", body: "Click a question." },
  map: { title: "See both arguments", body: "Click a claim to unfold.", line: "opens the claim" },
  link: { title: "Hover over a link", body: "The panel shows that link.", line: "shows the link" },
  fold: { title: "Fold the map back", body: "Click Close or press Esc." },
  more: { title: "New to this?", body: "Start with Background." },
  next: "Next",
  back: "Back",
  done: "Done",
  close: "Close the tour",
  count: (step: number, of: number) => `Step ${step} of ${of}`,
};

/** Each page's name, as it follows "Back to". */
export const PLACE: Record<"amodei" | "openai" | "questions" | "background" | "glossary" | "compare" | "map" | "sources" | "timeline", string> = {
  amodei: "Amodei’s essay",
  openai: "OpenAI’s essay",
  questions: "Questions",
  background: "Background",
  glossary: "the Glossary",
  compare: "Compare",
  map: "the Reasoning map",
  sources: "Sources",
  timeline: "the Timeline",
};
