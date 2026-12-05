import { useId } from 'react';

/** A smooth line through the values, ending in a ringed dot, with a faint fill under it. */
export function Sparkline({ values, color = '#1f1f1d', label }: { values: number[]; color?: string; label: string }) {
  const id = useId().replace(/:/g, '');
  const w = 300, h = 64, pad = 5;
  const data = values.length > 1 ? values : [0, ...(values.length ? values : [0])];
  const max = Math.max(...data), min = Math.min(...data);
  const span = max - min || 1;
  const pts = data.map((v, i) => [pad + (i / (data.length - 1)) * (w - pad * 2), max === min ? h - pad - 2 : pad + (1 - (v - min) / span) * (h - pad * 2 - 2)] as const);
  // Catmull-Rom to cubic Bézier, so the line bends instead of zigzagging.
  let d = `M${pts[0][0]},${pts[0][1]}`;
  for (let i = 0; i < pts.length - 1; i++) {
    const p0 = pts[i - 1] ?? pts[i], p1 = pts[i], p2 = pts[i + 1], p3 = pts[i + 2] ?? p2;
    const c1 = [p1[0] + (p2[0] - p0[0]) / 6, p1[1] + (p2[1] - p0[1]) / 6];
    const c2 = [p2[0] - (p3[0] - p1[0]) / 6, p2[1] - (p3[1] - p1[1]) / 6];
    d += ` C${c1[0].toFixed(1)},${c1[1].toFixed(1)} ${c2[0].toFixed(1)},${c2[1].toFixed(1)} ${p2[0].toFixed(1)},${p2[1].toFixed(1)}`;
  }
  const last = pts[pts.length - 1];
  return (
    <span style={{ position: 'relative', display: 'block', width: '100%', height: '100%' }}>
    <svg className="cx-spark" viewBox={`0 0 ${w} ${h}`} preserveAspectRatio="none" role="img" aria-label={label}>
      <defs>
        <linearGradient id={`g${id}`} x1="0" x2="0" y1="0" y2="1">
          <stop offset="0" stopColor={color} stopOpacity="0.1" />
          <stop offset="1" stopColor={color} stopOpacity="0" />
        </linearGradient>
      </defs>
      <path d={`${d} L${last[0]},${h} L${pts[0][0]},${h} Z`} fill={`url(#g${id})`} />
      <path d={d} fill="none" stroke={color} strokeWidth="1.8" strokeLinecap="round" vectorEffect="non-scaling-stroke" />
    </svg>
    <span aria-hidden="true" style={{ position: 'absolute', left: `${(last[0] / w) * 100}%`, top: `${(last[1] / h) * 100}%`, width: 9, height: 9, margin: '-4.5px 0 0 -4.5px', borderRadius: '50%', background: '#fff', boxShadow: `inset 0 0 0 1.8px ${color}` }} />
    </span>
  );
}
