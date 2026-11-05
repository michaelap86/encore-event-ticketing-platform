// Demo content: venues with seat layouts, events and a pool of customers.
// Layout units are SVG pixels in a 1000 x 640 plan. A seat is about 17 px wide.

export const VENUES = [
  {
    name: "Meridian Arena", city: "Austin, TX", address: "400 Congress Ave", hue: 262, stageLabel: "STAGE",
    description: "A 20,000-style arena in the heart of downtown, with a standing floor, a lower bowl on three sides and an upper ring.",
    sections: [
      { name: "Front Pit", kind: "seated", rows: 3, cols: 20, x: 330, y: 84, curve: 6, tier: "vip", price: 21000 },
      { name: "Floor", kind: "ga", rows: 1, cols: 200, x: 330, y: 160, w: 340, h: 112, tier: "premium", price: 11500 },
      { name: "Lower Left", kind: "seated", rows: 8, cols: 10, x: 120, y: 150, curve: 5, tier: "premium", price: 8500 },
      { name: "Lower Right", kind: "seated", rows: 8, cols: 10, x: 710, y: 150, curve: 5, tier: "premium", price: 8500 },
      { name: "Lower Center", kind: "seated", rows: 8, cols: 20, x: 330, y: 296, curve: 10, tier: "standard", price: 7200 },
      { name: "Upper Left", kind: "seated", rows: 6, cols: 10, x: 120, y: 320, curve: 4, tier: "economy", price: 4500 },
      { name: "Upper Right", kind: "seated", rows: 6, cols: 10, x: 710, y: 320, curve: 4, tier: "economy", price: 4500 },
      { name: "Upper Center", kind: "seated", rows: 6, cols: 20, x: 330, y: 460, curve: 9, tier: "economy", price: 5200 },
    ],
  },
  {
    name: "The Velvet Theater", city: "Chicago, IL", address: "88 Lakeshore Drive", hue: 340, stageLabel: "STAGE",
    description: "A restored 1920s theater with an orchestra level, a curved mezzanine and a balcony. Intimate, with great sight lines from every row.",
    sections: [
      { name: "Boxes", kind: "seated", rows: 2, cols: 8, x: 40, y: 150, tier: "vip", price: 16500 },
      { name: "Orchestra Left", kind: "seated", rows: 10, cols: 5, x: 250, y: 110, curve: 3, tier: "premium", price: 9500 },
      { name: "Orchestra Center", kind: "seated", rows: 10, cols: 16, x: 364, y: 110, curve: 8, tier: "vip", price: 12500 },
      { name: "Orchestra Right", kind: "seated", rows: 10, cols: 5, x: 665, y: 110, curve: 3, tier: "premium", price: 9500 },
      { name: "Mezzanine", kind: "seated", rows: 6, cols: 26, x: 279, y: 318, curve: 14, tier: "standard", price: 7000 },
      { name: "Balcony", kind: "seated", rows: 5, cols: 28, x: 262, y: 454, curve: 16, tier: "economy", price: 4200 },
    ],
  },
  {
    name: "Riverside Club", city: "Nashville, TN", address: "12 Broadway Alley", hue: 24, stageLabel: "STAGE",
    description: "A standing-room club with a raised balcony and a lounge. Loud, close and loved by touring bands.",
    sections: [
      { name: "Lounge", kind: "seated", rows: 3, cols: 8, x: 60, y: 130, tier: "vip", price: 9000 },
      { name: "Standing Floor", kind: "ga", rows: 1, cols: 250, x: 250, y: 100, w: 500, h: 250, tier: "standard", price: 4500 },
      { name: "Balcony", kind: "seated", rows: 4, cols: 20, x: 330, y: 400, curve: 8, tier: "premium", price: 6500 },
    ],
  },
];

// d = days from today (negative = already happened), h = start hour (UTC), v = venue index, fill = target share of seats sold
export const EVENTS = [
  // Meridian Arena
  { title: "Neon Horizon World Tour", artist: "Aurora Vale", category: "concert", v: 0, d: 5, h: 19.5, fill: 1, hue: 285, hue2: 330, motif: "rings", featured: 1, mult: 1.25, desc: "Aurora Vale brings the sold-out Neon Horizon production to Austin: lasers, a floating stage and the whole new album played front to back." },
  { title: "Midnight Static: Live", artist: "Midnight Static", category: "concert", v: 0, d: 19, h: 20, fill: 0.62, hue: 200, hue2: 262, motif: "waves", featured: 1, mult: 1, desc: "Three hours of electronic live-band energy from one of the loudest acts on the circuit." },
  { title: "City Hawks vs Harbor Kings", artist: "Basketball", category: "sport", v: 0, d: 8, h: 18, fill: 0.74, hue: 18, hue2: 45, motif: "burst", mult: 0.7, desc: "Rivalry night. The Hawks host the Harbor Kings in a game that decides the regional seed." },
  { title: "Marcus Bell: Loud Thoughts", artist: "Marcus Bell", category: "comedy", v: 0, d: 33, h: 20, fill: 0.41, hue: 50, hue2: 20, motif: "dots", mult: 0.65, desc: "The stand-up special everyone quotes, finally live. Contains strong language and a very honest hot take on airports." },
  { title: "Skyline Festival: Night One", artist: "Various artists", category: "festival", v: 0, d: 52, h: 17, fill: 0.28, hue: 330, hue2: 25, motif: "dunes", mult: 1.1, desc: "Twelve acts across one long evening. Doors open at 5 pm, last act on at 10." },
  { title: "Aqua Circus: Splash!", artist: "Aqua Circus", category: "family", v: 0, d: 14, h: 15, fill: 0.55, hue: 190, hue2: 160, motif: "waves", mult: 0.6, desc: "Acrobats, water and a whole lot of color. Bring the kids (and a spare shirt if you sit in the front rows)." },
  { title: "Lights Out Tour", artist: "Cassian Wolf", category: "concert", v: 0, d: -9, h: 20, fill: 0.93, hue: 250, hue2: 200, motif: "grid", mult: 1.05, desc: "A past show from the Lights Out tour." },
  { title: "Harbor Kings Season Opener", artist: "Basketball", category: "sport", v: 0, d: -21, h: 19, fill: 0.84, hue: 24, hue2: 60, motif: "burst", mult: 0.7, desc: "Opening night of the season." },
  // The Velvet Theater
  { title: "The Last Lighthouse", artist: "Velvet Repertory", category: "theater", v: 1, d: 3, h: 19, fill: 0.88, hue: 215, hue2: 170, motif: "waves", featured: 1, mult: 1, desc: "A new play about three keepers, one storm and a secret kept for forty years. Critics call it the best drama of the season." },
  { title: "Swan Lake Reimagined", artist: "Northern Ballet Company", category: "theater", v: 1, d: 12, h: 19.5, fill: 0.7, hue: 300, hue2: 215, motif: "rings", featured: 1, mult: 1.15, desc: "Tchaikovsky's classic with a modern eye: new choreography and a live chamber orchestra in the pit." },
  { title: "Moonlight Evening with the Philharmonic", artist: "Lakeshore Philharmonic", category: "concert", v: 1, d: 26, h: 19.5, fill: 0.46, hue: 240, hue2: 280, motif: "dunes", mult: 1.05, desc: "Beethoven, Debussy and a new piece commissioned for the orchestra's 90th season." },
  { title: "A Midsummer Night's Dream", artist: "Velvet Repertory", category: "theater", v: 1, d: 41, h: 19, fill: 0.22, hue: 150, hue2: 90, motif: "dots", mult: 0.9, desc: "Shakespeare's comedy of mistaken love, set in a neon-lit forest." },
  { title: "Nora Lane Quartet: Jazz at the Velvet", artist: "Nora Lane", category: "concert", v: 1, d: 17, h: 20.5, fill: 0.58, hue: 35, hue2: 350, motif: "waves", mult: 0.85, desc: "An intimate late set with one of the most celebrated jazz vocalists of her generation." },
  { title: "The Improv Society: Late Night", artist: "The Improv Society", category: "comedy", v: 1, d: 6, h: 21, fill: 0.67, hue: 330, hue2: 280, motif: "dots", mult: 0.55, desc: "Unscripted comedy built from audience suggestions. No two nights are the same." },
  { title: "Winter's Tale", artist: "Velvet Repertory", category: "theater", v: 1, d: -14, h: 19, fill: 0.8, hue: 205, hue2: 260, motif: "rings", mult: 0.9, desc: "A past production." },
  // Riverside Club
  { title: "Lunar Drive", artist: "Lunar Drive", category: "concert", v: 2, d: 2, h: 21, fill: 0.99, hue: 22, hue2: 340, motif: "burst", featured: 1, mult: 1.05, desc: "Indie rock at full volume. The band that sold out two other cities last month is finally here." },
  { title: "Cassidy Rowe: Acoustic Sessions", artist: "Cassidy Rowe", category: "concert", v: 2, d: 10, h: 20, fill: 0.52, hue: 40, hue2: 20, motif: "waves", mult: 0.95, desc: "Stripped-back songs, stories in between and a room small enough to hear a pin drop." },
  { title: "Warehouse Sessions: DJ Komi", artist: "DJ Komi", category: "festival", v: 2, d: 22, h: 22, fill: 0.34, hue: 270, hue2: 190, motif: "grid", mult: 1, desc: "A long night of deep house and techno. Doors at 10, headliner at midnight." },
  { title: "Open Mic Comedy Night", artist: "Various comedians", category: "comedy", v: 2, d: 1, h: 20, fill: 0.78, hue: 45, hue2: 15, motif: "dots", mult: 0.5, desc: "Ten new comedians, five minutes each. Your ticket includes one free drink." },
  { title: "Spring Showcase (presale)", artist: "Various artists", category: "concert", v: 2, d: 60, h: 20, fill: 0, hue: 120, hue2: 170, motif: "dunes", mult: 0.9, presaleDays: 3, desc: "Presale opens soon. Eight emerging artists, one night." },
  { title: "Rooftop Sessions (draft)", artist: "TBA", category: "concert", v: 2, d: 75, h: 19, fill: 0, hue: 300, hue2: 40, motif: "rings", mult: 0.9, draft: 1, desc: "An event the team is still planning." },
  { title: "Static Bloom (cancelled)", artist: "Static Bloom", category: "concert", v: 2, d: 16, h: 21, fill: 0.3, hue: 350, hue2: 280, motif: "grid", mult: 0.9, cancelled: 1, desc: "Cancelled due to illness in the band. All tickets were refunded automatically." },
];

const FIRST = ["Olivia", "Liam", "Emma", "Noah", "Ava", "Elijah", "Sophia", "James", "Isabella", "Oliver", "Mia", "Lucas", "Amelia", "Henry", "Harper", "Mason", "Evelyn", "Ethan", "Abigail", "Jacob", "Charlotte", "Daniel", "Emily", "Samuel", "Ella", "Benjamin", "Scarlett", "Jack", "Grace", "Leo", "Chloe", "Owen", "Zoe", "Wyatt", "Nora", "Caleb", "Lily", "Isaac", "Hannah", "Dylan", "Aria", "Julian", "Layla", "Levi", "Riley", "Hudson", "Violet", "Nathan", "Stella", "Aaron", "Maya", "Adrian", "Ruby", "Eli", "Naomi", "Ryan", "Claire", "Miles", "Lucy", "Theo"];
const LAST = ["Hart", "Foster", "Brooks", "Bennett", "Collins", "Reed", "Price", "Rivera", "Ward", "Cooper", "Ramirez", "Hughes", "Diaz", "Long", "Bell", "Cruz", "Perry", "Gray", "Ross", "Kelly", "Sanders", "Ortiz", "Patel", "Nguyen", "Murphy", "Stone", "Webb", "Torres", "Fisher", "Mendez", "Armstrong", "Banks", "Lambert", "Hayes", "Dunn", "Wood", "Shaw", "Moss", "Burke", "Fox", "Grant", "Hale", "Ford", "Page", "Nash", "Lowe", "Pratt", "Quinn", "Rhodes", "Sloan", "Tate", "Wade", "York", "Blake", "Crane", "Dale", "Frost", "Holt", "Knox"];
export const CUSTOMER_NAMES = (() => {
  const out = [];
  const seen = new Set();
  for (let i = 0; out.length < 480; i++) {
    const n = `${FIRST[(i * 7) % FIRST.length]} ${LAST[(i * 13 + Math.floor(i / FIRST.length) * 5) % LAST.length]}`;
    if (!seen.has(n)) { seen.add(n); out.push(n); }
  }
  return out;
})();
export const CITIES = ["Austin", "Dallas", "Houston", "Chicago", "Nashville", "Denver", "Atlanta", "Seattle", "Portland", "Phoenix"];
