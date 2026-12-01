import { useEffect, useRef } from "react";

const KEYS: { keys: string[]; does: string }[] = [
  { keys: ["→", "j"], does: "Next sentence" },
  { keys: ["←", "k"], does: "Previous sentence" },
  { keys: ["Enter"], does: "Open the sentence that has focus" },
  { keys: ["1", "2", "3", "4"], does: "Context, Timeline, Sources, the other essay on this" },
  { keys: ["e"], does: "Switch to the other essay, at the matching passage when there is one" },
  { keys: ["Esc"], does: "Go back from a claim opened in the graph. Otherwise, go back to Auto select, where the notes follow the sentence you are reading" },
  { keys: ["/"], does: "Search both essays and their notes" },
  { keys: ["?"], does: "Show this list" },
];

export function KeysSheet({ onClose }: { onClose(): void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    dialog.current?.showModal();
  }, []);
  return (
    <dialog ref={dialog} className="sheet" onClose={onClose} onClick={(event) => event.target === dialog.current && onClose()} aria-labelledby="keys-title">
      <h2 id="keys-title" className="sheet__title">
        Keyboard
      </h2>
      <dl className="keys">
        {KEYS.map((row) => (
          <div key={row.does} className="keys__row">
            <dt>
              {row.keys.map((key) => (
                <span key={key} className="kbd">
                  {key}
                </span>
              ))}
            </dt>
            <dd>{row.does}</dd>
          </div>
        ))}
      </dl>
      <form method="dialog">
        <button className="control">Close</button>
      </form>
    </dialog>
  );
}
