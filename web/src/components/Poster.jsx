import { useId } from "react";

// Event artwork generated from two hues and a motif, so every event has its own poster without stock photos.
export default function Poster({ art, className = "", children, intensity = 1 }) {
  const uid = useId().replace(/:/g, "");
  const { hue = 260, hue2 = 320, motif = "rings" } = art ?? {};
  const a = `hsl(${hue} 85% 52%)`;
  const b = `hsl(${hue2} 90% 40%)`;
  const c = `hsl(${hue2} 95% 70%)`;
  const o = (v) => v * intensity;
  return (
    <div className={`relative overflow-hidden ${className}`} style={{ background: `linear-gradient(140deg, ${a}, ${b})` }}>
      <svg className="absolute inset-0 h-full w-full" viewBox="0 0 400 300" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
        <defs>
          <radialGradient id={`${uid}g`} cx="72%" cy="30%" r="70%">
            <stop offset="0" stopColor={c} stopOpacity={o(0.55)} />
            <stop offset="1" stopColor={c} stopOpacity="0" />
          </radialGradient>
          <linearGradient id={`${uid}f`} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stopColor="#000" stopOpacity="0" />
            <stop offset="1" stopColor="#000" stopOpacity="0.5" />
          </linearGradient>
        </defs>
        <rect width="400" height="300" fill={`url(#${uid}g)`} />
        {motif === "rings" && [20, 52, 88, 128, 172, 220].map((r, i) => <circle key={r} cx="290" cy="110" r={r} fill="none" stroke="#fff" strokeOpacity={o(0.28 - i * 0.035)} strokeWidth={i % 2 ? 1.5 : 3} />)}
        {motif === "waves" && Array.from({ length: 9 }, (_, i) => <path key={i} d={`M-10 ${70 + i * 24} Q 60 ${40 + i * 24} 130 ${70 + i * 24} T 270 ${70 + i * 24} T 410 ${70 + i * 24}`} fill="none" stroke="#fff" strokeOpacity={o(0.34 - i * 0.025)} strokeWidth={2.5} />)}
        {motif === "grid" && (
          <g stroke="#fff" strokeOpacity={o(0.22)} strokeWidth="1">
            {Array.from({ length: 11 }, (_, i) => <line key={`v${i}`} x1={i * 40} y1="0" x2={200 + (i - 5) * 80} y2="300" />)}
            {Array.from({ length: 8 }, (_, i) => <line key={`h${i}`} x1="0" y1={90 + i * i * 4.6 + i * 12} x2="400" y2={90 + i * i * 4.6 + i * 12} />)}
          </g>
        )}
        {motif === "burst" && Array.from({ length: 28 }, (_, i) => {
          const ang = (i / 28) * Math.PI * 2;
          return <line key={i} x1={280 + Math.cos(ang) * 30} y1={120 + Math.sin(ang) * 30} x2={280 + Math.cos(ang) * (i % 2 ? 150 : 210)} y2={120 + Math.sin(ang) * (i % 2 ? 150 : 210)} stroke="#fff" strokeOpacity={o(i % 2 ? 0.2 : 0.34)} strokeWidth={i % 2 ? 1.5 : 3} strokeLinecap="round" />;
        })}
        {motif === "dunes" && [0, 1, 2, 3, 4].map((i) => <path key={i} d={`M0 ${170 + i * 26} C 90 ${120 + i * 22} 170 ${230 + i * 14} 260 ${160 + i * 26} S 360 ${130 + i * 24} 400 ${150 + i * 28} V300 H0Z`} fill="#fff" fillOpacity={o(0.08 + i * 0.03)} />)}
        {motif === "dots" && Array.from({ length: 14 }, (_, r) => Array.from({ length: 20 }, (_, k) => <circle key={`${r}-${k}`} cx={k * 21 + (r % 2) * 10} cy={r * 21 + 6} r={1.3 + (Math.sin(r * 0.7 + k * 0.5) + 1) * 2.1} fill="#fff" fillOpacity={o(0.22)} />))}
        <rect width="400" height="300" fill={`url(#${uid}f)`} />
      </svg>
      {children}
    </div>
  );
}
