import { Router } from "express";
import { z } from "zod";
import { one, all, run } from "../db.js";
import { settings, setSetting, DEFAULTS, bad, notFound, forbidden, now, DAY, HOUR, logActivity } from "../core.js";
import { CATEGORIES, MOTIFS, listEvents, eventDetail, getEvent, eventStats, eventDto, getVenue, venueDto, createVenue, saveSection, deleteSection, saveEvent, setEventStatus, blockSeats, seatMap } from "../events.js";
import { orderDto, refundOrder, cancelEvent, checkinStats, ticketDto } from "../booking.js";
import { wrap, parse, id, page } from "./common.js";
import { hashPassword } from "../auth.js";
import { sendEmail } from "../core.js";

export const router = Router();
const catKeys = CATEGORIES.map((c) => c.key);
const dayStart = (t) => Math.floor(t / DAY) * DAY;
// one point per day between the first and last sale, so charts show quiet days as zero
function fillDays(rows) {
  if (!rows.length) return [];
  const by = new Map(rows.map((r) => [r.d, r]));
  const out = [];
  for (let d = rows[0].d; d <= rows[rows.length - 1].d && out.length < 240; d++) out.push({ day: d * DAY, orders: by.get(d)?.orders ?? 0, revenue: by.get(d)?.revenue ?? 0 });
  return out;
}

// ---------------------------------------------------------------- overview
router.get("/overview", wrap((_req, res) => {
  const t = now();
  const d30 = t - 30 * DAY;
  const paid = "o.status = 'paid'";
  const k = one(`SELECT COALESCE(SUM(total_cents),0) rev, COUNT(*) orders FROM orders o WHERE ${paid} AND paid_at >= ?`, d30);
  const prev = one(`SELECT COALESCE(SUM(total_cents),0) rev, COUNT(*) orders FROM orders o WHERE ${paid} AND paid_at >= ? AND paid_at < ?`, d30 - 30 * DAY, d30);
  const today = one(`SELECT COALESCE(SUM(total_cents),0) rev, COUNT(*) orders FROM orders o WHERE ${paid} AND paid_at >= ?`, dayStart(t));
  const tickets30 = one("SELECT COUNT(*) n FROM tickets tk JOIN orders o ON o.id = tk.order_id WHERE o.status='paid' AND o.paid_at >= ?", d30).n;
  const ticketsPrev = one("SELECT COUNT(*) n FROM tickets tk JOIN orders o ON o.id = tk.order_id WHERE o.status='paid' AND o.paid_at >= ? AND o.paid_at < ?", d30 - 30 * DAY, d30).n;
  const refunds = one("SELECT COALESCE(SUM(amount_cents),0) amt, COUNT(*) n FROM payments WHERE kind='refund' AND created_at >= ?", d30);
  const upcoming = one("SELECT COUNT(*) n FROM events WHERE status='published' AND start_at > ?", t).n;
  const holds = one("SELECT COUNT(*) orders, COALESCE(SUM((SELECT COUNT(*) FROM seats s WHERE s.order_id = o.id)),0) seats FROM orders o WHERE status='pending' AND hold_until > ?", t);
  const checkinsToday = one("SELECT COUNT(*) n FROM scans WHERE result='valid' AND created_at >= ?", dayStart(t)).n;
  const customers = one("SELECT COUNT(*) n FROM users WHERE role='customer'").n;
  const newCustomers = one("SELECT COUNT(*) n FROM users WHERE role='customer' AND created_at >= ?", d30).n;
  const sales = all(
    `SELECT CAST((paid_at / ?) AS INTEGER) d, SUM(total_cents) revenue, COUNT(*) orders FROM orders o WHERE status='paid' AND paid_at >= ? GROUP BY d ORDER BY d`,
    DAY, d30,
  );
  const byDay = new Map(sales.map((r) => [r.d, r]));
  const series = [];
  for (let i = 29; i >= 0; i--) {
    const d = Math.floor((t - i * DAY) / DAY);
    const r = byDay.get(d);
    series.push({ day: d * DAY, revenue: r?.revenue ?? 0, orders: r?.orders ?? 0 });
  }
  const byCategory = all(
    `SELECT e.category, SUM(o.total_cents) revenue, COUNT(DISTINCT o.id) orders FROM orders o JOIN events e ON e.id = o.event_id WHERE o.status='paid' AND o.paid_at >= ? GROUP BY e.category ORDER BY revenue DESC`,
    d30,
  );
  const top = all(
    `SELECT e.id, e.title, e.start_at, SUM(o.total_cents) revenue, COUNT(*) orders FROM orders o JOIN events e ON e.id = o.event_id WHERE o.status='paid' GROUP BY e.id ORDER BY revenue DESC LIMIT 6`,
  );
  const topStats = eventStats(top.map((r) => r.id));
  const next = listEvents({ limit: 6 }).items;
  const recent = all("SELECT * FROM orders WHERE status IN ('paid','refunded') ORDER BY COALESCE(paid_at, created_at) DESC LIMIT 8").map((o) => {
    const u = one("SELECT name, email FROM users WHERE id = ?", o.user_id);
    const e = one("SELECT title FROM events WHERE id = ?", o.event_id);
    return { id: o.id, code: o.code, status: o.status, totalCents: o.total_cents, customer: u.name, event: e.title, at: o.paid_at ?? o.created_at, tickets: one("SELECT COUNT(*) n FROM tickets WHERE order_id = ?", o.id).n };
  });
  const pct = (a, b) => (b ? Math.round(((a - b) / b) * 100) : null);
  res.json({
    kpis: {
      revenue30: k.rev, revenueChange: pct(k.rev, prev.rev), revenueToday: today.rev, ordersToday: today.orders,
      tickets30, ticketsChange: pct(tickets30, ticketsPrev), orders30: k.orders, avgOrder: k.orders ? Math.round(k.rev / k.orders) : 0,
      refunds30: refunds.amt, refundCount: refunds.n, upcoming, liveHolds: holds.orders, heldSeats: holds.seats, checkinsToday,
      customers, newCustomers,
    },
    series,
    byCategory: byCategory.map((r) => ({ category: r.category, revenue: r.revenue, orders: r.orders })),
    top: top.map((r) => ({ id: r.id, title: r.title, startAt: r.start_at, revenue: r.revenue, orders: r.orders, soldPct: topStats.get(r.id) ? Math.round((topStats.get(r.id).sold / Math.max(topStats.get(r.id).sellable, 1)) * 100) : 0 })),
    next,
    recent,
  });
}));

// ---------------------------------------------------------------- events
router.get("/events", wrap((req, res) => {
  const q = req.query;
  const r = listEvents({ q: q.q ? String(q.q) : undefined, category: q.category ? String(q.category) : undefined, status: q.status ? String(q.status) : null, upcomingOnly: q.when === "upcoming", sort: "date", limit: 200 });
  const t = now();
  const rows = q.when === "past" ? r.items.filter((e) => e.startAt <= t) : r.items;
  const rev = new Map(all("SELECT event_id, SUM(total_cents) revenue FROM orders WHERE status='paid' GROUP BY event_id").map((x) => [x.event_id, x.revenue]));
  res.json({ total: rows.length, items: rows.map((e) => ({ ...e, revenue: rev.get(e.id) ?? 0 })) });
}));
router.get("/events/:id", wrap((req, res) => {
  const e = eventDetail(req.params.id, { includeDraft: true });
  const bySection = all(
    `SELECT sec.id, sec.name, sec.kind, COUNT(*) total,
            SUM(CASE WHEN s.status='sold' THEN 1 ELSE 0 END) sold,
            SUM(CASE WHEN s.status='held' AND s.hold_until > ? THEN 1 ELSE 0 END) held,
            SUM(CASE WHEN s.status='blocked' THEN 1 ELSE 0 END) blocked,
            p.price_cents price
     FROM seats s JOIN sections sec ON sec.id = s.section_id JOIN event_prices p ON p.event_id = s.event_id AND p.section_id = sec.id
     WHERE s.event_id = ? GROUP BY sec.id ORDER BY sec.sort, sec.id`,
    now(), e.id,
  );
  const revenue = one("SELECT COALESCE(SUM(total_cents),0) r, COUNT(*) n FROM orders WHERE event_id = ? AND status='paid'", e.id);
  const daily = all("SELECT CAST(paid_at / ? AS INTEGER) d, COUNT(*) orders, SUM(total_cents) revenue FROM orders WHERE event_id = ? AND status='paid' GROUP BY d ORDER BY d", DAY, e.id);
  res.json({ event: e, sections: bySection, revenue: revenue.r, orders: revenue.n, checkins: checkinStats(e.id), daily: fillDays(daily) });
}));
router.get("/events/:id/seatmap", wrap((req, res) => res.json(seatMap(parse(id, req.params.id), null))));

const eventSchema = z.object({
  title: z.string().trim().min(3, "Give the event a title").max(120),
  artist: z.string().trim().max(120).optional(),
  category: z.enum(catKeys),
  description: z.string().trim().max(4000).optional(),
  venueId: z.number().int().positive(),
  startAt: z.number().int(),
  doorsAt: z.number().int(),
  hue: z.number().int().min(0).max(360).optional(),
  hue2: z.number().int().min(0).max(360).optional(),
  motif: z.enum(MOTIFS).optional(),
  featured: z.boolean().optional(),
  maxPerOrder: z.number().int().min(1).max(20).optional(),
  onSaleAt: z.number().int().nullable().optional(),
  prices: z.record(z.string(), z.number().int().min(0).max(5_000_000)),
});
const priceMap = (p) => Object.fromEntries(Object.entries(p).map(([k, v]) => [Number(k), v]));
router.post("/events", wrap((req, res) => {
  const d = parse(eventSchema, req.body);
  const eid = saveEvent({ ...d, prices: priceMap(d.prices) }, req.user);
  res.status(201).json({ id: eid });
}));
router.put("/events/:id", wrap((req, res) => {
  const d = parse(eventSchema, req.body);
  const eid = saveEvent({ ...d, prices: priceMap(d.prices) }, req.user, parse(id, req.params.id));
  res.json({ id: eid });
}));
router.post("/events/:id/status", wrap((req, res) => {
  const { status } = parse(z.object({ status: z.enum(["draft", "published", "cancelled"]) }), req.body);
  const eid = parse(id, req.params.id);
  if (status === "cancelled") cancelEvent(eid, req.user);
  else {
    if (status === "draft" && one("SELECT 1 x FROM orders WHERE event_id = ? AND status='paid' LIMIT 1", eid)) throw bad("This event has paid orders. Cancel it instead of unpublishing.");
    setEventStatus(eid, status, req.user);
  }
  res.json({ ok: true });
}));
router.post("/events/:id/seats/block", wrap((req, res) => {
  const d = parse(z.object({ seatIds: z.array(z.number().int().positive()).min(1).max(500), block: z.boolean() }), req.body);
  res.json({ changed: blockSeats(parse(id, req.params.id), d.seatIds, d.block, req.user) });
}));
router.delete("/events/:id", wrap((req, res) => {
  const eid = parse(id, req.params.id);
  const e = getEvent(eid, { includeDraft: true });
  if (e.status !== "draft") throw bad("Only drafts can be deleted. Cancel a published event instead.");
  if (one("SELECT 1 x FROM orders WHERE event_id = ? LIMIT 1", eid)) throw bad("This event has orders.");
  run("DELETE FROM seats WHERE event_id = ?", eid);
  run("DELETE FROM event_prices WHERE event_id = ?", eid);
  run("DELETE FROM events WHERE id = ?", eid);
  logActivity(req.user, "event.delete", "event", eid, { title: e.title });
  res.json({ ok: true });
}));

// ---------------------------------------------------------------- venues
router.get("/venues", wrap((_req, res) => res.json({ items: all("SELECT * FROM venues ORDER BY name").map(venueDto) })));
const venueSchema = z.object({ name: z.string().trim().min(2).max(80), city: z.string().trim().min(2).max(60), address: z.string().trim().min(2).max(120), description: z.string().trim().max(1000).optional(), stageLabel: z.string().trim().max(30).optional(), hue: z.number().int().min(0).max(360).optional() });
router.post("/venues", wrap((req, res) => {
  const vid = createVenue(parse(venueSchema, req.body), req.user);
  res.status(201).json({ venue: venueDto(getVenue(vid)) });
}));
router.put("/venues/:id", wrap((req, res) => {
  const v = getVenue(parse(id, req.params.id));
  if (!v) throw notFound("Venue not found.");
  const d = parse(venueSchema, req.body);
  run("UPDATE venues SET name=?, city=?, address=?, description=?, stage_label=?, hue=? WHERE id=?", d.name, d.city, d.address, d.description ?? "", d.stageLabel ?? "STAGE", d.hue ?? v.hue, v.id);
  logActivity(req.user, "venue.update", "venue", v.id, { name: d.name });
  res.json({ venue: venueDto(getVenue(v.id)) });
}));
const sectionSchema = z.object({
  name: z.string().trim().min(1).max(40),
  kind: z.enum(["seated", "ga"]),
  rows: z.number().int().min(1).max(60).default(1),
  cols: z.number().int().min(1).max(500),
  x: z.number().min(0).max(1000), y: z.number().min(0).max(700),
  w: z.number().min(40).max(1000).optional(), h: z.number().min(30).max(700).optional(),
  curve: z.number().min(-40).max(40).optional(),
  tier: z.enum(["vip", "premium", "standard", "economy"]).optional(),
  sort: z.number().int().optional(),
});
router.post("/venues/:id/sections", wrap((req, res) => {
  const v = getVenue(parse(id, req.params.id));
  if (!v) throw notFound("Venue not found.");
  saveSection(v.id, parse(sectionSchema, req.body));
  res.status(201).json({ venue: venueDto(v) });
}));
router.put("/venues/:id/sections/:sid", wrap((req, res) => {
  const v = getVenue(parse(id, req.params.id));
  if (!v) throw notFound("Venue not found.");
  saveSection(v.id, parse(sectionSchema, req.body), parse(id, req.params.sid));
  res.json({ venue: venueDto(v) });
}));
router.delete("/venues/:id/sections/:sid", wrap((req, res) => {
  deleteSection(parse(id, req.params.sid));
  res.json({ venue: venueDto(getVenue(parse(id, req.params.id))) });
}));

// ---------------------------------------------------------------- orders
router.get("/orders", wrap((req, res) => {
  const { limit, offset } = page(req.query);
  const where = [];
  const p = [];
  if (req.query.status) { where.push("o.status = ?"); p.push(String(req.query.status)); }
  if (req.query.event) { where.push("o.event_id = ?"); p.push(Number(req.query.event)); }
  if (req.query.q) { where.push("(o.code LIKE ? OR u.name LIKE ? OR u.email LIKE ?)"); p.push(...Array(3).fill(`%${req.query.q}%`)); }
  const w = where.length ? `WHERE ${where.join(" AND ")}` : "";
  const total = one(`SELECT COUNT(*) n FROM orders o JOIN users u ON u.id = o.user_id ${w}`, ...p).n;
  const rows = all(
    `SELECT o.*, u.name uname, u.email uemail, e.title etitle, (SELECT COUNT(*) FROM seats s WHERE s.order_id = o.id) seat_count FROM orders o JOIN users u ON u.id = o.user_id JOIN events e ON e.id = o.event_id ${w} ORDER BY o.created_at DESC LIMIT ? OFFSET ?`,
    ...p, limit, offset,
  );
  res.json({
    total,
    items: rows.map((o) => ({ id: o.id, code: o.code, status: o.status, totalCents: o.total_cents, tickets: o.seat_count, customer: { name: o.uname, email: o.uemail }, event: { id: o.event_id, title: o.etitle }, createdAt: o.created_at, paidAt: o.paid_at, method: o.payment_method })),
  });
}));
router.get("/orders/:id", wrap((req, res) => {
  const o = one("SELECT * FROM orders WHERE id = ?", parse(id, req.params.id));
  if (!o) throw notFound("Order not found.");
  const u = one("SELECT id, name, email, phone, city FROM users WHERE id = ?", o.user_id);
  const payments = all("SELECT * FROM payments WHERE order_id = ? ORDER BY id", o.id);
  res.json({ order: orderDto(o), customer: u, payments: payments.map((p) => ({ id: p.id, kind: p.kind, amountCents: p.amount_cents, method: p.method, ref: p.ref, status: p.status, note: p.note, at: p.created_at })) });
}));
router.post("/orders/:id/refund", wrap((req, res) => {
  const { reason } = parse(z.object({ reason: z.string().trim().max(200).optional() }), req.body);
  refundOrder(parse(id, req.params.id), { reason: reason || "Refunded by admin", actor: req.user });
  res.json({ order: orderDto(one("SELECT * FROM orders WHERE id = ?", parse(id, req.params.id))) });
}));
router.get("/holds", wrap((_req, res) => {
  const rows = all("SELECT o.*, u.name uname, e.title etitle, (SELECT COUNT(*) FROM seats s WHERE s.order_id = o.id) n FROM orders o JOIN users u ON u.id = o.user_id JOIN events e ON e.id = o.event_id WHERE o.status='pending' AND o.hold_until > ? ORDER BY o.hold_until", now());
  res.json({ items: rows.map((o) => ({ id: o.id, code: o.code, customer: o.uname, event: o.etitle, seats: o.n, totalCents: o.total_cents, holdUntil: o.hold_until })) });
}));

// ---------------------------------------------------------------- tickets and check-in
router.get("/tickets", wrap((req, res) => {
  const q = String(req.query.q ?? "").trim().toUpperCase();
  if (!q) return res.json({ items: [] });
  const rows = all(
    `SELECT t.*, o.code ocode, o.status ostatus, u.name uname, u.email uemail, e.title etitle FROM tickets t JOIN orders o ON o.id = t.order_id JOIN users u ON u.id = o.user_id JOIN events e ON e.id = t.event_id
     WHERE t.code LIKE ? OR o.code LIKE ? OR UPPER(u.email) LIKE ? OR UPPER(u.name) LIKE ? ORDER BY t.id DESC LIMIT 40`,
    ...Array(4).fill(`%${q}%`),
  );
  res.json({ items: rows.map((r) => ({ ...ticketDto(r), orderId: r.order_id, order: r.ocode, customer: r.uname, email: r.uemail, event: r.etitle })) });
}));
router.post("/tickets/:id/void", wrap((req, res) => {
  const t = one("SELECT * FROM tickets WHERE id = ?", parse(id, req.params.id));
  if (!t) throw notFound("Ticket not found.");
  if (t.status !== "valid") throw bad("Only valid tickets can be voided.");
  run("UPDATE tickets SET status='void' WHERE id = ?", t.id);
  logActivity(req.user, "ticket.void", "ticket", t.id, { code: t.code });
  res.json({ ok: true });
}));
router.get("/checkins", wrap((req, res) => {
  const ev = req.query.event ? Number(req.query.event) : null;
  const rows = all(
    `SELECT s.*, t.holder_name, t.code, e.title etitle, u.name staff FROM scans s LEFT JOIN tickets t ON t.id = s.ticket_id LEFT JOIN events e ON e.id = s.event_id LEFT JOIN users u ON u.id = s.staff_id
     ${ev ? "WHERE s.event_id = ?" : ""} ORDER BY s.id DESC LIMIT 100`,
    ...(ev ? [ev] : []),
  );
  const summary = all("SELECT result, COUNT(*) n FROM scans GROUP BY result");
  const events = all("SELECT e.id, e.title FROM events e WHERE e.id IN (SELECT DISTINCT event_id FROM scans WHERE event_id IS NOT NULL) ORDER BY e.start_at DESC");
  res.json({ summary: Object.fromEntries(summary.map((r) => [r.result, r.n])), events, items: rows.map((r) => ({ id: r.id, result: r.result, at: r.created_at, gate: r.gate, holderName: r.holder_name, code: r.code, event: r.etitle, staff: r.staff })) });
}));

// ---------------------------------------------------------------- customers
router.get("/customers", wrap((req, res) => {
  const { limit, offset } = page(req.query);
  const q = req.query.q ? `%${req.query.q}%` : null;
  const role = req.query.role ? String(req.query.role) : null;
  const where = [];
  const p = [];
  if (q) { where.push("(u.name LIKE ? OR u.email LIKE ?)"); p.push(q, q); }
  if (role) { where.push("u.role = ?"); p.push(role); }
  const w = where.length ? `WHERE ${where.join(" AND ")}` : "";
  const total = one(`SELECT COUNT(*) n FROM users u ${w}`, ...p).n;
  const rows = all(
    `SELECT u.*, (SELECT COUNT(*) FROM orders o WHERE o.user_id = u.id AND o.status='paid') orders, (SELECT COALESCE(SUM(total_cents),0) FROM orders o WHERE o.user_id = u.id AND o.status='paid') spent FROM users u ${w} ORDER BY u.created_at DESC LIMIT ? OFFSET ?`,
    ...p, limit, offset,
  );
  res.json({ total, items: rows.map((u) => ({ id: u.id, name: u.name, email: u.email, role: u.role, status: u.status, city: u.city, isDemo: !!u.is_demo, orders: u.orders, spentCents: u.spent, lastLoginAt: u.last_login_at, createdAt: u.created_at })) });
}));
router.get("/customers/:id", wrap((req, res) => {
  const u = one("SELECT * FROM users WHERE id = ?", parse(id, req.params.id));
  if (!u) throw notFound("User not found.");
  const orders = all("SELECT * FROM orders WHERE user_id = ? ORDER BY created_at DESC LIMIT 50", u.id).map((o) => orderDto(o, { tickets: false }));
  res.json({ user: { id: u.id, name: u.name, email: u.email, role: u.role, status: u.status, phone: u.phone, city: u.city, createdAt: u.created_at, lastLoginAt: u.last_login_at, isDemo: !!u.is_demo }, orders });
}));
router.post("/customers/:id/status", wrap((req, res) => {
  const { status } = parse(z.object({ status: z.enum(["active", "suspended"]) }), req.body);
  const u = one("SELECT * FROM users WHERE id = ?", parse(id, req.params.id));
  if (!u) throw notFound("User not found.");
  if (u.is_demo) throw forbidden("Demo accounts cannot be suspended.");
  if (u.id === req.user.id) throw bad("You cannot suspend yourself.");
  run("UPDATE users SET status = ? WHERE id = ?", status, u.id);
  logActivity(req.user, `user.${status}`, "user", u.id, { email: u.email });
  res.json({ ok: true });
}));

// ---------------------------------------------------------------- promo codes
const promoDto = (p) => ({ id: p.id, code: p.code, kind: p.kind, value: p.value, maxUses: p.max_uses, used: p.used, eventId: p.event_id, expiresAt: p.expires_at, active: !!p.active, createdAt: p.created_at, event: p.event_id ? one("SELECT title FROM events WHERE id = ?", p.event_id)?.title : null });
router.get("/promos", wrap((_req, res) => res.json({ items: all("SELECT * FROM promo_codes ORDER BY created_at DESC").map(promoDto) })));
const promoSchema = z.object({
  code: z.string().trim().toUpperCase().regex(/^[A-Z0-9_-]{3,24}$/, "Use 3-24 letters or digits"),
  kind: z.enum(["percent", "fixed"]),
  value: z.number().int().min(1),
  maxUses: z.number().int().min(1).nullable().optional(),
  eventId: z.number().int().positive().nullable().optional(),
  expiresAt: z.number().int().nullable().optional(),
  active: z.boolean().optional(),
});
router.post("/promos", wrap((req, res) => {
  const d = parse(promoSchema, req.body);
  if (d.kind === "percent" && d.value > 100) throw bad("A percentage cannot be above 100.");
  if (one("SELECT 1 x FROM promo_codes WHERE code = ?", d.code)) throw bad("That code already exists.");
  const pid = Number(run("INSERT INTO promo_codes(code, kind, value, max_uses, event_id, expires_at, active, created_at) VALUES(?,?,?,?,?,?,?,?)", d.code, d.kind, d.value, d.maxUses ?? null, d.eventId ?? null, d.expiresAt ?? null, d.active === false ? 0 : 1, now()).lastInsertRowid);
  logActivity(req.user, "promo.create", "promo", pid, { code: d.code });
  res.status(201).json({ promo: promoDto(one("SELECT * FROM promo_codes WHERE id = ?", pid)) });
}));
router.patch("/promos/:id", wrap((req, res) => {
  const { active } = parse(z.object({ active: z.boolean() }), req.body);
  run("UPDATE promo_codes SET active = ? WHERE id = ?", active ? 1 : 0, parse(id, req.params.id));
  res.json({ promo: promoDto(one("SELECT * FROM promo_codes WHERE id = ?", parse(id, req.params.id))) });
}));

// ---------------------------------------------------------------- reports
router.get("/reports", wrap((req, res) => {
  const days = Math.min(Math.max(Number(req.query.days) || 30, 7), 180);
  const t = now();
  const from = t - days * DAY;
  const byVenue = all(
    `SELECT v.name, v.city, COUNT(DISTINCT o.id) orders, SUM(o.total_cents) revenue, (SELECT COUNT(*) FROM tickets tk JOIN events e2 ON e2.id = tk.event_id WHERE e2.venue_id = v.id AND tk.status != 'void') tickets
     FROM orders o JOIN events e ON e.id = o.event_id JOIN venues v ON v.id = e.venue_id WHERE o.status='paid' AND o.paid_at >= ? GROUP BY v.id ORDER BY revenue DESC`,
    from,
  );
  const byCategory = all(
    `SELECT e.category, COUNT(DISTINCT o.id) orders, SUM(o.total_cents) revenue FROM orders o JOIN events e ON e.id = o.event_id WHERE o.status='paid' AND o.paid_at >= ? GROUP BY e.category ORDER BY revenue DESC`,
    from,
  );
  const byTier = all(
    `SELECT sec.tier, COUNT(*) tickets, SUM(tk.price_cents) revenue FROM tickets tk JOIN seats s ON s.id = tk.seat_id JOIN sections sec ON sec.id = s.section_id JOIN orders o ON o.id = tk.order_id WHERE o.status='paid' AND o.paid_at >= ? GROUP BY sec.tier ORDER BY revenue DESC`,
    from,
  );
  const hours = all("SELECT CAST((paid_at % ?) / ? AS INTEGER) h, COUNT(*) n FROM orders WHERE status='paid' AND paid_at >= ? GROUP BY h ORDER BY h", DAY, HOUR, from);
  const funnel = one(
    `SELECT COUNT(*) started, SUM(CASE WHEN status='paid' OR status='refunded' THEN 1 ELSE 0 END) paid, SUM(CASE WHEN status='expired' THEN 1 ELSE 0 END) expired, SUM(CASE WHEN status='cancelled' THEN 1 ELSE 0 END) cancelled, SUM(CASE WHEN status='refunded' THEN 1 ELSE 0 END) refunded FROM orders WHERE created_at >= ?`,
    from,
  );
  const promos = all(`SELECT p.code, COUNT(*) uses, SUM(o.discount_cents) discount FROM orders o JOIN promo_codes p ON p.id = o.promo_id WHERE o.status IN ('paid','refunded') AND o.created_at >= ? GROUP BY p.id ORDER BY uses DESC LIMIT 8`, from);
  const fill = all(
    `SELECT e.id, e.title, e.start_at FROM events e WHERE e.status='published' AND e.start_at > ? ORDER BY e.start_at LIMIT 12`,
    t,
  );
  const st = eventStats(fill.map((e) => e.id));
  const repeat = one("SELECT COUNT(*) n FROM (SELECT user_id FROM orders WHERE status='paid' GROUP BY user_id HAVING COUNT(*) > 1)").n;
  const buyers = one("SELECT COUNT(DISTINCT user_id) n FROM orders WHERE status='paid'").n;
  res.json({
    days, byVenue, byCategory, byTier, hours: Array.from({ length: 24 }, (_, h) => ({ hour: h, orders: hours.find((x) => x.h === h)?.n ?? 0 })), funnel,
    promos, repeatRate: buyers ? Math.round((repeat / buyers) * 100) : 0, buyers,
    fill: fill.map((e) => ({ id: e.id, title: e.title, startAt: e.start_at, soldPct: Math.round(((st.get(e.id)?.sold ?? 0) / Math.max(st.get(e.id)?.sellable ?? 1, 1)) * 100), sold: st.get(e.id)?.sold ?? 0, capacity: st.get(e.id)?.sellable ?? 0 })),
  });
}));

// ---------------------------------------------------------------- settings, outbox, logs
router.get("/settings", wrap((_req, res) => res.json({ settings: settings(), defaults: DEFAULTS })));
const LIMITS = { hold_minutes: [3, 30], fee_pct: [0, 20], fee_fixed_cents: [0, 1000], max_per_order: [1, 12], refund_window_hours: [0, 168] };
router.put("/settings", wrap((req, res) => {
  const d = parse(z.object({
    site_name: z.string().trim().min(2).max(40).optional(),
    hold_minutes: z.number().int().optional(),
    fee_pct: z.number().min(0).optional(),
    fee_fixed_cents: z.number().int().min(0).optional(),
    max_per_order: z.number().int().min(1).optional(),
    refund_window_hours: z.number().int().min(0).optional(),
    support_email: z.string().trim().email().optional(),
    gates: z.array(z.string().trim().min(1).max(30)).min(1).max(10).optional(),
  }), req.body);
  for (const [k, v] of Object.entries(d)) {
    const lim = LIMITS[k];
    if (lim && (v < lim[0] || v > lim[1])) throw bad(`${k.replaceAll("_", " ")} must be between ${lim[0]} and ${lim[1]}.`);
  }
  for (const [k, v] of Object.entries(d)) setSetting(k, v);
  logActivity(req.user, "settings.update", "settings", null, d);
  res.json({ settings: settings() });
}));
router.get("/emails", wrap((req, res) => {
  const { limit, offset } = page(req.query);
  res.json({ total: one("SELECT COUNT(*) n FROM emails").n, items: all("SELECT id, to_email recipient, subject, body, template, created_at FROM emails ORDER BY id DESC LIMIT ? OFFSET ?", limit, offset) });
}));
router.get("/logs", wrap((req, res) => {
  const { limit, offset } = page(req.query);
  res.json({ total: one("SELECT COUNT(*) n FROM activity_logs").n, items: all("SELECT * FROM activity_logs ORDER BY id DESC LIMIT ? OFFSET ?", limit, offset) });
}));

// ---------------------------------------------------------------- guests, exports, duplicates, accounts
const csv = (rows) => rows.map((r) => r.map((v) => `"${String(v ?? "").replaceAll('"', '""')}"`).join(",")).join("\r\n");
const sendCsv = (res, name, rows) => res.set({ "Content-Type": "text/csv; charset=utf-8", "Content-Disposition": `attachment; filename="${name}"` }).send(csv(rows));
const guests = (eventId) => all(
  `SELECT t.id, t.code, t.holder_name, t.status, t.used_at, t.gate, t.price_cents, t.seat_id, u.email, o.code ocode FROM tickets t JOIN orders o ON o.id = t.order_id JOIN users u ON u.id = o.user_id WHERE t.event_id = ? AND o.status = 'paid' ORDER BY t.holder_name, t.id`,
  eventId,
).map((t) => {
  const d = ticketDto(t);
  return { id: t.id, code: t.code, name: t.holder_name, email: t.email, order: t.ocode, status: t.status, usedAt: t.used_at, gate: t.gate, priceCents: t.price_cents, label: d.label, section: d.section };
});

router.get("/events/:id/guests", wrap((req, res) => {
  const e = getEvent(parse(id, req.params.id), { includeDraft: true });
  const list = guests(e.id);
  res.json({ items: list, checkedIn: list.filter((g) => g.status === "used").length });
}));
router.get("/events/:id/guests.csv", wrap((req, res) => {
  const e = getEvent(parse(id, req.params.id), { includeDraft: true });
  sendCsv(res, `${e.slug}-guests.csv`, [["Ticket", "Name", "E-mail", "Order", "Section", "Seat", "Status", "Checked in", "Gate"], ...guests(e.id).map((g) => [g.code, g.name, g.email, g.order, g.section, g.label, g.status, g.usedAt ? new Date(g.usedAt).toISOString() : "", g.gate ?? ""])]);
}));
router.post("/events/:id/message", wrap((req, res) => {
  const d = parse(z.object({ subject: z.string().trim().min(3).max(120), body: z.string().trim().min(5).max(2000) }), req.body);
  const e = getEvent(parse(id, req.params.id), { includeDraft: true });
  const users = all("SELECT DISTINCT o.user_id FROM orders o WHERE o.event_id = ? AND o.status = 'paid'", e.id);
  for (const u of users) sendEmail(u.user_id, "announcement", d.subject, d.body);
  logActivity(req.user, "event.message", "event", e.id, { recipients: users.length, subject: d.subject });
  res.json({ sent: users.length });
}));
router.post("/events/:id/duplicate", wrap((req, res) => {
  const e = getEvent(parse(id, req.params.id), { includeDraft: true });
  const prices = Object.fromEntries(all("SELECT section_id, price_cents FROM event_prices WHERE event_id = ?", e.id).map((r) => [r.section_id, r.price_cents]));
  const week = 7 * DAY;
  const newId = saveEvent({
    title: `${e.title} (copy)`, artist: e.artist, category: e.category, description: e.description, venueId: e.venue_id, startAt: Math.max(e.start_at, now()) + week, doorsAt: Math.max(e.doors_at, now()) + week,
    hue: e.hue, hue2: e.hue2, motif: e.motif, featured: false, maxPerOrder: e.max_per_order, onSaleAt: null, prices,
  }, req.user);
  res.status(201).json({ id: newId });
}));
router.get("/export/orders.csv", wrap((_req, res) => {
  const rows = all("SELECT o.*, u.name uname, u.email uemail, e.title etitle FROM orders o JOIN users u ON u.id = o.user_id JOIN events e ON e.id = o.event_id WHERE o.status IN ('paid','refunded') ORDER BY o.created_at DESC");
  sendCsv(res, "orders.csv", [["Order", "Status", "Customer", "E-mail", "Event", "Subtotal", "Fees", "Discount", "Total", "Payment", "Paid at"], ...rows.map((o) => [o.code, o.status, o.uname, o.uemail, o.etitle, (o.subtotal_cents / 100).toFixed(2), (o.fee_cents / 100).toFixed(2), (o.discount_cents / 100).toFixed(2), (o.total_cents / 100).toFixed(2), o.payment_method, o.paid_at ? new Date(o.paid_at).toISOString() : ""])]);
}));
router.get("/export/customers.csv", wrap((_req, res) => {
  const rows = all("SELECT u.*, (SELECT COUNT(*) FROM orders o WHERE o.user_id = u.id AND o.status='paid') orders, (SELECT COALESCE(SUM(total_cents),0) FROM orders o WHERE o.user_id = u.id AND o.status='paid') spent FROM users u ORDER BY u.created_at DESC");
  sendCsv(res, "customers.csv", [["Name", "E-mail", "Role", "Status", "City", "Orders", "Spent", "Joined"], ...rows.map((u) => [u.name, u.email, u.role, u.status, u.city, u.orders, (u.spent / 100).toFixed(2), new Date(u.created_at).toISOString()])]);
}));
router.post("/customers", wrap((req, res) => {
  const d = parse(z.object({ name: z.string().trim().min(2).max(80), email: z.string().trim().toLowerCase().email(), password: z.string().min(8).max(100), role: z.enum(["customer", "staff"]) }), req.body);
  if (one("SELECT 1 x FROM users WHERE email = ?", d.email)) throw bad("An account with this e-mail already exists.");
  const uid = Number(run("INSERT INTO users(email, name, password_hash, role, created_at) VALUES(?,?,?,?,?)", d.email, d.name, hashPassword(d.password), d.role, now()).lastInsertRowid);
  logActivity(req.user, "user.create", "user", uid, { email: d.email, role: d.role });
  res.status(201).json({ id: uid });
}));
