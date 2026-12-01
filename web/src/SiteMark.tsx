// The site's mark: capability rising along an exponential curve, and the same rise taken in
// steps, each a wait and then an advance. The curve is drawn in the page's ink and the steps in
// the amber the page uses for the thing in hand, so the mark follows the day and night schemes.
// web/public/favicon.svg is the same drawing on a fixed ground.

export function SiteMark({ size = 22 }: { size?: number }) {
  return (
    <svg className="sitemark" viewBox="0 0 32 32" width={size} height={size} aria-hidden="true">
      <path d="M5 26 C12 25.6 18.6 21.8 21.6 16 C23.6 12.1 25.2 8.6 26.5 5.5" fill="none" stroke="currentColor" strokeOpacity="0.45" strokeWidth="1.8" strokeLinecap="round" />
      <path d="M5 26 H11.4 V24.4 H15.8 V22.2 H20.2 V18.2 H23.4 V13 H26.5 V5.5" fill="none" stroke="var(--lit-line, var(--lit))" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}
