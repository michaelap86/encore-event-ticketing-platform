// Venues, events, seat generation and the public seat map.
import { one, all, run, tx } from "./db.js";
import { now, bad, notFound, slugify, emit, logActivity } from "./core.js";

export const CATEGORIES = [
  { key: "concert", label: "Concerts", icon: "music" },
  { key: "theater", label: "Theater", icon: "drama" },
  { key: "comedy", label: "Comedy", icon: "laugh" },
  { key: "festival", label: "Festivals", icon: "sparkles" },
  { key: "sport", label: "Sports", icon: "trophy" },
  { key: "family", label: "Family", icon: "smile" },
];
export const MOTIFS = ["rings", "waves", "grid", "burst", "dunes", "dots"];

export const rowLabel = (n) => {
  let s = "";
  let i = n;
  while (i > 0) {
    const r = (i - 1) % 26;
    s = String.fromCharCode(65 + r) + s;
    i = Math.floor((i - 1) / 26);
  }
  return s;
};
export const seatLabel = (section, rowNo, seatNo) =>
  section.kind === "ga" ? (/standing/i.test(section.name) ? section.name : `${section.name} (standing)`) : `${section.name}, row ${rowLabel(rowNo)}, seat ${seatNo}`;

// ------------------------------------------------------------ stats
const LIVE_HELD = "(status='held' AND hold_until > ?)";
export function eventStats(ids) {
  if (!ids.length) return new Map();
  const t = now();
  const rows = all(
    `SELECT event_id, COUNT(*) total,
            SUM(CASE WHEN status='sold' THEN 1 ELSE 0 END) sold,
            SUM(CASE WHEN ${LIVE_HELD} THEN 1 ELSE 0 END) held,
            SUM(CASE WHEN status='blocked' THEN 1 ELSE 0 END) blocked,
            MIN(CASE WHEN status != 'blocked' THEN price_cents END) pmin,
            MAX(CASE WHEN status != 'blocked' THEN price_cents END) pmax
     FROM seats WHERE event_id IN (${ids.map(() => "?").join(",")}) GROUP BY event_id`,
    t,
    ...ids,
  );
  return new Map(
    rows.map((r) => {
      const sellable = r.total - r.blocked;
      return [r.event_id, { total: r.total, sold: r.sold, held: r.held, blocked: r.blocked, available: sellable - r.sold - r.held, pmin: r.pmin, pmax: r.pmax, sellable }];
    }),
  );
}

export function eventDto(e, stats, venue) {
  const s = stats ?? { total: 0, sold: 0, held: 0, available: 0, pmin: 0, pmax: 0, sellable: 0 };
  return {
    id: e.id,
    slug: e.slug,
    title: e.title,
    artist: e.artist,
    category: e.category,
    description: e.description,
    art: { hue: e.hue, hue2: e.hue2, motif: e.motif },
    startAt: e.start_at,
    doorsAt: e.doors_at,
    status: e.status,
    featured: !!e.featured,
    maxPerOrder: e.max_per_order,
    onSaleAt: e.on_sale_at,
    venue: venue && { id: venue.id, name: venue.name, slug: venue.slug, city: venue.city, address: venue.address },
    priceFrom: s.pmin ?? 0,
    priceTo: s.pmax ?? 0,
    capacity: s.sellable,
    sold: s.sold,
    available: s.available,
    soldPct: s.sellable ? Math.round((s.sold / s.sellable) * 100) : 0,
    soldOut: s.sellable > 0 && s.available <= 0,
    almostGone: s.sellable > 0 && s.available > 0 && s.available / s.sellable < 0.12,
    views: e.views,
  };
}

export const getVenue = (id) => one("SELECT * FROM venues WHERE id = ?", id);

export function listEvents({ q, category, venueId, from, to, sort = "date", status = "published", limit = 24, offset = 0, upcomingOnly = true }) {
  const where = [];
  const p = [];
  if (status) { where.push("e.status = ?"); p.push(status); }
  if (upcomingOnly) { where.push("e.start_at > ?"); p.push(now()); }
  if (q) { where.push("(e.title LIKE ? OR e.artist LIKE ? OR v.name LIKE ? OR v.city LIKE ?)"); p.push(...Array(4).fill(`%${q}%`)); }
  if (category) { where.push("e.category = ?"); p.push(category); }
  if (venueId) { where.push("e.venue_id = ?"); p.push(venueId); }
  if (from) { where.push("e.start_at >= ?"); p.push(from); }
  if (to) { where.push("e.start_at <= ?"); p.push(to); }
  const w = where.length ? `WHERE ${where.join(" AND ")}` : "";
  const order = sort === "popular" ? "e.views DESC, e.start_at" : sort === "new" ? "e.created_at DESC" : "e.start_at ASC";
  const total = one(`SELECT COUNT(*) n FROM events e JOIN venues v ON v.id = e.venue_id ${w}`, ...p).n;
  const rows = all(
    `SELECT e.*, v.name vname, v.slug vslug, v.city vcity, v.address vaddress, v.id vid FROM events e JOIN venues v ON v.id = e.venue_id ${w} ORDER BY ${order} LIMIT ? OFFSET ?`,
    ...p,
    limit,
    offset,
  );
  const stats = eventStats(rows.map((r) => r.id));
  return {
    total,
    items: rows.map((r) => eventDto(r, stats.get(r.id), { id: r.vid, name: r.vname, slug: r.vslug, city: r.vcity, address: r.vaddress })),
  };
}

export function getEvent(idOrSlug, { includeDraft = false } = {}) {
  const row = /^\d+$/.test(String(idOrSlug)) ? one("SELECT * FROM events WHERE id = ?", Number(idOrSlug)) : one("SELECT * FROM events WHERE slug = ?", idOrSlug);
  if (!row || (!includeDraft && row.status === "draft")) throw notFound("Event not found.");
  return row;
}

export function eventDetail(idOrSlug, { includeDraft = false } = {}) {
  const e = getEvent(idOrSlug, { includeDraft });
  const venue = getVenue(e.venue_id);
  const stats = eventStats([e.id]).get(e.id);
  const prices = all(
    "SELECT s.id, s.name, s.tier, s.kind, p.price_cents FROM event_prices p JOIN sections s ON s.id = p.section_id WHERE p.event_id = ? ORDER BY s.sort, s.id",
    e.id,
  ).map((r) => ({ sectionId: r.id, name: r.name, tier: r.tier, kind: r.kind, priceCents: r.price_cents }));
  return { ...eventDto(e, stats, venue), venue: { ...eventDto(e, stats, venue).venue, description: venue.description }, prices };
}

// ------------------------------------------------------------ seat map
export function seatMap(eventId, userId) {
  const e = getEvent(eventId, { includeDraft: true });
  const venue = getVenue(e.venue_id);
  const t = now();
  const sections = all(
    `SELECT s.*, p.price_cents FROM sections s JOIN event_prices p ON p.section_id = s.id AND p.event_id = ? WHERE s.venue_id = ? ORDER BY s.sort, s.id`,
    e.id,
    e.venue_id,
  );
  const seats = all("SELECT id, section_id, row_no, seat_no, status, hold_until FROM seats WHERE event_id = ? ORDER BY section_id, row_no, seat_no", e.id);
  const bySection = new Map();
  for (const s of seats) {
    const code = s.status === "sold" ? 2 : s.status === "blocked" ? 3 : s.status === "held" && s.hold_until > t ? 1 : 0;
    if (!bySection.has(s.section_id)) bySection.set(s.section_id, []);
    bySection.get(s.section_id).push([s.id, s.row_no, s.seat_no, code]);
  }
  const mine = userId
    ? one("SELECT id, code, hold_until FROM orders WHERE user_id = ? AND event_id = ? AND status = 'pending' AND hold_until > ? ORDER BY id DESC", userId, e.id, t)
    : null;
  const mineSeats = mine ? all("SELECT id FROM seats WHERE order_id = ? AND status = 'held'", mine.id).map((r) => r.id) : [];
  return {
    event: { id: e.id, title: e.title, startAt: e.start_at, status: e.status },
    stageLabel: venue.stage_label,
    sections: sections.map((s) => {
      const list = bySection.get(s.id) ?? [];
      const available = list.filter((x) => x[3] === 0).length;
      return {
        id: s.id, name: s.name, kind: s.kind, rows: s.rows, cols: s.cols, x: s.x, y: s.y, w: s.w, h: s.h, curve: s.curve, tier: s.tier,
        priceCents: s.price_cents, total: list.length, available,
        seats: s.kind === "seated" ? list : undefined,
      };
    }),
    mine: mine ? { orderId: mine.id, code: mine.code, holdUntil: mine.hold_until, seatIds: mineSeats } : null,
  };
}

export const emitSeats = (eventId, changed) => {
  emit(`event:${eventId}`, "seats", { eventId, ...changed });
};

// ------------------------------------------------------------ venues and sections (admin)
export function venueDto(v) {
  const sections = all("SELECT * FROM sections WHERE venue_id = ? ORDER BY sort, id", v.id);
  const events = one("SELECT COUNT(*) n FROM events WHERE venue_id = ?", v.id).n;
  return {
    id: v.id, name: v.name, slug: v.slug, city: v.city, address: v.address, description: v.description, stageLabel: v.stage_label, hue: v.hue,
    capacity: sections.reduce((n, s) => n + s.rows * s.cols, 0),
    events,
    sections: sections.map((s) => ({ id: s.id, name: s.name, kind: s.kind, rows: s.rows, cols: s.cols, x: s.x, y: s.y, w: s.w, h: s.h, curve: s.curve, tier: s.tier, sort: s.sort, capacity: s.rows * s.cols })),
  };
}

export function createVenue(data, actor) {
  const slug = uniqueSlug("venues", data.name);
  const id = run(
    "INSERT INTO venues(name, slug, city, address, description, stage_label, hue, created_at) VALUES(?,?,?,?,?,?,?,?)",
    data.name, slug, data.city, data.address, data.description ?? "", data.stageLabel ?? "STAGE", data.hue ?? 260, now(),
  ).lastInsertRowid;
  logActivity(actor, "venue.create", "venue", Number(id), { name: data.name });
  return Number(id);
}

export function saveSection(venueId, data, sectionId) {
  const seated = data.kind === "seated";
  const rows = seated ? data.rows : 1;
  const cols = data.cols;
  if (rows * cols > 5000) throw bad("A section can hold up to 5,000 seats.");
  const vals = [data.name, data.kind, rows, cols, data.x, data.y, seated ? null : data.w ?? 200, seated ? null : data.h ?? 100, data.curve ?? 0, data.tier ?? "standard", data.sort ?? 0];
  if (sectionId) {
    const used = one("SELECT COUNT(*) n FROM seats WHERE section_id = ?", sectionId).n;
    const cur = one("SELECT rows, cols, kind FROM sections WHERE id = ?", sectionId);
    if (used && (cur.rows !== rows || cur.cols !== cols || cur.kind !== data.kind)) throw bad("This section already has events with seats. Create a new section instead of resizing it.");
    run("UPDATE sections SET name=?, kind=?, rows=?, cols=?, x=?, y=?, w=?, h=?, curve=?, tier=?, sort=? WHERE id=? AND venue_id=?", ...vals, sectionId, venueId);
    return sectionId;
  }
  return Number(run("INSERT INTO sections(name, kind, rows, cols, x, y, w, h, curve, tier, sort, venue_id) VALUES(?,?,?,?,?,?,?,?,?,?,?,?)", ...vals, venueId).lastInsertRowid);
}

export function deleteSection(sectionId) {
  if (one("SELECT 1 x FROM seats WHERE section_id = ? LIMIT 1", sectionId)) throw bad("This section is used by events and cannot be deleted.");
  run("DELETE FROM sections WHERE id = ?", sectionId);
}

function uniqueSlug(table, text) {
  const base = slugify(text);
  let slug = base;
  for (let i = 2; one(`SELECT 1 x FROM ${table} WHERE slug = ?`, slug); i++) slug = `${base}-${i}`;
  return slug;
}

// ------------------------------------------------------------ events (admin)
export function saveEvent(data, actor, eventId = null) {
  return tx(() => {
    const venue = getVenue(data.venueId);
    if (!venue) throw bad("Choose a venue.");
    const sections = all("SELECT * FROM sections WHERE venue_id = ? ORDER BY sort, id", venue.id);
    if (!sections.length) throw bad("This venue has no sections yet.");
    if (data.doorsAt > data.startAt) throw bad("Doors must open before the event starts.");
    const prices = data.prices ?? {};
    for (const s of sections) {
      const p = prices[s.id];
      if (!Number.isInteger(p) || p < 0) throw bad(`Set a price for “${s.name}”.`);
    }
    const f = [data.title, data.artist ?? "", data.category, data.description ?? "", data.hue ?? 260, data.hue2 ?? 320, data.motif ?? "rings", data.startAt, data.doorsAt, data.featured ? 1 : 0, data.maxPerOrder ?? 6, data.onSaleAt ?? null];
    let id = eventId;
    if (id) {
      const cur = one("SELECT * FROM events WHERE id = ?", id);
      if (!cur) throw notFound("Event not found.");
      if (cur.venue_id !== venue.id && one("SELECT 1 x FROM orders WHERE event_id = ? AND status = 'paid' LIMIT 1", id)) throw bad("This event has sales, so its venue cannot change.");
      run("UPDATE events SET title=?, artist=?, category=?, description=?, hue=?, hue2=?, motif=?, start_at=?, doors_at=?, featured=?, max_per_order=?, on_sale_at=?, venue_id=? WHERE id=?", ...f, venue.id, id);
      if (cur.venue_id !== venue.id) {
        run("DELETE FROM seats WHERE event_id = ?", id);
        run("DELETE FROM event_prices WHERE event_id = ?", id);
        generateSeats(id, sections, prices);
      } else {
        for (const s of sections) {
          run("INSERT INTO event_prices(event_id, section_id, price_cents) VALUES(?,?,?) ON CONFLICT(event_id, section_id) DO UPDATE SET price_cents = excluded.price_cents", id, s.id, prices[s.id]);
          run("UPDATE seats SET price_cents = ? WHERE event_id = ? AND section_id = ? AND status IN ('available','blocked')", prices[s.id], id, s.id);
        }
      }
      logActivity(actor, "event.update", "event", id, { title: data.title });
    } else {
      const slug = uniqueSlug("events", data.title);
      id = Number(run(
        "INSERT INTO events(title, artist, category, description, hue, hue2, motif, start_at, doors_at, featured, max_per_order, on_sale_at, venue_id, slug, status, created_at) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?, 'draft', ?)",
        ...f, venue.id, slug, now(),
      ).lastInsertRowid);
      generateSeats(id, sections, prices);
      logActivity(actor, "event.create", "event", id, { title: data.title });
    }
    return id;
  });
}

function generateSeats(eventId, sections, prices) {
  const ins = (section_id, r, n, price) =>
    run("INSERT INTO seats(event_id, section_id, row_no, seat_no, price_cents) VALUES(?,?,?,?,?)", eventId, section_id, r, n, price);
  for (const s of sections) {
    run("INSERT INTO event_prices(event_id, section_id, price_cents) VALUES(?,?,?)", eventId, s.id, prices[s.id]);
    for (let r = 1; r <= s.rows; r++) for (let n = 1; n <= s.cols; n++) ins(s.id, r, n, prices[s.id]);
  }
}

export function setEventStatus(eventId, status, actor) {
  const e = one("SELECT * FROM events WHERE id = ?", eventId);
  if (!e) throw notFound("Event not found.");
  run("UPDATE events SET status = ? WHERE id = ?", status, eventId);
  logActivity(actor, `event.${status}`, "event", eventId, { title: e.title });
}

export function blockSeats(eventId, seatIds, block, actor) {
  return tx(() => {
    let changed = 0;
    for (const id of seatIds) {
      const r = block
        ? run("UPDATE seats SET status='blocked' WHERE id = ? AND event_id = ? AND status = 'available'", id, eventId)
        : run("UPDATE seats SET status='available' WHERE id = ? AND event_id = ? AND status = 'blocked'", id, eventId);
      changed += r.changes;
    }
    logActivity(actor, block ? "seats.block" : "seats.unblock", "event", eventId, { count: changed });
    emitSeats(eventId, { seats: seatIds.map((id) => ({ id, s: block ? 3 : 0 })) });
    return changed;
  });
}

export function viewEvent(id) {
  run("UPDATE events SET views = views + 1 WHERE id = ?", id);
}
