/**
 * "Together", drawn: people on a ring, and this time everybody's payment goes
 * to the one at the top. The sentence of a savings circle, and of the chapter:
 * the money goes from person to person, and the middle is empty.
 *
 * SVG and CSS only, like the horizon it is a ring of (HomeHorizon). Orange is
 * the payment and nothing else.
 */
const PEOPLE = 6;
const CENTRE = 200;
const RADIUS = 150;

/** Rounded, so the server and the browser write the same digits. */
const at = (index: number) => {
  const angle = (index / PEOPLE) * 2 * Math.PI - Math.PI / 2;
  return {
    x: Math.round(CENTRE + RADIUS * Math.cos(angle)),
    y: Math.round(CENTRE + RADIUS * Math.sin(angle)),
  };
};

const [receiver, ...payers] = Array.from({ length: PEOPLE }, (_, index) => at(index));

export function HomeRing({ label }: { label: string }) {
  return (
    <svg viewBox="0 0 400 400" className="oc-ring" role="img" aria-label={label} fill="none">
      <circle cx={CENTRE} cy={CENTRE} r={RADIUS} stroke="currentColor" strokeOpacity={0.25} />
      {payers.map((payer, index) => (
        <g key={`${payer.x}-${payer.y}`}>
          <line
            x1={payer.x}
            y1={payer.y}
            x2={receiver.x}
            y2={receiver.y}
            stroke="currentColor"
            strokeOpacity={0.14}
          />
          <circle
            cx={payer.x}
            cy={payer.y}
            r={5}
            className="oc-ring-payment fill-bitcoinOrange"
            style={
              {
                '--to-x': `${receiver.x - payer.x}px`,
                '--to-y': `${receiver.y - payer.y}px`,
                animationDelay: `${index * 0.35}s`,
              } as React.CSSProperties
            }
          />
          <circle
            cx={payer.x}
            cy={payer.y}
            r={15}
            className="fill-surface-page"
            stroke="currentColor"
            strokeOpacity={0.7}
            strokeWidth={1.5}
          />
        </g>
      ))}
      <circle cx={receiver.x} cy={receiver.y} r={24} fill="currentColor" />
    </svg>
  );
}
