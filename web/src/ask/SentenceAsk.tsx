// The questions card for a sentence of an essay: what it means in simpler words, the questions the
// research answers best at it, its place in the argument and the other essay's view. Every row opens
// a tab of the pane that already holds the answer.

import { useMemo } from "react";
import { usePassage, useCorpus } from "../corpus";
import type { Edition, EditionId } from "../api";
import type { PaneView, QuestionKey } from "../router";
import { ASK } from "../words";
import { leadQuestions } from "../read/leads";
import { AskCard, type AskAt, type AskItem } from "./AskCard";

export function SentenceAsk({ edition, sentence, at, onOpen, onClose }: {
  edition: Edition;
  sentence: string;
  at: AskAt;
  onOpen(view: PaneView, ask?: QuestionKey): void;
  onClose(): void;
}) {
  const corpus = useCorpus();
  const { value, failed } = usePassage(edition, sentence, false);
  const ready = value?.id === sentence ? value : undefined;
  const marks = edition.marks.get(sentence)!;
  const there = corpus.other(edition.info.id) as EditionId;
  const items = useMemo(() => {
    const rows: AskItem[] = [];
    const reading = ready?.reading;
    if (reading?.plain) rows.push({ id: "plain", label: ASK.plain, run: () => onOpen("notes", "plain") });
    for (const n of leadQuestions(reading).slice(0, 2)) rows.push({ id: `q${n}`, label: reading!.questions![n - 1].q, run: () => onOpen("notes", n) });
    if (marks.claim_ids.length) rows.push({ id: "graph", label: ASK.argument, run: () => onOpen("graph") });
    if (marks.comparison_ids.length) rows.push({ id: "compare", label: ASK.other(corpus.short(there)), run: () => onOpen("compare") });
    return rows;
  }, [ready, marks, corpus, there, onOpen]);
  // The sentence's questions are usually fetched already. Until they are, the card waits.
  if ((!ready && !failed) || !items.length) return null;
  return <AskCard at={at} title={ASK.sentence} items={items} onClose={onClose} />;
}
