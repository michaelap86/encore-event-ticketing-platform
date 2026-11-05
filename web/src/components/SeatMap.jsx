import { memo, useCallback, useMemo, useRef, useState } from "react";
import { Minus, Plus, Maximize2 } from "lucide-react";
import { money } from "../lib/format";
import { cx } from "./ui";

export const PITCH = 17;
const VIEW = { x: 0, y: 0, w: 1000, h: 600 };
export const TIER_COLOR = {
  vip: "rgb(var(--brand))",
  premium: "rgb(var(--brand2))",
  standard: "rgb(var(--accent))",
  economy: "rgb(var(--muted))",
};
export const rowLabel = (n) => {
  let s = "";
  for (let i = n; i > 0; i = Math.floor((i - 1) / 26)) s = String.fromCharCode(65 + ((i - 1) % 26)) + s;
  return s;
};
export const seatText = (sec, row, no) => (sec.kind === "ga" ? (/standing/i.test(sec.name) ? sec.name : `${sec.name} (standing)`) : `${sec.name}, row ${rowLabel(row)}, seat ${no}`);

export function seatXY(sec, row, no) {
  const mid = (sec.cols - 1) / 2;
  const norm = mid > 0 ? (no - 1 - mid) / mid : 0;
  return { x: sec.x + (no - 1) * PITCH + PITCH / 2, y: sec.y + (row - 1) * PITCH + PITCH / 2 - (sec.curve ?? 0) * norm * norm };
}

const SectionSeats = memo(
  function SectionSeats({ sec, sel, onSeat, onHover, mode }) {
    const color = TIER_COLOR[sec.tier] ?? TIER_COLOR.standard;
    return (
      <g>
        {sec.seats.map(([id, row, no, code]) => {
          const { x, y } = seatXY(sec, row, no);
          const selected = sel.has(id);
          const open = code === 0;
          const clickable = mode === "admin" ? code === 0 || code === 3 : open;
          let fill = color;
          let opacity = 1;
          let stroke = "none";
          if (selected) { fill = "rgb(var(--ink))"; stroke = "rgb(var(--brand))"; }
          else if (code === 1) { fill = "rgb(var(--brand2))"; opacity = 0.28; }
          else if (code === 2) { fill = "rgb(var(--line))"; opacity = 1; }
          else if (code === 3) { fill = "none"; stroke = "rgb(var(--muted))"; opacity = 0.6; }
          return (
            <rect
              key={id}
              x={x - 6.2}
              y={y - 6.2}
              width={12.4}
              height={12.4}
              rx={3.4}
              fill={fill}
              fillOpacity={opacity}
              stroke={stroke}
              strokeWidth={selected ? 2 : 1}
              strokeDasharray={code === 3 ? "2 2" : undefined}
              className={clickable ? "cursor-pointer transition-[transform,fill] duration-150 hover:brightness-125" : "cursor-not-allowed"}
              style={{ transformBox: "fill-box", transformOrigin: "center", transform: selected ? "scale(1.18)" : undefined }}
              onClick={clickable ? () => onSeat(id, sec, row, no, code) : undefined}
              onPointerEnter={() => onHover({ x, y: y - 10, sec, row, no, code })}
              onPointerLeave={() => onHover(null)}
            />
          );
        })}
      </g>
    );
  },
  (a, b) => a.sec === b.sec && a.sel === b.sel && a.mode === b.mode,
);

export default function SeatMap({ map, selected, gaSelected = {}, onSeat, onGa, mode = "buy", className }) {
  const [view, setView] = useState(VIEW);
  const [hover, setHover] = useState(null);
  const drag = useRef(null);
  const svg = useRef(null);
  const zoom = VIEW.w / view.w;

  // each section only re-renders when its own selected seats change
  const selBySection = useMemo(() => {
    const out = new Map();
    for (const sec of map.sections) {
      if (sec.kind !== "seated") continue;
      const picked = [];
      for (const s of sec.seats) if (selected.has(s[0])) picked.push(s[0]);
      out.set(sec.id, picked);
    }
    return out;
  }, [map, selected]);
  const setsRef = useRef(new Map());
  const selSet = (secId) => {
    const picked = selBySection.get(secId) ?? [];
    const key = picked.join(",");
    const cached = setsRef.current.get(secId);
    if (cached && cached.key === key) return cached.set;
    const set = new Set(picked);
    setsRef.current.set(secId, { key, set });
    return set;
  };

  const onSeatRef = useRef(onSeat);
  onSeatRef.current = onSeat;
  const stableSeat = useCallback((...a) => onSeatRef.current?.(...a), []);
  const stableHover = useCallback((h) => setHover(h), []);

  const zoomBy = (f) => {
    setView((v) => {
      const w = Math.min(VIEW.w, Math.max(260, v.w / f));
      const h = (w * VIEW.h) / VIEW.w;
      const cx = v.x + v.w / 2;
      const cy = v.y + v.h / 2;
      return clamp({ x: cx - w / 2, y: cy - h / 2, w, h });
    });
  };
  const clamp = (v) => ({ ...v, x: Math.min(Math.max(v.x, 0), VIEW.w - v.w), y: Math.min(Math.max(v.y, 0), VIEW.h - v.h) });
  const down = (e) => {
    if (zoom <= 1.02 || e.target.tagName === "rect" && e.target.classList.contains("cursor-pointer")) return;
    drag.current = { x: e.clientX, y: e.clientY, view };
    e.currentTarget.setPointerCapture?.(e.pointerId);
  };
  const move = (e) => {
    const d = drag.current;
    if (!d || !svg.current) return;
    const r = svg.current.getBoundingClientRect();
    const k = d.view.w / r.width;
    setView(clamp({ ...d.view, x: d.view.x - (e.clientX - d.x) * k, y: d.view.y - (e.clientY - d.y) * k }));
  };
  const up = () => { drag.current = null; };

  const tip = hover && (
    <g pointerEvents="none">
      <rect x={hover.x - 92} y={hover.y - 34} width="184" height="30" rx="8" fill="rgb(var(--ink))" opacity="0.94" />
      <text x={hover.x} y={hover.y - 15} textAnchor="middle" fontSize="11" fontWeight="600" fill="rgb(var(--bg))">
        {hover.sec.name} · Row {rowLabel(hover.row)} · Seat {hover.no}
        {hover.code === 0 ? ` · ${money(hover.sec.priceCents, { round: true })}` : hover.code === 1 ? " · held" : hover.code === 2 ? " · sold" : " · blocked"}
      </text>
    </g>
  );

  return (
    <div className={cx("relative overflow-hidden rounded-2xl border border-line bg-soft/40", className)}>
      <svg
        ref={svg}
        viewBox={`${view.x} ${view.y} ${view.w} ${view.h}`}
        className={cx("block w-full select-none", zoom > 1.02 && "cursor-grab active:cursor-grabbing")}
        style={{ touchAction: zoom > 1.02 ? "none" : "pan-y", aspectRatio: `${VIEW.w} / ${VIEW.h}` }}
        onPointerDown={down}
        onPointerMove={move}
        onPointerUp={up}
        onPointerCancel={up}
        role="group"
        aria-label="Seat map"
      >
        <defs>
          <linearGradient id="stageGlow" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stopColor="rgb(var(--brand))" stopOpacity="0.55" />
            <stop offset="1" stopColor="rgb(var(--brand2))" stopOpacity="0.15" />
          </linearGradient>
        </defs>
        <rect x="350" y="12" width="300" height="36" rx="12" fill="url(#stageGlow)" stroke="rgb(var(--brand))" strokeOpacity="0.5" />
        <text x="500" y="35" textAnchor="middle" fontSize="13" fontWeight="800" letterSpacing="4" fill="rgb(var(--ink))" opacity="0.85">{map.stageLabel}</text>
        {map.sections.map((sec) => {
          const color = TIER_COLOR[sec.tier] ?? TIER_COLOR.standard;
          if (sec.kind === "ga") {
            const picked = gaSelected[sec.id] ?? 0;
            const out = sec.available <= 0;
            return (
              <g key={sec.id} className={out ? "cursor-not-allowed" : "cursor-pointer"} onClick={out ? undefined : () => onGa?.(sec)}>
                <rect x={sec.x} y={sec.y} width={sec.w} height={sec.h} rx="18" fill={color} fillOpacity={picked ? 0.34 : 0.16} stroke={color} strokeWidth={picked ? 2.5 : 1.5} strokeDasharray="7 6" className="transition-all duration-200 hover:fill-opacity-30" />
                <text x={sec.x + sec.w / 2} y={sec.y + sec.h / 2 - 8} textAnchor="middle" fontSize="16" fontWeight="800" fill="rgb(var(--ink))">{sec.name}</text>
                <text x={sec.x + sec.w / 2} y={sec.y + sec.h / 2 + 12} textAnchor="middle" fontSize="12" fill="rgb(var(--muted))">
                  {mode === "preview" ? `Standing · ${sec.total} places` : out ? "Sold out" : `Standing · ${sec.available} left · ${money(sec.priceCents, { round: true })}`}
                </text>
                {picked > 0 && (
                  <g>
                    <rect x={sec.x + sec.w / 2 - 34} y={sec.y + sec.h / 2 + 22} width="68" height="22" rx="11" fill="rgb(var(--ink))" />
                    <text x={sec.x + sec.w / 2} y={sec.y + sec.h / 2 + 37} textAnchor="middle" fontSize="11" fontWeight="700" fill="rgb(var(--bg))">{picked} selected</text>
                  </g>
                )}
              </g>
            );
          }
          return (
            <g key={sec.id}>
              <text x={sec.x + (sec.cols * PITCH) / 2} y={sec.y - 12} textAnchor="middle" fontSize="11" fontWeight="700" fill="rgb(var(--muted))">
                {mode === "preview" ? `${sec.name} · ${sec.rows}×${sec.cols}` : `${sec.name} · ${money(sec.priceCents, { round: true })}`}
              </text>
              <SectionSeats sec={sec} sel={selSet(sec.id)} onSeat={stableSeat} onHover={stableHover} mode={mode} />
              <circle cx={sec.x - 6} cy={sec.y - 15} r="0" fill={color} />
            </g>
          );
        })}
        {tip}
      </svg>
      <div className="absolute bottom-3 right-3 flex flex-col gap-1.5">
        <button className="btn-soft !rounded-lg !p-2 shadow-card" onClick={() => zoomBy(1.4)} aria-label="Zoom in"><Plus className="h-4 w-4" /></button>
        <button className="btn-soft !rounded-lg !p-2 shadow-card" onClick={() => zoomBy(1 / 1.4)} aria-label="Zoom out"><Minus className="h-4 w-4" /></button>
        <button className="btn-soft !rounded-lg !p-2 shadow-card" onClick={() => setView(VIEW)} aria-label="Reset zoom"><Maximize2 className="h-4 w-4" /></button>
      </div>
    </div>
  );
}

export function Legend({ sections }) {
  const tiers = [...new Set(sections.map((s) => s.tier))];
  const names = { vip: "VIP", premium: "Premium", standard: "Standard", economy: "Economy" };
  const fromPrice = (t) => Math.min(...sections.filter((s) => s.tier === t).map((s) => s.priceCents));
  return (
    <div className="flex flex-wrap items-center gap-x-5 gap-y-2 text-xs text-muted">
      {tiers.map((t) => (
        <span key={t} className="flex items-center gap-1.5"><i className="h-3 w-3 rounded" style={{ background: TIER_COLOR[t] }} />{names[t]} <b className="font-semibold text-ink">{money(fromPrice(t), { round: true })}</b></span>
      ))}
      <span className="flex items-center gap-1.5"><i className="h-3 w-3 rounded bg-ink ring-2 ring-brand" />Selected</span>
      <span className="flex items-center gap-1.5"><i className="h-3 w-3 rounded bg-brand2/30" />Held by someone</span>
      <span className="flex items-center gap-1.5"><i className="h-3 w-3 rounded bg-line" />Sold</span>
    </div>
  );
}

// Finds the best run of adjacent free seats: premium tiers first, then rows closest to the stage, near the middle of the row.
export function bestAvailable(map, count) {
  const rank = { vip: 0, premium: 1, standard: 2, economy: 3 };
  const secs = map.sections.filter((s) => s.kind === "seated").sort((a, b) => rank[a.tier] - rank[b.tier] || a.y - b.y);
  for (const sec of secs) {
    const byRow = new Map();
    for (const s of sec.seats) if (s[3] === 0) byRow.set(s[1], [...(byRow.get(s[1]) ?? []), s]);
    for (const row of [...byRow.keys()].sort((a, b) => a - b)) {
      const free = byRow.get(row).sort((a, b) => a[2] - b[2]);
      const mid = (sec.cols + 1) / 2;
      let best = null;
      for (let i = 0; i + count <= free.length; i++) {
        const run = free.slice(i, i + count);
        if (run[run.length - 1][2] - run[0][2] !== count - 1) continue;
        const centre = Math.abs((run[0][2] + run[run.length - 1][2]) / 2 - mid);
        if (!best || centre < best.centre) best = { centre, run };
      }
      if (best) return best.run.map((s) => s[0]);
    }
  }
  return null;
}
