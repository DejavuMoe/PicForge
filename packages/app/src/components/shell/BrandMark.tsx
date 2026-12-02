/** The folded P on an ink tile, drawn with theme colours so it follows light and dark. */
export function BrandMark() {
  return (
    <svg className="pf-brand-mark" viewBox="0 0 64 64" width="28" height="28" aria-hidden>
      <rect className="pf-brand-tile" width="64" height="64" rx="16" />
      <g transform="translate(32 32) scale(0.8) translate(-33.5 -32)">
        <path
          className="pf-brand-body"
          d="M11 13 22.8 20.6Q25 22 25 24.6V35.9Q25 38.1 26.9 39.5L31.6 42.8Q34 44.5 34 47.5V53.1Q34 60.8 27.5 57.1L13 48.7Q8 45.8 8 40V22Q8 16.7 11 13Z"
        />
        <path
          className="pf-brand-body"
          d="M15 8.4Q18.8 5 24.2 5H36.4C49.1 5 59 14.7 59 27.4V29.2C59 37.1 54.5 43.1 47 46V31.1Q47 28.5 44.8 27.1Z"
        />
        <path
          className="pf-brand-play"
          d="M30.1 25.1Q30.1 23.2 31.8 24.3L41.6 30.3Q43.3 31.3 41.6 32.4L31.8 38.3Q30.1 39.4 30.1 37.4Z"
        />
      </g>
    </svg>
  );
}
