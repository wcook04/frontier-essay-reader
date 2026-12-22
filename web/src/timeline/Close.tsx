// Close, beside whatever event is open, with the key that does the same.

import { TIMELINE } from "../words";

export function Close({ onClose }: { onClose(): void }) {
  return (
    <button type="button" className="ev-close" onClick={onClose} aria-keyshortcuts="Escape">
      {TIMELINE.close} <kbd className="kbd" aria-hidden="true">Esc</kbd>
    </button>
  );
}
