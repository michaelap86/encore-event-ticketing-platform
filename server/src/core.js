// Shared helpers: clock, errors, settings, activity log, e-mail outbox and live events.
import { one, all, run } from "./db.js";

export const DAY = 86_400_000;
export const HOUR = 3_600_000;
export const MIN = 60_000;
let clock = null; // the seed script travels back in time through this
export const now = () => clock ?? Date.now();
export const setClock = (t) => { clock = t; };

export class HttpError extends Error {
  constructor(status, message, extra = {}) {
    super(message);
    this.status = status;
    Object.assign(this, extra);
  }
}
export const bad = (msg, extra) => new HttpError(400, msg, extra);
export const forbidden = (msg = "You do not have access to this.") => new HttpError(403, msg);
export const notFound = (msg = "Not found.") => new HttpError(404, msg);
export const conflict = (msg, extra) => new HttpError(409, msg, extra);

// ---------------------------------------------------------------- settings
export const DEFAULTS = {
  site_name: "Encore",
  currency: "USD",
  hold_minutes: 10,
  fee_pct: 8,
  fee_fixed_cents: 150,
  max_per_order: 8,
  refund_window_hours: 48,
  support_email: "help@encore.demo",
  gates: ["Gate A", "Gate B", "VIP entrance"],
};
let cache = null;
export function settings() {
  if (!cache) {
    cache = { ...DEFAULTS };
    for (const r of all("SELECT key, value FROM settings")) {
      try {
        cache[r.key] = JSON.parse(r.value);
      } catch {
        cache[r.key] = r.value;
      }
    }
  }
  return cache;
}
export function setSetting(key, value) {
  if (!(key in DEFAULTS)) throw bad(`Unknown setting: ${key}`);
  run("INSERT INTO settings(key,value) VALUES(?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value", key, JSON.stringify(value));
  cache = null;
}
export const resetSettingsCache = () => (cache = null);

// ---------------------------------------------------------------- live events (Socket.IO is attached at start)
export const hub = { io: null };
export function emit(room, event, payload) {
  hub.io?.to(room).emit(event, payload);
}

// ---------------------------------------------------------------- activity log
export function logActivity(actor, action, entity, entityId, meta, ip) {
  run(
    "INSERT INTO activity_logs(actor_id, actor_name, action, entity, entity_id, meta, ip, created_at) VALUES(?,?,?,?,?,?,?,?)",
    actor?.id ?? null,
    actor?.name ?? "System",
    action,
    entity ?? null,
    entityId ?? null,
    meta ? JSON.stringify(meta) : null,
    ip ?? null,
    now(),
  );
}

export const money = (cents) => `$${(cents / 100).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

// ---------------------------------------------------------------- e-mail outbox (shown in the admin panel; nothing leaves the server)
export function sendEmail(userId, template, subject, body) {
  const user = one("SELECT email FROM users WHERE id = ?", userId);
  if (!user) return;
  run("INSERT INTO emails(to_email,subject,body,template,created_at) VALUES(?,?,?,?,?)", user.email, subject, body, template, now());
}

export const slugify = (s) =>
  String(s).toLowerCase().normalize("NFKD").replace(/[^\w\s-]/g, "").trim().replace(/[\s_]+/g, "-").replace(/-+/g, "-").slice(0, 60) || "event";
