import { useState } from "react";
import { useSearchParams } from "react-router-dom";
import { Download, Receipt, RotateCcw } from "lucide-react";
import { api, qs } from "../../lib/api";
import { useToast } from "../../lib/toast";
import { money, dateTime } from "../../lib/format";
import { Confirm, Drawer, Empty, Field, PageHeader, Pager, Skeleton, Status, useAsync } from "../../components/ui";
import { AdminTable, Row, SearchBox, Toolbar } from "./kit";

const LIMIT = 25;

export default function Orders() {
  const [params] = useSearchParams();
  const [q, setQ] = useState(params.get("q") ?? "");
  const [status, setStatus] = useState("");
  const [offset, setOffset] = useState(0);
  const [open, setOpen] = useState(null);
  const { data, loading, reload } = useAsync(() => api.get(`/api/admin/orders${qs({ q, status, limit: LIMIT, offset })}`), [q, status, offset]);
  return (
    <div>
      <PageHeader eyebrow="Sales" title="Orders" subtitle="Every checkout, with the customer, payment and tickets behind it." actions={<a className="btn-soft btn-sm" href="/api/admin/export/orders.csv" download><Download className="h-3.5 w-3.5" />Export CSV</a>} />
      <Toolbar>
        <SearchBox value={q} onChange={(v) => { setQ(v); setOffset(0); }} placeholder="Order code, name or e-mail…" />
        <select className="input !w-auto !py-2" value={status} onChange={(e) => { setStatus(e.target.value); setOffset(0); }} aria-label="Status"><option value="">Any status</option>{["paid", "refunded", "pending", "expired", "cancelled"].map((s) => <option key={s} value={s}>{s[0].toUpperCase() + s.slice(1)}</option>)}</select>
        {data && <span className="ml-auto text-sm text-muted">{data.total.toLocaleString("en-US")} orders</span>}
      </Toolbar>
      {loading && !data ? <Skeleton className="h-96" /> : data.items.length === 0 ? <div className="card"><Empty icon={Receipt} title="No orders match" /></div> : (
        <AdminTable>
          <table className="tbl">
            <thead><tr><th>Order</th><th>Customer</th><th>Event</th><th>Tickets</th><th>Total</th><th>Payment</th><th>Status</th><th>Placed</th></tr></thead>
            <tbody>{data.items.map((o) => (
              <tr key={o.id} onClick={() => setOpen(o.id)} className="cursor-pointer">
                <td className="font-mono text-brand">{o.code}</td>
                <td><span className="block font-semibold">{o.customer.name}</span><span className="text-xs text-muted">{o.customer.email}</span></td>
                <td className="max-w-[220px] truncate">{o.event.title}</td><td>{o.tickets}</td><td className="font-semibold">{money(o.totalCents)}</td>
                <td className="text-muted">{o.method ?? "–"}</td><td><Status value={o.status} /></td><td className="whitespace-nowrap text-muted">{dateTime(o.paidAt ?? o.createdAt)}</td>
              </tr>
            ))}</tbody>
          </table>
          <Pager total={data.total} limit={LIMIT} offset={offset} onChange={setOffset} />
        </AdminTable>
      )}
      <OrderDrawer id={open} onClose={() => setOpen(null)} onChanged={reload} />
    </div>
  );
}

export function OrderDrawer({ id, onClose, onChanged }) {
  const toast = useToast();
  const { data, loading, reload } = useAsync(() => (id ? api.get(`/api/admin/orders/${id}`) : Promise.resolve(null)), [id]);
  const [refund, setRefund] = useState(false);
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);
  const o = data?.order;
  const doRefund = async () => {
    setBusy(true);
    try {
      await api.post(`/api/admin/orders/${id}/refund`, { reason });
      toast("Order refunded", "ok");
      setRefund(false);
      setReason("");
      reload();
      onChanged?.();
    } catch (e) {
      toast(e.message, "error");
    } finally {
      setBusy(false);
    }
  };
  return (
    <Drawer open={!!id} onClose={onClose} title={o ? `Order ${o.code}` : "Order"} subtitle={o && o.event.title}>
      {loading || !o ? <Skeleton className="h-64" /> : (
        <div className="space-y-6">
          <div className="flex items-center justify-between"><Status value={o.status} /><span className="font-display text-2xl font-extrabold">{money(o.totalCents)}</span></div>
          <dl className="card p-4">
            <Row label="Customer">{data.customer.name}</Row><Row label="E-mail">{data.customer.email}</Row><Row label="Placed">{dateTime(o.createdAt)}</Row>
            {o.paidAt && <Row label="Paid">{dateTime(o.paidAt)}</Row>}{o.paymentMethod && <Row label="Method">{o.paymentMethod}</Row>}{o.paymentRef && <Row label="Reference"><span className="font-mono text-xs">{o.paymentRef}</span></Row>}
            {o.refundedAt && <Row label="Refunded">{dateTime(o.refundedAt)}{o.refundReason ? ` · ${o.refundReason}` : ""}</Row>}
          </dl>
          <div>
            <p className="mb-2 text-xs font-bold uppercase tracking-widest text-muted">Tickets</p>
            <div className="divide-y divide-line rounded-xl border border-line">
              {(o.tickets ?? o.items).map((t) => (
                <div key={t.id ?? t.seatId} className="flex items-center justify-between gap-3 px-4 py-3 text-sm">
                  <div className="min-w-0"><p className="truncate font-semibold">{t.label}</p>{t.code && <p className="font-mono text-xs text-muted">{t.code}</p>}</div>
                  <div className="flex shrink-0 items-center gap-2"><span className="font-semibold">{money(t.priceCents)}</span>{t.status && <Status value={t.status} />}</div>
                </div>
              ))}
            </div>
          </div>
          <dl className="card p-4"><Row label="Tickets">{money(o.subtotalCents)}</Row><Row label="Service fee">{money(o.feeCents)}</Row>{o.discountCents > 0 && <Row label={`Promo ${o.promo?.code ?? ""}`}>−{money(o.discountCents)}</Row>}<Row label="Total"><b>{money(o.totalCents)}</b></Row></dl>
          {data.payments.length > 0 && (
            <div><p className="mb-2 text-xs font-bold uppercase tracking-widest text-muted">Payments</p>
              <div className="space-y-2">{data.payments.map((p) => <div key={p.id} className="flex items-center justify-between rounded-xl bg-soft px-4 py-2.5 text-sm"><span><b className="capitalize">{p.kind}</b> · {p.method}<span className="block font-mono text-xs text-muted">{p.ref}</span></span><span className="text-right font-semibold">{p.kind === "refund" ? "−" : ""}{money(p.amountCents)}<span className="block text-xs font-normal text-muted">{dateTime(p.at)}</span></span></div>)}</div></div>
          )}
          {o.status === "paid" && <button className="btn-danger w-full" onClick={() => setRefund(true)}><RotateCcw className="h-4 w-4" />Refund this order</button>}
        </div>
      )}
      <Confirm open={refund} onClose={() => setRefund(false)} onConfirm={doRefund} busy={busy} danger confirmText="Refund" title="Refund this order?" text="All tickets are voided, the seats go back on sale and the customer is e-mailed.">
        <div className="mt-4"><Field label="Reason (optional)"><input className="input" value={reason} onChange={(e) => setReason(e.target.value)} placeholder="Duplicate purchase" /></Field></div>
      </Confirm>
    </Drawer>
  );
}
