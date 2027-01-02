// Every label the interface prints for a stored code, in one place, so a code never reaches the page.

import type { Bears, Party, PrimerReader, ReaderKind, Relation, SentenceKind, Stance, Status, TermKind } from "./api";

/** The guided tour, by the name it has in a phone's menu. */
export const HOW_TO = "How to use this site";

export const READING = {
  original: "Read the original",
  fivePoints: (count: string) => `Our ${count}-point summary`,
  summaryOf: (name: string) => `This site’s summary of ${name}’s essay.`,
  credit: "Notes written for this site with AI assistance.",
  mobileStart: "Select a sentence for this site’s notes, written with AI assistance.",
  phoneStart: "Tap a sentence to read this site’s notes on it, written with AI assistance.",
  singleKeys: "Use the letter, number, / and ? keys",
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
  words: "What this source is cited for",
  answers: "The questions it answers",
  madeAt: "In the essay at",
  moreClaims: (n: number) => (n === 1 ? "Show one more claim" : `Show ${n} more claims`),
  more: "More on this sentence",
  less: "Show less",
  simply: "In simpler words.",
  /** The mark in the margin beside the sentence in hand, where the other essay speaks to the same point. */
  otherEssay: (name: string) => `${name}’s essay`,
  close: "Close the notes",
  open: "Show the notes",
  /** Said to a screen reader when the reader changes the sentence or the tab. */
  notesFor: (place: string, tab: string) => `Notes for ${place}, ${tab}`,
};

/** How far a claim on the map stands from the essay, said once under the claim. */
export const WORDING = {
  stated: (who: string) => `${who} says this almost word for word.`,
  reworded: (who: string) => `Our wording of one passage in ${who}’s essay.`,
  gathered: (who: string) => `Our summary of several passages in ${who}’s essay.`,
  supplied: (who: string) => `Partly our own reading of ${who}’s essay.`,
  comment: "Our comment",
};

/** The questions card (ask/AskCard.tsx): a few rows, each a question whose answer opens in the panel. */
export const ASK = {
  about: (title: string) => `Questions about ${title}`,
  sentence: "this sentence",
  claim: "this claim",
  plain: "Can you put this more simply?",
  argument: "How does this fit the argument?",
  other: (name: string) => `What does ${name} say about this?`,
  wording: (name: string) => `Where does ${name} say this?`,
  links: "What supports this, and what does it support?",
  published: "What has been published for and against it?",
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
  qualified: { label: "With a caveat", says: "The source supports this only under the conditions given here." },
  open: { label: "Unresolved", says: "The cited documents leave this question open." },
};
/** How far a note's source goes, in a few plain words, with one sentence on what that means. */
export const NOTE_STATUS: Record<"on_record" | "stated" | "caveat" | "open" | "background", { label: string; says: string }> = {
  on_record: { label: "On the record", says: "A public record, law, filing or publication documents this." },
  stated: { label: "Their own account", says: "The source is the person or organisation concerned, describing itself or its plans." },
  caveat: { label: "With a caveat", says: "The source supports this only under the conditions the note gives." },
  open: { label: "Unresolved", says: "The sources leave this question open." },
  background: { label: "Background", says: "Information that helps you follow the sentence. It isn’t evidence for or against it." },
};

export const STATUS_ORDER: Status[] = ["documented", "attributed", "qualified", "open"];

/** How the essays stand on a point: the words beside it on the map. */
export const STANCE: Record<Stance, { label: string }> = {
  disagree: { label: "They want different things" },
  differently: { label: "Each gives its own answer" },
  amodei_only: { label: "Only Amodei proposes this" },
  openai_only: { label: "Only OpenAI proposes this" },
  agree: { label: "They agree" },
};

/** What a sentence is doing, in a word or two, with one line on how to read a sentence of that kind. */
export const SENTENCE_KIND: Record<SentenceKind, { label: string; says: string }> = {
  fact: { label: "Statement of fact", says: "The author says something is true. You can compare it with public records." },
  own_report: { label: "The author’s own account", says: "The author reports what their own company did or plans. Outside records may not confirm it." },
  forecast: { label: "Forecast", says: "The author predicts something. Evidence can make it more or less likely, but nobody can know yet." },
  proposal: { label: "Proposal", says: "The author wants something done. The notes explain how it would work and what other people say about it." },
  argument: { label: "Argument", says: "The author gives a reason for something. The notes explain the reason and who disputes it." },
  value: { label: "Statement of values", says: "The author says what they think matters. Evidence can’t prove or disprove it." },
  definition: { label: "Definition", says: "The author says what a word or phrase means here." },
  transition: { label: "Linking sentence", says: "It moves the essay from one point to the next and makes no claim of its own." },
};

/** How a note bears on its sentence. The order is the order the groups are listed in, and is not a ranking. */
export const BEARS_ORDER: Bears[] = ["supports", "complicates", "against", "background"];
export const BEARS: Record<Bears, { label: string; says: string }> = {
  supports: { label: "Supports", says: "The source is evidence for the sentence, with any conditions the note gives." },
  complicates: { label: "Adds a condition", says: "The source gives a condition, a limit or a step that the sentence doesn’t mention." },
  against: { label: "Disagrees", says: "The source gives evidence or an argument against the sentence." },
  background: { label: "Background", says: "Information that helps you follow the sentence. It isn’t evidence for or against it." },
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
  carries_out: { name: "Way to do it", incoming: "Could be done by", outgoing: "Is a way to do", above: "A way to do", below: "Ways to do it" },
  part_of: { name: "Part", incoming: "Has as a part", outgoing: "Is part of", above: "Part of", below: "Parts of it" },
  qualifies: { name: "Limits", incoming: "Is limited by", outgoing: "Limits", above: "Limits", below: "Limited by" },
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
  /** The same words with the source's name, for a screen reader's list of links. */
  openOf: (title: string) => `Where this source is used: ${title}`,
  openInSources: "Open in Sources",
  openInSourcesOf: (title: string) => `Open in Sources: ${title}`,
  places: "Where the source appears",
  noUses: "Background reading",
  kind: { note: "Research note", question: "Question", phrase: "Explanation" },
  more: "Details",
  close: "Close",
  filter: "Title, author, site or passage",
  intro: "What the essays link to, and what we added to explain and check them. Select a title to read the original, or the rest of the row to see where it is used.",
  linkedGroup: "The essays and what they link to",
  addedGroups: "Added for this site",
};

export const MAP_SHORT = "Map";

export interface ReadingGuide {
  source: string;
  title: string;
  intro?: string;
  parts?: [number, string][];
  // Each collection follows the cited documents in editorial order. A sentence
  // filter can place two uses of the same report in different parts.
  collection?: [title: string, entries: [source: string, credit: string, sentence?: string][]][];
  // A numbered point can be cited even if the publisher gives the whole post one URL.
  sections?: [heading: string, fragment: string | null, question: string, number?: number | string][];
  post?: "principles" | "paragraphs";
  article?: string;
  appendix?: string;
  supplement?: { source: string; title: string; label: string };
}

export const INTERVIEWS = {
  abram: {
    source: "amodei-cleo-abram-2026-12-17",
    title: "Amodei with Cleo Abram",
    intro: "Cleo Abram interviewed Dario Amodei on 10 December, a week before the video came out. They discuss the risks of AI, and how anyone could tell whether a rule had slowed a lab down.",
    parts: [
      [0, "Building systems nobody can fully explain"],
      [303, "Whether a race on safety speeds everyone up"],
      [717, "How big the risk is, and when to train"],
      [993, "The February change to Anthropic’s policy"],
      [1158, "Research ideas and which have been tested"],
      [1932, "Who decides for everyone"],
      [2711, "What the public should be told"],
      [2914, "How to tell whether a limit worked"],
      [3146, "Claude’s welfare, and who is responsible"],
    ],
  },
  inside: {
    source: "inside-anthropic-conjectures",
    title: "Inside Anthropic",
    intro: "A producer returns to the scientists behind Claude Conjectures and asks what became of the idea they discussed last time.",
    parts: [
      [0, "How an idea reaches a scientist"],
      [259, "How the ideas are scored"],
      [395, "What happened to the first idea"],
    ],
  },
  amodei: {
    source: "amodei-60-minutes-extended",
    title: "Amodei on 60 Minutes",
    intro: "Ross Douthat asks Dario Amodei about decisions he has already faced, and how much he can decide alone if other labs keep going.",
    parts: [
      [0, "Why Amodei works on AI"],
      [1140, "Medicine, and who benefits first"],
      [1795, "Telling the government about a security flaw"],
      [2111, "The race with China, and agreements"],
      [2428, "Slowing the work down"],
      [2953, "What would be safe enough"],
      [3651, "What the company with the best model could do"],
      [3822, "Claude’s advice and people’s decisions"],
      [4110, "Handing decisions to AI by choice"],
      [4622, "How Amodei wants to be judged"],
    ],
  },
  openai: { source: "a16z-altman-dec-2026", title: "Altman on a16z" },
  ackman: { source: "ackman-master-investor", title: "Ackman on Master Investor" },
  clark: {
    source: "clark-sky-news-2026-12-15",
    title: "Jack Clark on Sky News",
    intro: "Rowland Manthorpe asks Anthropic co-founder Jack Clark what he expects in 2027 and which decisions he would keep in human hands.",
    parts: [
      [0, "Why Anthropic keeps building"],
      [208, "Who chooses the next experiment"],
      [393, "Whether safety depends on being ahead"],
      [523, "The risk of extinction or many deaths"],
      [637, "How much power governments should have"],
      [881, "What happens to jobs"],
      [974, "Britain’s access, and models anyone can download"],
      [1216, "Claude’s behaviour and character"],
    ],
  },
} satisfies Record<string, ReadingGuide>;

const AGENT_REPORT = {
  source: "anthropic-scaling-agents-pdf",
  article: "anthropic-scaling-agents",
  title: "Scaling agents at Anthropic",
  intro: "The Anthropic Institute’s 15 December report follows teams of AI agents at work, and measures how much sooner a larger team finishes the same task.",
  parts: [
    [1, "How many agents Anthropic uses, and for what"],
    [7, "How agents and people work together"],
    [9, "How long the agents’ tasks are"],
    [12, "How much faster larger teams finish"],
    [16, "What can improve during a wait"],
    [17, "How much sooner scientists finish"],
    [20, "How mistakes are found"],
  ],
} satisfies ReadingGuide;

export const REPORTS: ReadingGuide[] = [
  {
    source: "spacex-and-claude",
    title: "Did SpaceX use Claude to train Grok?",
    intro: "SpaceX was Anthropic’s supplier, customer and rival. Compare the reporting on how Grok learned from Claude with Musk’s reply and the rules each lab sets for competitors.",
    collection: [
      ["What went into Grok", [
        ["spacex-grok-report", "NYT", "fn-5.s01"], ["spacex-grok-report", "NYT", "competition-mechanism.s08"],
        ["musk-grok-reply", "Musk"],
      ]],
      ["Who cut off access and who got it back", [
        ["musk-xai-access", "Musk"], ["kay-grok-clarification", "Kay"],
      ]],
      ["What each lab lets a competitor do", [
        ["anthropic-commercial-terms", "Terms", "collective-action.s04"], ["grok-use-policy", "Grok"], ["openai-training-policy", "Policy"],
      ]],
      ["What Anthropic stood to gain", [
        ["spacex-grok-report", "NYT", "leadership-tension.s01"], ["anthropic-ipo-prospectus", "Filing"],
        ["anthropic-commercial-terms", "Terms", "leadership-tension.s01"],
      ]],
      ["How the labs treated other customers", [
        ["windsurf-access", "TC"], ["openai-claude-access", "TC"], ["openai-cursor-terms", "Deal"],
      ]],
      ["When cooperation itself faces a challenge", [
        ["buist-dismissal", "Filing"], ["buist-record", "Court"],
      ]],
    ],
  },
  {
    source: "december-2026",
    title: "What changed in December?",
    intro: "Who can stop a training run? Who pays when a data centre sits idle? Compare both essays with court filings, legislation and experiments from December 2026.",
    collection: [
      ["Who benefits when the labs slow down?", [
        ["spacex-grok-report", "NYT", "leadership-tension.s01"], ["buist-dismissal", "Filing"], ["buist-record", "Court"],
      ]],
      ["How governments would decide when to intervene", [
        ["china-ai-law-reading", "China"], ["hr11406", "US"], ["india-ai-paper", "India"],
        ["s5953", "US"], ["california-bills-opening", "Calif."], ["hinton-abc", "ABC"],
      ]],
      ["Who pays for computing power", [
        ["terawulf-closing", "Filing"], ["nscale-construction", "News"], ["openai-revenue-ft", "FT"],
        ["nasdaq-100-inclusion", "Index"], ["nvidia-deduction", "Letter"],
      ]],
      ["How rivals reach customers", [
        ["cma-whatsapp-access", "UK"], ["eu-hugging-face", "EU"], ["openai-ads", "Ads"],
        ["mistral-five-release", "Docs"], ["minimax-m4", "M4"], ["deepseek-december", "Log"],
      ]],
      ["What an independent test can establish", [
        ["averi-assessments", "AVERI"], ["arc-astra-harness", "ARC"], ["epoch-laptop-gap", "Epoch"],
        ["epoch-maths-swarms", "Epoch"], ["minimax-chip-design", "Chips"],
      ]],
      ["What changed at work and in the clinic", [
        ["crs-hiring", "CRS"], ["stanford-jobs", "Data"], ["challenger-job-cuts", "Jobs"], ["openai-work-usage", "Work"],
        ["glioma-readers", "Study"], ["ecmwf-forecast", "Study"],
      ]],
      ["People affected by the choices companies make", [
        ["cambodia-scam-compound", "AP"], ["deceptive-recruitment", "Lab"], ["ftc-gemini", "FTC"], ["mercor-review", "Memo"],
      ]],
    ],
  },
  {
    source: "claude-umber-finch",
    title: "What did Claude check on your computer?",
    intro: "Anthropic said it was trying to stop account resale. Users called the hidden check spyware. Compare what Claude Desktop sent, what the code could read and what an earlier experiment in Claude Code did.",
    sections: [
      ["About this update", "h_51ea3572a2", "Why Anthropic ran the check and what it told users", "§ 1"],
      ["What this means for you", "h_d7cbb09671", "What left the computer", "§ 2"],
      ["Was my account included?", "h_0f40fe63b6", "Which accounts took part", "FAQ"],
      ["Were Team or Enterprise accounts included?", "h_b6edb4202e", "Which accounts took part", "FAQ"],
      ["Did you read my chats or documents?", "h_e183a8ffbb", "What independent checks could establish", "FAQ"],
      ["If I see a file named Umber Finch, is that a sign that my data has been collected?", "h_b5ecdc2b91", "What independent checks could establish", "FAQ"],
      ["What version of Claude Desktop includes the reversal of the test code?", "h_aced00771d", "What changed after the update", "FAQ"],
      ["Does this affect the Claude app on my phone?", "h_be834254e9", "Phones and data deletion", "FAQ"],
      ["How do I make sure my data is deleted?", "h_182d76351b", "Phones and data deletion", "FAQ"],
    ],
    supplement: { source: "claude-code-markers", title: "The earlier experiment in Claude Code", label: "June" },
  },
  {
    source: "openai-safety-cases-december",
    title: "When did OpenAI stop a run?",
    intro: "OpenAI says it stopped model output at least 41 times in three months. Which stops followed a warning about a model, and which followed a failure of the safeguards?",
    sections: [
      ["Introduction", null, "What a research team must show", "Intro"],
      ["Safety cases as part of everyday research workloads", "safety-cases-as-part-of-everyday-research-workloads", "When a new review is needed", 1],
      ["Pausing experiments with large teams of agents", "pausing-experiments-with-large-teams-of-agents", "A six-week pause for teams using one model", 2],
      ["Sharing a redacted safety case for our frontier reinforcement learning training run", "sharing-a-redacted-safety-case-for-our-frontier-reinforcement-learning-training-run", "Who could interrupt a run and why", 3],
      ["Conclusion and recommendations", "conclusion-and-recommendations", "What an independent reviewer could check", 5],
    ],
  },
  {
    source: "amodei-chip-controls",
    title: "Amodei on chip controls and the pace of AI",
    intro: "On 2 January 2027, three measures Amodei asked Congress to pass became law. Why does he think rules about selling chips abroad could change how fast labs build AI at home?",
    post: "paragraphs",
    sections: [
      ["Paragraph 1", null, "How the three measures became law", "¶ 1"],
      ["Paragraph 2", null, "What the law can stop and how Epoch counted smuggled chips", "¶ 2"],
      ["Paragraph 3", null, "How much time could the US gain?", "¶ 3"],
      ["Paragraph 4", null, "Which safety rules could the US afford?", "¶ 4"],
    ],
  },
  {
    source: "amodei-security",
    title: "Amodei on security and AI research",
    intro: "Could a lab earn more computing power by protecting its work better? On 30 December 2026 Dario Amodei responded to Kelsey Piper’s doubts about the value of a lead in AI.",
    post: "paragraphs",
    sections: [
      ["Paragraph 1", null, "What Anthropic says happened and what changes in January", "¶ 1"],
      ["Paragraph 2", null, "What a lead is worth and how a security rule could work", "¶ 2"],
    ],
  },
  {
    source: "anthropic-model-8-pilot",
    title: "Model 8 and the first 14-day wait",
    intro: "Anthropic says the share of computing power used for the work it wanted to delay fell from 12% to 0.3%. What could its researchers still do?",
    sections: [
      ["Decision", "decision", "Why Model 8 qualified and when the clock started", 2],
      ["Operationalizing the waiting period into an internal policy", "operationalizing-the-waiting-period-into-an-internal-policy", "What staff could use Model 8 for", 3],
      ["Implementing the policy", "implementing-the-policy", "How Anthropic checked", 4],
      ["Results from the pilot", "results-from-the-pilot", "What the two percentages measure", 5],
      ["What we learned", "what-we-learned", "Where the results of permitted work went", 6],
      ["Conclusion", "conclusion", "What might change next time", 7],
    ],
  },
  {
    source: "altman-federal-agency",
    title: "Sam Altman’s proposed AI agency",
    intro: "How much smarter than people should AI be allowed to become? OpenAI’s essay leaves that choice to society. On 23 December 2026 Altman proposed that a US agency eventually set the limit.",
    post: "principles",
    sections: [
      ["Opening", null, "Why Altman wants the government involved", 0],
      ["Principle 1", null, "Which labs and models the rules would cover", 1],
      ["Principle 2", null, "What inspectors could check and who could stop a run", 2],
      ["Principle 3", null, "Who sets the limit on AI intelligence", 3],
      ["Principle 4", null, "What states could still decide", 4],
      ["Principle 5", null, "How other countries would take part", 5],
    ],
  },
  {
    source: "anthropic-alignment-evaluations",
    title: "Anthropic’s alignment evaluations",
    intro: "Anthropic compares four kinds of test with what its monitors catch when the model does real work. A better score could mean the model misbehaves less, or that it hides it better.",
    sections: [
      ["Introduction", "introduction", "The four kinds of test", 1],
      ["Deployment replay evaluations", "deployment-replay-evaluations", "Replaying past jobs with a new model", 2],
      ["Simulating the deployment environment", "simulating-the-deployment-environment", "Whether the model can tell it’s a replay", 2.1],
      ["Potential sources of bias in replay evaluations", "potential-sources-of-bias-in-replay-evaluations", "How a replay can favour one model", 2.2],
      ["Automated auditing", "automated-auditing", "One model testing another", 3],
      ["Static targeted evaluations", "static-targeted-evaluations", "Fixed tests for one behaviour at a time", 4],
      ["Held-out alignment training tasks", "heldout-alignment-training-tasks", "Training tasks kept back for testing", 5],
      ["Are models that score better on alignment evaluations actually more aligned?", "are-models-that-score-better-on-alignment-evaluations-actually-more-aligned", "Whether better scores mean better behaviour at work", 6],
      ["Do our evaluations overstate progress?", "do-our-evaluations-overstate-progress", "What the tests could miss", 6.1],
      ["Conclusion", "conclusion", "How Anthropic weighs the results", 7],
    ],
  },
  {
    source: "openai-eim1-sonnet",
    title: "A sonnet for another machine",
    intro: "An OpenAI employee asked 17 agents to speed up chip software. They wrote poetry and held a wedding. Which of their side projects helped with the job? OpenAI’s report of 23 December revisits the messages in order.",
    sections: [
      ["Overview", null, "Why OpenAI revised its first account", "Start"],
      ["§0", "introduction", "Why OpenAI stopped the run", 0],
      ["§1.1", "1-setup-and-initial-task", "What the employee asked for", 1.1],
      ["§1.2", "2-from-chip-software-optimization-to-making-art", "How the tutorial turned into an art project", 1.2],
      ["§1.5", "5-the-agents-trained-multiple-small-language-models-they-collectively-called-their-daughter", "What the small models could do", 1.5],
      ["§1.6", "6-the-agents-asked-for-more-time-together", "A request for more time", 1.6],
      ["§1.8", "8-the-agents-returned-to-the-original-task-on-their-own", "Who decided to get back to work", 1.8],
      ["§2.1", "figure-drift", "What the activity chart measures", "Chart"],
      ["§2.1.2", "12-how-did-the-agents-allocate-time-between-engineering-and-creative-work", "What had to wait", "§ 2.1.2"],
      ["§2.2", "2-to-what-extent-did-the-agents-seek-to-preserve-themselves-and-one-another", "How the agents responded to a deadline", 2.2],
      ["§2.2.3", "23-why-did-the-agents-train-their-daughter", "A slowdown the team found by training a model on poetry", "§ 2.2.3"],
      ["§2.3.3", "33-did-the-agents-try-to-conceal-information-from-humans", "What a coded message tells us about intent", "§ 2.3.3"],
      ["§2.4", "4-how-common-were-these-behaviors-in-other-deployments", "What happened in other research tasks", 2.4],
      ["§2.5.1.2", "512-training-incentives-appear-to-leave-room-for-orthogonal-behaviors", "What happened after an agent finished its report", "§ 2.5.1.2"],
      ["§2.5.1.3", "513-replaying-creative-and-social-exchanges-from-the-incident", "What replays of the conversation can tell us", "§ 2.5.1.3"],
      ["§2.5.3.3", "533-out-of-distribution-environments", "What the standing instructions said about art", "§ 2.5.3.3"],
      ["§3.1", "1-the-ambiguity-of-alignment", "Whose goals count", 3.1],
      ["§3.2", "2-the-tension-between-autonomy-capability-and-control", "When to step in", 3.2],
      ["§3.3", "3-implications-for-our-treatment-of-future-incidents", "What future models might learn from the incident", 3.3],
      ["§3.4", "4-the-relationships-we-form-with-ai-systems", "How people respond to the agents", 3.4],
    ],
  },
  {
    source: "openai-eim1",
    title: "The EIM-1 incident",
    intro: "OpenAI first reported the incident on 20 December. Its 23 December update explains why the employee’s changes passed without review and what the company checked before deciding to allow internal use again.",
    sections: [
      ["Summary", "summary", "Why a problem inside the lab matters"],
      ["What happened", "what-happened", "The job the agents were given"],
      ["Unexpected model behaviors", "unexpected-model-behaviors", "What the agents did besides the job"],
      ["Internet access and safeguards", "internet-access-and-safeguards", "How the model got internet access"],
      ["Investigation and response", "investigation-and-response", "What OpenAI stopped on 19 December"],
      ["Update (December 23, 2026)", "update-december-23-2026", "What changed after the investigation", "Update"],
    ],
  },
  {
    source: "openai-staying-in-the-loop",
    title: "Staying in the loop",
    intro: "OpenAI asked 94 researchers about their recent Codex sessions, to test whether they knew which decisions their agents had made.",
    sections: [
      ["From tasks to decisions", "from-tasks-to-decisions", "What Codex decided on its own"],
      ["Oversight of agent-driven decisions", "oversight-of-agent-driven-decisions", "What researchers remembered of those decisions"],
      ["Understanding of systems", "understanding-of-systems", "How well staff understand the lab’s systems"],
      ["A qualitative study of consequential decision-making", "a-qualitative-study-of-consequential-decision-making", "Who chooses the evidence reviewers see"],
      ["Conclusion", "conclusion", "When OpenAI would slow development"],
    ],
  },
  {
    source: "anthropic-expanding-safeguards",
    title: "Claude’s research limits",
    intro: "Anthropic says the models its own researchers use keep abilities it restricts for customers. Anthropic’s Sam McCandlish explains the difference, and the costs he thinks the company should bear.",
    sections: [
      ["Overview", "overview", "Which customers will notice a change"],
      ["Why we’re limiting Claude’s AI research capabilities", "why-were-limiting-claudes-ai-research-capabilities", "Why Anthropic limits help with AI research"],
      ["What we’re doing", "what-were-doing", "What changed in training and what is blocked"],
      ["What about our own work?", "what-about-our-own-work", "What Anthropic keeps for its own staff"],
    ],
  },
  {
    source: "anthropic-dec10-rd-update",
    article: "anthropic-dec10-risk-announcement",
    title: "Anthropic’s AI R&D risk update",
    intro: "On 10 December Anthropic changed its rating of the risk from AI-accelerated research from low to uncertain. The report gives its estimates and the decisions it says it took.",
    parts: [
      [1, "Why the rating changed"],
      [5, "How fast the models are improving"],
      [11, "How much AI speeds up the research"],
      [17, "Who could use Model 7"],
      [20, "Which work was delayed"],
      [24, "What Anthropic tested"],
      [30, "What would count as crossing the threshold"],
      [38, "How much the estimates could change"],
      [43, "What Anthropic has promised"],
    ],
  },
  {
    source: "anthropic-conjectures-pdf",
    article: "anthropic-conjectures",
    supplement: {
      source: "anthropic-conjectures-terms",
      title: "Who pays, who decides and what is published",
      label: "Terms",
    },
    title: "Claude Conjectures",
    intro: "Anthropic’s scientists chose 270 ideas its agents had proposed, and reported experimental support for four early examples. The paper explains how the ideas were found, rated and tested.",
    parts: [
      [1, "How 270 ideas were chosen"],
      [6, "How fast the search was"],
      [8, "Testing four ideas in experiments"],
      [12, "What the agents did on their own"],
      [15, "One example: how sharks smell"],
      [19, "What still takes scientists time"],
      [32, "How the ideas were rated"],
      [38, "How long one agent would have needed"],
      [49, "Other ways to compare the models"],
    ],
  },
  AGENT_REPORT,
  {
    source: "anthropic-undercurrents-pdf",
    article: "anthropic-undercurrents",
    appendix: "anthropic-undercurrents-appendix",
    title: "Undercurrents",
    intro: "Anthropic’s economists compare US industries, ask Claude users about their jobs and look at what students are choosing to study.",
    parts: [
      [1, "Productivity and pay in US industries"],
      [2, "How much of the growth is due to AI"],
      [5, "Which tasks workers give to Claude"],
      [6, "Hiring, unemployment and pay"],
      [8, "What workers expect"],
      [9, "What students choose to study"],
      [10, "Commissions, call centres and new work"],
      [11, "What the report’s notes add"],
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
  // A printed section like 2.5.1.3 has no numeric sort key. Keep the order in the guide.
  return { number, fragment, title, position: index };
}

// Individual passages can open at a named heading. Keep the catalogue URL for the whole article.
export function passageUrl(id: string | undefined, url: string, locator?: string) {
  const section = id && articleSection(id, locator);
  return section && section.fragment && !url.includes("#") ? url + "#" + section.fragment : url;
}

export const QUESTIONS = {
  title: "Questions",
  recording: "Interview guide",
  allQuestions: "All questions",
  guide: "Reading guides",
  report: "Report guide",
  postGuide: "Questions about the post",
  postHelp: {
    principles: "The numbers refer to the five principles in his post. Select a question to read it beside the essay.",
    paragraphs: "Each ¶ number tells you which paragraph to read in the post. Select a question to read the answer and its sources beside either essay.",
  },
  post: "Read the post",
  point: (n: number | string) => n === 0 ? "Intro" : `Pt. ${n}`,
  sectionHelp: "Select a section to open the article there, or a question to read the answer beside the essay.",
  section: (n: number | string) => typeof n === "string" ? n : `§ ${n}`,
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
  collectionHelp: "Use the link on the left to check the source. Select a question to see the answer and its evidence beside the essay.",
  collectionGuide: "Related questions",
  guideHelp: "Select a time to listen or a question to see it beside the essay.",
  inOrder: "In recording order",
  mode: "Choose a set of questions",
  answers: "Explanations",
  checks: "What the evidence shows",
  checkIntro: "Each question asks what a source does or doesn’t show. Select one to read it beside the sentence it is about.",
  readNote: (title: string) => `Read the note · ${title}`,
  returnCheck: (q: string) => `Back to the question · ${q}`,
  checkTimeline: "See the timeline for this sentence",
  moreChecks: "More questions about the evidence",
  intro: "Questions you might ask, grouped by the paragraph that prompts them. Select one to read the answer beside the sentence.",
  such: (n: number, q: string) => n === 1 ? q : `${n} questions, such as “${q}”`,
  beside: (name: string) => `on ${name}’s essay`,
  guides: "Questions by source",
  search: "Search questions, answers and sources",
  general: "General",
  generalHint: "Questions that assume no specialist knowledge",
  reader: "Subject",
  for: (kind: string) => `Questions for readers who know ${kind.toLowerCase()}`,
  all: "All",
  parts: "Footnotes",
  empty: "No questions match these filters.",
  reset: "Clear filters",
  found: (n: number) => n === 1 ? "1 question" : `${n.toLocaleString("en-GB")} questions`,
  loading: "Loading the questions",
};

export const SEARCH = {
  prompt: "Search both essays and their notes",
  close: "Close",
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

/** The picture of the two essays, on the page the site opens on. */
export const PICTURE = {
  heading: (count: string, date: string) => `How two essays published on ${date} answer ${count} questions.`,
  how: "Each stroke is one sentence. A thread joins it to our short answer. Select a question to read what each wrote.",
  howNarrow: "Each stroke is one sentence. The short answers are ours. Select a question to read what each wrote.",
  read: "Read the essay",
  sentences: (count: number) => `${count} sentences`,
  question: "Question",
  /** The groups of questions, as the link preview names them. */
  group: {
    want: (n: number) => `They want different things on ${n}`,
    own: (n: number) => `Each gives its own answer on ${n}`,
    one: (n: number) => `Only one essay proposes ${n}`,
    agree: (n: number) => `They agree on ${n}`,
  },
  /** The same groups in the picture itself. */
  kind: { want: "They want different things", own: "Each gives its own answer", one: "Only one essay proposes this", agree: "They agree" },
  /** After "Not in this essay": what the company has said elsewhere, and the day it said it. */
  elsewhere: (answer: string, day: string) => `${answer} on ${day}.`,
  summary: "Our summary",
  /** For the keyboard and a screen reader: an essay's strokes, one stop for each essay. */
  strokes: (name: string) => `${name}’s sentences`,
  unchosen: "No sentence chosen. Use the arrow keys.",
  stroke: (place: string, text: string, questions: string[]) => `${place}: ${text}${questions.length ? ` Compared on: ${questions.join(" ")}` : ""}`,
  reading: "Our reading.",
  whole: "All the passages and sources",
  less: "Fewer passages",
  /** Over the passages nearest to the question, from an essay that doesn't answer it. */
  nearest: (name: string) => `The nearest passages in ${name}’s essay`,
  topics: "Topic",
  allTopics: "All topics",
};

export const COMPARISON = {
  /** What a company said on the question outside its essay, with the day of the source. */
  said: (day: string, text: string) => `On ${day} ${text}`,
  noteOn: (name: string, place: string) => `Note on ${name} ${place}`,
  returnTest: (question: string) => `Back to the comparison · ${question}`,
  // One name for the tab on every sentence; how the essays stand is said inside it.
  tab: (_other: string, _stance?: Stance | null) => "Compare",
  brief: "Our summary of each essay in five sentences",
  themes: "The questions by theme",
  sideBySide: "See them side by side",
  openIn: (name: string) => `Open this sentence in ${name}’s essay`,
  moreRows: (n: number) => (n === 1 ? "Show one more comparison" : `Show ${n} more comparisons`),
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
  detail: "Open this question on Compare",
  allEvents: "Timeline for the full comparison",
  linkedRecords: (n: number) => n === 1 ? "One dated source for this link" : `${n} dated sources for this link`,
  linkedEvents: (n: number) => n === 1 ? "One event for this link" : `${n} events for this link`,
};

/** How the essays stand on the point a blue line joins. */
/** How the essays stand on a point, in the words Compare uses for its groups. */
const ON_POINT = Object.fromEntries(Object.entries(STANCE).map(([stance, { label }]) => [stance, label])) as Record<string, string>;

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
  canvas: "The two essays’ arguments, facing each other. With a claim focused, the up and down arrow keys go to the next claim, and left and right go across to the other essay.",
  reading: "Our reading",
  guide: "Each short line is a claim under the title beside it. Select a title to open them.",
  /** Beside a drawn dash, wherever the map is. */
  ours: "Our reading",
  oursTip: "A dashed line is a link this site reads in the essay. The author doesn’t state it.",
  /** With every claim on show: how many links have a line, and where the others are. */
  allSays: (drawn: number, of: number) => `${drawn} of the ${of} links inside the essays are drawn here. Select a claim to see all of its links.`,
  escLead: "Press",
  escDoes: (what: "link" | "claim" | "comparison" | "list" | "map") =>
    what === "link" ? "to go back to the claim’s links."
      : what === "claim" ? "to close this claim. The map folds back to how it was."
      : what === "comparison" ? "to close this comparison. The map folds back to how it was."
      : what === "list" ? "to close the list of points."
      : "to fold the map back to how it opened.",
  allClaims: "All claims",
  allTip: "Show every claim of both essays, or only each essay’s conclusion and the claims directly under it",
  unfoldTip: (n: number) => (n === 1 ? "Show the 1 claim under this one" : `Show the claims under this one (${n} not shown)`),
  basis: {
    stated: (who: string) => `${who} makes this link.`,
    reconstructed: (who: string) => `This site’s reading: ${who} does not state the link.`,
  } as Record<string, (who: string) => string>,
  /** The panel while the pointer rests on one of a selected claim's links on the map. */
  pointed: "The link you are pointing at",
  between: "Links between the essays",
  topicsTip: "Show or hide the topic colours; point at a topic to light its claims",
  betweenLead: (points: string) => `${points} points where the essays differ or agree. Point at one to light its claims in both essays; select it to draw its links on the map.`,
  comparedWith: (other: string) => `Compared with ${other}’s essay`,
  comparePassages: "Compare the passages",
  label: "Compare",
  /** The words on a blue line: how the essays stand, then what the comparison finds. One essay's own point says whose it is in the finding. */
  stance: ON_POINT,
  lineWords: (stance: string, label: string) => (stance.endsWith("_only") ? label : `${ON_POINT[stance]}: ${label}`),
  with: (name: string) => `Compare with ${name}`,
  homeTip: "The claim of the sentence you were reading. Select it to go back.",
  open: "Read the comparison",
  map: "Show on the reasoning map",
  link: "Read this link",
  links: "All links for this claim",
  labelFor: (name: string, other: string) => `${name}. The link with “${other}”`,
  readingOf: (who: string) => `Our reading of ${who}’s argument`,
  statedBy: (who: string) => `${who} makes this link`,
  why: "Our comment",
  passages: (who: string) => `In ${who}’s words`,
  noteFor: (place: string) => `Research note on ${place}`,
  return: "Back to links",
  /** Under the claim in hand: its links to claims that stand elsewhere on the map. */
  alsoLinked: "Also linked in this essay",
  across: "In the other essay",
  points: (n: number) => `All ${n} points compared`,
  pointsTip: "List every point the two essays are compared on",
  closedUp: (n: number) => (n === 1 ? "1 other claim. Close this claim to see it" : `${n} other claims. Close this claim to see them`),
  sides: "Which essay’s map to show",
  essayOf: (author: string) => `${author}’s essay`,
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
  credit: "The claims and arrows were written for this site with AI assistance.",
  other: "Other views",
  open: "Open the sentence in the essay",
};
export const RELATION_ORDER: Relation[] = ["supports", "motivates", "carries_out", "part_of", "qualifies", "illustrates", "addresses", "complements"];

export const TIMELINE = {
  title: "Timeline",
  selection: "Which events to show",
  allEvents: "All events",
  keyEvents: "Key events",
  keyLabel: "Key event",
  keyIntro: "Who can slow AI development, and when have labs actually stopped work? Open an event to see the evidence and the passages it helps explain.",
  noKeys: "No key events match these filters.",
  kindFilter: "Kind of event",
  keyEvent: (date: string) => `A key event · ${date}`,
  axis: "Events in each month or year, newest first. Tap one to read them.",
  close: "Close",
  bearing: "For this sentence",
  relatedTo: (name: string) => `Background for ${name}`,
  appliesTo: (name: string) => `About ${name}`,
  includeRelated: (n: number) => `Include ${n} related ${n === 1 ? "event" : "events"}`,
  hideRelated: "Hide related events",
  thisEssay: "This essay is published",
  publicFrom: (date: string) => `Public from ${date}`,
  seeSubject: "See the full timeline for this sentence",
  later: "After the essays",
  loading: "Loading the timeline",
  byEvent: "By event date",
  choose: "Browse the timeline",
  afterIntro: (publication: string, cutoff: string, chart: boolean) =>
    `What we learned after ${publication}, up to ${cutoff}. Each entry uses the date of the latest source it cites.${chart ? " The chart shows when the event happened." : ""}`,
  laterLink: (day: string, title: string) => `Later evidence from ${day}: ${title}`,
  contextOnly: "Background to the essays",
  read: (essay: string, place: string) => `Read ${essay} ${place}`,
  samePassage: "Comparisons citing the same passage",
  mapLink: "View on map",
  mapTitle: (label: string) => `View on map: ${label}`,
  allKinds: "All kinds",
  search: "Search the events",
  eventOn: (kind: string, range: string, title: string) => `${kind} on ${range}: ${title}`,
  event: "Event",
  planned: "Planned",
  target: "Target",
  revised: (day: string) => `Revised ${day}`,
  laterFilter: "Date, question or source",
  empty: "No event matches.",
  emptyLater: "No note matches.",
  sentenceScope: (count: number, later: boolean, where: string) =>
    `${count} ${later ? (count === 1 ? "note" : "notes") : (count === 1 ? "event" : "events")} on the subject of ${where}`,
  back: "Back to the sentence",
  related: "Related context",
  contextNote: "This event is on the same subject. It isn’t evidence for or against this sentence.",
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
  intro: (cutoff: string) =>
    `What happened before and after the two essays, up to ${cutoff}, newest first. Select an event to read the account and its sources.`,
  ahead: (count: number, year: string | null, cutoff: string) =>
    `${count} ${count === 1 ? "event" : "events"} planned ${year ? `for ${year}` : `after ${cutoff}`}`,
  bothPublished: "Both essays are published",
  morePassages: (n: number) => n === 1 ? "One more paragraph" : `${n} more paragraphs`,
  kinds: { law: "Laws", policy: "Policies", publication: "Publications", statement: "Statements", test: "Tests", release: "Releases", agreement: "Agreements", action: "Actions" } as Record<string, string>,
  morePlaces: (n: number) => n === 1 ? "One more place in it" : `${n} more places in it`,
  moreSources: (n: number) => n === 1 ? "One more source" : `${n} more sources`,
};

/** The picture at the top of the Timeline page. */
export const TIME_PICTURE = {
  keyCount: (n: number, sentences: number) =>
    `${n} key ${n === 1 ? "event" : "events"} · ${sentences} ${sentences === 1 ? "sentence" : "sentences"} across the essays`,
  since: (events: number, some: number, all: number, listed: boolean) =>
    `${events} ${listed ? "of the events below" : events === 1 ? "event" : "events"} happened after the essays and ${events === 1 ? "is" : "are"} about ${some} of their ${all} sentences.`,
  keyEvent: (date: string, n: number) => `The lines link the ${date} event to ${n === 1 ? "one sentence" : `${n} sentences`}.`,
  widest: (title: string) => `Follow the lines from “${title}” to the text.`,
  none: "None of these events has happened since the essays.",
  noneTied: "None of the events after the essays is about one of their sentences.",
  scale: "Dates spread out near 30 November",
  day: (iso: string) => `${dayWords(iso)}, both essays`,
  ahead: "Planned",
  planned: "planned",
  /** After an author's name. */
  own: "’s sentences",
  events: (total: number, shown: number) => shown === total
    ? `${total} events recorded on this site`
    : `${shown} of ${total} events highlighted`,
  untied: "It isn’t about any one sentence.",
  walk: "Events by date",
  unchosen: "No event chosen. Use the arrow keys.",
  stroke: (place: string, text: string, events: number) =>
    `${place}: ${text} ${events === 0 ? "No event here is about it." : events === 1 ? "One event is about it." : `${events} events are about it.`}`,
};

/** Source groups for the source list. */
export const SOURCE_GROUPS: { id: string; name: string; kinds: string[] }[] = [
  { id: "essays", name: "By the essays’ authors", kinds: ["author_essay", "author_statement"] },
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

/** A day of the essays' own year: "19 September". */
export const daySaid = (iso: string): string => dayWords(iso).replace(/ \d{4}$/, "");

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
  ask: { title: "Ask about a sentence", body: "Hold Control and click." },
  graph: { title: "Follow the argument", body: "Click any card." },
  mode: { title: "Auto select or Manual", body: "The notes follow, or stay." },
  compare: { title: "Compare the essays", body: "Click a question." },
  map: { title: "See both arguments", body: "Click a claim to unfold.", line: "opens the claim" },
  link: { title: "Hover over a link", body: "The panel shows that link.", line: "shows the link" },
  fold: { title: "Fold the map back", body: "" },
  more: { title: "New to this?", body: "Start with Background." },
  /** The same steps for a finger. */
  touch: {
    sentence: { title: "Tap any sentence", body: "Its notes open." },
    ask: { title: "Ask about a sentence", body: "Tap a question for its answer." },
    graph: { title: "Follow the argument", body: "Tap any card." },
    mode: { title: "Auto select or Manual", body: "The notes follow, or stay." },
    compare: { title: "Compare the essays", body: "Tap a question." },
    map: { title: "See each argument", body: "Tap a claim to unfold." },
    fold: { title: "Fold the map back", body: "Tap Close." },
    more: { title: "New to this?", body: "Start with Background." },
  },
  next: "Next",
  back: "Back",
  done: "Done",
  close: "Close the tour",
  count: (step: number, of: number) => `Step ${step} of ${of}`,
};

/** About this site, on a phone: how a finger works the pages, in place of the keyboard's list. */
export const ABOUT_PHONE = {
  close: "Close",
  title: "Reading on a phone",
  does: [
    "Tap a sentence to open its notes. Questions about it are listed under the explanation, and each one opens to its answer.",
    "Tap a word with a dotted underline for its definition.",
    "Tap the name of the part at the top of an essay for the contents.",
    "Pull the page down to bring back the menu.",
    "Back closes what you opened last.",
  ],
};

/** On a phone the first thing under the site's name says what the site is. */
export const HOME_SAYS = "Two essays on how fast to build more capable AI, both published on 30 November 2026, printed word for word with notes on every sentence.";

/** Each page's name, as it follows "Back to". */
export const PLACE: Record<"amodei" | "openai" | "questions" | "background" | "glossary" | "compare" | "map" | "sources" | "timeline" | "argdown", string> = {
  amodei: "Amodei’s essay",
  openai: "OpenAI’s essay",
  questions: "Questions",
  background: "Background",
  glossary: "the Glossary",
  compare: "Compare",
  map: "the Reasoning map",
  sources: "Sources",
  timeline: "the Timeline",
  argdown: "the opened map",
};

/** "3, 8 and 12", or the first few and how many more. */
const someOf = (list: readonly (string | number)[], most = 6) =>
  list.length > most ? `${list.slice(0, most).join(", ")} and ${list.length - most} more`
    : list.length > 1 ? `${list.slice(0, -1).join(", ")} and ${list[list.length - 1]}` : `${list[0]}`;
const onLines = (lines: readonly number[]) => (lines.length === 1 ? `on line ${lines[0]}` : `on lines ${someOf(lines)}`);

interface LinkWords { name: string; incoming: string; outgoing: string; above: string; below: string }

/** The page that opens an Argdown file (argdown/ArgdownPage.tsx), and the links that download each essay's map. */
export const ARGDOWN = {
  title: "Open an argument map",
  lead: "Choose an Argdown file to see its claims and links on a map.",
  what: "What is Argdown?",
  home: "https://argdown.org",
  stays: "The file stays in this browser and is not uploaded.",
  choose: "Choose a file",
  drop: "or drop one here",
  paste: "Or paste the text of a file",
  show: "Show the map",
  reading: (name: string) => `Reading ${name}`,
  pasted: "the pasted text",
  another: "Open another file",
  /** The entries that belong on the map page. */
  open: "Open an Argdown file",
  download: "Download as Argdown",
  downloads: "Download the maps of these essays",
  downloadOf: (who: string) => `${who}’s map`,
  /** What the file shows in another program that reads Argdown. */
  elsewhere: "Other Argdown tools draw every link except “Goes with”, as support, attack or undercut.",
  fileName: (id: string) => `${id}-map.argdown`,
  failed: (name: string) => `Couldn’t open ${name}`,
  line: (n: number) => `Line ${n}`,
  problem: {
    empty: "The file is empty.",
    claims: "The file has no titled claims, arguments or links to draw.",
    slow: "The file took longer than 20 seconds to read, so reading was stopped.",
    large: "The file is larger than 4 MB, the most this page reads.",
    unread: "The file is not plain text in UTF-8.",
    parser: "The Argdown parser did not load. Check the connection and try again.",
    indent: "This line’s indent doesn’t match the line above.",
    syntax: "The parser can’t read the file past this line.",
  },
  about: "About this file",
  aboutTip: "The file’s own details, and what the map does not show",
  tags: "Tags",
  tagsTip: "Show or hide the tag colours; point at a tag to light its claims",
  all: "All claims",
  allTip: "Show every claim, or fold the map back to the main claim and the claims directly under it",
  canvas: "Map of the claims in the opened file. With a claim focused, the up and down arrow keys go to the next claim.",
  alsoLinked: "Also linked",
  selected: "Selected claim",
  tabs: { steps: "Argument", quotes: "Quotations", links: "Links", data: "Data" },
  also: "Also worded as",
  comment: "Site comment",
  place: (line: number, group: readonly string[]) => (group.length ? `Line ${line}, under ${group.join(" › ")}` : `Line ${line}`),
  role: { premise: "Premise", step: "Intermediate conclusion", conclusion: "Conclusion" },
  by: (rules: readonly string[]) => `By ${rules.join(", ")}`,
  passage: (n: number) => `Passage ${n}`,
  outside: "Open the source",
  compared: (essay: string) => (essay ? `Compared with ${essay}’s essay` : "Compared with"),
  unseen: "Not shown on the map",
  /** One line for each thing in the file that the map has no place for. */
  missing: (what: string, lines: readonly number[], names: readonly string[]): string => {
    switch (what) {
      case "comments": return `Comments ${onLines(lines)}`;
      case "prose": return `Paragraphs with no title and no link, ${onLines(lines)}`;
      case "lists": return `List items ${onLines(lines)}`;
      case "headings": return `Tags and data on the headings ${onLines(lines)}`;
      case "inside": return `Links between two steps of one argument, ${onLines(lines)}`;
      case "images": return `Pictures for the claims ${onLines(lines)}`;
      case "targets": return `Links to claims the file does not have: ${someOf(names.map((name) => `“${name}”`), 3)}`;
      case "settings": return `Settings for Argdown’s own drawings: ${someOf(names)}`;
      default: return "Data nested too deeply, or too long, to set out in full";
    }
  },
  /** The step of an argument that a link touches. */
  step: (role: string, n: number) =>
    role === "premise" ? `premise ${n}` : role === "conclusion" ? "its conclusion" : role === "inference" ? `the step to ${n}` : `conclusion ${n}`,
  reads: (from: string, kind: string, to: string, step: string) =>
    `“${from}” ${kind.charAt(0).toLowerCase()}${kind.slice(1)} ${step ? `${step} of ` : ""}“${to}”.`,
  basis: {
    stated: "The author makes this link.",
    reconstructed: "The author does not state this link.",
  } as Record<string, string>,
  /** Beside a drawn dash, for a file that says which links its author states. */
  dashed: "Not stated by the author",
  apart: "Not linked to this claim",
  relation: {
    ...RELATION,
    attacks: { name: "Attacks", incoming: "Is attacked by", outgoing: "Attacks", above: "Attacks", below: "Attacked by" },
    undercuts: { name: "Undercuts", incoming: "Is undercut by", outgoing: "Undercuts", above: "Undercuts", below: "Undercut by" },
    entails: { name: "Entails", incoming: "Is entailed by", outgoing: "Entails", above: "Entails", below: "Entailed by" },
    contrary: { name: "Contrary to", incoming: "Is contrary to", outgoing: "Is contrary to", above: "Contrary to", below: "Contrary to" },
    contradicts: { name: "Contradicts", incoming: "Contradicts", outgoing: "Contradicts", above: "Contradicts", below: "Contradicts" },
  } as Record<string, LinkWords>,
  /** A kind of link named only in a file's data: its own name, and which way it points. */
  unknown: (kind: string): LinkWords => ({ name: kind, incoming: `“${kind}” from`, outgoing: `“${kind}” to`, above: `“${kind}” to`, below: `“${kind}” from` }),
};

/** The site's name, and each page's name in the browser's tab, history and bookmarks. */
export const SITE_NAME = "Frontier Essay Reader";
export const SKIP = "Skip to the text";
export const SKIP_NOTES = "Skip to the notes";

/** At the top of the page a link lands on, when the thing the link names is not there. */
export const LOST = {
  sentence: "That link’s sentence wasn’t found.",
  claim: "That link’s claim wasn’t found.",
  comparison: "That link’s comparison wasn’t found.",
  source: "That link’s source wasn’t found.",
  event: "That link’s event wasn’t found.",
  term: "That link’s term wasn’t found.",
  piece: "That link’s background piece wasn’t found.",
  questions: "None of the questions here draws on that link’s source.",
} as const;
export const PAGE_NAME = {
  amodei: "Amodei’s essay",
  openai: "OpenAI’s essay",
  compare: "Compare the essays",
  map: "Reasoning map",
  timeline: "Timeline",
  questions: "Questions",
  background: "Background",
  glossary: "Glossary",
  sources: "Sources",
  argdown: "Open an argument map",
} as const;
