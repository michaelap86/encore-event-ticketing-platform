import { useState } from "react";
import { Link, useParams, useSearchParams } from "react-router-dom";
import { motion } from "framer-motion";
import { CalendarPlus, Check, Printer, RotateCcw, Ticket as TicketIcon } from "lucide-react";
import { api } from "../lib/api";
import { useToast } from "../lib/toast";
import { money, dateTime } from "../lib/format";
import Ticket, { DownloadHint } from "../components/Ticket";
import { Confirm, Empty, Skeleton, Status, useAsync } from "../components/ui";

const ics = (o) => {
  const f = (t) => new Date(t).toISOString().replace(/[-:]|\.\d{3}/g, "");
  const body = ["BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//Encore//Tickets//EN", "BEGIN:VEVENT", `UID:${o.code}@encore`, `DTSTAMP:${f(Date.now())}`, `DTSTART:${f(o.event.startAt)}`, `DTEND:${f(o.event.startAt + 3 * 3600000)}`, `SUMMARY:${o.event.title}`, `LOCATION:${o.event.venue}, ${o.event.address}, ${o.event.city}`, "END:VEVENT", "END:VCALENDAR"].join("\r\n");
  const url = URL.createObjectURL(new Blob([body], { type: "text/calendar" }));
  const a = document.createElement("a");
  a.href = url;
  a.download = `${o.event.title.replace(/\W+/g, "-")}.ics`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
};

export default function Order() {
  const { id } = useParams();
  const [params] = useSearchParams();
  const toast = useToast();
  const { data, loading, error, reload } = useAsync(() => api.get(`/api/me/orders/${id}`), [id]);
  const [confirm, setConfirm] = useState(false);
  const [busy, setBusy] = useState(false);
  if (error) return <div className="mx-auto max-w-xl px-4 py-20"><div className="card"><Empty icon={TicketIcon} title="Order not found" action={<Link to="/account" className="btn-primary">My tickets</Link>} /></div></div>;
  if (loading || !data) return <div className="mx-auto max-w-4xl space-y-4 px-4 py-10"><Skeleton className="h-24 w-full" /><Skeleton className="h-56 w-full" /></div>;
  const o = data.order;
  const fresh = params.get("new") === "1";

  const refund = async () => {
    setBusy(true);
    try {
      await api.post(`/api/me/orders/${o.id}/refund`);
      toast("Refund processed", "ok", `${money(o.totalCents)} goes back to your card.`);
      setConfirm(false);
      reload();
    } catch (e) {
      toast(e.message, "error");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="mx-auto max-w-4xl px-4 py-8 sm:px-6 lg:py-12">
      {fresh && o.status === "paid" && (
        <motion.div initial={{ opacity: 0, scale: 0.96 }} animate={{ opacity: 1, scale: 1 }} className="card relative mb-8 overflow-hidden p-7 text-center">
          <div className="absolute inset-0 opacity-60" style={{ background: "radial-gradient(500px 200px at 50% -20%, rgb(var(--ok) / .25), transparent)" }} />
          <motion.span initial={{ scale: 0 }} animate={{ scale: 1 }} transition={{ type: "spring", stiffness: 300, damping: 14, delay: 0.15 }} className="relative mx-auto grid h-16 w-16 place-items-center rounded-full bg-ok text-white shadow-glow"><Check className="h-8 w-8" strokeWidth={3} /></motion.span>
          <h1 className="relative mt-4 font-display text-3xl font-extrabold">You are going!</h1>
          <p className="relative mt-1 text-muted">Your tickets are below, and a copy is saved in your account. Order {o.code}.</p>
        </motion.div>
      )}
      {!fresh && (
        <div className="mb-6"><h1 className="font-display text-3xl font-extrabold">Order {o.code}</h1><p className="text-sm text-muted">Placed {dateTime(o.createdAt)}</p></div>
      )}

      {o.status === "refunded" && <div className="mb-6 rounded-2xl border border-bad/30 bg-bad/10 p-4 text-sm font-medium text-bad">This order was refunded{o.refundReason ? ` (${o.refundReason})` : ""}. The tickets are no longer valid.</div>}

      <div className="space-y-5">
        {o.tickets?.map((t, i) => <Ticket key={t.id} ticket={t} event={o.event} index={i} />)}
      </div>
      {o.status === "paid" && <div className="mt-4"><DownloadHint /></div>}

      <div className="no-print mt-8 grid gap-5 md:grid-cols-[1fr_320px]">
        <div className="card p-5">
          <div className="flex items-center justify-between"><h2 className="font-display text-lg font-extrabold">Receipt</h2><Status value={o.status} /></div>
          <div className="mt-4 space-y-1.5 text-sm">
            {o.items.map((i) => <div key={i.seatId} className="flex justify-between gap-3"><span className="text-muted">{i.label}</span><span className="font-semibold">{money(i.priceCents)}</span></div>)}
            <div className="flex justify-between border-t border-line pt-2"><span className="text-muted">Service fee</span><span>{money(o.feeCents)}</span></div>
            {o.discountCents > 0 && <div className="flex justify-between text-ok"><span>Promo {o.promo?.code}</span><span>−{money(o.discountCents)}</span></div>}
            <div className="flex justify-between pt-1 text-base"><span className="font-bold">Total</span><span className="font-display text-xl font-extrabold">{money(o.totalCents)}</span></div>
            {o.paymentMethod && <p className="pt-2 text-xs text-muted">Paid with {o.paymentMethod} · {o.paymentRef}</p>}
          </div>
        </div>
        <div className="space-y-3">
          {o.status === "paid" && <button className="btn-soft w-full" onClick={() => ics(o)}><CalendarPlus className="h-4 w-4" />Add to calendar</button>}
          {o.status === "paid" && <button className="btn-soft w-full" onClick={() => window.print()}><Printer className="h-4 w-4" />Print tickets</button>}
          {o.refundable && <button className="btn-danger w-full" onClick={() => setConfirm(true)}><RotateCcw className="h-4 w-4" />Request a refund</button>}
          {o.status === "paid" && !o.refundable && <p className="text-xs text-muted">Refunds close shortly before the show, and after a ticket has been scanned.</p>}
          <Link to="/account" className="btn-ghost w-full">All my tickets</Link>
        </div>
      </div>

      <Confirm open={confirm} onClose={() => setConfirm(false)} danger busy={busy} onConfirm={refund} confirmText="Refund order" title="Refund this order?"
        text={`All ${o.tickets?.length} tickets are cancelled and ${money(o.totalCents)} goes back to your card. The seats go back on sale.`} />
    </div>
  );
}
