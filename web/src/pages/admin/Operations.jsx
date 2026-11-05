import { useCallback, useEffect, useState } from "react";
import { Check, Hourglass, ScanLine, Search, ShieldAlert, X } from "lucide-react";
import { api, qs } from "../../lib/api";
import { useToast } from "../../lib/toast";
import { useNow } from "../../lib/session";
import { useSocketEvent } from "../../lib/live";
import { money, dateTime, ago, label } from "../../lib/format";
import { Confirm, Empty, PageHeader, Skeleton, Stat, Status, useAsync } from "../../components/ui";
import { AdminTable, SearchBox, Toolbar } from "./kit";
import { OrderDrawer } from "./Orders";

export default function Operations({ tab }) {
  return tab === "holds" ? <Holds /> : tab === "tickets" ? <Tickets /> : <Checkin />;
}

function Checkin() {
  const [event, setEvent] = useState("");
  const { data, loading, reload } = useAsync(() => api.get(`/api/admin/checkins${qs({ event })}`), [event]);
  useSocketEvent("checkin", useCallback(() => reload(), [reload]));
  const sum = data?.summary ?? {};
  return (
    <div>
      <PageHeader eyebrow="Operations" title="Check-in" subtitle="Every scan from every gate, live. Open the gate scanner on a phone to add to it." actions={<a href="/scan" className="btn-primary btn-sm"><ScanLine className="h-4 w-4" />Open scanner</a>} />
      <div className="mb-6 grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <Stat label="Valid entries" value={(sum.valid ?? 0).toLocaleString("en-US")} icon={Check} tone="ok" hint="tickets accepted" />
        <Stat label="Already used" value={sum.already_used ?? 0} icon={ShieldAlert} tone="accent" hint="duplicate scans blocked" />
        <Stat label="Invalid" value={(sum.invalid ?? 0) + (sum.void ?? 0)} icon={X} tone="bad" hint="forged or refunded tickets" />
        <Stat label="Wrong event" value={sum.wrong_event ?? 0} icon={ScanLine} tone="brand" hint="ticket for another show" />
      </div>
      <Toolbar>
        <select className="input !w-auto !py-2" value={event} onChange={(e) => setEvent(e.target.value)} aria-label="Event"><option value="">All events</option>{data?.events.map((e) => <option key={e.id} value={e.id}>{e.title}</option>)}</select>
        <span className="ml-auto flex items-center gap-2 text-sm text-muted"><span className="relative flex h-2 w-2"><span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-ok opacity-60" /><span className="relative inline-flex h-2 w-2 rounded-full bg-ok" /></span>Live</span>
      </Toolbar>
      {loading && !data ? <Skeleton className="h-80" /> : data.items.length === 0 ? <div className="card"><Empty icon={ScanLine} title="No scans yet" /></div> : (
        <AdminTable>
          <table className="tbl"><thead><tr><th>Time</th><th>Result</th><th>Guest</th><th>Event</th><th>Gate</th><th>Scanned by</th></tr></thead>
            <tbody>{data.items.map((s) => (
              <tr key={s.id}><td className="whitespace-nowrap text-muted">{dateTime(s.at)}</td><td><Status value={s.result} /></td><td><span className="block font-semibold">{s.holderName ?? "Unknown"}</span><span className="font-mono text-xs text-muted">{s.code}</span></td><td className="max-w-[220px] truncate">{s.event ?? "–"}</td><td>{s.gate ?? "–"}</td><td className="text-muted">{s.staff}</td></tr>
            ))}</tbody>
          </table>
        </AdminTable>
      )}
    </div>
  );
}

function Holds() {
  const { data, loading, reload } = useAsync(() => api.get("/api/admin/holds"), []);
  const now = useNow(1000);
  useEffect(() => {
    const t = setInterval(reload, 5000);
    return () => clearInterval(t);
  }, [reload]);
  const total = data?.items.reduce((n, h) => n + h.seats, 0) ?? 0;
  return (
    <div>
      <PageHeader eyebrow="Operations" title="Live holds" subtitle="Seats customers are paying for right now. They return to sale automatically when the timer ends." />
      <div className="mb-6 grid gap-4 sm:grid-cols-3">
        <Stat label="People checking out" value={data?.items.length ?? "–"} icon={Hourglass} tone="brand" />
        <Stat label="Seats held" value={total} icon={Hourglass} tone="accent" />
        <Stat label="Value in checkout" value={money(data?.items.reduce((n, h) => n + h.totalCents, 0) ?? 0)} icon={Hourglass} tone="ok" />
      </div>
      {loading && !data ? <Skeleton className="h-64" /> : data.items.length === 0 ? <div className="card"><Empty icon={Hourglass} title="No active holds" hint="Seats on hold appear here while customers pay." /></div> : (
        <AdminTable>
          <table className="tbl"><thead><tr><th>Order</th><th>Customer</th><th>Event</th><th>Seats</th><th>Total</th><th>Time left</th></tr></thead>
            <tbody>{data.items.map((h) => {
              const s = Math.max(0, Math.ceil((h.holdUntil - now) / 1000));
              return <tr key={h.id}><td className="font-mono text-brand">{h.code}</td><td className="font-semibold">{h.customer}</td><td className="max-w-[240px] truncate">{h.event}</td><td>{h.seats}</td><td>{money(h.totalCents)}</td><td><span className={`badge ${s < 120 ? "bg-bad/12 text-bad" : "bg-accent/15 text-accent"}`}>{Math.floor(s / 60)}:{String(s % 60).padStart(2, "0")}</span></td></tr>;
            })}</tbody>
          </table>
        </AdminTable>
      )}
    </div>
  );
}

function Tickets() {
  const toast = useToast();
  const [q, setQ] = useState("");
  const [order, setOrder] = useState(null);
  const [voidT, setVoidT] = useState(null);
  const [busy, setBusy] = useState(false);
  const { data, loading, reload } = useAsync(() => (q.length >= 2 ? api.get(`/api/admin/tickets${qs({ q })}`) : Promise.resolve({ items: [] })), [q]);
  const doVoid = async () => {
    setBusy(true);
    try {
      await api.post(`/api/admin/tickets/${voidT.id}/void`);
      toast("Ticket voided", "ok");
      setVoidT(null);
      reload();
    } catch (e) {
      toast(e.message, "error");
    } finally {
      setBusy(false);
    }
  };
  return (
    <div>
      <PageHeader eyebrow="Operations" title="Ticket lookup" subtitle="Find a ticket by its code, the order code, or the customer's name or e-mail." />
      <Toolbar><SearchBox value={q} onChange={setQ} placeholder="Ticket code, order code, name or e-mail…" /></Toolbar>
      {q.length < 2 ? <div className="card"><Empty icon={Search} title="Search for a ticket" hint="Type at least two characters." /></div> : loading && !data ? <Skeleton className="h-64" /> : data.items.length === 0 ? <div className="card"><Empty icon={Search} title="Nothing found" /></div> : (
        <AdminTable>
          <table className="tbl"><thead><tr><th>Ticket</th><th>Holder</th><th>Event</th><th>Seat</th><th>Status</th><th>Order</th><th /></tr></thead>
            <tbody>{data.items.map((t) => (
              <tr key={t.id}><td className="font-mono font-bold">{t.code}</td><td><span className="block font-semibold">{t.customer}</span><span className="text-xs text-muted">{t.email}</span></td><td className="max-w-[200px] truncate">{t.event}</td><td className="text-muted">{t.label}</td>
                <td><Status value={t.status} text={t.status === "used" ? `Scanned ${ago(t.usedAt)}` : label(t.status)} /></td>
                <td><button className="font-mono text-brand hover:underline" onClick={() => setOrder(t.orderId)}>{t.order}</button></td>
                <td className="text-right">{t.status === "valid" && <button className="btn-danger btn-sm" onClick={() => setVoidT(t)}>Void</button>}</td></tr>
            ))}</tbody>
          </table>
        </AdminTable>
      )}
      <OrderDrawer id={order} onClose={() => setOrder(null)} />
      <Confirm open={!!voidT} onClose={() => setVoidT(null)} danger busy={busy} onConfirm={doVoid} confirmText="Void ticket" title="Void this ticket?" text="The QR code stops working at the gate. This does not refund the order." />
    </div>
  );
}
