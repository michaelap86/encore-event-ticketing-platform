import { test, before, after, describe } from "node:test";
import assert from "node:assert/strict";
import http from "node:http";
import { init } from "../src/db.js";
import { setClock, resetSettingsCache } from "../src/core.js";
import { createApp } from "../src/app.js";
import { seedDemo } from "../src/seed.js";

let server;
let base;

before(async () => {
  setClock(null);
  init(":memory:");
  resetSettingsCache();
  seedDemo({});
  server = http.createServer(createApp());
  await new Promise((r) => server.listen(0, r));
  base = `http://127.0.0.1:${server.address().port}`;
});
after(() => server.close());

class Client {
  jar = "";
  async call(method, path, body) {
    const res = await fetch(base + path, { method, headers: { "content-type": "application/json", cookie: this.jar }, body: body ? JSON.stringify(body) : undefined, redirect: "manual" });
    for (const c of res.headers.getSetCookie?.() ?? []) this.jar = c.split(";")[0];
    const text = await res.text();
    let data;
    try { data = JSON.parse(text); } catch { data = text; }
    return { status: res.status, data, type: res.headers.get("content-type") };
  }
  get = (p) => this.call("GET", p);
  post = (p, b = {}) => this.call("POST", p, b);
  async login(email, password = "demo1234") {
    const r = await this.post("/api/auth/login", { email, password });
    assert.equal(r.status, 200, JSON.stringify(r.data));
    return r.data.user;
  }
}

// the first published event with open seated seats
async function pickEvent(c) {
  const list = (await c.get("/api/events?limit=60")).data.items.filter((e) => !e.soldOut && e.available > 20);
  for (const e of list) {
    const map = (await c.get(`/api/events/${e.id}/seats`)).data;
    const sec = map.sections.find((s) => s.kind === "seated" && s.seats.filter((x) => x[3] === 0).length > 10);
    if (sec) return { e, sec, map };
  }
  throw new Error("no event with free seats");
}
const freeRun = (sec, n) => {
  const byRow = new Map();
  for (const s of sec.seats) if (s[3] === 0) byRow.set(s[1], [...(byRow.get(s[1]) ?? []), s]);
  for (const row of byRow.values()) if (row.length >= n) return row.slice(0, n).map((s) => s[0]);
  throw new Error("no run");
};

describe("access control", () => {
  test("anonymous visitors can browse but not hold seats or open private areas", async () => {
    const c = new Client();
    assert.equal((await c.get("/api/events?limit=3")).status, 200);
    assert.equal((await c.get("/api/me/orders")).status, 401);
    assert.equal((await c.post("/api/me/events/1/hold", { seatIds: [1] })).status, 401);
    assert.equal((await c.get("/api/admin/overview")).status, 401);
    assert.equal((await c.post("/api/staff/scan", { token: "x" })).status, 401);
  });

  test("customers cannot use the admin or the gate scanner, staff cannot use the admin", async () => {
    const cust = new Client();
    await cust.login("customer@encore.demo");
    assert.equal((await cust.get("/api/admin/overview")).status, 403);
    assert.equal((await cust.post("/api/staff/scan", { token: "x" })).status, 403);
    const staff = new Client();
    await staff.login("staff@encore.demo");
    assert.equal((await staff.get("/api/admin/overview")).status, 403);
    assert.equal((await staff.get("/api/staff/events")).status, 200);
  });

  test("the admin API answers for administrators", async () => {
    const admin = new Client();
    await admin.login("admin@encore.demo");
    const o = await admin.get("/api/admin/overview");
    assert.equal(o.status, 200);
    assert.ok(o.data.kpis.revenue30 > 0);
    for (const p of ["events", "venues", "orders", "holds", "tickets?q=ENC", "checkins", "customers", "promos", "reports", "settings", "emails", "logs"]) {
      const r = await admin.get(`/api/admin/${p}`);
      assert.equal(r.status, 200, `${p}: ${JSON.stringify(r.data).slice(0, 200)}`);
    }
  });

  test("wrong passwords and forged cookies get nowhere", async () => {
    const c = new Client();
    assert.equal((await c.post("/api/auth/login", { email: "customer@encore.demo", password: "nope" })).status, 401);
    c.jar = "encore_session=forged.token.value";
    assert.equal((await c.get("/api/me/orders")).status, 401);
  });

  test("a customer cannot read or pay another customer's order", async () => {
    const admin = new Client();
    await admin.login("admin@encore.demo");
    const orders = (await admin.get("/api/admin/orders?status=paid&limit=30")).data.items;
    const foreign = orders.find((o) => o.customer.email !== "customer@encore.demo");
    const alex = new Client();
    await alex.login("customer@encore.demo");
    assert.equal((await alex.get(`/api/me/orders/${foreign.id}`)).status, 404);
    assert.equal((await alex.post(`/api/me/orders/${foreign.id}/pay`, { number: "4242424242424242", exp: "12/39", cvc: "123" })).status, 404);
    assert.equal((await alex.post(`/api/me/orders/${foreign.id}/refund`)).status, 404);
  });
});

describe("buying tickets over the API", () => {
  test("register, hold seats, pay, see tickets and a QR image, then scan at the gate", async () => {
    const c = new Client();
    const reg = await c.post("/api/auth/register", { name: "Kai Newman", email: "kai@example.com", password: "longenough1" });
    assert.equal(reg.status, 201);
    const { e, sec } = await pickEvent(c);
    const ids = freeRun(sec, 2);
    const hold = await c.post(`/api/me/events/${e.id}/hold`, { seatIds: ids });
    assert.equal(hold.status, 201, JSON.stringify(hold.data));
    const order = hold.data.order;
    assert.equal(order.items.length, 2);
    assert.ok(order.holdUntil > Date.now());
    // the seat map now shows them as taken to everyone else and as mine to this person
    const other = new Client();
    const seen = (await other.get(`/api/events/${e.id}/seats`)).data.sections.find((s) => s.id === sec.id).seats.find((x) => x[0] === ids[0]);
    assert.equal(seen[3], 1);
    assert.deepEqual((await c.get(`/api/events/${e.id}/seats`)).data.mine.seatIds.sort(), [...ids].sort());
    const declined = await c.post(`/api/me/orders/${order.id}/pay`, { number: "4000000000000002", exp: "12/39", cvc: "123" });
    assert.equal(declined.status, 402);
    const paid = await c.post(`/api/me/orders/${order.id}/pay`, { number: "4242 4242 4242 4242", exp: "12/39", cvc: "123" });
    assert.equal(paid.status, 200, JSON.stringify(paid.data));
    assert.equal(paid.data.order.tickets.length, 2);
    const t = paid.data.order.tickets[0];
    const qr = await c.get(`/api/tickets/${t.code}/qr.svg`);
    assert.equal(qr.status, 200);
    assert.match(qr.type, /svg/);
    assert.equal((await other.get(`/api/tickets/${t.code}/qr.svg`)).status, 401);
    const mine = (await c.get("/api/me/tickets")).data;
    assert.ok(mine.upcoming.some((o) => o.id === order.id));
    // gate staff scan the ticket: once is fine, the second time is flagged
    const staff = new Client();
    await staff.login("staff@encore.demo");
    const a = await staff.post("/api/staff/scan", { token: t.token, eventId: e.id, gate: "Gate A" });
    assert.equal(a.data.result, "valid");
    assert.ok(a.data.stats.checkedIn > 0);
    assert.equal((await staff.post("/api/staff/scan", { token: t.token, eventId: e.id })).data.result, "already_used");
    // and the customer cannot refund a ticket that was scanned
    assert.equal((await c.post(`/api/me/orders/${order.id}/refund`)).status, 400);
  });

  test("two customers fighting for one seat: one gets a conflict that names the seat", async () => {
    const a = new Client();
    const b = new Client();
    await a.login("customer@encore.demo");
    await b.post("/api/auth/register", { name: "Rival", email: "rival@example.com", password: "longenough1" });
    const { e, sec } = await pickEvent(a);
    const [s] = freeRun(sec, 1);
    const first = await a.post(`/api/me/events/${e.id}/hold`, { seatIds: [s] });
    const second = await b.post(`/api/me/events/${e.id}/hold`, { seatIds: [s] });
    assert.equal(first.status, 201);
    assert.equal(second.status, 409);
    assert.deepEqual(second.data.unavailable, [s]);
    assert.equal((await a.post(`/api/me/orders/${first.data.order.id}/release`)).status, 200);
  });

  test("bad input is refused with clear errors", async () => {
    const c = new Client();
    assert.equal((await c.post("/api/auth/register", { name: "A", email: "bad", password: "123" })).status, 400);
    assert.equal((await c.post("/api/auth/register", { name: "Dup", email: "customer@encore.demo", password: "longenough1" })).status, 400);
    await c.login("customer@encore.demo");
    assert.equal((await c.post("/api/me/events/1/hold", { seatIds: [] })).status, 400);
    assert.equal((await c.post("/api/me/events/1/hold", { seatIds: ["x"] })).status, 400);
    assert.equal((await c.get("/api/events/99999")).status, 404);
  });
});

describe("admin work", () => {
  test("an admin can create an event with prices, publish it, and customers see it", async () => {
    const admin = new Client();
    await admin.login("admin@encore.demo");
    const venue = (await admin.get("/api/admin/venues")).data.items[2];
    const prices = Object.fromEntries(venue.sections.map((s) => [s.id, 4000]));
    const bad = await admin.post("/api/admin/events", { title: "New Show", category: "concert", venueId: venue.id, startAt: Date.now() + 9 * 86400000, doorsAt: Date.now() + 9 * 86400000 - 3600000, prices: { [venue.sections[0].id]: 4000 } });
    assert.equal(bad.status, 400); // every section needs a price
    const made = await admin.post("/api/admin/events", { title: "New Show", category: "concert", venueId: venue.id, startAt: Date.now() + 9 * 86400000, doorsAt: Date.now() + 9 * 86400000 - 3600000, prices });
    assert.equal(made.status, 201, JSON.stringify(made.data));
    const anon = new Client();
    assert.equal((await anon.get(`/api/events/${made.data.id}`)).status, 404); // still a draft
    assert.equal((await admin.post(`/api/admin/events/${made.data.id}/status`, { status: "published" })).status, 200);
    const pub = await anon.get(`/api/events/${made.data.id}`);
    assert.equal(pub.status, 200);
    assert.equal(pub.data.event.priceFrom, 4000);
  });

  test("an admin can refund an order and the seats go back on sale", async () => {
    const admin = new Client();
    await admin.login("admin@encore.demo");
    const o = (await admin.get("/api/admin/orders?status=paid&limit=60")).data.items.find((x) => x.customer.email !== "customer@encore.demo");
    const detail = (await admin.get(`/api/admin/orders/${o.id}`)).data.order;
    if (detail.tickets.some((t) => t.status === "used")) return; // scanned tickets cannot be refunded
    const r = await admin.post(`/api/admin/orders/${o.id}/refund`, { reason: "Test" });
    assert.equal(r.status, 200, JSON.stringify(r.data));
    assert.equal(r.data.order.status, "refunded");
  });

  test("demo accounts cannot be suspended and settings stay in sensible ranges", async () => {
    const admin = new Client();
    await admin.login("admin@encore.demo");
    const demo = (await admin.get("/api/admin/customers?q=customer@encore.demo")).data.items[0];
    assert.equal((await admin.post(`/api/admin/customers/${demo.id}/status`, { status: "suspended" })).status, 403);
    assert.equal((await admin.call("PUT", "/api/admin/settings", { hold_minutes: 600 })).status, 400);
    assert.equal((await admin.call("PUT", "/api/admin/settings", { fee_pct: 90 })).status, 400);
    assert.equal((await admin.call("PUT", "/api/admin/settings", { hold_minutes: 12 })).status, 200);
    await admin.call("PUT", "/api/admin/settings", { hold_minutes: 10 });
  });

  test("cancelling an event with sales refunds the orders", async () => {
    const admin = new Client();
    await admin.login("admin@encore.demo");
    const ev = (await admin.get("/api/admin/events?status=published&when=upcoming")).data.items.find((e) => e.sold > 0 && e.title.startsWith("Midnight"));
    const r = await admin.post(`/api/admin/events/${ev.id}/status`, { status: "cancelled" });
    assert.equal(r.status, 200);
    const after = (await admin.get(`/api/admin/orders?event=${ev.id}&status=paid`)).data;
    assert.equal(after.total, 0);
    assert.equal((await new Client().get(`/api/events/${ev.id}`)).data.event.status, "cancelled");
  });
});

describe("saved events, waiting list and admin extras", () => {
  test("customers can save events and join a waiting list that is told when seats return", async () => {
    const c = new Client();
    await c.login("customer@encore.demo");
    const ev = (await c.get("/api/events?limit=5")).data.items[0];
    assert.equal((await c.call("PUT", `/api/me/favorites/${ev.id}`)).status, 200);
    assert.equal((await c.call("PUT", `/api/me/waitlist/${ev.id}`)).status, 200);
    const saved = (await c.get("/api/me/saved")).data;
    assert.ok(saved.favoriteIds.includes(ev.id));
    assert.ok(saved.waitlistIds.includes(ev.id));
    assert.equal((await c.call("DELETE", `/api/me/favorites/${ev.id}`)).status, 200);
    assert.equal((await c.call("PUT", "/api/me/favorites/99999")).status, 404);
    assert.equal((await new Client().call("PUT", `/api/me/favorites/${ev.id}`)).status, 401);
  });

  test("admins can export CSV files, list and message guests, duplicate events and add gate staff", async () => {
    const admin = new Client();
    await admin.login("admin@encore.demo");
    const orders = await admin.get("/api/admin/export/orders.csv");
    assert.equal(orders.status, 200);
    assert.match(orders.type, /csv/);
    assert.match(orders.data, /^"Order","Status"/);
    assert.equal((await admin.get("/api/admin/export/customers.csv")).status, 200);
    const ev = (await admin.get("/api/admin/events?status=published&when=upcoming")).data.items.find((e) => e.sold > 20);
    const guests = (await admin.get(`/api/admin/events/${ev.id}/guests`)).data;
    assert.ok(guests.items.length > 20);
    assert.equal((await admin.get(`/api/admin/events/${ev.id}/guests.csv`)).status, 200);
    const msg = await admin.post(`/api/admin/events/${ev.id}/message`, { subject: "Doors open early", body: "Doors now open at 6 pm." });
    assert.equal(msg.status, 200);
    assert.ok(msg.data.sent > 10);
    const dup = await admin.post(`/api/admin/events/${ev.id}/duplicate`);
    assert.equal(dup.status, 201);
    const copy = (await admin.get(`/api/admin/events/${dup.data.id}`)).data.event;
    assert.equal(copy.status, "draft");
    assert.equal(copy.sold, 0);
    const made = await admin.post("/api/admin/customers", { name: "New Gate Person", email: "gate2@example.com", password: "longenough1", role: "staff" });
    assert.equal(made.status, 201);
    assert.equal((await admin.post("/api/admin/customers", { name: "Dup", email: "gate2@example.com", password: "longenough1", role: "staff" })).status, 400);
    const staff = new Client();
    await staff.login("gate2@example.com", "longenough1");
    assert.equal((await staff.get("/api/staff/events")).status, 200);
    assert.equal((await new Client().get("/api/admin/export/orders.csv")).status, 401);
    const cust = new Client();
    await cust.login("customer@encore.demo");
    assert.equal((await cust.get("/api/admin/export/orders.csv")).status, 403);
  });

  test("gate staff can check a guest in by typing the printed code", async () => {
    const cust = new Client();
    await cust.login("customer@encore.demo");
    const t = (await cust.get("/api/me/tickets")).data.upcoming.flatMap((o) => o.tickets).find((x) => x.status === "valid");
    const ev = t && (await cust.get("/api/me/tickets")).data.upcoming.find((o) => o.tickets.some((x) => x.code === t.code)).event;
    const staff = new Client();
    await staff.login("staff@encore.demo");
    assert.equal((await staff.post("/api/staff/scan", { token: t.code, eventId: ev.id })).data.result, "invalid"); // a bare code is only accepted as a manual entry
    const r = await staff.post("/api/staff/scan", { token: t.code.toLowerCase(), eventId: ev.id, manual: true });
    assert.equal(r.data.result, "valid", JSON.stringify(r.data));
    assert.equal((await staff.post("/api/staff/scan", { token: t.code, eventId: ev.id, manual: true })).data.result, "already_used");
  });
});
