// The quiet entries for Argdown: open a file of your own, or download the map of one of the essays.
// They load neither the parser nor the page that uses it, so they can stand on any page.

import { fileAddress, type EditionId } from "../api";
import { useCorpus } from "../corpus";
import { href } from "../router";
import { ARGDOWN } from "../words";
import "./links.css";

/** One link that saves an essay's map as an Argdown file. Nothing for a bundle without the files. */
export function MapDownload({ edition, children }: { edition: EditionId; children?: string }) {
  const corpus = useCorpus();
  const file = corpus.manifest.argdown?.[edition];
  if (!file) return null;
  return (
    <a className="argdown-link" href={fileAddress(file)} download={ARGDOWN.fileName(edition)}>
      {children ?? ARGDOWN.downloadOf(corpus.short(edition))}
    </a>
  );
}

/** For the map page: one row with the way to open a file and the two downloads. */
export function ArgdownLinks() {
  const corpus = useCorpus();
  return (
    <p className="argdown-links">
      <a className="argdown-link" href={href({ view: "argdown" })}>{ARGDOWN.open}</a>
      {corpus.manifest.argdown && (
        <span>
          {ARGDOWN.download} <MapDownload edition="amodei" /> <MapDownload edition="openai" />
          <span className="argdown-links__note">{ARGDOWN.elsewhere}</span>
        </span>
      )}
    </p>
  );
}
