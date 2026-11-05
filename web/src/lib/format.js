export const money = (cents, opts = {}) => {
  const v = (cents ?? 0) / 100;
  const whole = opts.compact && Math.abs(v) >= 10000;
  return v.toLocaleString("en-US", { style: "currency", currency: "USD", minimumFractionDigits: whole || (opts.round && Number.isInteger(v)) ? 0 : 2, maximumFractionDigits: whole ? 1 : 2, notation: whole ? "compact" : "standard" });
};
export const num = (n) => (n ?? 0).toLocaleString("en-US");
export const pct = (n) => `${n > 0 ? "+" : ""}${n}%`;

export function remaining(ms) {
  const s = Math.max(0, Math.floor(ms / 1000));
  return { d: Math.floor(s / 86400), h: Math.floor((s % 86400) / 3600), m: Math.floor((s % 3600) / 60), s: s % 60, total: s };
}
export function shortLeft(ms) {
  const r = remaining(ms);
  if (r.total <= 0) return "Ended";
  if (r.d > 0) return `${r.d}d ${r.h}h`;
  if (r.h > 0) return `${r.h}h ${r.m}m`;
  if (r.m > 0) return `${r.m}m ${String(r.s).padStart(2, "0")}s`;
  return `${r.s}s`;
}
export function ago(ts, now = Date.now()) {
  const s = Math.max(0, Math.floor((now - ts) / 1000));
  if (s < 10) return "just now";
  if (s < 60) return `${s}s ago`;
  if (s < 3600) return `${Math.floor(s / 60)}m ago`;
  if (s < 86400) return `${Math.floor(s / 3600)}h ago`;
  if (s < 86400 * 30) return `${Math.floor(s / 86400)}d ago`;
  return new Date(ts).toLocaleDateString("en-US", { month: "short", day: "numeric" });
}
export const dateTime = (ts) => (ts ? new Date(ts).toLocaleString("en-US", { month: "short", day: "numeric", hour: "2-digit", minute: "2-digit" }) : "–");
export const dateOnly = (ts) => (ts ? new Date(ts).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" }) : "–");
export const shortDay = (iso) => new Date(iso + "T00:00:00Z").toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: "UTC" });

export const STATUS_STYLE = {
  published: "bg-ok/12 text-ok", draft: "bg-soft text-muted", cancelled: "bg-bad/12 text-bad",
  paid: "bg-ok/12 text-ok", pending: "bg-accent/15 text-accent", expired: "bg-soft text-muted", refunded: "bg-bad/12 text-bad",
  valid: "bg-ok/12 text-ok", used: "bg-brand/12 text-brand", void: "bg-bad/12 text-bad",
  already_used: "bg-accent/15 text-accent", invalid: "bg-bad/12 text-bad", wrong_event: "bg-accent/15 text-accent",
  active: "bg-ok/12 text-ok", suspended: "bg-bad/12 text-bad", succeeded: "bg-ok/12 text-ok",
  admin: "bg-brand/12 text-brand", staff: "bg-accent/15 text-accent", customer: "bg-soft text-muted",
  vip: "bg-brand/12 text-brand", premium: "bg-accent/15 text-accent", standard: "bg-soft text-muted", economy: "bg-soft text-muted",
};
export const LABELS = { already_used: "Already used", wrong_event: "Wrong event" };
export const label = (s) => LABELS[s] ?? (s ? s[0].toUpperCase() + s.slice(1).replaceAll("_", " ") : "");

export const eventDay = (ts) => new Date(ts).toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric" });
export const eventTime = (ts) => new Date(ts).toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" });
export const eventLong = (ts) => new Date(ts).toLocaleDateString("en-US", { weekday: "long", month: "long", day: "numeric", year: "numeric" });
export const monthShort = (ts) => new Date(ts).toLocaleDateString("en-US", { month: "short" }).toUpperCase();
export const dayNum = (ts) => new Date(ts).getDate();
export function until(ts, now = Date.now()) {
  const d = ts - now;
  if (d <= 0) return "Started";
  const days = Math.floor(d / 86400000);
  if (days >= 2) return `In ${days} days`;
  if (days === 1) return "Tomorrow";
  const h = Math.floor(d / 3600000);
  if (h >= 1) return `In ${h}h`;
  return `In ${Math.max(1, Math.floor(d / 60000))} min`;
}
