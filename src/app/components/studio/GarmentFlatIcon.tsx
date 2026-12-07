import type { ReactNode } from 'react';

/**
 * Technical flats (front view), drawn the way a tech pack draws them: a white garment with a fine outline,
 * seams, ribs and pockets, and dashed topstitching. Colours follow --flat-ink, --flat-fill and --flat-stitch.
 */
const INK = 'var(--flat-ink, #3a3a37)';
const FILL = 'var(--flat-fill, #fff)';
const STITCH = 'var(--flat-stitch, #a9a8a2)';

function Flat({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <svg viewBox="0 0 120 120" className={className} width="100%" height="100%" aria-hidden="true">
      <g fill={FILL} stroke={INK} strokeWidth="1.15" strokeLinejoin="round" strokeLinecap="round">{children}</g>
    </svg>
  );
}
const Stitch = ({ d }: { d: string }) => <path d={d} fill="none" stroke={STITCH} strokeWidth=".8" strokeDasharray="1.6 1.4" />;
const Line = ({ d }: { d: string }) => <path d={d} fill="none" />;
/** Short vertical ticks for ribbing between x1 and x2 at y1..y2. */
const Rib = ({ x1, x2, y1, y2, step = 2.4 }: { x1: number; x2: number; y1: number; y2: number; step?: number }) => {
  const xs: number[] = [];
  for (let x = x1 + step; x < x2 - step / 2; x += step) xs.push(x);
  return <path d={xs.map((x) => `M${x.toFixed(1)} ${y1}V${y2}`).join('')} fill="none" stroke={STITCH} strokeWidth=".6" />;
};

function Tee({ className }: { className?: string }) {
  return (
    <Flat className={className}>
      <path d="M47 14 Q60 19 73 14 L92 20 L112 42 L101 53 L90 43 L90 104 Q60 107 30 104 L30 43 L19 53 L8 42 L28 20 Z" />
      <path d="M47 14 Q60 31 73 14 Q60 19 47 14 Z" />
      <Line d="M50 15.5 Q60 27 70 15.5" />
      <Line d="M30 43 Q31 32 28 20 M90 43 Q89 32 92 20" />
      <Stitch d="M11 39 L22 50 M109 39 L98 50 M30.5 100.5 Q60 103.5 89.5 100.5" />
    </Flat>
  );
}

function Tank({ className }: { className?: string }) {
  return (
    <Flat className={className}>
      <path d="M45 10 L38 10 C38 28 34 38 28 43 L30 104 Q60 107 90 104 L92 43 C86 38 82 28 82 10 L75 10 C72 30 48 30 45 10 Z" />
      <Stitch d="M41 10.5 C41 29 37 39 31.5 43.5 M79 10.5 C79 29 83 39 88.5 43.5 M47.5 11 C51 26 69 26 72.5 11 M30.5 100.5 Q60 103.5 89.5 100.5" />
    </Flat>
  );
}

/** Shared hood: a deep hood draped onto the shoulders, with the shaded opening and the crossover at the neck. */
function Hood({ toggles }: { toggles?: boolean }) {
  return (
    <>
      <path d="M39 31 C32 17 41 4 60 4 C79 4 88 17 81 31 C74 36 67 38 60 38 C53 38 46 36 39 31 Z" />
      <path d="M46 31 C44 19 50 10.5 60 10.5 C70 10.5 76 19 74 31 C69 34 64 36 60 38 C56 36 51 34 46 31 Z" fill="var(--flat-shade, #ecebe7)" />
      <Line d="M46 31 C52 33.5 57 35.5 63 39.5 M74 31 C68 33.5 63 35.5 57 39.5" />
      <Stitch d="M42.5 30 C37 18 44 7.5 60 7.5 C76 7.5 83 18 77.5 30" />
      {toggles && <><Line d="M47 33 C46 37 47 40 46 43 M73 33 C74 37 73 40 74 43" /><circle cx="46" cy="44.5" r="1.6" fill={INK} /><circle cx="74" cy="44.5" r="1.6" fill={INK} /></>}
    </>
  );
}
/** Dropped shoulders and sleeves that taper to the cuff. */
const TOP = (hem: number) => `M46 24 L24 30 C18 44 12 70 10 92 L21 94 C24 76 28 60 32 50 L32 ${hem} L88 ${hem} L88 50 C92 60 96 76 99 94 L110 92 C108 70 102 44 96 30 L74 24 Z`;
const SHOULDER_SEAMS = 'M28 29 C30 36 31 43 32 50 M92 29 C90 36 89 43 88 50';
const CUFFS = 'M10 92 L9.4 100 L20.4 102 L21 94 Z M110 92 L110.6 100 L99.6 102 L99 94 Z';

function Hoodie({ className }: { className?: string }) {
  return (
    <Flat className={className}>
      <path d={TOP(100)} />
      <path d={CUFFS} />
      <Rib x1={10} x2={20.5} y1={93.5} y2={100} step={2.1} />
      <Rib x1={99.5} x2={110} y1={93.5} y2={100} step={2.1} />
      <path d="M32 100 H88 V108 H32 Z" />
      <Rib x1={32} x2={88} y1={101.5} y2={106.5} />
      <Line d={SHOULDER_SEAMS} />
      {/* Kangaroo pocket with slanted hand openings */}
      <path d="M40 96 L45.5 72 H74.5 L80 96 Z" />
      <Stitch d="M42.6 94 L47.4 74 H72.6 L77.4 94" />
      <Hood />
      {/* Drawcords with metal tips */}
      <Line d="M56.5 37.5 C56 42 57 47 55.5 53 M63.5 37.5 C64 42 63 47 64.5 53" />
      <path d="M54.6 53 h1.9 v3.4 h-1.9 Z M63.5 53 h1.9 v3.4 h-1.9 Z" fill={INK} />
    </Flat>
  );
}

function Crew({ className }: { className?: string }) {
  return (
    <Flat className={className}>
      <path d={TOP(98)} />
      <path d={CUFFS} />
      <Rib x1={10} x2={20.5} y1={93.5} y2={100} step={2.1} />
      <Rib x1={99.5} x2={110} y1={93.5} y2={100} step={2.1} />
      <path d="M32 98 H88 V106 H32 Z" />
      <Rib x1={32} x2={88} y1={99.5} y2={104.5} />
      <Line d={SHOULDER_SEAMS} />
      <path d="M46 24 Q60 40 74 24 Q60 30 46 24 Z" />
      <Line d="M49 25.5 Q60 36 71 25.5" />
    </Flat>
  );
}

function Jacket({ className, half }: { className?: string; half?: boolean }) {
  return (
    <Flat className={className}>
      <path d={`M46 24 L24 30 C18 44 12 70 10 94 L21 96 C24 78 28 62 32 52 L32 106 Q60 108.5 88 106 L88 52 C92 62 96 78 99 96 L110 94 C108 70 102 44 96 30 L74 24 Z`} />
      {/* Elastic cuffs */}
      <path d="M10 94 L9.5 100.5 L20.5 102.5 L21 96 Z M110 94 L110.5 100.5 L99.5 102.5 L99 96 Z" />
      <Line d="M9.8 97.2 L20.8 99.2 M110.2 97.2 L99.2 99.2" />
      <Line d={SHOULDER_SEAMS.replace('32 50', '32 52').replace('88 50', '88 52')} />
      {half ? (
        <>
          {/* Half zip, then a chest pocket with a flap */}
          <path d="M40 60 H80 V88 H40 Z" />
          <path d="M40 60 H80 V68 Q60 70 40 68 Z" />
          <circle cx="60" cy="66" r="1.1" fill={INK} />
          <Stitch d="M42 70.5 V86 H78 V70.5" />
          <Line d="M60 38 V58" />
          <Stitch d="M58.4 39 V57 M61.6 39 V57" />
        </>
      ) : (
        <>
          {/* Full zip and two welt pockets */}
          <Line d="M60 38 V107.5" />
          <Stitch d="M58.4 39 V106 M61.6 39 V106" />
          <path d="M37 76 L41 74.5 L49.5 89 L45.5 90.5 Z M83 76 L79 74.5 L70.5 89 L74.5 90.5 Z" />
        </>
      )}
      <path d="M58.7 39 h2.6 v5 h-2.6 Z" fill={INK} />
      {/* Hem drawcord channel with toggles */}
      <Stitch d="M32.5 101.5 Q60 104 87.5 101.5" />
      <Line d="M36 105.5 C35 109 37 111 35.5 114 M84 105.5 C85 109 83 111 84.5 114" />
      <circle cx="35.5" cy="115.3" r="1.4" fill={INK} /><circle cx="84.5" cy="115.3" r="1.4" fill={INK} />
      <Hood toggles />
    </Flat>
  );
}

function Trousers({ className, short }: { className?: string; short?: boolean }) {
  const hem = short ? 66 : 108;
  const inner = short ? 62 : 104;
  return (
    <Flat className={className}>
      <path d={`M34 18 H86 C88 ${short ? 40 : 52} 88 ${short ? 54 : 80} 85 ${hem} H63 L60 ${short ? 46 : 50} L57 ${hem} H35 C32 ${short ? 54 : 80} 32 ${short ? 40 : 52} 34 18 Z`} />
      <path d="M34 9 H86 V18 H34 Z" />
      <Rib x1={34} x2={86} y1={10.5} y2={16.5} />
      {/* Drawcord */}
      <Line d="M58 14 C56 20 53 24 52 30 M62 14 C64 20 67 24 68 30" />
      {/* Fly and pockets */}
      <Stitch d="M60 18 V40 M36 22 L43 36 M84 22 L77 36" />
      {!short && <path d={`M35 ${inner} H57 V${hem + 5} H35 Z M63 ${inner} H85 V${hem + 5} H63 Z`} />}
      {!short && <Rib x1={35} x2={57} y1={inner + 1.5} y2={hem + 3.5} step={2.2} />}
      {!short && <Rib x1={63} x2={85} y1={inner + 1.5} y2={hem + 3.5} step={2.2} />}
      {short && <Stitch d="M35.5 62.5 H56.5 M63.5 62.5 H84.5" />}
    </Flat>
  );
}

/** Pick the flat for a garment type name, as stored on projects and orders. */
export function GarmentFlatIcon({ type, className }: { type: string; className?: string }) {
  const key = type.toLowerCase();
  if (/hood/.test(key)) return <Hoodie className={className} />;
  if (/anorak|smock|half.?zip|pullover jacket/.test(key)) return <Jacket half className={className} />;
  if (/jacket|coat|shell|windbreaker|track top|zip/.test(key)) return <Jacket className={className} />;
  if (/short/.test(key)) return <Trousers short className={className} />;
  if (/trouser|pant|jogger|legging|bottom/.test(key)) return <Trousers className={className} />;
  if (/sweat|crew|jumper|long ?sleeve|fleece|pullover/.test(key)) return <Crew className={className} />;
  if (/tank|vest|singlet/.test(key)) return <Tank className={className} />;
  return <Tee className={className} />;
}
