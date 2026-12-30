/* What people see while playing with friends is paused. */
export const TIMEOUT = 'Strategic timeout!', SAFER = 'We\u2019re making the dressing room safer.';

/** A strip of tape across the page with a glass of tea on it: short, and readable in both themes because it brings its own colours. */
export const Notice = ({ children }) => (
  <section className="tape" aria-label="Maintenance notice">
    <svg viewBox="0 0 48 56" aria-hidden="true">
      <g className="steam" fill="none" stroke="#2b1c00" strokeWidth="2.5" strokeLinecap="round" opacity=".55"><path d="M18 13q5-5 0-11" /><path d="M29 13q5-5 0-11" /></g>
      <path d="M9 17h30l-4.5 36h-21Z" fill="#fffaf0" stroke="#2b1c00" strokeWidth="2.5" strokeLinejoin="round" /><path d="M11 27h26l-2.9 24H13.900Z" fill="#a8562a" /><path d="M17 17l3 36M24 17v36M31 17l-3 36" stroke="#2b1c0055" strokeWidth="1.5" />
    </svg>
    <p><b>{TIMEOUT}</b> <span>{SAFER} {children}</span></p>
  </section>
);
