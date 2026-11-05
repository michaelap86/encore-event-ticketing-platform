import { Router } from "express";
import { z } from "zod";
import { one, all, run } from "../db.js";
import { settings, bad, notFound, now, logActivity, sendEmail, HttpError } from "../core.js";
import { hashPassword, checkPassword, setSession, clearSession, publicUser, touchLogin, requireAuth } from "../auth.js";
import { CATEGORIES, listEvents, eventDetail, seatMap, viewEvent, venueDto } from "../events.js";
import { qrSvg } from "../booking.js";
import { wrap, parse } from "./common.js";

export const router = Router();

const cfg = () => {
  const s = settings();
  return { serverNow: now(), siteName: s.site_name, currency: s.currency, holdMinutes: s.hold_minutes, feePct: s.fee_pct, feeFixedCents: s.fee_fixed_cents, maxPerOrder: s.max_per_order, refundWindowHours: s.refund_window_hours, categories: CATEGORIES, gates: s.gates, supportEmail: s.support_email };
};
router.get("/config", (_req, res) => res.json(cfg()));

// ------------------------------------------------------------ auth
const registerSchema = z.object({
  name: z.string().trim().min(2, "Enter your name").max(80),
  email: z.string().trim().toLowerCase().email("Enter a valid e-mail address"),
  password: z.string().min(8, "Use at least 8 characters").max(100),
});
router.post("/auth/register", wrap((req, res) => {
  const d = parse(registerSchema, req.body);
  if (one("SELECT 1 x FROM users WHERE email = ?", d.email)) throw bad("An account with this e-mail already exists.");
  const id = Number(run("INSERT INTO users(email, name, password_hash, role, created_at) VALUES(?,?,?, 'customer', ?)", d.email, d.name, hashPassword(d.password), now()).lastInsertRowid);
  const user = one("SELECT * FROM users WHERE id = ?", id);
  sendEmail(id, "welcome", `Welcome to ${settings().site_name}`, `Hi ${d.name}, your account is ready. Pick an event and grab your seats.`);
  logActivity(user, "user.register", "user", id);
  setSession(res, user);
  res.status(201).json({ user: publicUser(user) });
}));
router.post("/auth/login", wrap((req, res) => {
  const { email, password } = parse(z.object({ email: z.string().trim().toLowerCase(), password: z.string() }), req.body);
  const user = one("SELECT * FROM users WHERE email = ?", email);
  if (!user || !checkPassword(password, user.password_hash)) throw new HttpError(401, "Wrong e-mail or password.");
  if (user.status !== "active") throw new HttpError(403, "This account is suspended.");
  touchLogin(user.id);
  setSession(res, user);
  res.json({ user: publicUser(user) });
}));
router.post("/auth/logout", (_req, res) => { clearSession(res); res.json({ ok: true }); });
router.get("/auth/me", (req, res) => res.json({ user: publicUser(req.user) ?? null }));
router.patch("/auth/me", requireAuth, wrap((req, res) => {
  const d = parse(z.object({ name: z.string().trim().min(2).max(80), phone: z.string().trim().max(30).optional(), city: z.string().trim().max(60).optional() }), req.body);
  run("UPDATE users SET name=?, phone=?, city=? WHERE id=?", d.name, d.phone ?? null, d.city ?? null, req.user.id);
  res.json({ user: publicUser(one("SELECT * FROM users WHERE id = ?", req.user.id)) });
}));

// ------------------------------------------------------------ browsing
router.get("/events", wrap((req, res) => {
  const q = req.query;
  const num = (v) => (v ? Number(v) : undefined);
  res.json(listEvents({
    q: q.q ? String(q.q).slice(0, 60) : undefined,
    category: q.category ? String(q.category) : undefined,
    venueId: num(q.venue),
    from: num(q.from),
    to: num(q.to),
    sort: ["date", "popular", "new"].includes(q.sort) ? q.sort : "date",
    limit: Math.min(Number(q.limit) || 24, 60),
    offset: Number(q.offset) || 0,
  }));
}));
router.get("/home", wrap((_req, res) => {
  const featured = listEvents({ limit: 6, sort: "popular" }).items;
  const hero = listEvents({ limit: 50 }).items.filter((e) => e.featured && !e.soldOut);
  const soon = listEvents({ limit: 8 }).items;
  const venues = all("SELECT * FROM venues ORDER BY id").map((v) => ({ id: v.id, name: v.name, slug: v.slug, city: v.city, hue: v.hue, events: one("SELECT COUNT(*) n FROM events WHERE venue_id = ? AND status='published' AND start_at > ?", v.id, now()).n }));
  const counts = Object.fromEntries(all("SELECT category, COUNT(*) n FROM events WHERE status='published' AND start_at > ? GROUP BY category", now()).map((r) => [r.category, r.n]));
  res.json({ hero: hero.slice(0, 4), popular: featured, soon, venues, counts });
}));
router.get("/events/:id", wrap((req, res) => {
  const e = eventDetail(req.params.id);
  viewEvent(e.id);
  res.json({ event: e });
}));
router.get("/events/:id/seats", wrap((req, res) => {
  const e = eventDetail(req.params.id);
  res.json(seatMap(e.id, req.user?.id));
}));
router.get("/venues", wrap((_req, res) => res.json({ items: all("SELECT * FROM venues ORDER BY id").map(venueDto) })));
router.get("/venues/:id", wrap((req, res) => {
  const v = one("SELECT * FROM venues WHERE id = ? OR slug = ?", Number(req.params.id) || 0, req.params.id);
  if (!v) throw notFound("Venue not found.");
  const events = listEvents({ venueId: v.id, limit: 30 }).items;
  res.json({ venue: venueDto(v), events });
}));

// QR image of one ticket (only its owner or staff can load it)
router.get("/tickets/:code/qr.svg", requireAuth, wrap(async (req, res) => {
  const t = one("SELECT t.code, o.user_id FROM tickets t JOIN orders o ON o.id = t.order_id WHERE t.code = ?", String(req.params.code).toUpperCase());
  if (!t || (t.user_id !== req.user.id && req.user.role === "customer")) throw notFound("Ticket not found.");
  res.type("image/svg+xml").set("Cache-Control", "private, max-age=3600").send(await qrSvg(t.code));
}));
