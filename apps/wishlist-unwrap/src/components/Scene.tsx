/** Pure CSS / SVG winter scenery. Nothing here runs JS after the first render. */

/** Stars, a crescent moon and three layers of falling snow. All motion is CSS transforms and opacity. */
export function Fx() {
  return (
    <div className="uw-fx" aria-hidden="true">
      <i className="uw-stars" />
      <i className="uw-stars uw-stars--b" />
      <i className="uw-moon" />
      <i className="uw-snow uw-snow--far" />
      <i className="uw-snow uw-snow--mid" />
      <i className="uw-snow uw-snow--near" />
    </div>
  );
}

const BULBS = [
  { x: 30, c: "gold", fill: "#ffd36b" },
  { x: 90, c: "red", fill: "#ff5a76" },
  { x: 150, c: "green", fill: "#4fc983" },
  { x: 210, c: "ice", fill: "#9fd6ff" },
] as const;
const WIRE = "M0 3Q30 22 60 3Q90 22 120 3Q150 22 180 3Q210 22 240 3";

function Bulb({ x, fill }: { x: number; fill: string }) {
  return (
    <>
      <rect x={x - 2.6} y="11.5" width="5.2" height="6" rx="1.2" fill="#1c2b47" />
      <path d={`M${x} 17c-5.5 0-7 5.5-5.8 9.5 1 3.6 3.2 5 5.8 5s4.8-1.4 5.8-5C${x + 7} 22.5 ${x + 5.5} 17 ${x} 17Z`} fill={fill} />
      <ellipse cx={x - 2} cy="23" rx="1.4" ry="2.4" fill="#fff" opacity="0.55" />
    </>
  );
}

/** Twinkling string lights draped along the top edge. Two glow layers fade in turn. */
export function Lights() {
  const glow = (parity: 0 | 1) => (
    <svg className={`uw-lights__glow uw-lights__glow--${parity ? "b" : "a"}`} width="100%" height="64" focusable="false">
      <defs>
        <pattern id={`uw-glow-${parity}`} width="240" height="64" patternUnits="userSpaceOnUse">
          {BULBS.filter((_, i) => i % 2 === parity).map((b) => (
            <circle key={b.c} cx={b.x} cy="25" r="20" fill={`url(#uw-g-${b.c})`} />
          ))}
        </pattern>
      </defs>
      <rect width="100%" height="64" fill={`url(#uw-glow-${parity})`} />
    </svg>
  );
  return (
    <div className="uw-lights" aria-hidden="true">
      <svg width="100%" height="64" focusable="false">
        <defs>
          {BULBS.map((b) => (
            <radialGradient key={b.c} id={`uw-g-${b.c}`}>
              <stop offset="0" stopColor={b.fill} stopOpacity="0.85" />
              <stop offset="0.45" stopColor={b.fill} stopOpacity="0.28" />
              <stop offset="1" stopColor={b.fill} stopOpacity="0" />
            </radialGradient>
          ))}
          <pattern id="uw-wire" width="240" height="64" patternUnits="userSpaceOnUse">
            <path d={WIRE} fill="none" stroke="#4a5f85" strokeWidth="1.7" />
            {BULBS.map((b) => (
              <Bulb key={b.c} x={b.x} fill={b.fill} />
            ))}
          </pattern>
        </defs>
        <rect width="100%" height="64" fill="url(#uw-wire)" />
      </svg>
      {glow(0)}
      {glow(1)}
    </div>
  );
}

/** One pine tree with snow on its boughs. Colour comes from `fill` on the <use>. */
export function PineSymbol() {
  return (
    <symbol id="uw-pine" viewBox="0 0 60 100">
      <path d="M30 2 46 34H38L52 60H42L58 88H2L18 60H8L22 34H14Z" />
      <rect x="26" y="86" width="8" height="12" />
      <path d="M30 2 38.5 19Q34 17 30 21Q26 17 21.5 19Z" fill="#eaf3fb" />
      <path d="M22 34 30 33 38 34 41 41Q35 38 30 42Q25 38 19 41Z" fill="#eaf3fb" opacity="0.9" />
      <path d="M14 60 30 57 46 60 53 68Q44 64 38 70Q32 64 22 70Q16 64 8 68Z" fill="#eaf3fb" opacity="0.85" />
    </symbol>
  );
}

const FAR_PINES: Array<[number, number, number]> = [
  [60, 66, 74], [118, 72, 62], [182, 70, 66], [470, 72, 60], [520, 66, 72], [572, 74, 58], [640, 70, 64], [700, 76, 54],
  [780, 70, 66], [840, 72, 58], [900, 66, 72], [1010, 74, 56], [1250, 70, 66], [1310, 66, 74], [1372, 72, 60],
];
const NEAR_PINES: Array<[number, number, number]> = [
  [30, 96, 52], [92, 100, 44], [560, 104, 40], [610, 98, 50], [668, 104, 38], [740, 98, 48], [1300, 100, 46], [1360, 96, 54], [1412, 102, 40],
];

/** Snowy hills and pines that close the bottom of the night-sky header. */
export function Hill() {
  return (
    <div className="uw-hill" aria-hidden="true">
      <svg viewBox="0 0 1440 160" preserveAspectRatio="xMidYMax slice" width="100%" height="100%" focusable="false">
        <defs>
          <PineSymbol />
          <linearGradient id="uw-hill-far" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stopColor="#3a5f94" />
            <stop offset="1" stopColor="#27456f" />
          </linearGradient>
        </defs>
        <path d="M0 96Q220 52 430 84T820 74T1180 66T1440 88V160H0Z" fill="url(#uw-hill-far)" />
        <g fill="#0b2233">
          {FAR_PINES.map(([x, y, h]) => (
            <use key={x} href="#uw-pine" x={x - h * 0.3} y={y - h * 0.5} width={h * 0.6} height={h} />
          ))}
        </g>
        <path d="M0 122Q250 90 520 116T1060 108T1440 116V160H0Z" fill="#a9c9e8" />
        <g fill="#13354a">
          {NEAR_PINES.map(([x, y, h]) => (
            <use key={x} href="#uw-pine" x={x - h * 0.3} y={y - h * 0.62} width={h * 0.6} height={h} />
          ))}
        </g>
        <path d="M0 146Q300 122 640 142T1440 134V160H0Z" fill="var(--uw-frost)" />
      </svg>
    </div>
  );
}

const FOOT_PINES: Array<[number, number]> = [[40, 44], [96, 56], [150, 38], [1180, 40], [1240, 58], [1300, 44], [1380, 52]];

/** A strip of snowy ground and pines closing every page. */
export function Pines() {
  return (
    <div className="uw-pines" aria-hidden="true">
      <svg viewBox="0 0 1440 90" preserveAspectRatio="xMidYMax slice" width="100%" height="100%" focusable="false">
        <g style={{ fill: "var(--uw-pine)" }}>
          {FOOT_PINES.map(([x, h]) => (
            <use key={x} href="#uw-pine" x={x - h * 0.3} y={56 - h * 0.78} width={h * 0.6} height={h} />
          ))}
        </g>
        <path d="M0 58Q260 40 560 56T1100 52T1440 56V90H0Z" style={{ fill: "var(--uw-ground)" }} />
        <path d="M0 74Q300 58 700 72T1440 66V90H0Z" style={{ fill: "var(--uw-ground-2)" }} />
      </svg>
    </div>
  );
}

/** A snowman with his stick arms over his eyes. For the "No peeking" screen. */
export function PeekingSnowman() {
  return (
    <svg viewBox="0 0 140 168" width="150" height="180" role="img" aria-label="A snowman covering his eyes" focusable="false">
      <defs>
        <radialGradient id="uw-sn" cx="0.4" cy="0.3" r="0.8">
          <stop offset="0" stopColor="#fff" />
          <stop offset="0.7" stopColor="#e6f1fb" />
          <stop offset="1" stopColor="#bcd6ee" />
        </radialGradient>
      </defs>
      <ellipse cx="70" cy="160" rx="52" ry="6" fill="#9cc3e6" opacity="0.5" />
      <circle cx="70" cy="112" r="40" fill="url(#uw-sn)" stroke="#a9c6e3" strokeWidth="1.5" />
      <circle cx="70" cy="52" r="29" fill="url(#uw-sn)" stroke="#a9c6e3" strokeWidth="1.5" />
      <rect x="44" y="18" width="52" height="7" rx="3" fill="#14233d" />
      <rect x="52" y="0" width="36" height="22" rx="3" fill="#1b2f55" />
      <rect x="52" y="13" width="36" height="5" fill="#b3263e" />
      <path d="M40 78q30 12 60 0l2 11q-32 13-64 0Z" fill="#b3263e" />
      <path d="M84 86l12 34-13 3-6-29Z" fill="#8f1d31" />
      <path d="M70 53l16 6-16 3Z" fill="#e8883a" />
      <path d="M58 70q12 7 24 0" fill="none" stroke="#14233d" strokeWidth="2.5" strokeLinecap="round" strokeDasharray="0.1 7" />
      <g fill="#14233d">
        <circle cx="70" cy="104" r="3" />
        <circle cx="70" cy="119" r="3" />
        <circle cx="70" cy="134" r="3" />
      </g>
      <g fill="none" stroke="#5b3a22" strokeWidth="4" strokeLinecap="round">
        <path d="M33 112Q16 90 44 49" />
        <path d="M107 112Q124 90 96 49" />
        <path d="M24 94l-9-4M22 100l-10 1" strokeWidth="3" />
        <path d="M116 94l9-4M118 100l10 1" strokeWidth="3" />
      </g>
      <circle cx="53" cy="46" r="11" fill="#b3263e" />
      <circle cx="87" cy="46" r="11" fill="#b3263e" />
      <path d="M46 40q7-5 14 0M80 40q7-5 14 0" fill="none" stroke="#fff" strokeOpacity="0.55" strokeWidth="2" strokeLinecap="round" />
    </svg>
  );
}

/** A snow-drifted signpost pointing nowhere. For the 404 screen. */
export function LostInSnow() {
  return (
    <svg viewBox="0 0 220 160" width="220" height="160" role="img" aria-label="A signpost half buried in snow" focusable="false">
      <ellipse cx="110" cy="146" rx="100" ry="12" fill="#cfe3f5" />
      <ellipse cx="110" cy="142" rx="84" ry="9" fill="#fff" />
      <g>
        <use href="#uw-pine" x="16" y="42" width="48" height="96" fill="#1f4d3a" />
        <use href="#uw-pine" x="158" y="66" width="36" height="72" fill="#2a6a50" />
      </g>
      <rect x="104" y="30" width="9" height="110" rx="2" fill="#6b4a2e" />
      <path d="M113 38h50l10 10-10 10h-50Z" fill="#c79b5a" stroke="#8a6a3a" strokeWidth="1.5" />
      <path d="M104 66H62L52 76l10 10h42Z" fill="#d9b374" stroke="#8a6a3a" strokeWidth="1.5" />
      <text x="138" y="53" textAnchor="middle" fontFamily="Fraunces, Georgia, serif" fontWeight="800" fontSize="15" fill="#5b3a22">
        ?
      </text>
      <text x="80" y="81" textAnchor="middle" fontFamily="Fraunces, Georgia, serif" fontWeight="800" fontSize="15" fill="#5b3a22">
        ?
      </text>
      <path d="M96 27Q113 20 126 30Q118 36 110 33Q103 36 96 27Z" fill="#fff" />
      <g fill="#a9c6e3">
        <ellipse cx="130" cy="150" rx="4" ry="2.4" />
        <ellipse cx="146" cy="153" rx="4" ry="2.4" />
        <ellipse cx="162" cy="150" rx="4" ry="2.4" />
      </g>
      <g fill="#fff" opacity="0.95">
        <circle cx="40" cy="30" r="2.5" />
        <circle cx="180" cy="40" r="2" />
        <circle cx="70" cy="12" r="1.8" />
        <circle cx="198" cy="16" r="2.4" />
      </g>
    </svg>
  );
}
