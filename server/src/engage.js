// Saved events and the waiting list for sold-out shows.
import { one, all, run } from "./db.js";
import { now, bad, notFound, sendEmail } from "./core.js";

export function toggleFavorite(userId, eventId, on) {
  if (!one("SELECT 1 x FROM events WHERE id = ? AND status != 'draft'", eventId)) throw notFound("Event not found.");
  if (on) run("INSERT OR IGNORE INTO favorites(user_id, event_id, created_at) VALUES(?,?,?)", userId, eventId, now());
  else run("DELETE FROM favorites WHERE user_id = ? AND event_id = ?", userId, eventId);
}
export const favoriteIds = (userId) => all("SELECT event_id FROM favorites WHERE user_id = ?", userId).map((r) => r.event_id);

export function joinWaitlist(userId, eventId) {
  const e = one("SELECT * FROM events WHERE id = ?", eventId);
  if (!e || e.status !== "published") throw notFound("Event not found.");
  if (e.start_at <= now()) throw bad("This event has already started.");
  run("INSERT INTO waitlist(user_id, event_id, notified, created_at) VALUES(?,?,0,?) ON CONFLICT(user_id, event_id) DO UPDATE SET notified = 0", userId, eventId, now());
}
export const leaveWaitlist = (userId, eventId) => run("DELETE FROM waitlist WHERE user_id = ? AND event_id = ?", userId, eventId);
export const waitlistIds = (userId) => all("SELECT event_id FROM waitlist WHERE user_id = ?", userId).map((r) => r.event_id);

// When seats return to sale, tell the people who were waiting (once each).
export function notifyWaitlist(eventId) {
  const waiting = all("SELECT user_id FROM waitlist WHERE event_id = ? AND notified = 0", eventId);
  if (!waiting.length) return;
  const e = one("SELECT title, slug, status, start_at FROM events WHERE id = ?", eventId);
  if (!e || e.status !== "published" || e.start_at <= now()) return;
  if (one("SELECT COUNT(*) n FROM seats WHERE event_id = ? AND status = 'available'", eventId).n <= 0) return;
  for (const w of waiting) {
    sendEmail(w.user_id, "waitlist", `Tickets are back for ${e.title}`, `Good news: seats for ${e.title} are available again. They can go fast, so open /events/${e.slug} to pick yours.`);
    run("UPDATE waitlist SET notified = 1 WHERE user_id = ? AND event_id = ?", w.user_id, eventId);
  }
}
