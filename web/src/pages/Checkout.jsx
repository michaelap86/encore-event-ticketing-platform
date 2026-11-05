import { useEffect, useState } from "react";
import { Link, Navigate, useNavigate, useParams } from "react-router-dom";
import { motion } from "framer-motion";
import { CalendarDays, CreditCard, Lock, MapPin, ShieldCheck, TicketPercent, TimerOff, X } from "lucide-react";
import { api, ApiError } from "../lib/api";
import { useSession } from "../lib/session";
import { useToast } from "../lib/toast";
import { money, eventLong, eventTime } from "../lib/format";
import Poster from "../components/Poster";
import HoldTimer, { useHoldLeft } from "../components/Hold";
import { Empty, Field, Modal, Skeleton, Spinner, useAsync } from "../components/ui";

const group = (v) => v.replace(/\D/g, "").slice(0, 19).replace(/(.{4})/g, "$1 ").trim();
const expFmt = (v) => {
  const d = v.replace(/\D/g, "").slice(0, 4);
  return d.length > 2 ? `${d.slice(0, 2)}/${d.slice(2)}` : d;
};

export default function Checkout() {
  const { id } = useParams();
  const { config } = useSession();
  const toast = useToast();
  const nav = useNavigate();
  const { data, loading, error, reload } = useAsync(() => api.get(`/api/me/orders/${id}`), [id]);
  const [order, setOrder] = useState(null);
  const [promo, setPromo] = useState("");
  const [promoBusy, setPromoBusy] = useState(false);
  const [card, setCard] = useState({ number: "", exp: "", cvc: "" });
  const [errs, setErrs] = useState({});
  const [paying, setPaying] = useState(false);
  const [expired, setExpired] = useState(false);

  useEffect(() => {
    if (data) setOrder(data.order);
  }, [data]);
  const left = useHoldLeft(order?.holdUntil ?? 0);
  useEffect(() => {
    if (order?.status === "pending" && order.holdUntil && left <= 0) setExpired(true);
  }, [left, order]);

  if (error) return <div className="mx-auto max-w-xl px-4 py-20"><div className="card"><Empty icon={TimerOff} title="Order not found" hint="Sign in with the account that picked these seats." action={<Link to="/events" className="btn-primary">Browse events</Link>} /></div></div>;
  if (loading || !order) return <div className="mx-auto max-w-5xl space-y-4 px-4 py-10"><Skeleton className="h-10 w-64" /><Skeleton className="h-[420px] w-full" /></div>;
  if (order.status === "paid") return <Navigate to={`/orders/${order.id}`} replace />;
  const dead = order.status !== "pending" || expired;

  const applyPromo = async (code) => {
    setPromoBusy(true);
    try {
      const r = await api.post(`/api/me/orders/${order.id}/promo`, { code });
      setOrder(r.order);
      if (code) toast("Promo code applied", "ok");
      else setPromo("");
    } catch (e) {
      toast(e.message, "error");
    } finally {
      setPromoBusy(false);
    }
  };
  const pay = async (e) => {
    e.preventDefault();
    setErrs({});
    setPaying(true);
    try {
      await api.post(`/api/me/orders/${order.id}/pay`, card);
      nav(`/orders/${order.id}?new=1`, { replace: true });
    } catch (err) {
      if (err instanceof ApiError && err.status === 410) setExpired(true);
      else if (err.data?.field) setErrs({ [err.data.field]: err.message });
      else setErrs({ form: err.message });
    } finally {
      setPaying(false);
    }
  };
  const release = async () => {
    try { await api.post(`/api/me/orders/${order.id}/release`); } catch { /* already gone */ }
    nav(`/events/${order.event.slug}`);
  };

  return (
    <div className="mx-auto max-w-5xl px-4 py-8 sm:px-6 lg:py-12">
      <div className="mb-6 flex items-center justify-between gap-4">
        <div><h1 className="font-display text-3xl font-extrabold">Checkout</h1><p className="text-sm text-muted">Order {order.code}</p></div>
        {!dead && <div className="flex items-center gap-3"><div className="hidden text-right text-xs text-muted sm:block">Seats held for<br /><span className="font-semibold text-ink">the next few minutes</span></div><HoldTimer until={order.holdUntil} total={(config?.holdMinutes ?? 10) * 60000} /></div>}
      </div>

      <div className="grid gap-6 lg:grid-cols-[1fr_380px]">
        <div className="space-y-6">
          <motion.form initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} onSubmit={pay} className="card space-y-5 p-6" aria-disabled={dead}>
            <div className="flex items-center justify-between">
              <h2 className="flex items-center gap-2 font-display text-xl font-extrabold"><CreditCard className="h-5 w-5 text-brand" />Payment</h2>
              <span className="flex items-center gap-1.5 text-xs font-semibold text-ok"><Lock className="h-3.5 w-3.5" />Test mode · nothing is charged</span>
            </div>
            <Field label="Card number" error={errs.number}>
              <input className="input font-mono tracking-wider" inputMode="numeric" autoComplete="cc-number" placeholder="4242 4242 4242 4242" value={card.number} onChange={(e) => setCard({ ...card, number: group(e.target.value) })} disabled={dead} required />
            </Field>
            <div className="grid grid-cols-2 gap-4">
              <Field label="Expiry" error={errs.exp}><input className="input font-mono" inputMode="numeric" autoComplete="cc-exp" placeholder="MM/YY" value={card.exp} onChange={(e) => setCard({ ...card, exp: expFmt(e.target.value) })} disabled={dead} required /></Field>
              <Field label="Security code" error={errs.cvc}><input className="input font-mono" inputMode="numeric" autoComplete="cc-csc" placeholder="123" maxLength={4} value={card.cvc} onChange={(e) => setCard({ ...card, cvc: e.target.value.replace(/\D/g, "") })} disabled={dead} required /></Field>
            </div>
            {errs.form && <p className="rounded-xl bg-bad/10 px-4 py-3 text-sm font-medium text-bad" role="alert">{errs.form}</p>}
            <div className="flex flex-wrap items-center gap-3 rounded-xl bg-soft px-4 py-3 text-xs text-muted">
              <span>Test cards:</span>
              <button type="button" className="font-mono font-semibold text-ink hover:text-brand" onClick={() => setCard({ number: "4242 4242 4242 4242", exp: "12/39", cvc: "123" })}>4242 … succeeds</button>
              <button type="button" className="font-mono font-semibold text-ink hover:text-brand" onClick={() => setCard({ number: "4000 0000 0000 0002", exp: "12/39", cvc: "123" })}>4000 … 0002 declined</button>
              <button type="button" className="font-mono font-semibold text-ink hover:text-brand" onClick={() => setCard({ number: "4000 0000 0000 9995", exp: "12/39", cvc: "123" })}>… 9995 no funds</button>
            </div>
            <button className="btn-primary btn-lg w-full" disabled={paying || dead}>{paying ? <Spinner className="h-5 w-5" /> : <>Pay {money(order.totalCents)}</>}</button>
            <p className="flex items-center justify-center gap-1.5 text-xs text-muted"><ShieldCheck className="h-3.5 w-3.5 text-ok" />Your tickets are issued the moment the payment succeeds.</p>
          </motion.form>

          <div className="card p-6">
            <h2 className="flex items-center gap-2 font-display text-xl font-extrabold"><TicketPercent className="h-5 w-5 text-brand" />Promo code</h2>
            {order.promo ? (
              <div className="mt-4 flex items-center justify-between rounded-xl bg-ok/10 px-4 py-3 text-sm"><span className="font-semibold text-ok">{order.promo.code} applied · −{money(order.discountCents)}</span><button className="btn-ghost btn-sm" onClick={() => applyPromo("")} disabled={dead}><X className="h-4 w-4" />Remove</button></div>
            ) : (
              <form onSubmit={(e) => { e.preventDefault(); applyPromo(promo); }} className="mt-4 flex gap-2">
                <input className="input uppercase" placeholder="WELCOME10" value={promo} onChange={(e) => setPromo(e.target.value)} disabled={dead} />
                <button className="btn-soft" disabled={!promo.trim() || promoBusy || dead}>{promoBusy ? <Spinner className="h-4 w-4" /> : "Apply"}</button>
              </form>
            )}
          </div>
        </div>

        <aside>
          <div className="card sticky top-24 overflow-hidden">
            <Poster art={order.event.art} className="h-28"><div className="absolute inset-0 bg-gradient-to-t from-black/60 to-transparent" /></Poster>
            <div className="p-5">
              <p className="font-display text-lg font-extrabold">{order.event.title}</p>
              <p className="mt-2 flex items-center gap-2 text-sm text-muted"><CalendarDays className="h-4 w-4 shrink-0" />{eventLong(order.event.startAt)} · {eventTime(order.event.startAt)}</p>
              <p className="mt-1 flex items-center gap-2 text-sm text-muted"><MapPin className="h-4 w-4 shrink-0" />{order.event.venue}, {order.event.city}</p>
              <div className="mt-4 space-y-1.5 border-t border-line pt-4">
                {order.items.map((i) => <div key={i.seatId} className="flex justify-between gap-3 text-sm"><span className="text-muted">{i.label}</span><span className="shrink-0 font-semibold">{money(i.priceCents)}</span></div>)}
              </div>
              <div className="mt-4 space-y-1.5 border-t border-line pt-4 text-sm">
                <div className="flex justify-between"><span className="text-muted">Tickets</span><span>{money(order.subtotalCents)}</span></div>
                <div className="flex justify-between"><span className="text-muted">Service fee</span><span>{money(order.feeCents)}</span></div>
                {order.discountCents > 0 && <div className="flex justify-between text-ok"><span>Promo</span><span>−{money(order.discountCents)}</span></div>}
                <div className="flex items-end justify-between pt-2"><span className="font-bold">Total</span><span className="font-display text-2xl font-extrabold">{money(order.totalCents)}</span></div>
              </div>
              <button className="btn-ghost mt-4 w-full text-bad hover:!bg-bad/10" onClick={release} disabled={dead}>Cancel and release seats</button>
            </div>
          </div>
        </aside>
      </div>

      <Modal open={dead} onClose={() => nav(`/events/${order.event.slug}`)} title="Your seat hold ended"
        footer={<><Link to="/events" className="btn-ghost">Other events</Link><Link to={`/events/${order.event.slug}`} className="btn-primary">Choose seats again</Link></>}>
        <div className="flex items-start gap-4"><span className="grid h-12 w-12 shrink-0 place-items-center rounded-2xl bg-bad/12 text-bad"><TimerOff className="h-6 w-6" /></span>
          <p className="text-sm text-muted">The {config?.holdMinutes}-minute hold ran out, so the seats went back on sale. Nothing was charged. If they are still free you can pick them again.</p></div>
      </Modal>
    </div>
  );
}
