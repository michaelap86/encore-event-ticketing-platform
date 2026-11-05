import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { AnimatePresence, motion } from "framer-motion";
import { Bell, BellOff, Heart, ArrowRight, CalendarDays, Clock, Info, MapPin, Minus, Plus, Sparkles, Ticket, Timer, Users, Wand2 } from "lucide-react";
import { api, ApiError } from "../lib/api";
import { useSession } from "../lib/session";
import { useToast } from "../lib/toast";
import { useEventSeats } from "../lib/live";
import { useSaved } from "../lib/saved";
import { money, eventLong, eventTime, until } from "../lib/format";
import Poster from "../components/Poster";
import SeatMap, { Legend, bestAvailable, seatText } from "../components/SeatMap";
import HoldTimer from "../components/Hold";
import { Skeleton, Spinner, Empty, cx } from "../components/ui";

const storeKey = (id) => `encore-sel-${id}`;

export default function EventDetail() {
  const { slug } = useParams();
  const { user, config } = useSession();
  const toast = useToast();
  const nav = useNavigate();
  const saved = useSaved();
  const [event, setEvent] = useState(null);
  const [map, setMap] = useState(null);
  const [error, setError] = useState(null);
  const [selected, setSelected] = useState(() => new Set());
  const [gaSel, setGaSel] = useState({});
  const [qty, setQty] = useState(2);
  const [busy, setBusy] = useState(false);
  const idx = useRef(new Map());
  const selRef = useRef(selected);
  selRef.current = selected;
  const refetchTimer = useRef(null);
  const holding = useRef(false);

  const load = useCallback(async (id) => {
    const m = await api.get(`/api/events/${id}/seats`);
    idx.current = new Map(m.sections.filter((s) => s.kind === "seated").flatMap((s) => s.seats.map((x) => [x[0], s.id])));
    setMap(m);
    return m;
  }, []);

  useEffect(() => {
    let alive = true;
    setEvent(null);
    setMap(null);
    setError(null);
    setSelected(new Set());
    setGaSel({});
    (async () => {
      try {
        const { event: e } = await api.get(`/api/events/${slug}`);
        if (!alive) return;
        setEvent(e);
        const m = await load(e.id);
        // selection saved before signing in
        try {
          const saved = JSON.parse(sessionStorage.getItem(storeKey(e.id)) || "null");
          if (saved && alive) {
            sessionStorage.removeItem(storeKey(e.id));
            const free = new Set(m.sections.flatMap((s) => (s.seats ?? []).filter((x) => x[3] === 0).map((x) => x[0])));
            setSelected(new Set((saved.seats ?? []).filter((id) => free.has(id))));
            setGaSel(saved.ga ?? {});
          }
        } catch { /* ignore */ }
      } catch (err) {
        if (alive) setError(err);
      }
    })();
    return () => { alive = false; };
  }, [slug, load, user?.id]);

  // seats change under our feet: others hold, buy or release
  const onSeats = useCallback((p) => {
    let unknown = false;
    const changes = new Map();
    for (const c of p.seats ?? []) {
      const sec = idx.current.get(c.id);
      if (!sec) { unknown = true; continue; }
      changes.set(c.id, { sec, s: c.s });
    }
    if (changes.size) {
      setMap((m) => {
        if (!m) return m;
        const touched = new Set([...changes.values()].map((c) => c.sec));
        return {
          ...m,
          sections: m.sections.map((sec) => {
            if (!touched.has(sec.id)) return sec;
            const seats = sec.seats.map((x) => (changes.has(x[0]) ? [x[0], x[1], x[2], changes.get(x[0]).s] : x));
            return { ...sec, seats, available: seats.filter((x) => x[3] === 0).length };
          }),
        };
      });
      // our own hold also turns seats amber, so only warn while we are not the ones holding
      const lost = holding.current ? [] : [...changes].filter(([id, c]) => selRef.current.has(id) && c.s !== 0 && c.s !== 3);
      if (lost.length) {
        setSelected((cur) => { const n = new Set(cur); lost.forEach(([id]) => n.delete(id)); return n; });
        toast(lost.length === 1 ? "A seat you picked was just taken" : `${lost.length} seats you picked were just taken`, "warn", "We removed them from your selection.");
      }
    }
    if (unknown && event) {
      clearTimeout(refetchTimer.current);
      refetchTimer.current = setTimeout(() => load(event.id).catch(() => {}), 700);
    }
  }, [event, load, toast]);
  useEventSeats(event?.id, onSeats);
  useEffect(() => () => clearTimeout(refetchTimer.current), []);

  const limit = Math.min(event?.maxPerOrder ?? 6, config?.maxPerOrder ?? 8);
  const gaCount = Object.values(gaSel).reduce((a, b) => a + b, 0);
  const count = selected.size + gaCount;

  const secById = useMemo(() => new Map((map?.sections ?? []).map((s) => [s.id, s])), [map]);
  const seatInfo = useMemo(() => {
    const out = new Map();
    for (const s of map?.sections ?? []) for (const x of s.seats ?? []) out.set(x[0], { sec: s, row: x[1], no: x[2] });
    return out;
  }, [map]);
  const lines = useMemo(() => {
    const seatLines = [...selected].map((id) => seatInfo.get(id)).filter(Boolean).map((i) => ({ key: `s${i.sec.id}-${i.row}-${i.no}`, label: seatText(i.sec, i.row, i.no), price: i.sec.priceCents }));
    const gaLines = Object.entries(gaSel).filter(([, q]) => q > 0).map(([sid, q]) => ({ key: `g${sid}`, label: `${q} × ${secById.get(+sid)?.name} (standing)`, price: q * (secById.get(+sid)?.priceCents ?? 0) }));
    return [...seatLines, ...gaLines];
  }, [selected, gaSel, seatInfo, secById]);
  const subtotal = lines.reduce((n, l) => n + l.price, 0);

  const toggle = (id) => {
    setSelected((cur) => {
      const n = new Set(cur);
      if (n.has(id)) n.delete(id);
      else if (cur.size + gaCount >= limit) toast(`You can buy up to ${limit} tickets per order`, "warn");
      else n.add(id);
      return n;
    });
  };
  const setGa = (sec, q) => {
    const max = Math.min(sec.available, limit - selected.size - (gaCount - (gaSel[sec.id] ?? 0)));
    const v = Math.max(0, Math.min(q, max));
    if (q > max && max < sec.available) toast(`You can buy up to ${limit} tickets per order`, "warn");
    setGaSel((g) => ({ ...g, [sec.id]: v }));
  };
  const findBest = () => {
    const ids = bestAvailable(map, qty);
    if (!ids) return toast("No seats together for that many people", "warn", "Try fewer tickets or pick seats on the map.");
    setGaSel({});
    setSelected(new Set(ids));
  };

  const checkout = async () => {
    if (!count) return;
    if (!user) {
      try { sessionStorage.setItem(storeKey(event.id), JSON.stringify({ seats: [...selected], ga: gaSel })); } catch { /* ignore */ }
      nav(`/login?next=${encodeURIComponent(`/events/${slug}`)}`);
      return;
    }
    setBusy(true);
    holding.current = true;
    try {
      const r = await api.post(`/api/me/events/${event.id}/hold`, { seatIds: [...selected], ga: Object.entries(gaSel).filter(([, q]) => q > 0).map(([sectionId, q]) => ({ sectionId: +sectionId, qty: q })) });
      nav(`/checkout/${r.order.id}`);
    } catch (err) {
      if (err instanceof ApiError && err.status === 409) {
        const gone = new Set(err.data.unavailable ?? []);
        setSelected((cur) => new Set([...cur].filter((id) => !gone.has(id))));
        await load(event.id);
      }
      toast(err.message, "error");
    } finally {
      setBusy(false);
      holding.current = false;
    }
  };

  if (error) return <div className="mx-auto max-w-3xl px-4 py-20"><div className="card"><Empty icon={Ticket} title="We could not find that event" hint="It may have been removed or the link is wrong." action={<Link to="/events" className="btn-primary">Browse events</Link>} /></div></div>;
  if (!event) return <div className="mx-auto max-w-7xl space-y-6 px-4 py-8 sm:px-6"><Skeleton className="h-72 w-full !rounded-3xl" /><Skeleton className="h-[480px] w-full" /></div>;

  const t = Date.now();
  const ended = event.startAt <= t;
  const presale = event.onSaleAt && event.onSaleAt > t;
  const closed = event.status === "cancelled" || ended || presale || event.soldOut;
  const banner = event.status === "cancelled" ? { tone: "bad", text: "This event was cancelled. Every ticket was refunded automatically." } : ended ? { tone: "muted", text: "This event has already happened." } : presale ? { tone: "accent", text: `Tickets go on sale ${eventLong(event.onSaleAt)} at ${eventTime(event.onSaleAt)}.` } : event.soldOut ? { tone: "bad", text: "Sold out. Seats can come back when someone's hold runs out or an order is refunded, so check again soon." } : null;

  return (
    <div>
      <Poster art={event.art} className="h-[300px] sm:h-[340px]" intensity={1.2}>
        <div className="absolute inset-0 bg-gradient-to-t from-black/85 via-black/45 to-black/15" />
        <div className="mx-auto flex h-full max-w-7xl flex-col justify-end px-4 pb-7 text-white sm:px-6">
          <div className="flex flex-wrap items-center gap-2 text-xs font-bold">
            <span className="rounded-full bg-white/20 px-3 py-1 backdrop-blur">{config?.categories.find((c) => c.key === event.category)?.label}</span>
            {event.almostGone && <span className="rounded-full bg-white px-3 py-1 text-[#e0314f]">Almost gone</span>}
            <span className="rounded-full bg-black/35 px-3 py-1 backdrop-blur">{until(event.startAt)}</span>
            <button onClick={() => saved?.toggleFav(event.id)} aria-pressed={saved?.fav.has(event.id)} className="ml-auto inline-flex items-center gap-1.5 rounded-full bg-black/35 px-3 py-1 backdrop-blur transition hover:bg-black/55"><Heart className={cx("h-3.5 w-3.5", saved?.fav.has(event.id) && "fill-[#ff5470] text-[#ff5470]")} />{saved?.fav.has(event.id) ? "Saved" : "Save"}</button>
          </div>
          <motion.h1 initial={{ opacity: 0, y: 16 }} animate={{ opacity: 1, y: 0 }} className="mt-3 font-display text-4xl font-extrabold leading-tight sm:text-5xl">{event.title}</motion.h1>
          <p className="mt-1 text-lg text-white/85">{event.artist}</p>
          <div className="mt-4 flex flex-wrap gap-x-6 gap-y-2 text-sm text-white/90">
            <span className="flex items-center gap-1.5"><CalendarDays className="h-4 w-4" />{eventLong(event.startAt)}</span>
            <span className="flex items-center gap-1.5"><Clock className="h-4 w-4" />Doors {eventTime(event.doorsAt)} · Show {eventTime(event.startAt)}</span>
            <span className="flex items-center gap-1.5"><MapPin className="h-4 w-4" />{event.venue.name}, {event.venue.city}</span>
          </div>
        </div>
      </Poster>

      <div className="mx-auto grid max-w-7xl gap-8 px-4 py-8 sm:px-6 lg:grid-cols-[1fr_360px]">
        <div className="min-w-0 space-y-8">
          {banner && (
            <div className={cx("flex items-start gap-3 rounded-2xl border p-4 text-sm", banner.tone === "bad" ? "border-bad/30 bg-bad/10 text-bad" : banner.tone === "accent" ? "border-accent/30 bg-accent/10 text-accent" : "border-line bg-soft text-muted")}>
              <Info className="mt-0.5 h-4 w-4 shrink-0" /><span className="flex-1 font-medium">{banner.text}</span>
              {event.soldOut && event.status === "published" && !ended && (
                <button className="btn-soft btn-sm shrink-0 !text-ink" onClick={() => saved?.toggleWait(event.id)}>{saved?.wait.has(event.id) ? <><BellOff className="h-3.5 w-3.5" />Leave list</> : <><Bell className="h-3.5 w-3.5" />Notify me</>}</button>
              )}
            </div>
          )}

          {map?.mine && !closed && (
            <div className="card flex flex-wrap items-center gap-4 border-brand/40 p-4">
              <HoldTimer until={map.mine.holdUntil} total={(config?.holdMinutes ?? 10) * 60000} size={56} />
              <div className="min-w-0 flex-1"><p className="font-bold">You have {map.mine.seatIds.length} seats on hold</p><p className="text-sm text-muted">Finish paying before the timer runs out, or pick different seats and continue.</p></div>
              <Link to={`/checkout/${map.mine.orderId}`} className="btn-primary">Go to checkout <ArrowRight className="h-4 w-4" /></Link>
            </div>
          )}

          {!closed && (
            <section>
              <div className="mb-4 flex flex-wrap items-end justify-between gap-3">
                <div><h2 className="font-display text-2xl font-extrabold">Choose your seats</h2><p className="text-sm text-muted">Click seats on the map, or let us find the best ones together.</p></div>
                <div className="flex items-center gap-2 rounded-2xl border border-line bg-surface p-1.5">
                  <Users className="ml-2 h-4 w-4 text-muted" />
                  <button className="btn-ghost btn-sm !p-1.5" onClick={() => setQty((q) => Math.max(1, q - 1))} aria-label="Fewer tickets"><Minus className="h-4 w-4" /></button>
                  <span className="w-5 text-center font-display font-extrabold">{qty}</span>
                  <button className="btn-ghost btn-sm !p-1.5" onClick={() => setQty((q) => Math.min(limit, q + 1))} aria-label="More tickets"><Plus className="h-4 w-4" /></button>
                  <button className="btn-soft btn-sm" onClick={findBest} disabled={!map}><Wand2 className="h-3.5 w-3.5" />Best seats</button>
                </div>
              </div>
              {map ? <SeatMap map={map} selected={selected} gaSelected={gaSel} onSeat={toggle} onGa={(sec) => setGa(sec, (gaSel[sec.id] ?? 0) + 1)} /> : <Skeleton className="aspect-[1000/600] w-full" />}
              {map && <div className="mt-4"><Legend sections={map.sections} /></div>}

              {map?.sections.filter((s) => s.kind === "ga").map((sec) => (
                <div key={sec.id} className="card mt-4 flex flex-wrap items-center justify-between gap-4 p-4">
                  <div><p className="font-bold">{sec.name} <span className="text-sm font-medium text-muted">· standing</span></p><p className="text-sm text-muted">{sec.available > 0 ? `${sec.available} left · ${money(sec.priceCents, { round: true })} each` : "Sold out"}</p></div>
                  <div className="flex items-center gap-3">
                    <button className="btn-soft !rounded-full !p-2" onClick={() => setGa(sec, (gaSel[sec.id] ?? 0) - 1)} disabled={!gaSel[sec.id]} aria-label={`Remove a ${sec.name} ticket`}><Minus className="h-4 w-4" /></button>
                    <span className="w-6 text-center font-display text-lg font-extrabold">{gaSel[sec.id] ?? 0}</span>
                    <button className="btn-soft !rounded-full !p-2" onClick={() => setGa(sec, (gaSel[sec.id] ?? 0) + 1)} disabled={sec.available <= 0} aria-label={`Add a ${sec.name} ticket`}><Plus className="h-4 w-4" /></button>
                  </div>
                </div>
              ))}
            </section>
          )}

          <section className="grid gap-6 md:grid-cols-[1.3fr_1fr]">
            <div><h2 className="font-display text-2xl font-extrabold">About this event</h2><p className="mt-3 whitespace-pre-line leading-relaxed text-muted">{event.description}</p></div>
            <div className="card p-5">
              <p className="text-xs font-bold uppercase tracking-widest text-muted">Venue</p>
              <p className="mt-2 font-display text-lg font-extrabold">{event.venue.name}</p>
              <p className="text-sm text-muted">{event.venue.address}, {event.venue.city}</p>
              <p className="mt-3 text-sm text-muted">{event.venue.description}</p>
              <div className="mt-4 space-y-1.5 border-t border-line pt-4 text-sm">
                {event.prices.map((p) => <div key={p.sectionId} className="flex justify-between"><span className="text-muted">{p.name}</span><span className="font-semibold">{money(p.priceCents, { round: true })}</span></div>)}
              </div>
            </div>
          </section>
        </div>

        <aside className="hidden lg:block">
          <div className="sticky top-24"><Summary {...{ lines, subtotal, count, busy, closed, checkout, config, limit }} /></div>
        </aside>
      </div>

      {/* phone: sticky bottom bar */}
      {!closed && (
        <div className="glass fixed inset-x-0 bottom-0 z-30 border-x-0 border-b-0 p-3 lg:hidden">
          <div className="mx-auto flex max-w-lg items-center gap-3">
            <div className="min-w-0 flex-1"><p className="text-xs text-muted">{count ? `${count} ${count === 1 ? "ticket" : "tickets"}` : "No seats selected"}</p><p className="font-display text-lg font-extrabold">{count ? money(subtotal) : "Pick seats"}</p></div>
            <button className="btn-primary btn-lg !py-3" disabled={!count || busy} onClick={checkout}>{busy ? <Spinner className="h-4 w-4" /> : <>Continue <ArrowRight className="h-4 w-4" /></>}</button>
          </div>
        </div>
      )}
      {!closed && <div className="h-20 lg:hidden" />}
    </div>
  );
}

function Summary({ lines, subtotal, count, busy, closed, checkout, config, limit }) {
  const fee = count ? Math.round((subtotal * (config?.feePct ?? 0)) / 100) + (config?.feeFixedCents ?? 0) * count : 0;
  return (
    <div className="card p-5">
      <p className="font-display text-lg font-extrabold">Your selection</p>
      <div className="mt-4 min-h-[88px]">
        <AnimatePresence initial={false}>
          {lines.length === 0 && !closed && <motion.p key="empty" initial={{ opacity: 0 }} animate={{ opacity: 1 }} className="text-sm text-muted">Pick up to {limit} seats on the map. The price updates as you go.</motion.p>}
          {lines.map((l) => (
            <motion.div key={l.key} layout initial={{ opacity: 0, height: 0 }} animate={{ opacity: 1, height: "auto" }} exit={{ opacity: 0, height: 0 }} className="flex items-start justify-between gap-3 overflow-hidden py-1.5 text-sm">
              <span className="text-muted">{l.label}</span><span className="shrink-0 font-semibold">{money(l.price)}</span>
            </motion.div>
          ))}
        </AnimatePresence>
      </div>
      <div className="mt-3 space-y-1.5 border-t border-line pt-4 text-sm">
        <div className="flex justify-between"><span className="text-muted">Tickets</span><span className="font-semibold">{money(subtotal)}</span></div>
        <div className="flex justify-between"><span className="text-muted">Service fee</span><span className="font-semibold">{count ? money(fee) : "–"}</span></div>
        <div className="flex items-end justify-between pt-2"><span className="font-bold">Total</span><span className="font-display text-2xl font-extrabold">{count ? money(subtotal + fee) : "$0.00"}</span></div>
      </div>
      <button className="btn-primary btn-lg mt-5 w-full" disabled={!count || busy || closed} onClick={checkout}>{busy ? <Spinner className="h-5 w-5" /> : <>Continue to checkout <ArrowRight className="h-4 w-4" /></>}</button>
      <p className="mt-3 flex items-start gap-2 text-xs text-muted"><Timer className="mt-0.5 h-3.5 w-3.5 shrink-0 text-brand" />We hold your seats for {config?.holdMinutes} minutes once you continue.</p>
      <p className="mt-2 flex items-start gap-2 text-xs text-muted"><Sparkles className="mt-0.5 h-3.5 w-3.5 shrink-0 text-brand" />Try promo code WELCOME10 at checkout.</p>
    </div>
  );
}
