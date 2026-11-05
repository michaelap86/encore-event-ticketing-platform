import Database from "better-sqlite3";
import fs from "node:fs";
import path from "node:path";

export const SCHEMA = `
CREATE TABLE IF NOT EXISTS users (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  email TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  password_hash TEXT NOT NULL,
  role TEXT NOT NULL CHECK (role IN ('customer','staff','admin')),
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active','suspended')),
  phone TEXT, city TEXT,
  is_demo INTEGER NOT NULL DEFAULT 0,
  last_login_at INTEGER,
  created_at INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS venues (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL, slug TEXT NOT NULL UNIQUE,
  city TEXT NOT NULL, address TEXT NOT NULL, description TEXT NOT NULL DEFAULT '',
  stage_label TEXT NOT NULL DEFAULT 'STAGE',
  hue INTEGER NOT NULL DEFAULT 260,
  created_at INTEGER NOT NULL
);
-- A section is a block of seats (rows x cols) or a standing zone with a capacity.
CREATE TABLE IF NOT EXISTS sections (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  venue_id INTEGER NOT NULL REFERENCES venues(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  kind TEXT NOT NULL CHECK (kind IN ('seated','ga')),
  rows INTEGER NOT NULL DEFAULT 1,
  cols INTEGER NOT NULL DEFAULT 1,
  x REAL NOT NULL, y REAL NOT NULL,
  w REAL, h REAL,
  curve REAL NOT NULL DEFAULT 0,
  tier TEXT NOT NULL DEFAULT 'standard',
  sort INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX IF NOT EXISTS idx_sections_venue ON sections(venue_id);
CREATE TABLE IF NOT EXISTS events (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  venue_id INTEGER NOT NULL REFERENCES venues(id),
  title TEXT NOT NULL, slug TEXT NOT NULL UNIQUE,
  artist TEXT NOT NULL DEFAULT '',
  category TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  hue INTEGER NOT NULL DEFAULT 260, hue2 INTEGER NOT NULL DEFAULT 320, motif TEXT NOT NULL DEFAULT 'rings',
  start_at INTEGER NOT NULL, doors_at INTEGER NOT NULL,
  status TEXT NOT NULL DEFAULT 'draft' CHECK (status IN ('draft','published','cancelled')),
  featured INTEGER NOT NULL DEFAULT 0,
  max_per_order INTEGER NOT NULL DEFAULT 6,
  on_sale_at INTEGER,
  views INTEGER NOT NULL DEFAULT 0,
  created_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_events_start ON events(status, start_at);
CREATE TABLE IF NOT EXISTS event_prices (
  event_id INTEGER NOT NULL REFERENCES events(id) ON DELETE CASCADE,
  section_id INTEGER NOT NULL REFERENCES sections(id),
  price_cents INTEGER NOT NULL,
  PRIMARY KEY (event_id, section_id)
);
CREATE TABLE IF NOT EXISTS seats (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  event_id INTEGER NOT NULL REFERENCES events(id) ON DELETE CASCADE,
  section_id INTEGER NOT NULL REFERENCES sections(id),
  row_no INTEGER NOT NULL, seat_no INTEGER NOT NULL,
  status TEXT NOT NULL DEFAULT 'available' CHECK (status IN ('available','held','sold','blocked')),
  order_id INTEGER,
  hold_until INTEGER,
  price_cents INTEGER NOT NULL,
  UNIQUE (event_id, section_id, row_no, seat_no)
);
CREATE INDEX IF NOT EXISTS idx_seats_event_status ON seats(event_id, status);
CREATE INDEX IF NOT EXISTS idx_seats_order ON seats(order_id);
CREATE INDEX IF NOT EXISTS idx_seats_hold ON seats(status, hold_until);
CREATE TABLE IF NOT EXISTS promo_codes (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  code TEXT NOT NULL UNIQUE,
  kind TEXT NOT NULL CHECK (kind IN ('percent','fixed')),
  value INTEGER NOT NULL,
  max_uses INTEGER, used INTEGER NOT NULL DEFAULT 0,
  event_id INTEGER REFERENCES events(id),
  expires_at INTEGER,
  active INTEGER NOT NULL DEFAULT 1,
  created_at INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS orders (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  code TEXT NOT NULL UNIQUE,
  user_id INTEGER NOT NULL REFERENCES users(id),
  event_id INTEGER NOT NULL REFERENCES events(id),
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','paid','expired','cancelled','refunded')),
  subtotal_cents INTEGER NOT NULL, fee_cents INTEGER NOT NULL DEFAULT 0, discount_cents INTEGER NOT NULL DEFAULT 0, total_cents INTEGER NOT NULL,
  promo_id INTEGER REFERENCES promo_codes(id),
  payment_method TEXT, payment_ref TEXT,
  hold_until INTEGER,
  created_at INTEGER NOT NULL, paid_at INTEGER, refunded_at INTEGER, refund_reason TEXT
);
CREATE INDEX IF NOT EXISTS idx_orders_user ON orders(user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_orders_event ON orders(event_id, status);
CREATE INDEX IF NOT EXISTS idx_orders_status ON orders(status, hold_until);
CREATE TABLE IF NOT EXISTS tickets (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  order_id INTEGER NOT NULL REFERENCES orders(id),
  event_id INTEGER NOT NULL REFERENCES events(id),
  seat_id INTEGER NOT NULL REFERENCES seats(id),
  code TEXT NOT NULL UNIQUE,
  holder_name TEXT NOT NULL,
  price_cents INTEGER NOT NULL,
  status TEXT NOT NULL DEFAULT 'valid' CHECK (status IN ('valid','used','void')),
  used_at INTEGER, used_by INTEGER, gate TEXT,
  created_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_tickets_order ON tickets(order_id);
CREATE INDEX IF NOT EXISTS idx_tickets_event ON tickets(event_id, status);
CREATE TABLE IF NOT EXISTS payments (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  order_id INTEGER NOT NULL REFERENCES orders(id),
  kind TEXT NOT NULL CHECK (kind IN ('charge','refund')),
  amount_cents INTEGER NOT NULL,
  method TEXT NOT NULL, ref TEXT,
  status TEXT NOT NULL DEFAULT 'succeeded',
  note TEXT,
  created_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_payments_order ON payments(order_id);
CREATE TABLE IF NOT EXISTS scans (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  event_id INTEGER, ticket_id INTEGER,
  raw TEXT NOT NULL, result TEXT NOT NULL,
  staff_id INTEGER, gate TEXT,
  created_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_scans_event ON scans(event_id, created_at DESC);
CREATE TABLE IF NOT EXISTS favorites (
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  event_id INTEGER NOT NULL REFERENCES events(id) ON DELETE CASCADE,
  created_at INTEGER NOT NULL,
  PRIMARY KEY (user_id, event_id)
);
CREATE TABLE IF NOT EXISTS waitlist (
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  event_id INTEGER NOT NULL REFERENCES events(id) ON DELETE CASCADE,
  notified INTEGER NOT NULL DEFAULT 0,
  created_at INTEGER NOT NULL,
  PRIMARY KEY (user_id, event_id)
);
CREATE TABLE IF NOT EXISTS emails (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  to_email TEXT NOT NULL, subject TEXT NOT NULL, body TEXT NOT NULL, template TEXT,
  created_at INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS activity_logs (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  actor_id INTEGER, actor_name TEXT, action TEXT NOT NULL, entity TEXT, entity_id INTEGER,
  meta TEXT, ip TEXT, created_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_logs_time ON activity_logs(created_at DESC);
CREATE TABLE IF NOT EXISTS settings (key TEXT PRIMARY KEY, value TEXT NOT NULL);
`;

export function openDb(file) {
  if (file !== ":memory:") fs.mkdirSync(path.dirname(file), { recursive: true });
  const db = new Database(file);
  db.pragma("journal_mode = WAL");
  db.pragma("foreign_keys = ON");
  db.pragma("busy_timeout = 5000");
  db.exec(SCHEMA);
  return db;
}

// One shared connection; better-sqlite3 is synchronous, so a transaction is naturally serialised.
export const state = { db: null };
export function init(file) {
  state.db = openDb(file);
  return state.db;
}
export const one = (sql, ...p) => state.db.prepare(sql).get(...p);
export const all = (sql, ...p) => state.db.prepare(sql).all(...p);
export const run = (sql, ...p) => state.db.prepare(sql).run(...p);
export const tx = (fn) => state.db.transaction(fn).immediate();
