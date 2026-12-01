// An author's sentence quoted outside the essay: the same characters, with a footnote mark set as
// a superscript, as it is printed in the essay, so "models3." never reads as part of the words.

import type { Edition } from "../api";

export function Words({ edition, sentence }: { edition: Edition; sentence: string }) {
  const row = edition.marks.get(sentence);
  const block = row && edition.blocks.get(row.block);
  if (!row || !block) return null;
  const out: (string | React.ReactElement)[] = [];
  let at = 0;
  for (const segment of block.segments) {
    const chars = [...segment.text];
    const start = Math.max(row.start, at);
    const end = Math.min(row.end, at + chars.length);
    if (start < end) {
      const text = chars.slice(start - at, end - at).join("");
      out.push(segment.reference?.kind === "footnote" ? <sup key={at} className="fnmark">{text}</sup> : text);
    }
    at += chars.length;
  }
  return <>{out}</>;
}
