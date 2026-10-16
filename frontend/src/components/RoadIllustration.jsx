// Ilustración original del hero: una ruta en perspectiva hacia el horizonte y una señal preventiva.
const HORIZON = 150;
const BOTTOM = 420;
const CX = 240;

// Tramos de la línea central: más largos y anchos a medida que se acercan.
const DASHES = [
  [398, 420],
  [344, 374],
  [302, 324],
  [270, 286],
  [246, 258],
  [228, 237],
  [214, 220],
  [204, 208],
];

function halfWidth(y, max) {
  const t = (y - HORIZON) / (BOTTOM - HORIZON);
  return 0.6 + t * max;
}

export function RoadIllustration() {
  return (
    <svg className="road-art" viewBox="0 0 480 420" role="presentation" aria-hidden="true" focusable="false">
      <defs>
        <linearGradient id="ra-sky" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#0d1b2a" />
          <stop offset="1" stopColor="#1d3756" />
        </linearGradient>
        <radialGradient id="ra-glow" cx="0.5" cy="0.5" r="0.5">
          <stop offset="0" stopColor="#ffc531" stopOpacity="0.55" />
          <stop offset="1" stopColor="#ffc531" stopOpacity="0" />
        </radialGradient>
        <linearGradient id="ra-road" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#2a4261" />
          <stop offset="1" stopColor="#1a2c43" />
        </linearGradient>
        <linearGradient id="ra-ground" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#13263c" />
          <stop offset="1" stopColor="#0b1724" />
        </linearGradient>
      </defs>

      <rect width="480" height={HORIZON} fill="url(#ra-sky)" />
      <ellipse cx={CX} cy={HORIZON} rx="190" ry="70" fill="url(#ra-glow)" />
      <rect y={HORIZON} width="480" height={BOTTOM - HORIZON} fill="url(#ra-ground)" />
      <path d={`M${CX - 10} ${HORIZON}h20L470 ${BOTTOM}H10z`} fill="url(#ra-road)" />

      {/* Bordes de la calzada */}
      <path d={`M${CX - 10} ${HORIZON} 10 ${BOTTOM}`} stroke="#e8edf2" strokeOpacity="0.85" strokeWidth="3" />
      <path d={`M${CX + 10} ${HORIZON} 470 ${BOTTOM}`} stroke="#e8edf2" strokeOpacity="0.85" strokeWidth="3" />

      {/* Línea central discontinua */}
      <g fill="#ffc531" className="road-art__dashes">
        {DASHES.map(([y1, y2]) => {
          const w1 = halfWidth(y1, 6);
          const w2 = halfWidth(y2, 6);
          return <path key={y1} d={`M${CX - w1} ${y1}H${CX + w1}L${CX + w2} ${y2}H${CX - w2}z`} />;
        })}
      </g>

      {/* Señal preventiva */}
      <g transform="translate(392 196)">
        <rect x="-3" y="20" width="6" height="128" rx="2" fill="#9fb0c3" />
        <rect x="-30" y="-30" width="60" height="60" rx="8" transform="rotate(45)" fill="#ffc531" stroke="#0d1b2a" strokeWidth="5" />
        <rect x="-4" y="-22" width="8" height="26" rx="3" fill="#0d1b2a" />
        <circle cx="0" cy="14" r="5" fill="#0d1b2a" />
      </g>

      {/* Estrellas / luces lejanas */}
      <g fill="#e8edf2" opacity="0.5">
        <circle cx="60" cy="40" r="1.4" />
        <circle cx="132" cy="78" r="1" />
        <circle cx="300" cy="34" r="1.2" />
        <circle cx="420" cy="70" r="1.4" />
        <circle cx="210" cy="60" r="0.9" />
      </g>
    </svg>
  );
}
