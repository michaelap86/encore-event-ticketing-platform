// Builds the demo: venues, events and a realistic sales history by running the real booking code at past times.
import { one, all, run, tx } from "./db.js";
import { now, setClock, resetSettingsCache, DAY, HOUR, MIN, logActivity } from "./core.js";
import { hashPassword } from "./auth.js";
import { VENUES, EVENTS, CUSTOMER_NAMES, CITIES } from "./catalog.js";
import { createVenue, saveSection, saveEvent, setEventStatus } from "./events.js";
import { createHold, payOrder, applyPromo, refundOrder, cancelEvent, scanTicket, expireHolds, ticketToken } from "./booking.js";

// small deterministic random generator so a reset always gives the same demo
function rng(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const TABLES = ["favorites", "waitlist", "scans", "payments", "tickets", "orders", "promo_codes", "seats", "event_prices", "events", "sections", "venues", "emails", "activity_logs", "settings", "users"];
function wipe() {
  for (const t of TABLES) run(`DELETE FROM ${t}`);
  run("DELETE FROM sqlite_sequence");
}

const CARDS = ["4242424242424242", "5555555555554444", "4012888888881881", "5105105105105100"];

// The whole demo is built in one transaction: it appears completely or not at all, and it is much faster.
export function seedDemo(options = {}) {
  try {
    return tx(() => buildDemo(options));
  } finally {
    setClock(null);
  }
}

function buildDemo({ adminPassword = null } = {}) {
  const realNow = Date.now();
  wipe();
  resetSettingsCache();
  setClock(realNow);
  const rand = rng(20260612);
  const pick = (arr) => arr[Math.floor(rand() * arr.length)];
  const demoHash = hashPassword("demo1234");
  const insUser = (email, name, role, extra = {}) =>
    Number(run("INSERT INTO users(email, name, password_hash, role, city, is_demo, created_at) VALUES(?,?,?,?,?,?,?)", email, name, extra.hash ?? demoHash, role, extra.city ?? pick(CITIES), extra.demo ? 1 : 0, extra.at ?? realNow - Math.floor(rand() * 90) * DAY).lastInsertRowid);

  // people ---------------------------------------------------------------
  const demoCustomer = insUser("customer@encore.demo", "Alex Morgan", "customer", { demo: 1, city: "Austin", at: realNow - 60 * DAY });
  const demoStaff = insUser("staff@encore.demo", "Gate Staff", "staff", { demo: 1, city: "Austin", at: realNow - 80 * DAY });
  const demoAdmin = insUser("admin@encore.demo", "Admin Demo", "admin", { demo: 1, city: "Austin", at: realNow - 120 * DAY });
  if (adminPassword) insUser("admin@encore.app", "Operations Admin", "admin", { hash: hashPassword(adminPassword), city: "Austin", at: realNow - 120 * DAY });
  const customers = [];
  for (const [i, name] of CUSTOMER_NAMES.entries()) {
    const email = `${name.toLowerCase().replace(/[^a-z]+/g, ".")}@example.com`;
    customers.push(insUser(email, name, "customer", { at: realNow - (5 + Math.floor(rand() * 85)) * DAY }));
    if (i === 6) run("UPDATE users SET status='suspended' WHERE email = ?", email);
  }
  const buyers = customers.filter((id) => one("SELECT status FROM users WHERE id = ?", id).status === "active");
  const asUser = (id) => one("SELECT * FROM users WHERE id = ?", id);

  // venues and events ----------------------------------------------------
  const venueIds = [];
  const sectionIds = [];
  for (const v of VENUES) {
    const vid = createVenue({ name: v.name, city: v.city, address: v.address, description: v.description, stageLabel: v.stageLabel, hue: v.hue }, null);
    venueIds.push(vid);
    sectionIds.push(v.sections.map((s, i) => saveSection(vid, { ...s, sort: i })));
  }
  const today = Math.floor(realNow / DAY) * DAY;
  const created = [];
  for (const ev of EVENTS) {
    const vi = ev.v;
    const startAt = today + Math.round(ev.d * DAY) + Math.round(ev.h * HOUR);
    const prices = {};
    VENUES[vi].sections.forEach((s, i) => (prices[sectionIds[vi][i]] = Math.max(1500, Math.round((s.price * ev.mult) / 500) * 500)));
    const id = saveEvent({
      title: ev.title, artist: ev.artist, category: ev.category, description: ev.desc, venueId: venueIds[vi],
      startAt, doorsAt: startAt - 90 * MIN, hue: ev.hue, hue2: ev.hue2, motif: ev.motif, featured: !!ev.featured, maxPerOrder: 6,
      onSaleAt: ev.presaleDays ? realNow + ev.presaleDays * DAY : null, prices,
    }, null);
    if (!ev.draft) setEventStatus(id, "published", null);
    created.push({ ...ev, id, startAt });
  }
  // an event that starts in a few hours, so the gate scanner has something to do
  const tonight = created.find((e) => e.title === "Lunar Drive");
  run("UPDATE events SET start_at = ?, doors_at = ? WHERE id = ?", realNow + 3 * HOUR, realNow - 30 * MIN, tonight.id);
  tonight.startAt = realNow + 3 * HOUR;

  // promo codes -----------------------------------------------------------
  const promo = (code, kind, value, extra = {}) =>
    Number(run("INSERT INTO promo_codes(code, kind, value, max_uses, event_id, expires_at, active, created_at) VALUES(?,?,?,?,?,?,?,?)", code, kind, value, extra.max ?? null, extra.event ?? null, extra.exp ?? null, extra.active ?? 1, realNow - 30 * DAY).lastInsertRowid);
  promo("WELCOME10", "percent", 10);
  promo("EARLYBIRD", "fixed", 1000, { max: 500 });
  promo("VELVET15", "percent", 15, { event: created.find((e) => e.title === "Swan Lake Reimagined").id });
  promo("SUMMER25", "percent", 25, { exp: realNow - 20 * DAY, active: 0 });

  // sales history ---------------------------------------------------------
  const promoCodes = ["WELCOME10", "EARLYBIRD", "WELCOME10", "WELCOME10"];
  for (const ev of created) {
    if (ev.draft || !ev.fill) continue;
    const sellable = one("SELECT COUNT(*) n FROM seats WHERE event_id = ?", ev.id).n;
    const target = Math.floor(sellable * ev.fill);
    const saleStart = Math.max(ev.startAt - 62 * DAY, realNow - 58 * DAY);
    const saleEnd = Math.min(realNow, ev.startAt - 2 * HOUR);
    const secs = all("SELECT s.id, s.kind, s.rows, s.cols FROM sections s WHERE s.venue_id = ? ORDER BY s.sort", venueIds[ev.v]);
    // demand weights: cheaper and floor sections sell first
    const weights = secs.map((s) => (s.kind === "ga" ? 2.2 : 1) * s.cols * Math.max(s.rows, 1) ** 0.5);
    const total = weights.reduce((a, b) => a + b, 0);
    const chooseSection = () => {
      let r = rand() * total;
      for (let i = 0; i < secs.length; i++) if ((r -= weights[i]) <= 0) return secs[i];
      return secs[secs.length - 1];
    };
    let sold = 0;
    let guard = 0;
    while (sold < target && guard++ < 9000) {
      // a launch rush, steady sales with a weekend lift, and a last-minute rush before the show
      const roll = rand();
      let t;
      if (roll < 0.16) t = saleStart + rand() * Math.min(2 * DAY, saleEnd - saleStart);
      else if (roll < 0.36) t = saleEnd - rand() * Math.min((ev.startAt < realNow ? 3 : 12) * DAY, saleEnd - saleStart);
      else t = saleStart + rand() ** 0.75 * (saleEnd - saleStart);
      const dow = new Date(t).getUTCDay();
      if ((dow === 0 || dow === 6) === false && rand() < 0.25) continue; // weekends sell a little more
      t = Math.round(t);
      setClock(t);
      const user = asUser(buyers[Math.floor(rand() ** 1.5 * buyers.length)]);
      const count = 1 + Math.floor(rand() * rand() * 6);
      const sec = chooseSection();
      let orderId;
      try {
        if (sec.kind === "ga") orderId = createHold(user, ev.id, { ga: [{ sectionId: sec.id, qty: count }] });
        else {
          const row = 1 + Math.floor(rand() * sec.rows);
          const free = all("SELECT id, seat_no FROM seats WHERE event_id = ? AND section_id = ? AND row_no = ? AND status='available' ORDER BY seat_no", ev.id, sec.id, row);
          if (free.length < count) continue;
          const start = Math.floor(rand() * (free.length - count + 1));
          const run1 = free.slice(start, start + count);
          if (run1[run1.length - 1].seat_no - run1[0].seat_no !== count - 1) continue;
          orderId = createHold(user, ev.id, { seatIds: run1.map((s) => s.id) });
        }
        if (rand() < 0.16) {
          try { applyPromo(user, orderId, ev.title === "Swan Lake Reimagined" && rand() < 0.5 ? "VELVET15" : pick(promoCodes)); } catch { /* promo not valid for this order */ }
        }
        setClock(t + Math.round((40 + rand() * 300) * 1000));
        payOrder(user, orderId, { number: pick(CARDS), exp: "12/32", cvc: "123" });
        sold += count;
      } catch {
        /* seats taken in the meantime: try again */
      }
    }
    // a show that is completely sold out: buy whatever single seats are left
    if (ev.fill >= 1) {
      const rest = all("SELECT s.id FROM seats s WHERE s.event_id = ? AND s.status = 'available' ORDER BY s.id", ev.id);
      for (const r of rest) {
        setClock(saleEnd - Math.round(rand() * 2 * DAY));
        try {
          const oid = createHold(asUser(buyers[Math.floor(rand() ** 1.5 * buyers.length)]), ev.id, { seatIds: [r.id] });
          setClock(now() + 60_000);
          payOrder(asUser(one("SELECT user_id u FROM orders WHERE id = ?", oid).u), oid, { number: pick(CARDS), exp: "12/32", cvc: "123" });
        } catch { /* a standing place: handled below */ }
      }
      for (const g of all("SELECT s.id, (SELECT COUNT(*) FROM seats x WHERE x.section_id = s.id AND x.event_id = ? AND x.status='available') n FROM sections s WHERE s.venue_id = ? AND s.kind='ga'", ev.id, venueIds[ev.v])) {
        for (let left = g.n; left > 0; left -= 4) {
          setClock(saleEnd - Math.round(rand() * 2 * DAY));
          try {
            const oid = createHold(asUser(buyers[Math.floor(rand() ** 1.5 * buyers.length)]), ev.id, { ga: [{ sectionId: g.id, qty: Math.min(4, left) }] });
            setClock(now() + 60_000);
            payOrder(asUser(one("SELECT user_id u FROM orders WHERE id = ?", oid).u), oid, { number: pick(CARDS), exp: "12/32", cvc: "123" });
          } catch { /* ignore */ }
        }
      }
    }
    // abandoned checkouts feed the funnel report
    const abandoned = Math.floor(sold / 7);
    for (let i = 0; i < abandoned; i++) {
      const t = Math.round(saleStart + rand() * (saleEnd - saleStart));
      setClock(t);
      const sec = secs.find((s) => s.kind === "seated") ?? secs[0];
      const free = all("SELECT id FROM seats WHERE event_id = ? AND section_id = ? AND status='available' LIMIT 2 OFFSET ?", ev.id, sec.id, Math.floor(rand() * 20));
      if (free.length < 2 || sec.kind === "ga") continue;
      try { createHold(asUser(buyers[Math.floor(rand() ** 1.5 * buyers.length)]), ev.id, { seatIds: free.map((s) => s.id) }); setClock(t + 11 * MIN); expireHolds(); } catch { /* ignore */ }
    }
  }

  // page views follow sales
  for (const ev of created) run("UPDATE events SET views = ? WHERE id = ?", Math.round(150 + (one("SELECT COUNT(*) n FROM tickets WHERE event_id = ?", ev.id).n * (5 + rand() * 6))), ev.id);

  // refunds, a cancelled event and gate scans ---------------------------------
  const soldOutIds = new Set(created.filter((e) => e.fill >= 1).map((e) => e.id));
  const paid = all("SELECT o.id, o.event_id, o.paid_at, e.start_at FROM orders o JOIN events e ON e.id = o.event_id WHERE o.status='paid' AND e.start_at > ? ORDER BY o.id", realNow).filter((o) => !soldOutIds.has(o.event_id));
  for (const o of paid) {
    if (rand() < 0.035) {
      setClock(Math.min(o.paid_at + Math.floor(rand() * 3 * DAY), realNow));
      try { refundOrder(o.id, { reason: pick(["Change of plans", "Duplicate purchase", "Cannot attend"]), actor: null }); } catch { /* ignore */ }
    }
  }
  setClock(realNow);
  const cancelled = created.find((e) => e.cancelled);
  if (cancelled) cancelEvent(cancelled.id, null);

  // past events and the show that opens tonight have checked-in guests
  const scanEvents = created.filter((e) => e.startAt < realNow || e === tonight);
  for (const ev of scanEvents) {
    const tickets = all("SELECT t.* FROM tickets t WHERE t.event_id = ? AND t.status = 'valid'", ev.id);
    const doors = ev === tonight ? realNow - 30 * MIN : ev.startAt - 90 * MIN;
    const rate = ev === tonight ? 0.42 : 0.9;
    const gates = ["Gate A", "Gate B", "VIP entrance"];
    for (const t of tickets) {
      if (rand() > rate) continue;
      setClock(doors + Math.round(rand() * (ev === tonight ? 25 * MIN : 80 * MIN)));
      scanTicket({ raw: ticketToken(t.code), eventId: ev.id, staff: asUser(demoStaff), gate: pick(gates) });
    }
  }
  setClock(realNow);

  // the demo customer owns a few tickets of their own
  const mine = [
    [tonight.id, [{ kind: "ga", qty: 2 }]],
    [created.find((e) => e.title === "Midnight Static: Live").id, [{ kind: "seat", count: 2 }]],
    [created.find((e) => e.title === "The Last Lighthouse").id, [{ kind: "seat", count: 3 }]],
    [created.find((e) => e.title === "Lights Out Tour").id, [{ kind: "seat", count: 2 }]],
  ];
  for (const [eventId, parts] of mine) {
    const ev = created.find((e) => e.id === eventId);
    setClock(Math.min(realNow - 3 * DAY, ev.startAt - 6 * HOUR));
    for (const p of parts) {
      let id = null;
      if (p.kind === "ga") {
        const ga = all("SELECT id FROM sections WHERE venue_id = ? AND kind='ga'", venueIds[ev.v])[0];
        id = createHold(asUser(demoCustomer), eventId, { ga: [{ sectionId: ga.id, qty: p.qty }] });
      } else {
        const row = all("SELECT row_no, section_id FROM seats WHERE event_id = ? AND status='available' AND section_id IN (SELECT id FROM sections WHERE kind='seated') GROUP BY section_id, row_no HAVING COUNT(*) >= ? ORDER BY section_id DESC, row_no DESC LIMIT 1", eventId, p.count)[0];
        const seats = all("SELECT id FROM seats WHERE event_id = ? AND section_id = ? AND row_no = ? AND status='available' ORDER BY seat_no LIMIT ?", eventId, row.section_id, row.row_no, p.count);
        id = createHold(asUser(demoCustomer), eventId, { seatIds: seats.map((s) => s.id) });
      }
      setClock(now() + 60_000);
      payOrder(asUser(demoCustomer), id, { number: "4242424242424242", exp: "12/32", cvc: "123" });
    }
  }
  // the past show is scanned for the demo customer too
  const pastEv = created.find((e) => e.title === "Lights Out Tour");
  for (const t of all("SELECT t.* FROM tickets t JOIN orders o ON o.id = t.order_id WHERE o.user_id = ? AND t.event_id = ? AND t.status='valid'", demoCustomer, pastEv.id)) {
    setClock(pastEv.startAt - 70 * MIN);
    scanTicket({ raw: ticketToken(t.code), eventId: pastEv.id, staff: asUser(demoStaff), gate: "Gate A" });
  }

  setClock(null);
  logActivity({ id: demoAdmin, name: "Admin Demo" }, "demo.seeded", "system", null, {});
  return { users: one("SELECT COUNT(*) n FROM users").n, events: created.length, orders: one("SELECT COUNT(*) n FROM orders WHERE status='paid'").n, tickets: one("SELECT COUNT(*) n FROM tickets").n };
}

