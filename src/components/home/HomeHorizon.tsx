/**
 * The home page's one image: the mark's rotorelief, at the size of a horizon.
 *
 * OrangeCat's mark is a rotorelief, rings whose centres drift as they shrink,
 * so the disc seems to have depth when it turns (BRAND_MARK_DESCRIPTION).
 * Here the same construction is drawn large enough to leave the screen: the
 * visitor sees an arc of it, turning once every few minutes, with a handful
 * of orange points travelling its rings. Orange is Bitcoin and nothing else
 * (AGENTS.md, "One orange"), and that is what the points are: payments going
 * round, with nothing at the centre collecting them.
 *
 * It is SVG and CSS only. No script runs, nothing is fetched, the server
 * sends it drawn, and `prefers-reduced-motion` stops it where it stands
 * (globals.css, `.oc-home-horizon`).
 */

const RINGS = 22;
/** How far the innermost ring's centre has drifted, in outer radii. */
const DRIFT = { x: -0.2, y: -0.17 };
/** Rings that carry a payment, with the seconds one lap takes and where it starts. */
const PAYMENTS = [
  { ring: 2, seconds: 96, turn: 20 },
  { ring: 5, seconds: 70, turn: 190 },
  { ring: 9, seconds: 52, turn: 300 },
  { ring: 13, seconds: 38, turn: 110 },
  { ring: 17, seconds: 27, turn: 250 },
] as const;

function ring(index: number) {
  const t = index / RINGS;
  return {
    cx: 500 + DRIFT.x * 500 * t,
    cy: 500 + DRIFT.y * 500 * t,
    r: 500 * (1 - 0.95 * t),
    // Outer rings are the horizon; inner ones fade into the depth.
    opacity: 0.34 - 0.22 * t,
  };
}

export function HomeHorizon({ className }: { className?: string }) {
  return (
    <svg
      viewBox="-4 -4 1008 1008"
      className={className}
      aria-hidden="true"
      focusable="false"
      fill="none"
    >
      <g className="oc-home-horizon">
        {Array.from({ length: RINGS }, (_, index) => {
          const { cx, cy, r, opacity } = ring(index);
          return (
            <circle
              key={index}
              cx={cx}
              cy={cy}
              r={r}
              stroke="currentColor"
              strokeOpacity={opacity}
              strokeWidth={index === 0 ? 1.5 : 1}
              vectorEffect="non-scaling-stroke"
            />
          );
        })}
        {PAYMENTS.map(payment => {
          const { cx, cy, r } = ring(payment.ring);
          return (
            <g key={payment.ring} transform={`rotate(${payment.turn} ${cx} ${cy})`}>
              <g
                className="oc-home-payment"
                style={{
                  transformOrigin: `${cx}px ${cy}px`,
                  animationDuration: `${payment.seconds}s`,
                }}
              >
                <circle cx={cx + r} cy={cy} r={9} className="fill-bitcoinOrange/25" />
                <circle cx={cx + r} cy={cy} r={3.5} className="fill-bitcoinOrange" />
              </g>
            </g>
          );
        })}
      </g>
    </svg>
  );
}
