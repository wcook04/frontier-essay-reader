// What the site is, whose words are whose, and how the notes were made. Opened from the top bar.

import { useEffect, useRef } from "react";
import { useCorpus } from "./corpus";
import { OutGlyph } from "./read/glyphs";
import { numberWord } from "./sources/where";

const FUNNEL = "https://www.youtube.com/watch?v=qxwZiW2ZYTQ";
const REPO = "https://github.com/wcook04/frontier-essay-reader";
const HOME = "https://wcook04.github.io/";

export function AboutSheet({ onClose }: { onClose(): void }) {
  const corpus = useCorpus();
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    dialog.current?.showModal();
  }, []);
  const counts = corpus.catalog.counts;
  return (
    <dialog ref={dialog} className="sheet about" onClose={onClose} onClick={(event) => event.target === dialog.current && onClose()} aria-labelledby="about-title">
      <h2 id="about-title" className="sheet__title">
        About this site
      </h2>
      <p>
        Two essays on how fast to build more capable AI came out on the same day, 30 November 2026. This site prints both, word for word, and puts an explanation beside every sentence.
      </p>
      <ul className="about__essays">
        {(["amodei", "openai"] as const).map((id) => {
          const info = corpus.editions[id].info;
          return (
            <li key={id}>
              <a className="out" href={info.url} target="_blank" rel="noopener">
                {info.title}
                <OutGlyph />
              </a>
              <span>{info.authors.join(", ")}</span>
            </li>
          );
        })}
      </ul>
      <p>
        The essays belong to their authors. Everything else was written for this site: a paragraph that explains each sentence, with a source for each of {counts.cited_phrases} phrases in those paragraphs, answers to {counts.questions} questions you might ask,{" "}
        {counts.notes} facts from research with what each tells you, {counts.events} dated events, {counts.terms} defined terms, a map of each essay’s argument, and {numberWord(counts.comparisons)} points where the two essays can be compared. Neither author wrote or
        reviewed any of it, and the comparison takes no side.
      </p>
      <h3 className="about__h">How the notes were made</h3>
      <p>
        The research and the writing were done with AI, working from the two essays and public sources, and no outside expert has reviewed them. Every fact names its source and where in it to look, and so does every answer that gives a figure or a date. A small number after a phrase
        in an explanation opens the source for that phrase. An explanation can still be wrong. If you find a mistake,{" "}
        <a href={`${REPO}/issues`} target="_blank" rel="noopener">
          report it on GitHub
        </a>
        .
      </p>
      <h3 className="about__h">Why it exists</h3>
      <p>
        Will Cook made this site. His funnel is a set of instructions for explaining an AI-written mathematical proof at several levels: a research record, a paper for specialists, an exposition and a video. He walks through it in{" "}
        <a className="out" href={FUNNEL} target="_blank" rel="noopener">
          a twelve-minute video
          <OutGlyph />
        </a>
        . This site is an experiment: it applies the same approach to writing that is not mathematics, to see how well it generalises.
      </p>
      <p className="about__links">
        <a href={HOME}>Will Cook’s projects and videos</a>
        <a href={REPO} target="_blank" rel="noopener">
          Code and data on GitHub
        </a>
      </p>
      <form method="dialog">
        <button className="control">Close</button>
      </form>
    </dialog>
  );
}
