import { test, beforeEach, describe } from "node:test";
import assert from "node:assert/strict";
import { init, one, all, run } from "../src/db.js";
import { setClock, resetSettingsCache, now, DAY, HOUR, MIN, settings } from "../src/core.js";
import { createVenue, saveSection, saveEvent, setEventStatus, seatMap, eventStats } from "../src/events.js";
import { createHold, payOrder, cancelHold, applyPromo, refundOrder, cancelEvent, scanTicket, expireHolds, ticketToken, readToken, orderDto } from "../src/booking.js";
import { hashPassword } from "../src/auth.js";
import { joinWaitlist } from "../src/engage.js";

const OK = { number: "4242424242424242", exp: "12/39", cvc: "123" };
let alice, bob, staff, ev, seated, ga;

const user = (email, name, role = "customer") =>
  one("SELECT * FROM users WHERE id = ?", Number(run("INSERT INTO users(email,name,password_hash,role,created_at) VALUES(?,?,?,?,?)", email, name, hashPassword("pw123456"), role, Date.now()).lastInsertRowid));
const seatIds = (n, section = seated, row = 1) =>
  all("SELECT id FROM seats WHERE event_id = ? AND section_id = ? AND row_no = ? AND status='available' ORDER BY seat_no LIMIT ?", ev, section, row, n).map((r) => r.id);
const order = (id) => orderDto(one("SELECT * FROM orders WHERE id = ?", id));

beforeEach(() => {
  setClock(null);
  init(":memory:");
  resetSettingsCache();
  alice = user("alice@example.com", "Alice");
  bob = user("bob@example.com", "Bob");
  staff = user("staff@example.com", "Gate", "staff");
  const v = createVenue({ name: "Test Hall", city: "Austin", address: "1 Main St" }, null);
  seated = saveSection(v, { name: "Orchestra", kind: "seated", rows: 4, cols: 10, x: 100, y: 100, tier: "standard" });
  ga = saveSection(v, { name: "Floor", kind: "ga", rows: 1, cols: 20, x: 300, y: 100, w: 200, h: 100, tier: "premium" });
  ev = saveEvent({ title: "Test Show", category: "concert", venueId: v, startAt: Date.now() + 10 * DAY, doorsAt: Date.now() + 10 * DAY - HOUR, prices: { [seated]: 5000, [ga]: 8000 } }, null);
  setEventStatus(ev, "published", null);
});

describe("seat holds", () => {
  test("a held seat cannot be taken by someone else, and the loser is told which seats are gone", () => {
    const ids = seatIds(3);
    createHold(alice, ev, { seatIds: ids });
    assert.throws(() => createHold(bob, ev, { seatIds: [ids[1], ...seatIds(1, seated, 2)] }), (e) => e.status === 409 && e.unavailable.includes(ids[1]));
    assert.equal(one("SELECT COUNT(*) n FROM seats WHERE status='held'").n, 3); // nothing of the failed attempt stays held
  });

  test("two requests for the same seat: exactly one wins", () => {
    const [s] = seatIds(1);
    let wins = 0;
    for (const u of [alice, bob]) {
      try { createHold(u, ev, { seatIds: [s] }); wins++; } catch { /* lost */ }
    }
    assert.equal(wins, 1);
  });

  test("a hold expires, the seats come back and paying late is refused", () => {
    const orderId = createHold(alice, ev, { seatIds: seatIds(2) });
    setClock(now() + settings().hold_minutes * MIN + 1000);
    assert.equal(expireHolds(), 1);
    assert.equal(one("SELECT status FROM orders WHERE id = ?", orderId).status, "expired");
    assert.equal(one("SELECT COUNT(*) n FROM seats WHERE status='held'").n, 0);
    assert.throws(() => payOrder(alice, orderId, OK), (e) => e.status === 410);
    assert.ok(createHold(bob, ev, { seatIds: seatIds(2) }));
  });

  test("a seat whose hold ran out is available even before the sweeper runs", () => {
    const ids = seatIds(1);
    createHold(alice, ev, { seatIds: ids });
    setClock(now() + 11 * MIN);
    const seat = seatMap(ev, bob.id).sections.find((s) => s.id === seated).seats.find((x) => x[0] === ids[0]);
    assert.equal(seat[3], 0);
  });

  test("a new selection replaces the person's earlier hold on the same event", () => {
    const first = seatIds(2);
    const o1 = createHold(alice, ev, { seatIds: first });
    const o2 = createHold(alice, ev, { seatIds: seatIds(2, seated, 3) });
    assert.equal(one("SELECT status FROM orders WHERE id = ?", o1).status, "cancelled");
    assert.equal(one("SELECT status FROM seats WHERE id = ?", first[0]).status, "available");
    assert.equal(one("SELECT status FROM orders WHERE id = ?", o2).status, "pending");
  });

  test("order size limits and invalid seats are rejected", () => {
    assert.throws(() => createHold(alice, ev, { seatIds: [] }), /at least one/);
    const nine = all("SELECT id FROM seats WHERE event_id = ? AND section_id = ? LIMIT 9", ev, seated).map((r) => r.id);
    assert.throws(() => createHold(alice, ev, { seatIds: nine }), /up to/);
    assert.throws(() => createHold(alice, ev, { seatIds: [999999] }), /does not exist/);
    const gaSeat = one("SELECT id FROM seats WHERE section_id = ? LIMIT 1", ga).id;
    assert.throws(() => createHold(alice, ev, { seatIds: [gaSeat] }), /does not exist/);
  });

  test("releasing a hold frees the seats", () => {
    const o = createHold(alice, ev, { seatIds: seatIds(2) });
    cancelHold(alice, o);
    assert.equal(one("SELECT COUNT(*) n FROM seats WHERE status='held'").n, 0);
    assert.throws(() => cancelHold(bob, o), /not found/i);
  });

  test("events that are not on sale yet, or already started, cannot be held", () => {
    run("UPDATE events SET on_sale_at = ? WHERE id = ?", Date.now() + DAY, ev);
    assert.throws(() => createHold(alice, ev, { seatIds: seatIds(1) }), /not on sale/);
    run("UPDATE events SET on_sale_at = NULL, start_at = ? WHERE id = ?", Date.now() - HOUR, ev);
    assert.throws(() => createHold(alice, ev, { seatIds: seatIds(1) }), /already started/);
  });
});

describe("checkout", () => {
  test("totals include fees and a paid order creates one signed ticket per seat", () => {
    const o = createHold(alice, ev, { seatIds: seatIds(2) });
    const dto = order(o);
    assert.equal(dto.subtotalCents, 10000);
    assert.equal(dto.feeCents, 800 + 300); // 8% plus $1.50 per ticket
    assert.equal(dto.totalCents, 11100);
    payOrder(alice, o, OK);
    const paid = order(o);
    assert.equal(paid.status, "paid");
    assert.equal(paid.tickets.length, 2);
    for (const t of paid.tickets) assert.equal(readToken(t.token), t.code);
    assert.equal(one("SELECT COUNT(*) n FROM seats WHERE status='sold'").n, 2);
    assert.equal(one("SELECT amount_cents a FROM payments WHERE order_id = ? AND kind='charge'", o).a, 11100);
  });

  test("a declined card leaves the hold in place and nothing is sold", () => {
    const o = createHold(alice, ev, { seatIds: seatIds(1) });
    assert.throws(() => payOrder(alice, o, { ...OK, number: "4000000000000002" }), (e) => e.status === 402 && e.code === "card_declined");
    assert.throws(() => payOrder(alice, o, { ...OK, number: "4000000000009995" }), (e) => e.status === 402);
    assert.throws(() => payOrder(alice, o, { ...OK, number: "1234123412341234" }), /not valid/);
    assert.throws(() => payOrder(alice, o, { ...OK, exp: "01/20" }), /expired/);
    assert.equal(one("SELECT status FROM orders WHERE id = ?", o).status, "pending");
    assert.equal(one("SELECT COUNT(*) n FROM tickets").n, 0);
    payOrder(alice, o, OK);
    assert.equal(one("SELECT status FROM orders WHERE id = ?", o).status, "paid");
  });

  test("paying twice never creates duplicate tickets or charges", () => {
    const o = createHold(alice, ev, { seatIds: seatIds(2) });
    payOrder(alice, o, OK);
    payOrder(alice, o, OK);
    assert.equal(one("SELECT COUNT(*) n FROM tickets").n, 2);
    assert.equal(one("SELECT COUNT(*) n FROM payments").n, 1);
  });

  test("nobody can pay for someone else's order", () => {
    const o = createHold(alice, ev, { seatIds: seatIds(1) });
    assert.throws(() => payOrder(bob, o, OK), /not found/i);
  });

  test("promo codes: percent, fixed, limits, expiry and event scope", () => {
    const add = (code, kind, value, extra = {}) =>
      run("INSERT INTO promo_codes(code, kind, value, max_uses, event_id, expires_at, active, created_at) VALUES(?,?,?,?,?,?,1,?)", code, kind, value, extra.max ?? null, extra.event ?? null, extra.exp ?? null, Date.now());
    add("TEN", "percent", 10);
    add("FIVE", "fixed", 500, { max: 1 });
    add("OLD", "percent", 50, { exp: Date.now() - DAY });
    const venueId = one("SELECT venue_id v FROM events WHERE id = ?", ev).v;
    const elsewhere = saveEvent({ title: "Elsewhere", category: "comedy", venueId, startAt: Date.now() + 6 * DAY, doorsAt: Date.now() + 6 * DAY - HOUR, prices: { [seated]: 3000, [ga]: 3000 } }, null);
    add("OTHER", "percent", 50, { event: elsewhere });
    const o = createHold(alice, ev, { seatIds: seatIds(2) });
    applyPromo(alice, o, "ten");
    assert.equal(one("SELECT discount_cents d FROM orders WHERE id = ?", o).d, 1000);
    applyPromo(alice, o, "FIVE");
    assert.equal(one("SELECT discount_cents d FROM orders WHERE id = ?", o).d, 500);
    assert.throws(() => applyPromo(alice, o, "OLD"), /expired/);
    assert.throws(() => applyPromo(alice, o, "OTHER"), /does not apply/);
    assert.throws(() => applyPromo(alice, o, "NOPE"), /not valid/);
    payOrder(alice, o, OK);
    assert.equal(one("SELECT used FROM promo_codes WHERE code='FIVE'").used, 1);
    const o2 = createHold(bob, ev, { seatIds: seatIds(1, seated, 2) });
    assert.throws(() => applyPromo(bob, o2, "FIVE"), /used up/);
  });
});

describe("refunds", () => {
  test("a refund voids the tickets, returns the seats to sale and records the money", () => {
    const o = createHold(alice, ev, { seatIds: seatIds(2) });
    payOrder(alice, o, OK);
    refundOrder(o, { reason: "test", actor: null });
    assert.equal(one("SELECT status FROM orders WHERE id = ?", o).status, "refunded");
    assert.equal(one("SELECT COUNT(*) n FROM tickets WHERE status='void'").n, 2);
    assert.equal(one("SELECT COUNT(*) n FROM seats WHERE status='available' AND section_id = ?", seated).n, 40);
    assert.equal(one("SELECT amount_cents a FROM payments WHERE kind='refund'").a, one("SELECT total_cents t FROM orders WHERE id = ?", o).t);
    assert.throws(() => refundOrder(o, { actor: null }), /Only paid/);
    const code = one("SELECT code FROM tickets LIMIT 1").code;
    assert.equal(scanTicket({ raw: ticketToken(code), eventId: ev, staff }).result, "void");
  });

  test("customers cannot refund inside the cutoff window, or after a ticket was scanned", () => {
    const o = createHold(alice, ev, { seatIds: seatIds(1) });
    payOrder(alice, o, OK);
    scanTicket({ raw: ticketToken(one("SELECT code FROM tickets LIMIT 1").code), eventId: ev, staff });
    assert.throws(() => refundOrder(o, { actor: alice, byCustomer: true }), /scanned/);
    const o2 = createHold(bob, ev, { seatIds: seatIds(1, seated, 2) });
    payOrder(bob, o2, OK);
    run("UPDATE events SET start_at = ? WHERE id = ?", Date.now() + 5 * HOUR, ev);
    assert.throws(() => refundOrder(o2, { actor: bob, byCustomer: true }), /Refunds close/);
    run("UPDATE events SET start_at = ? WHERE id = ?", Date.now() + 5 * DAY, ev);
    refundOrder(o2, { actor: bob, byCustomer: true });
    assert.equal(one("SELECT status FROM orders WHERE id = ?", o2).status, "refunded");
  });

  test("cancelling an event refunds every paid order and releases pending holds", () => {
    payOrder(alice, createHold(alice, ev, { seatIds: seatIds(2) }), OK);
    createHold(bob, ev, { seatIds: seatIds(1, seated, 2) });
    cancelEvent(ev, null);
    assert.equal(one("SELECT status FROM events WHERE id = ?", ev).status, "cancelled");
    assert.equal(one("SELECT COUNT(*) n FROM orders WHERE status='refunded'").n, 1);
    assert.equal(one("SELECT COUNT(*) n FROM orders WHERE status='cancelled'").n, 1);
    assert.equal(one("SELECT COUNT(*) n FROM tickets WHERE status='void'").n, 2);
    assert.equal(one("SELECT COUNT(*) n FROM emails WHERE template='event_cancelled'").n, 1);
  });
});

describe("gate scanning", () => {
  let code;
  beforeEach(() => {
    payOrder(alice, createHold(alice, ev, { seatIds: seatIds(1) }), OK);
    code = one("SELECT code FROM tickets LIMIT 1").code;
  });

  test("a valid ticket gets in once, the second scan is flagged with the first gate", () => {
    const a = scanTicket({ raw: ticketToken(code), eventId: ev, staff, gate: "Gate A" });
    assert.equal(a.result, "valid");
    assert.equal(a.ticket.holderName, "Alice");
    const b = scanTicket({ raw: ticketToken(code), eventId: ev, staff, gate: "Gate B" });
    assert.equal(b.result, "already_used");
    assert.equal(b.gate, "Gate A");
    assert.equal(all("SELECT result FROM scans ORDER BY id").map((r) => r.result).join(), "valid,already_used");
  });

  test("forged, altered and unknown codes are rejected", () => {
    assert.equal(scanTicket({ raw: `ENC1.${code}.AAAAAAAAAAAAAAAA`, eventId: ev, staff }).result, "invalid");
    assert.equal(scanTicket({ raw: code, eventId: ev, staff }).result, "invalid");
    assert.equal(scanTicket({ raw: "hello", eventId: ev, staff }).result, "invalid");
    assert.equal(scanTicket({ raw: ticketToken("ZZZZZZZZZZ"), eventId: ev, staff }).result, "invalid");
    assert.equal(one("SELECT status FROM tickets WHERE code = ?", code).status, "valid");
  });

  test("a ticket for another event is not accepted at this gate", () => {
    const venueId = one("SELECT venue_id v FROM events WHERE id = ?", ev).v;
    const other = saveEvent({ title: "Other", category: "comedy", venueId, startAt: Date.now() + 5 * DAY, doorsAt: Date.now() + 5 * DAY - HOUR, prices: { [seated]: 3000, [ga]: 3000 } }, null);
    assert.equal(scanTicket({ raw: ticketToken(code), eventId: other, staff }).result, "wrong_event");
    assert.equal(one("SELECT status FROM tickets WHERE code = ?", code).status, "valid");
  });
});

test("people on the waiting list are e-mailed once when a sold-out show gets a seat back", () => {
  const [one1] = seatIds(1);
  const o = createHold(alice, ev, { seatIds: [one1] });
  run("UPDATE seats SET status='blocked' WHERE event_id = ? AND id != ? AND status='available'", ev, one1); // nothing else is left to buy
  joinWaitlist(bob.id, ev);
  assert.equal(eventStats([ev]).get(ev).available, 0);
  assert.equal(one("SELECT COUNT(*) n FROM emails WHERE template='waitlist'").n, 0);
  cancelHold(alice, o);
  assert.equal(one("SELECT COUNT(*) n FROM emails WHERE template='waitlist'").n, 1);
  createHold(alice, ev, { seatIds: [one1] });
  cancelHold(alice, one("SELECT id FROM orders WHERE status='pending'").id);
  assert.equal(one("SELECT COUNT(*) n FROM emails WHERE template='waitlist'").n, 1); // told once, not on every release
});

test("standing capacity: tickets run out exactly at the capacity", () => {
  const people = Array.from({ length: 5 }, (_, i) => user(`p${i}@example.com`, `P${i}`));
  for (const p of people.slice(0, 3)) createHold(p, ev, { ga: [{ sectionId: ga, qty: 6 }] });
  assert.throws(() => createHold(people[3], ev, { ga: [{ sectionId: ga, qty: 3 }] }), (e) => e.status === 409);
  createHold(people[3], ev, { ga: [{ sectionId: ga, qty: 2 }] });
  assert.equal(eventStats([ev]).get(ev).available, 40);
});

test("the demo seed produces a consistent history", async () => {
  const { seedDemo } = await import("../src/seed.js");
  init(":memory:");
  resetSettingsCache();
  seedDemo({});
  assert.equal(one("SELECT COUNT(*) n FROM seats s WHERE s.status='sold' AND NOT EXISTS (SELECT 1 FROM tickets t WHERE t.seat_id = s.id)").n, 0);
  assert.equal(one("SELECT COUNT(*) n FROM (SELECT seat_id FROM tickets WHERE status != 'void' GROUP BY seat_id HAVING COUNT(*) > 1)").n, 0);
  assert.equal(one("SELECT COUNT(*) n FROM seats WHERE status='held'").n, 0);
  const net = one("SELECT COALESCE(SUM(CASE WHEN kind='charge' THEN amount_cents ELSE -amount_cents END),0) n FROM payments").n;
  const paid = one("SELECT COALESCE(SUM(total_cents),0) n FROM orders WHERE status='paid'").n;
  assert.equal(net, paid);
  assert.ok(one("SELECT COUNT(*) n FROM events WHERE status='published'").n >= 18);
  assert.ok(one("SELECT COUNT(*) n FROM tickets t JOIN orders o ON o.id = t.order_id JOIN users u ON u.id = o.user_id WHERE u.email='customer@encore.demo'").n >= 5);
});
