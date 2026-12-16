// The button in the top bar that goes back to where the last link was pressed (way.ts).
import "./way.css";
import { useWay } from "./way";

export function WayBack() {
  const way = useWay();
  if (!way) return null;
  const words = way.label ? `Back to ${way.label}` : "Back";
  return (
    <button type="button" className="wayback" title={words} aria-label={words} onClick={() => window.history.go(-way.steps)}>
      <svg viewBox="0 0 12 12" width="12" height="12" aria-hidden="true">
        <path d="M7.5 2.5L4 6l3.5 3.5" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
      </svg>
      <span>Back</span>
      {way.label && <span className="wayback__to">to {way.label}</span>}
    </button>
  );
}
