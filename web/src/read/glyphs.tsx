// The small signs beside the essay and in the key. A sign's shape carries its meaning, so it reads
// without colour: a filled disc, a half disc, a diamond and a ring for the four finding statuses,
// and two facing pages for a passage the other essay also addresses.

import type { Status } from "../api";

export function StatusGlyph({ status, size = 11 }: { status: Status; size?: number }) {
  const common = { width: size, height: size, viewBox: "0 0 12 12", className: `glyph glyph--${status}`, "aria-hidden": true } as const;
  if (status === "documented")
    return (
      <svg {...common}>
        <circle cx="6" cy="6" r="4.6" fill="currentColor" />
      </svg>
    );
  if (status === "attributed")
    return (
      <svg {...common}>
        <circle cx="6" cy="6" r="4.1" fill="none" stroke="currentColor" strokeWidth="1.4" />
        <path d="M6 1.9a4.1 4.1 0 0 0 0 8.2z" fill="currentColor" />
      </svg>
    );
  if (status === "qualified")
    return (
      <svg {...common}>
        <path d="M6 1.2 10.8 6 6 10.8 1.2 6z" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinejoin="round" />
      </svg>
    );
  return (
    <svg {...common}>
      <circle cx="6" cy="6" r="4.1" fill="none" stroke="currentColor" strokeWidth="1.4" />
    </svg>
  );
}

export function PeerGlyph({ size = 13 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 14 14" className="glyph glyph--peer" aria-hidden="true">
      <rect x="1.2" y="2.5" width="5" height="9" rx="1" fill="none" stroke="currentColor" strokeWidth="1.3" />
      <rect x="7.8" y="2.5" width="5" height="9" rx="1" fill="currentColor" stroke="currentColor" strokeWidth="1.3" />
    </svg>
  );
}

export function OutGlyph() {
  return (
    <svg width="10" height="10" viewBox="0 0 10 10" className="glyph glyph--out" aria-hidden="true">
      <path d="M3.5 1.5h5v5M8.5 1.5 2 8" fill="none" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}
