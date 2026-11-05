import { useNow } from "../lib/session";
import { cx } from "./ui";

// Ring + mm:ss for how long the seats are still reserved.
export default function HoldTimer({ until, total, className, size = 64 }) {
  const now = useNow(250);
  const left = Math.max(0, until - now);
  const frac = Math.min(1, left / total);
  const s = Math.ceil(left / 1000);
  const mm = String(Math.floor(s / 60)).padStart(2, "0");
  const ss = String(s % 60).padStart(2, "0");
  const urgent = left < 120000;
  const r = size / 2 - 5;
  const c = 2 * Math.PI * r;
  return (
    <div className={cx("relative grid place-items-center", className)} style={{ width: size, height: size }} role="timer" aria-label={`Seats held for ${mm}:${ss}`}>
      <svg width={size} height={size} className="-rotate-90">
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="rgb(var(--line))" strokeWidth="5" />
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke={urgent ? "rgb(var(--bad))" : "rgb(var(--brand))"} strokeWidth="5" strokeLinecap="round" strokeDasharray={c} strokeDashoffset={c * (1 - frac)} style={{ transition: "stroke-dashoffset .3s linear, stroke .3s" }} />
      </svg>
      <span className={cx("absolute font-mono text-sm font-bold tabular-nums", urgent && "text-bad")}>{mm}:{ss}</span>
    </div>
  );
}

export function useHoldLeft(until) {
  const now = useNow(500);
  return Math.max(0, until - now);
}
