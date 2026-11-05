// Seat holds, checkout, signed tickets, refunds and gate scanning. Every change runs in one immediate transaction.
import crypto from "node:crypto";
import QRCode from "qrcode";
import { one, all, run, tx } from "./db.js";
import { now, settings, bad, notFound, conflict, HttpError, MIN, HOUR, emit, logActivity, sendEmail, money } from "./core.js";
import { seatLabel, emitSeats } from "./events.js";
import { SECRET } from "./auth.js";
import { notifyWaitlist } from "./engage.js";

const ALPHABET = "ABCDEFGHJKMNPQRSTUVWXYZ23456789"; // no look-alike characters
const rand = (n) => Array.from(crypto.randomBytes(n), (b) => ALPHABET[b % ALPHABET.length]).join("");
const orderCode = () => `ENC-${rand(8)}`;

// ------------------------------------------------------------ signed tickets
const sign = (code) => crypto.createHmac("sha256", SECRET()).update(code).digest("base64url").slice(0, 16);
export const ticketToken = (code) => `ENC1.${code}.${sign(code)}`;
export function readToken(raw) {
  const m = /^ENC1\.([A-Z0-9]{10})\.([\w-]{16})$/.exec(String(raw ?? "").trim());
  if (!m) return null;
  const expected = Buffer.from(sign(m[1]));
  const given = Buffer.from(m[2]);
  if (expected.length !== given.length || !crypto.timingSafeEqual(expected, given)) return null;
  return m[1];
}
export const qrSvg = (code) => QRCode.toString(ticketToken(code), { type: "svg", margin: 1, errorCorrectionLevel: "M", color: { dark: "#111111", light: "#ffffff" } });

// ------------------------------------------------------------ pricing
export function fees(subtotal, count) {
  const s = settings();
  return Math.round((subtotal * s.fee_pct) / 100) + s.fee_fixed_cents * count;
}
function reprice(order) {
  const items = all("SELECT price_cents FROM seats WHERE order_id = ?", order.id);
  const subtotal = items.reduce((n, r) => n + r.price_cents, 0);
  const fee = fees(subtotal, items.length);
  let discount = 0;
  if (order.promo_id) {
    const p = one("SELECT * FROM promo_codes WHERE id = ?", order.promo_id);
    if (p) discount = p.kind === "percent" ? Math.round((subtotal * p.value) / 100) : Math.min(p.value, subtotal);
  }
  run("UPDATE orders SET subtotal_cents=?, fee_cents=?, discount_cents=?, total_cents=? WHERE id=?", subtotal, fee, discount, subtotal + fee - discount, order.id);
}

// ------------------------------------------------------------ holds
function freeSeats(orderId, status, notify = true) {
  const rows = all("SELECT id, event_id FROM seats WHERE order_id = ? AND status = 'held'", orderId);
  run("UPDATE seats SET status='available', order_id=NULL, hold_until=NULL WHERE order_id = ? AND status = 'held'", orderId);
  if (rows.length) emitSeats(rows[0].event_id, { seats: rows.map((r) => ({ id: r.id, s: 0 })), released: true });
  run("UPDATE orders SET status = ? WHERE id = ? AND status = 'pending'", status, orderId);
  if (rows.length && notify) notifyWaitlist(rows[0].event_id);
}

export function expireHolds() {
  const t = now();
  const due = all("SELECT id, user_id, event_id FROM orders WHERE status='pending' AND hold_until <= ?", t);
  if (!due.length) return 0;
  tx(() => {
    for (const o of due) {
      freeSeats(o.id, "expired");
      emit(`user:${o.user_id}`, "hold:expired", { orderId: o.id, eventId: o.event_id });
    }
  });
  return due.length;
}

export function createHold(user, eventId, { seatIds = [], ga = [] }) {
  return tx(() => {
    expireHolds();
    const e = one("SELECT * FROM events WHERE id = ?", eventId);
    const t = now();
    if (!e || e.status !== "published") throw notFound("Event not found.");
    if (e.start_at <= t) throw bad("This event has already started.");
    if (e.on_sale_at && e.on_sale_at > t) throw bad("Tickets are not on sale yet.");
    const ids = [...new Set(seatIds.map(Number))];
    const qty = ga.reduce((n, g) => n + g.qty, 0);
    const count = ids.length + qty;
    const limit = Math.min(e.max_per_order, settings().max_per_order);
    if (count < 1) throw bad("Choose at least one seat.");
    if (count > limit) throw bad(`You can buy up to ${limit} tickets per order.`);

    // one active hold per person and event: a new selection replaces the old one
    for (const old of all("SELECT id FROM orders WHERE user_id = ? AND event_id = ? AND status='pending'", user.id, e.id)) freeSeats(old.id, "cancelled", false);

    const picked = [];
    const taken = [];
    for (const id of ids) {
      const s = one("SELECT s.*, sec.kind FROM seats s JOIN sections sec ON sec.id = s.section_id WHERE s.id = ? AND s.event_id = ?", id, e.id);
      if (!s || s.kind !== "seated") throw bad("One of the chosen seats does not exist.");
      if (s.status !== "available") taken.push(id);
      else picked.push(s.id);
    }
    if (taken.length) throw conflict("Some of those seats were just taken. Please pick others.", { unavailable: taken });
    for (const g of ga) {
      const sec = one("SELECT * FROM sections WHERE id = ?", g.sectionId);
      if (!sec || sec.kind !== "ga") throw bad("Invalid standing section.");
      const free = all("SELECT id FROM seats WHERE event_id = ? AND section_id = ? AND status='available' ORDER BY id LIMIT ?", e.id, sec.id, g.qty);
      if (free.length < g.qty) throw conflict(`Only ${free.length} standing tickets left in ${sec.name}.`, { sectionId: sec.id });
      picked.push(...free.map((r) => r.id));
    }

    const holdUntil = t + settings().hold_minutes * MIN;
    const code = orderCode();
    const orderId = Number(run(
      "INSERT INTO orders(code, user_id, event_id, status, subtotal_cents, fee_cents, discount_cents, total_cents, hold_until, created_at) VALUES(?,?,?, 'pending', 0,0,0,0, ?, ?)",
      code, user.id, e.id, holdUntil, t,
    ).lastInsertRowid);
    for (const id of picked) run("UPDATE seats SET status='held', order_id=?, hold_until=? WHERE id = ?", orderId, holdUntil, id);
    reprice(one("SELECT * FROM orders WHERE id = ?", orderId));
    emitSeats(e.id, { seats: picked.map((id) => ({ id, s: 1 })) });
    return orderId;
  });
}

export function cancelHold(user, orderId) {
  return tx(() => {
    const o = one("SELECT * FROM orders WHERE id = ? AND user_id = ?", orderId, user.id);
    if (!o) throw notFound("Order not found.");
    if (o.status !== "pending") throw bad("This order is no longer on hold.");
    freeSeats(o.id, "cancelled");
  });
}

// ------------------------------------------------------------ promo codes
export function applyPromo(user, orderId, rawCode) {
  return tx(() => {
    const o = one("SELECT * FROM orders WHERE id = ? AND user_id = ? AND status='pending'", orderId, user.id);
    if (!o) throw notFound("Order not found.");
    const code = String(rawCode ?? "").trim().toUpperCase();
    if (!code) {
      run("UPDATE orders SET promo_id = NULL WHERE id = ?", o.id);
      reprice(one("SELECT * FROM orders WHERE id = ?", o.id));
      return;
    }
    const p = one("SELECT * FROM promo_codes WHERE code = ?", code);
    const t = now();
    if (!p || !p.active) throw bad("That code is not valid.");
    if (p.expires_at && p.expires_at < t) throw bad("That code has expired.");
    if (p.event_id && p.event_id !== o.event_id) throw bad("That code does not apply to this event.");
    if (p.max_uses && p.used >= p.max_uses) throw bad("That code has been used up.");
    run("UPDATE orders SET promo_id = ? WHERE id = ?", p.id, o.id);
    reprice(one("SELECT * FROM orders WHERE id = ?", o.id));
  });
}

// ------------------------------------------------------------ payment (sandbox provider)
// Test cards: 4242 4242 4242 4242 succeeds, 4000 0000 0000 0002 is declined, 4000 0000 0000 9995 has insufficient funds.
const luhn = (n) => {
  let sum = 0;
  let alt = false;
  for (let i = n.length - 1; i >= 0; i--) {
    let d = +n[i];
    if (alt) { d *= 2; if (d > 9) d -= 9; }
    sum += d;
    alt = !alt;
  }
  return sum % 10 === 0;
};
export function chargeSandbox({ number, exp, cvc }) {
  const n = String(number ?? "").replace(/\s|-/g, "");
  if (!/^\d{13,19}$/.test(n) || !luhn(n)) throw bad("That card number is not valid.", { field: "number" });
  const m = /^(\d{2})\s*\/\s*(\d{2})$/.exec(String(exp ?? ""));
  if (!m || +m[1] < 1 || +m[1] > 12) throw bad("Enter the expiry date as MM/YY.", { field: "exp" });
  const d = new Date(now());
  if (2000 + +m[2] < d.getUTCFullYear() || (2000 + +m[2] === d.getUTCFullYear() && +m[1] < d.getUTCMonth() + 1)) throw bad("That card has expired.", { field: "exp" });
  if (!/^\d{3,4}$/.test(String(cvc ?? ""))) throw bad("Enter the 3 or 4 digit security code.", { field: "cvc" });
  if (n === "4000000000000002") throw new HttpError(402, "Your card was declined.", { code: "card_declined" });
  if (n === "4000000000009995") throw new HttpError(402, "Your card has insufficient funds.", { code: "insufficient_funds" });
  return { ref: `pi_${rand(14).toLowerCase()}`, brand: n[0] === "4" ? "Visa" : n[0] === "5" ? "Mastercard" : "Card", last4: n.slice(-4) };
}

export function payOrder(user, orderId, card) {
  return tx(() => {
    const o = one("SELECT * FROM orders WHERE id = ? AND user_id = ?", orderId, user.id);
    if (!o) throw notFound("Order not found.");
    if (o.status === "paid") return o.id; // paying twice does nothing
    if (o.status !== "pending" || o.hold_until <= now()) throw new HttpError(410, "Your seat hold expired. Please choose your seats again.", { code: "hold_expired" });
    const seats = all("SELECT * FROM seats WHERE order_id = ? AND status = 'held'", o.id);
    if (!seats.length) throw new HttpError(410, "Your seat hold expired. Please choose your seats again.", { code: "hold_expired" });
    if (o.promo_id) {
      const p = one("SELECT * FROM promo_codes WHERE id = ?", o.promo_id);
      if (!p?.active || (p.max_uses && p.used >= p.max_uses)) throw bad("The promo code on this order is no longer valid. Remove it to continue.");
    }
    const charge = chargeSandbox(card);
    const t = now();
    run("UPDATE seats SET status='sold', hold_until=NULL WHERE order_id = ?", o.id);
    for (const s of seats) {
      run("INSERT INTO tickets(order_id, event_id, seat_id, code, holder_name, price_cents, status, created_at) VALUES(?,?,?,?,?,?, 'valid', ?)", o.id, o.event_id, s.id, rand(10), user.name, s.price_cents, t);
    }
    run("UPDATE orders SET status='paid', paid_at=?, payment_method=?, payment_ref=?, hold_until=NULL WHERE id = ?", t, `${charge.brand} •••• ${charge.last4}`, charge.ref, o.id);
    run("INSERT INTO payments(order_id, kind, amount_cents, method, ref, status, created_at) VALUES(?, 'charge', ?, ?, ?, 'succeeded', ?)", o.id, o.total_cents, `${charge.brand} •••• ${charge.last4}`, charge.ref, t);
    if (o.promo_id) run("UPDATE promo_codes SET used = used + 1 WHERE id = ?", o.promo_id);
    const ev = one("SELECT title FROM events WHERE id = ?", o.event_id);
    sendEmail(user.id, "order_confirmed", `Your tickets for ${ev.title}`, `Order ${o.code}: ${seats.length} ticket(s), total ${money(o.total_cents)}. Your QR tickets are in your account.`);
    emitSeats(o.event_id, { seats: seats.map((s) => ({ id: s.id, s: 2 })) });
    emit("admin", "admin:sale", { orderId: o.id, eventId: o.event_id, total: o.total_cents, count: seats.length });
    emit("feed", "sale", { eventId: o.event_id, title: ev.title, count: seats.length });
    return o.id;
  });
}

// ------------------------------------------------------------ order views
export function ticketDto(t) {
  const s = one("SELECT s.row_no, s.seat_no, sec.name, sec.kind, sec.id sid, sec.tier FROM seats s JOIN sections sec ON sec.id = s.section_id WHERE s.id = ?", t.seat_id);
  return {
    id: t.id,
    code: t.code,
    token: ticketToken(t.code),
    status: t.status,
    holderName: t.holder_name,
    priceCents: t.price_cents,
    usedAt: t.used_at,
    gate: t.gate,
    section: s.name,
    tier: s.tier,
    kind: s.kind,
    row: s.kind === "seated" ? s.row_no : null,
    seat: s.kind === "seated" ? s.seat_no : null,
    label: seatLabel(s, s.row_no, s.seat_no),
  };
}

export function orderDto(o, { tickets = true } = {}) {
  const e = one("SELECT e.*, v.name vname, v.city vcity, v.address vaddress FROM events e JOIN venues v ON v.id = e.venue_id WHERE e.id = ?", o.event_id);
  const seatRows = o.status === "paid" || o.status === "refunded"
    ? all("SELECT seat_id id FROM tickets WHERE order_id = ?", o.id)
    : all("SELECT id FROM seats WHERE order_id = ?", o.id);
  const items = seatRows.map(({ id }) => {
    const s = one("SELECT s.id, s.row_no, s.seat_no, s.price_cents, sec.name, sec.kind, sec.tier FROM seats s JOIN sections sec ON sec.id = s.section_id WHERE s.id = ?", id);
    return { seatId: s.id, label: seatLabel(s, s.row_no, s.seat_no), section: s.name, tier: s.tier, priceCents: s.price_cents };
  });
  const t = now();
  const refundable = o.status === "paid" && e.start_at - t >= settings().refund_window_hours * HOUR && !one("SELECT 1 x FROM tickets WHERE order_id = ? AND status='used' LIMIT 1", o.id);
  return {
    id: o.id,
    code: o.code,
    status: o.status,
    userId: o.user_id,
    event: { id: e.id, slug: e.slug, title: e.title, artist: e.artist, startAt: e.start_at, doorsAt: e.doors_at, art: { hue: e.hue, hue2: e.hue2, motif: e.motif }, venue: e.vname, city: e.vcity, address: e.vaddress, cancelled: e.status === "cancelled" },
    items,
    subtotalCents: o.subtotal_cents,
    feeCents: o.fee_cents,
    discountCents: o.discount_cents,
    totalCents: o.total_cents,
    promo: o.promo_id ? one("SELECT code, kind, value FROM promo_codes WHERE id = ?", o.promo_id) : null,
    holdUntil: o.status === "pending" ? o.hold_until : null,
    paymentMethod: o.payment_method,
    paymentRef: o.payment_ref,
    createdAt: o.created_at,
    paidAt: o.paid_at,
    refundedAt: o.refunded_at,
    refundReason: o.refund_reason,
    refundable,
    tickets: tickets && (o.status === "paid" || o.status === "refunded") ? all("SELECT * FROM tickets WHERE order_id = ? ORDER BY id", o.id).map(ticketDto) : undefined,
  };
}

// ------------------------------------------------------------ refunds
export function refundOrder(orderId, { reason, actor, byCustomer = false }) {
  return tx(() => {
    const o = one("SELECT * FROM orders WHERE id = ?", orderId);
    if (!o) throw notFound("Order not found.");
    if (o.status !== "paid") throw bad("Only paid orders can be refunded.");
    const e = one("SELECT * FROM events WHERE id = ?", o.event_id);
    if (one("SELECT 1 x FROM tickets WHERE order_id = ? AND status='used' LIMIT 1", o.id)) throw bad("Some tickets from this order were already scanned at the gate.");
    if (byCustomer && e.start_at - now() < settings().refund_window_hours * HOUR) throw bad(`Refunds close ${settings().refund_window_hours} hours before the event.`);
    const t = now();
    const seats = all("SELECT seat_id id FROM tickets WHERE order_id = ?", o.id);
    run("UPDATE tickets SET status='void' WHERE order_id = ?", o.id);
    const future = e.start_at > t && e.status === "published";
    for (const s of seats) run("UPDATE seats SET status = ?, order_id = NULL, hold_until = NULL WHERE id = ?", future ? "available" : "sold", s.id);
    run("UPDATE orders SET status='refunded', refunded_at=?, refund_reason=? WHERE id = ?", t, reason ?? null, o.id);
    run("INSERT INTO payments(order_id, kind, amount_cents, method, ref, status, note, created_at) VALUES(?, 'refund', ?, ?, ?, 'succeeded', ?, ?)", o.id, o.total_cents, o.payment_method ?? "card", `re_${rand(14).toLowerCase()}`, reason ?? null, t);
    if (o.promo_id) run("UPDATE promo_codes SET used = MAX(used - 1, 0) WHERE id = ?", o.promo_id);
    sendEmail(o.user_id, "refund", `Refund for ${e.title}`, `Order ${o.code} was refunded (${money(o.total_cents)}).${reason ? ` Reason: ${reason}` : ""}`);
    logActivity(actor, "order.refund", "order", o.id, { code: o.code, reason });
    if (future) {
      emitSeats(o.event_id, { seats: seats.map((s) => ({ id: s.id, s: 0 })) });
      notifyWaitlist(o.event_id);
    }
    emit("admin", "refund", { orderId: o.id });
  });
}

// ------------------------------------------------------------ cancelling an event refunds every paid order
export function cancelEvent(eventId, actor) {
  const e = one("SELECT * FROM events WHERE id = ?", eventId);
  if (!e) throw notFound("Event not found.");
  tx(() => {
    for (const o of all("SELECT id FROM orders WHERE event_id = ? AND status='pending'", eventId)) freeSeats(o.id, "cancelled");
    run("UPDATE events SET status='cancelled' WHERE id = ?", eventId);
    for (const o of all("SELECT * FROM orders WHERE event_id = ? AND status='paid'", eventId)) {
      const t = now();
      run("UPDATE tickets SET status='void' WHERE order_id = ?", o.id);
      run("UPDATE orders SET status='refunded', refunded_at=?, refund_reason='Event cancelled' WHERE id = ?", t, o.id);
      run("INSERT INTO payments(order_id, kind, amount_cents, method, ref, status, note, created_at) VALUES(?, 'refund', ?, ?, ?, 'succeeded', 'Event cancelled', ?)", o.id, o.total_cents, o.payment_method ?? "card", `re_${rand(14).toLowerCase()}`, t);
      sendEmail(o.user_id, "event_cancelled", `${e.title} was cancelled`, `Order ${o.code} was refunded in full (${money(o.total_cents)}).`);
    }
    logActivity(actor, "event.cancel", "event", eventId, { title: e.title });
  });
}

// ------------------------------------------------------------ gate scanning
export function scanTicket({ raw, eventId, staff, gate, manual = false }) {
  return tx(() => {
    const t = now();
    const log = (result, ticket) =>
      run("INSERT INTO scans(event_id, ticket_id, raw, result, staff_id, gate, created_at) VALUES(?,?,?,?,?,?,?)", ticket?.event_id ?? eventId ?? null, ticket?.id ?? null, String(raw ?? "").slice(0, 80), result, staff.id, gate ?? null, t);
    // staff can also type the 10-character code printed under the QR when a code is damaged
    const typed = manual ? String(raw ?? "").trim().toUpperCase() : "";
    const code = /^[A-Z0-9]{10}$/.test(typed) ? typed : readToken(raw);
    if (!code) { log("invalid"); return { result: "invalid", message: "This is not a valid Encore ticket." }; }
    const tk = one("SELECT * FROM tickets WHERE code = ?", code);
    if (!tk) { log("invalid"); return { result: "invalid", message: "Ticket not found." }; }
    const e = one("SELECT title FROM events WHERE id = ?", tk.event_id);
    const info = { code: tk.code, holderName: tk.holder_name, event: e.title, ...ticketLabel(tk) };
    if (eventId && tk.event_id !== eventId) { log("wrong_event", tk); return { result: "wrong_event", message: `This ticket is for “${e.title}”.`, ticket: info }; }
    const ev = one("SELECT status FROM events WHERE id = ?", tk.event_id);
    if (tk.status === "void" || ev.status === "cancelled") { log("void", tk); return { result: "void", message: ev.status === "cancelled" ? "This event was cancelled." : "This ticket was refunded.", ticket: info }; }
    if (tk.status === "used") { log("already_used", tk); return { result: "already_used", message: "This ticket was already scanned.", usedAt: tk.used_at, gate: tk.gate, ticket: info }; }
    run("UPDATE tickets SET status='used', used_at=?, used_by=?, gate=? WHERE id = ?", t, staff.id, gate ?? null, tk.id);
    log("valid", tk);
    emit("admin", "checkin", { eventId: tk.event_id, ticketId: tk.id });
    emit(`event:${tk.event_id}`, "checkin", { eventId: tk.event_id });
    return { result: "valid", message: "Welcome in.", ticket: info };
  });
}
function ticketLabel(tk) {
  const s = one("SELECT s.row_no, s.seat_no, sec.name, sec.kind FROM seats s JOIN sections sec ON sec.id = s.section_id WHERE s.id = ?", tk.seat_id);
  return { section: s.name, label: seatLabel(s, s.row_no, s.seat_no) };
}

export function checkinStats(eventId) {
  const r = one("SELECT COUNT(*) total, SUM(CASE WHEN status='used' THEN 1 ELSE 0 END) used FROM tickets WHERE event_id = ? AND status != 'void'", eventId);
  return { total: r.total, checkedIn: r.used ?? 0 };
}
