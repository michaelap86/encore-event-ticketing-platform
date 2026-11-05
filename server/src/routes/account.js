import { Router } from "express";
import { z } from "zod";
import { one, all } from "../db.js";
import { notFound, now, HOUR } from "../core.js";
import { createHold, cancelHold, applyPromo, payOrder, orderDto, refundOrder, checkinStats, scanTicket } from "../booking.js";
import { requireRole } from "../auth.js";
import { toggleFavorite, favoriteIds, joinWaitlist, leaveWaitlist, waitlistIds } from "../engage.js";
import { listEvents } from "../events.js";
import { wrap, parse, id } from "./common.js";

// ---------------------------------------------------------------- customer
export const customer = Router();

const holdSchema = z.object({
  seatIds: z.array(z.number().int().positive()).max(20).default([]),
  ga: z.array(z.object({ sectionId: z.number().int().positive(), qty: z.number().int().min(1).max(20) })).max(10).default([]),
});
customer.post("/events/:id/hold", wrap((req, res) => {
  const d = parse(holdSchema, req.body);
  const orderId = createHold(req.user, parse(id, req.params.id), d);
  res.status(201).json({ order: orderDto(one("SELECT * FROM orders WHERE id = ?", orderId)) });
}));

const mine = (req) => {
  const o = one("SELECT * FROM orders WHERE id = ? AND user_id = ?", parse(id, req.params.id), req.user.id);
  if (!o) throw notFound("Order not found.");
  return o;
};
customer.get("/orders", wrap((req, res) => {
  const rows = all("SELECT * FROM orders WHERE user_id = ? AND status IN ('paid','refunded') ORDER BY created_at DESC LIMIT 100", req.user.id);
  res.json({ items: rows.map((o) => orderDto(o)) });
}));
customer.get("/orders/:id", wrap((req, res) => res.json({ order: orderDto(mine(req)) })));
customer.post("/orders/:id/promo", wrap((req, res) => {
  const { code } = parse(z.object({ code: z.string().max(40).default("") }), req.body);
  applyPromo(req.user, parse(id, req.params.id), code);
  res.json({ order: orderDto(mine(req)) });
}));
customer.post("/orders/:id/pay", wrap((req, res) => {
  const card = parse(z.object({ number: z.string().max(30), exp: z.string().max(10), cvc: z.string().max(6) }), req.body);
  const orderId = payOrder(req.user, parse(id, req.params.id), card);
  res.json({ order: orderDto(one("SELECT * FROM orders WHERE id = ?", orderId)) });
}));
customer.post("/orders/:id/release", wrap((req, res) => {
  cancelHold(req.user, parse(id, req.params.id));
  res.json({ ok: true });
}));
customer.post("/orders/:id/refund", wrap((req, res) => {
  const o = mine(req);
  refundOrder(o.id, { reason: "Requested by customer", actor: req.user, byCustomer: true });
  res.json({ order: orderDto(one("SELECT * FROM orders WHERE id = ?", o.id)) });
}));
customer.get("/tickets", wrap((req, res) => {
  const t = now();
  const rows = all("SELECT * FROM orders WHERE user_id = ? AND status = 'paid' ORDER BY created_at DESC", req.user.id);
  const orders = rows.map((o) => orderDto(o));
  res.json({
    upcoming: orders.filter((o) => o.event.startAt + 6 * HOUR > t && !o.event.cancelled),
    past: orders.filter((o) => o.event.startAt + 6 * HOUR <= t),
  });
}));

// saved events and the waiting list
customer.get("/saved", wrap((req, res) => {
  const fav = new Set(favoriteIds(req.user.id));
  const wait = new Set(waitlistIds(req.user.id));
  const items = listEvents({ limit: 200, upcomingOnly: true }).items;
  res.json({ favorites: items.filter((e) => fav.has(e.id)), waitlist: items.filter((e) => wait.has(e.id)), favoriteIds: [...fav], waitlistIds: [...wait] });
}));
customer.put("/favorites/:id", wrap((req, res) => { toggleFavorite(req.user.id, parse(id, req.params.id), true); res.json({ ok: true }); }));
customer.delete("/favorites/:id", wrap((req, res) => { toggleFavorite(req.user.id, parse(id, req.params.id), false); res.json({ ok: true }); }));
customer.put("/waitlist/:id", wrap((req, res) => { joinWaitlist(req.user.id, parse(id, req.params.id)); res.json({ ok: true }); }));
customer.delete("/waitlist/:id", wrap((req, res) => { leaveWaitlist(req.user.id, parse(id, req.params.id)); res.json({ ok: true }); }));

// ---------------------------------------------------------------- gate staff
export const staff = Router();
staff.use(requireRole("staff", "admin"));
staff.get("/events", wrap((_req, res) => {
  const t = now();
  const rows = all("SELECT e.id, e.title, e.start_at, e.doors_at, e.status, v.name venue FROM events e JOIN venues v ON v.id = e.venue_id WHERE e.status = 'published' AND e.start_at > ? AND e.start_at < ? ORDER BY e.start_at LIMIT 12", t - 12 * HOUR, t + 14 * 24 * HOUR);
  res.json({ items: rows.map((r) => ({ id: r.id, title: r.title, startAt: r.start_at, doorsAt: r.doors_at, venue: r.venue, ...checkinStats(r.id) })) });
}));
staff.get("/events/:id/stats", wrap((req, res) => res.json(checkinStats(parse(id, req.params.id)))));
staff.post("/scan", wrap((req, res) => {
  const d = parse(z.object({ token: z.string().max(80), eventId: z.number().int().positive().optional(), gate: z.string().max(40).optional(), manual: z.boolean().optional() }), req.body);
  const out = scanTicket({ raw: d.token, eventId: d.eventId, staff: req.user, gate: d.gate, manual: d.manual });
  res.json({ ...out, stats: d.eventId ? checkinStats(d.eventId) : undefined });
}));
staff.get("/events/:id/recent", wrap((req, res) => {
  const rows = all(
    `SELECT s.id, s.result, s.created_at, s.gate, t.holder_name, t.code FROM scans s LEFT JOIN tickets t ON t.id = s.ticket_id WHERE s.event_id = ? ORDER BY s.id DESC LIMIT 15`,
    parse(id, req.params.id),
  );
  res.json({ items: rows.map((r) => ({ id: r.id, result: r.result, at: r.created_at, gate: r.gate, holderName: r.holder_name, code: r.code })) });
}));
