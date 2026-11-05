import { useEffect, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { AnimatePresence, motion } from "framer-motion";
import { ArrowRight, Armchair, CalendarDays, MapPin, QrCode, Search, Timer, ChevronLeft, ChevronRight } from "lucide-react";
import { api } from "../lib/api";
import { money, eventLong, eventTime } from "../lib/format";
import { useSession } from "../lib/session";
import Poster from "../components/Poster";
import EventCard, { EventCardSkeleton } from "../components/EventCard";
import { Icon, Fade, useAsync, cx } from "../components/ui";

function Hero({ items }) {
  const [i, setI] = useState(0);
  const [paused, setPaused] = useState(false);
  useEffect(() => {
    if (paused || items.length < 2) return undefined;
    const t = setInterval(() => setI((x) => (x + 1) % items.length), 6500);
    return () => clearInterval(t);
  }, [paused, items.length]);
  const e = items[i];
  if (!e) return null;
  return (
    <div className="relative" onMouseEnter={() => setPaused(true)} onMouseLeave={() => setPaused(false)}>
      <AnimatePresence mode="wait">
        <motion.div key={e.id} initial={{ opacity: 0, scale: 0.985 }} animate={{ opacity: 1, scale: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.5 }}>
          <Link to={`/events/${e.slug}`} className="group block">
            <Poster art={e.art} className="aspect-[4/5] rounded-3xl shadow-lift sm:aspect-[16/9] lg:aspect-[4/3]" intensity={1.25}>
              <div className="absolute inset-0 bg-gradient-to-t from-black/70 via-black/10 to-transparent" />
              <div className="absolute inset-x-0 bottom-0 p-5 text-white sm:p-7">
                <span className="badge bg-white/20 backdrop-blur">{e.venue.city}</span>
                <h2 className="mt-3 font-display text-3xl font-extrabold leading-[1.05] sm:text-4xl">{e.title}</h2>
                <p className="mt-1 text-white/80">{e.artist}</p>
                <div className="mt-4 flex flex-wrap items-center gap-x-5 gap-y-2 text-sm text-white/90">
                  <span className="flex items-center gap-1.5"><CalendarDays className="h-4 w-4" />{eventLong(e.startAt)} · {eventTime(e.startAt)}</span>
                  <span className="flex items-center gap-1.5"><MapPin className="h-4 w-4" />{e.venue.name}</span>
                </div>
                <div className="mt-5 flex items-center gap-3">
                  <span className="btn-primary btn-lg !py-3">Get tickets <ArrowRight className="h-4 w-4 transition group-hover:translate-x-1" /></span>
                  <span className="text-sm text-white/85">from <b className="font-display text-xl">{money(e.priceFrom, { round: true })}</b></span>
                </div>
              </div>
            </Poster>
          </Link>
        </motion.div>
      </AnimatePresence>
      {items.length > 1 && (
        <div className="absolute right-4 top-4 flex items-center gap-1.5 rounded-full bg-black/35 p-1 backdrop-blur">
          <button className="grid h-7 w-7 place-items-center rounded-full text-white hover:bg-white/20" onClick={() => setI((i + items.length - 1) % items.length)} aria-label="Previous"><ChevronLeft className="h-4 w-4" /></button>
          {items.map((x, k) => <button key={x.id} onClick={() => setI(k)} aria-label={`Show ${x.title}`} className={cx("h-1.5 rounded-full bg-white transition-all", k === i ? "w-6" : "w-1.5 opacity-50")} />)}
          <button className="grid h-7 w-7 place-items-center rounded-full text-white hover:bg-white/20" onClick={() => setI((i + 1) % items.length)} aria-label="Next"><ChevronRight className="h-4 w-4" /></button>
        </div>
      )}
    </div>
  );
}

function Grid({ items, loading }) {
  return (
    <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-4">
      {loading ? Array.from({ length: 4 }, (_, i) => <EventCardSkeleton key={i} />) : items.map((e, i) => <EventCard key={e.id} e={e} index={i} />)}
    </div>
  );
}

export default function Home() {
  const { config } = useSession();
  const nav = useNavigate();
  const [q, setQ] = useState("");
  const { data, loading } = useAsync(() => api.get("/api/home"), []);
  return (
    <div>
      <section className="mx-auto grid max-w-7xl items-center gap-10 px-4 pb-10 pt-8 sm:px-6 lg:grid-cols-[1fr_1.05fr] lg:pt-14">
        <div>
          <motion.span initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} className="badge bg-brand/12 text-brand"><Armchair className="h-3.5 w-3.5" />Pick your exact seat</motion.span>
          <motion.h1 initial={{ opacity: 0, y: 18 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.05 }} className="mt-4 font-display text-4xl font-extrabold leading-[1.04] sm:text-6xl">
            Your next great night is <span className="gradient-text">one seat away.</span>
          </motion.h1>
          <motion.p initial={{ opacity: 0, y: 18 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.12 }} className="mt-5 max-w-lg text-lg text-muted">
            Concerts, theater, comedy and sport. See the real seat map, hold your seats while you pay and walk in with a signed QR ticket.
          </motion.p>
          <motion.form initial={{ opacity: 0, y: 18 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.2 }} onSubmit={(e) => { e.preventDefault(); nav(`/events?q=${encodeURIComponent(q)}`); }} className="relative mt-8 max-w-lg">
            <Search className="absolute left-4 top-1/2 h-5 w-5 -translate-y-1/2 text-muted" />
            <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search artists, shows or venues" className="input !rounded-2xl !py-4 !pl-12 !pr-32 text-base shadow-card" />
            <button className="btn-primary absolute right-2 top-1/2 -translate-y-1/2">Search</button>
          </motion.form>
          <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ delay: 0.3 }} className="mt-8 flex flex-wrap gap-x-7 gap-y-3 text-sm text-muted">
            <span className="flex items-center gap-2"><Timer className="h-4 w-4 text-brand" />{config?.holdMinutes}-minute seat hold</span>
            <span className="flex items-center gap-2"><QrCode className="h-4 w-4 text-brand" />Signed QR tickets</span>
            <span className="flex items-center gap-2"><Armchair className="h-4 w-4 text-brand" />Live seat map</span>
          </motion.div>
        </div>
        {loading ? <div className="skeleton aspect-[4/3] w-full !rounded-3xl" /> : <Hero items={data.hero.length ? data.hero : data.popular.slice(0, 3)} />}
      </section>

      <section className="mx-auto max-w-7xl px-4 py-6 sm:px-6">
        <div className="flex gap-3 overflow-x-auto pb-2">
          {config?.categories.map((c, i) => (
            <motion.div key={c.key} initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.25 + i * 0.05 }}>
              <Link to={`/events?category=${c.key}`} className="card flex shrink-0 items-center gap-3 px-4 py-3 transition hover:-translate-y-0.5 hover:border-brand/50 hover:shadow-lift">
                <span className="grid h-10 w-10 place-items-center rounded-xl bg-brand/12 text-brand"><Icon name={c.icon} className="h-5 w-5" /></span>
                <span><span className="block text-sm font-bold">{c.label}</span><span className="text-xs text-muted">{data?.counts?.[c.key] ?? 0} {data?.counts?.[c.key] === 1 ? "event" : "events"}</span></span>
              </Link>
            </motion.div>
          ))}
        </div>
      </section>

      <section className="mx-auto max-w-7xl px-4 pt-12 sm:px-6">
        <Fade>
          <div className="mb-6 flex items-end justify-between gap-4"><div><h2 className="font-display text-3xl font-extrabold">Happening soon</h2><p className="text-muted">The next shows with seats still open.</p></div><Link to="/events" className="btn-ghost hidden sm:inline-flex">See all <ArrowRight className="h-4 w-4" /></Link></div>
        </Fade>
        <Grid items={data?.soon.slice(0, 4) ?? []} loading={loading} />
      </section>

      <section className="mx-auto max-w-7xl px-4 pt-16 sm:px-6">
        <Fade><div className="mb-6"><h2 className="font-display text-3xl font-extrabold">Trending right now</h2><p className="text-muted">What everyone is looking at this week.</p></div></Fade>
        <Grid items={data?.popular.slice(0, 4) ?? []} loading={loading} />
      </section>

      <section className="mx-auto max-w-7xl px-4 pt-20 sm:px-6">
        <Fade>
          <div className="card overflow-hidden p-8 sm:p-12">
            <h2 className="font-display text-3xl font-extrabold">Three steps. No surprises.</h2>
            <div className="mt-8 grid gap-8 md:grid-cols-3">
              {[
                { icon: Armchair, t: "Pick your seats", d: "A live map shows every seat and what it costs. Seats other people are choosing turn amber the moment they pick them." },
                { icon: Timer, t: "We hold them for you", d: `Your seats are reserved for ${config?.holdMinutes ?? 10} minutes while you pay. If time runs out, they go back on sale automatically.` },
                { icon: QrCode, t: "Walk in with a QR", d: "Each ticket has its own signed QR code. Staff scan it at the gate and a used or fake ticket is rejected on the spot." },
              ].map((s, i) => (
                <div key={s.t} className="flex gap-4">
                  <span className="grid h-12 w-12 shrink-0 place-items-center rounded-2xl text-white shadow-glow" style={{ backgroundImage: "linear-gradient(135deg, rgb(var(--brand)), rgb(var(--brand2)))" }}><s.icon className="h-5 w-5" /></span>
                  <div><p className="font-display text-lg font-extrabold"><span className="text-brand">{i + 1}.</span> {s.t}</p><p className="mt-1 text-sm text-muted">{s.d}</p></div>
                </div>
              ))}
            </div>
          </div>
        </Fade>
      </section>

      <section className="mx-auto max-w-7xl px-4 pt-20 sm:px-6">
        <Fade><div className="mb-6"><h2 className="font-display text-3xl font-extrabold">Venues</h2></div></Fade>
        <div className="grid gap-5 md:grid-cols-3">
          {(data?.venues ?? [null, null, null]).map((v, i) =>
            v ? (
              <Fade key={v.id} delay={i * 0.07}>
                <Link to={`/events?venue=${v.id}`} className="group block">
                  <Poster art={{ hue: v.hue, hue2: v.hue + 50, motif: ["rings", "dunes", "grid"][i % 3] }} className="h-44 rounded-2xl transition duration-300 group-hover:-translate-y-1 group-hover:shadow-lift">
                    <div className="absolute inset-0 flex flex-col justify-end bg-gradient-to-t from-black/60 to-transparent p-5 text-white">
                      <p className="font-display text-xl font-extrabold">{v.name}</p>
                      <p className="text-sm text-white/80">{v.city} · {v.events} upcoming events</p>
                    </div>
                  </Poster>
                </Link>
              </Fade>
            ) : <div key={i} className="skeleton h-44" />,
          )}
        </div>
      </section>
    </div>
  );
}
