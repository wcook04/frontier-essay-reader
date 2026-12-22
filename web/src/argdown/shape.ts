// What the parser hands to the page, and the few helpers both sides use. Nothing here loads the parser.

/** A stretch of text, with the marks Argdown gives it. */
export interface Run {
  text: string;
  bold?: boolean;
  italic?: boolean;
  url?: string;
  /** The claim this text names, by its card. */
  claim?: string;
}
export type Datum = string | Datum[] | Field[];
export interface Field {
  key: string;
  value: Datum;
}
export type Role = "premise" | "step" | "conclusion";
export interface Step {
  n: number;
  role: Role;
  title?: string;
  text: Run[];
  /** The step's own card, when it has one. */
  claim?: string;
  /** For a conclusion: the rules named on the line above it. */
  rules?: string[];
}
export interface Quotation {
  text: string;
  address?: string;
}
export interface Card {
  id: string;
  title: string;
  /** False when the title is only the start of the text. */
  named: boolean;
  text: Run[];
  /** Other wordings the file gives under the same title. */
  also: Run[][];
  tags: string[];
  group: string[];
  line: number;
  steps: Step[];
  data: Field[];
  /** The fields this site writes in its own files. */
  closeness?: string;
  comment?: string;
  quotes: Quotation[];
  compared: { essay: string; claim: string; how: string; address?: string }[];
}
/** Which step of an argument a link touches at one of its ends. */
export interface At {
  role: Role | "inference";
  n: number;
}
export interface Tie {
  from: string;
  to: string;
  kind: string;
  fromAt?: At;
  toAt?: At;
  /** The words the file gives the link, and the link as a sentence. */
  label?: string;
  reads?: string;
  stated?: boolean;
  comment?: string;
  passages: string[];
}
export type Unseen = { what: "comments" | "prose" | "lists" | "settings" | "headings" | "inside" | "targets" | "images" | "deep"; lines: number[]; names?: string[] };
export interface ArgdownFile {
  title?: string;
  front: Field[];
  main?: string;
  cards: Card[];
  ties: Tie[];
  unseen: Unseen[];
}
export type Problem = { line?: number; says: string } | { line?: number; kind: "indent" | "syntax" } | { kind: "empty" | "claims" };
export type Reading = { ok: true; file: ArgdownFile } | { ok: false; problems: Problem[] };

/** Where this site is published. An address in a file that starts with it opens here, in the page. */
const SITE = "https://wcook04.github.io/frontier-essay-reader/";
export const inSite = (address: string): string | undefined => (address.startsWith(`${SITE}#/`) ? address.slice(SITE.length) : undefined);

/** An address a page may link to: http or https and nothing else. */
export const web = (address: string | undefined): string | undefined => {
  const first = address?.trim().split(/\s/)[0];
  if (!first || !/^https?:\/\//i.test(first)) return undefined;
  try {
    return new URL(first).href;
  } catch {
    return undefined;
  }
};

export const plain = (text: Run[]) => text.map((run) => run.text).join("");

/** The start of a statement, to stand on its card when the file gives it no title. */
export function shorten(text: string, most = 90): string {
  if (text.length <= most) return text;
  const cut = text.slice(0, most);
  return `${cut.slice(0, Math.max(cut.lastIndexOf(" "), most / 2)).replace(/[\s,;:.]+$/, "")}…`;
}
