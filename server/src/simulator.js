// Keeps the public demo alive: made-up customers hold and buy seats, so visitors see the map change in real time.
import { one, all } from "./db.js";
import { now } from "./core.js";
import { createHold, payOrder, cancelHold } from "./booking.js";

const rnd = (a, b) => a + Math.floor(Math.random() * (b - a + 1));

function step() {
  const events = all("SELECT id FROM events WHERE status='published' AND start_at > ? AND (on_sale_at IS NULL OR on_sale_at <= ?)", now(), now());
  if (!events.length) return;
  const ev = events[rnd(0, events.length - 1)];
  const left = one("SELECT SUM(CASE WHEN status='available' THEN 1 ELSE 0 END) a, COUNT(*) n FROM seats WHERE event_id = ?", ev.id);
  if (!left.n || left.a / left.n < 0.1) return; // never sell the demo out
  const user = one("SELECT * FROM users WHERE role='customer' AND is_demo = 0 AND status='active' ORDER BY RANDOM() LIMIT 1");
  if (!user) return;
  const count = rnd(1, 3);
  const secs = all("SELECT id, kind FROM sections WHERE venue_id = (SELECT venue_id FROM events WHERE id = ?)", ev.id);
  const sec = secs[rnd(0, secs.length - 1)];
  let orderId;
  try {
    if (sec.kind === "ga") orderId = createHold(user, ev.id, { ga: [{ sectionId: sec.id, qty: count }] });
    else {
      const rows = all("SELECT row_no FROM seats WHERE event_id = ? AND section_id = ? AND status='available' GROUP BY row_no HAVING COUNT(*) >= ?", ev.id, sec.id, count + 2);
      if (!rows.length) return;
      const row = rows[rnd(0, rows.length - 1)].row_no;
      const free = all("SELECT id, seat_no FROM seats WHERE event_id = ? AND section_id = ? AND row_no = ? AND status='available' ORDER BY seat_no", ev.id, sec.id, row);
      const start = rnd(0, free.length - count);
      const run = free.slice(start, start + count);
      if (run[run.length - 1].seat_no - run[0].seat_no !== count - 1) return;
      orderId = createHold(user, ev.id, { seatIds: run.map((s) => s.id) });
    }
  } catch {
    return;
  }
  const buy = Math.random() < 0.7;
  setTimeout(() => {
    try {
      if (buy) payOrder(user, orderId, { number: "4242424242424242", exp: "12/39", cvc: "123" });
      else cancelHold(user, orderId);
    } catch { /* the hold already ended */ }
  }, rnd(5, 18) * 1000).unref?.();
}

export function startSimulator() {
  const loop = () => {
    try { step(); } catch (e) { console.error("simulator error", e); }
    setTimeout(loop, rnd(14, 40) * 1000).unref?.();
  };
  setTimeout(loop, 8000).unref?.();
}
