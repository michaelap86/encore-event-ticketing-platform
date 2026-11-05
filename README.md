# Encore: ticketing platform for concerts, theater and sport

A complete event ticketing site: an interactive seat map, seats that are held while you pay, signed QR tickets, a phone-based gate scanner and a full admin panel with charts.

**Live demo: [encore-tickets.150-230-43-127.sslip.io](https://encore-tickets.150-230-43-127.sslip.io)**

All events, venues and customers are made up, and no card is ever charged. The demo data resets every night.

| Demo login | E-mail | Password |
|---|---|---|
| Customer (has tickets for tonight's show) | `customer@encore.demo` | `demo1234` |
| Gate staff (can scan tickets) | `staff@encore.demo` | `demo1234` |
| Admin | `admin@encore.demo` | `demo1234` |

Test cards at checkout: `4242 4242 4242 4242` succeeds, `4000 0000 0000 0002` is declined, `4000 0000 0000 9995` has no funds. Any future expiry date and any 3 digit code.

![Seat map](docs/screenshots/03-seat-map.png)

## What it does

### For customers
- Browse and search events by category, date and venue. Save events with a heart and join a waiting list for sold-out shows (an e-mail goes out when seats return).
- A live seat map for every venue: seated sections with curved rows and standing zones. Seats other people are choosing turn amber on your screen in real time. "Best seats" finds the best adjacent seats for your party.
- Seats are held for 10 minutes while you pay. If time runs out they go back on sale on their own, and a late payment is refused.
- Promo codes, service fees, a card form with test cards, and a clear error when a card is declined.
- Tickets with their own signed QR code, an order receipt, add to calendar, print, and self-service refunds until a cut-off before the show.

### For the entrance
- A gate scanner that runs in the phone browser (no app to install). It reads QR codes with the camera, or a typed code when a QR is damaged.
- Clear full-screen results: valid, already used (with the time and gate of the first scan), invalid, wrong event and refunded. Sound and vibration included.
- A live "checked in" counter that stays correct when several gates scan at the same time.

### For the team (admin)
- **Overview** with revenue, tickets, average order, seats on hold right now, check-ins, refunds, a revenue chart, a category donut, top events and a live sales feed.
- **Events**: create events with prices per section, publish, unpublish, duplicate, cancel (every paid order is refunded and customers are e-mailed). Block seats, see sales by section and by day, list guests, message them and export them to CSV.
- **Venues and layouts**: add sections (seated or standing), set rows, seats, position and curve, and see the seat map update as you type.
- **Orders** with a detail drawer, payment history and refunds. **Promo codes** with limits and expiry. **Ticket lookup** and voiding.
- **Check-in** log from every gate, **live holds**, **customers and staff** (create gate staff, suspend accounts), **reports** (revenue by venue and category, buying hours, checkout funnel, ticket tiers, fill rate, promo performance), **settings**, an **e-mail outbox** and an **activity log**.

![Admin overview](docs/screenshots/10-admin-dashboard.png)

## How the booking works

Everything that touches seats or money runs inside one database transaction, so two people can never get the same seat.

1. **Hold.** Picking seats creates a pending order and marks the seats `held` with an expiry time. A person has one active hold per event, and a new selection replaces the old one.
2. **Pay.** The order is checked again (still pending, hold not expired, promo still valid), the card is charged, the seats become `sold` and one ticket per seat is created. Paying twice does nothing.
3. **Release.** Every second the server frees expired holds and tells open pages over WebSockets. Held seats whose time ran out are treated as free even before that sweep.
4. **Tickets.** A ticket code is signed with an HMAC. The QR holds `ENC1.<code>.<signature>`, so a forged or altered code is rejected without a database lookup.
5. **Scan.** Scanning marks the ticket used in a transaction. A second scan of the same ticket is reported as already used, with the time and gate of the first one.
6. **Refunds.** A refund voids the tickets, puts the seats back on sale and writes the money movement. It is refused once a ticket was scanned. Cancelling an event refunds every paid order.

Payments use a built-in test provider with Stripe-style test cards, behind a small function, so a live provider can replace it without touching the booking logic.

## Screenshots

| | |
|---|---|
| ![Home](docs/screenshots/01-home.png) | ![Events](docs/screenshots/02-events.png) |
| ![Theater seat map](docs/screenshots/04-theater-map.png) | ![Checkout](docs/screenshots/05-checkout.png) |
| ![Tickets](docs/screenshots/06-confirmation.png) | ![My tickets](docs/screenshots/07-my-tickets.png) |
| ![Scanner](docs/screenshots/08-scanner-valid.png) | ![Duplicate scan](docs/screenshots/09-scanner-duplicate.png) |
| ![Admin events](docs/screenshots/11-admin-events.png) | ![Event analytics](docs/screenshots/12-admin-event.png) |
| ![Venue layouts](docs/screenshots/13-admin-venues.png) | ![Reports](docs/screenshots/14-admin-reports.png) |
| ![Check-in](docs/screenshots/15-admin-checkin.png) | ![Order details](docs/screenshots/17-admin-order-drawer.png) |
| ![Dark mode](docs/screenshots/18-admin-dark.png) | ![Phone](docs/screenshots/20-mobile-seat-map.png) |

## Tech stack

- **Server:** Node.js 22, Express 5, Socket.IO, SQLite (better-sqlite3), zod, JSON Web Tokens in HttpOnly cookies, helmet, rate limiting, QR codes as SVG.
- **Web:** React 19, Vite, Tailwind CSS, framer-motion, Recharts, React Router, html5-qrcode. Light and dark themes, responsive down to a phone.
- **Money** is stored as integer cents everywhere. Every payment and refund is written to a payments table, and a test checks that charges minus refunds equal the paid orders.
- **Tests:** 37 automated tests covering holds, double booking, expiry, checkout, promo codes, refunds, scanning, waiting list, access control and the demo data.

## Run it

You need Node.js 22 or newer.

```bash
cd server && npm install && cd ../web && npm install && npm run build && cd ../server
npm start
```

Open http://localhost:8130. The first start creates the demo data (about 15 seconds). For development run `npm run dev` in `web` for the hot-reloading front end.

```bash
cd server && npm test
```

### Docker

```bash
docker build -t encore .
docker run -p 8130:8130 -v encore-data:/data -e SESSION_SECRET=a-long-random-string encore
```

Settings are in [.env.example](.env.example). Set `COOKIE_SECURE=1` when the site is served over https.

## Project layout

```
server/src/
  booking.js     holds, checkout, signed tickets, refunds, scanning
  events.js      venues, events, seat generation, the seat map
  engage.js      saved events and the waiting list
  routes/        public, customer, gate staff and admin endpoints
  seed.js        builds a realistic sales history by running the real booking code
  scheduler.js   releases expired holds every second
  simulator.js   made-up customers that keep the demo moving
web/src/
  components/    seat map, tickets, hold timer, layout
  pages/         storefront, checkout, scanner
  pages/admin/   the admin panel
```
