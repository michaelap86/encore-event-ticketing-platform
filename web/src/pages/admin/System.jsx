import { useEffect, useState } from "react";
import { Mail, ScrollText } from "lucide-react";
import { api, qs } from "../../lib/api";
import { useToast } from "../../lib/toast";
import { dateTime } from "../../lib/format";
import { Drawer, Empty, Field, PageHeader, Pager, Skeleton, Spinner, useAsync } from "../../components/ui";
import { AdminTable } from "./kit";

export default function System({ tab }) {
  return tab === "emails" ? <Emails /> : tab === "logs" ? <Logs /> : <Settings />;
}

function Settings() {
  const toast = useToast();
  const { data, loading, reload } = useAsync(() => api.get("/api/admin/settings"), []);
  const [f, setF] = useState(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    if (data) {
      const s = data.settings;
      setF({ site_name: s.site_name, hold_minutes: s.hold_minutes, fee_pct: s.fee_pct, fee: (s.fee_fixed_cents / 100).toFixed(2), max_per_order: s.max_per_order, refund_window_hours: s.refund_window_hours, support_email: s.support_email, gates: s.gates.join(", ") });
    }
  }, [data]);
  if (loading || !f) return <Skeleton className="h-96" />;
  const set = (k, v) => setF((x) => ({ ...x, [k]: v }));
  const save = async (e) => {
    e.preventDefault();
    setBusy(true);
    try {
      await api.put("/api/admin/settings", {
        site_name: f.site_name, hold_minutes: Number(f.hold_minutes), fee_pct: Number(f.fee_pct), fee_fixed_cents: Math.round(Number(f.fee) * 100), max_per_order: Number(f.max_per_order),
        refund_window_hours: Number(f.refund_window_hours), support_email: f.support_email, gates: f.gates.split(",").map((g) => g.trim()).filter(Boolean),
      });
      toast("Settings saved", "ok", "New rules apply to the next checkout.");
      reload();
    } catch (err) {
      toast(err.message, "error");
    } finally {
      setBusy(false);
    }
  };
  return (
    <div>
      <PageHeader eyebrow="System" title="Settings" subtitle="Rules for holds, fees and refunds. Changes apply to the next checkout." />
      <form onSubmit={save} className="grid max-w-4xl gap-6 lg:grid-cols-2">
        <div className="card space-y-4 p-5">
          <h3 className="text-base font-bold">Checkout</h3>
          <Field label="Seat hold (minutes)" hint="How long seats stay reserved while someone pays. 3 to 30."><input type="number" className="input" min={3} max={30} value={f.hold_minutes} onChange={(e) => set("hold_minutes", e.target.value)} /></Field>
          <Field label="Max tickets per order" hint="Events can set a lower limit."><input type="number" className="input" min={1} max={12} value={f.max_per_order} onChange={(e) => set("max_per_order", e.target.value)} /></Field>
          <Field label="Refund window (hours before the show)" hint="Customers can refund themselves until then."><input type="number" className="input" min={0} max={168} value={f.refund_window_hours} onChange={(e) => set("refund_window_hours", e.target.value)} /></Field>
        </div>
        <div className="card space-y-4 p-5">
          <h3 className="text-base font-bold">Fees</h3>
          <Field label="Service fee (%)" hint="Added on top of the ticket price."><input type="number" className="input" min={0} max={20} step="0.5" value={f.fee_pct} onChange={(e) => set("fee_pct", e.target.value)} /></Field>
          <Field label="Fee per ticket (USD)"><input type="number" className="input" min={0} max={10} step="0.25" value={f.fee} onChange={(e) => set("fee", e.target.value)} /></Field>
        </div>
        <div className="card space-y-4 p-5 lg:col-span-2">
          <h3 className="text-base font-bold">Brand and gates</h3>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Site name"><input className="input" value={f.site_name} onChange={(e) => set("site_name", e.target.value)} /></Field>
            <Field label="Support e-mail"><input type="email" className="input" value={f.support_email} onChange={(e) => set("support_email", e.target.value)} /></Field>
          </div>
          <Field label="Entrance gates" hint="Comma separated. Staff pick one in the scanner."><input className="input" value={f.gates} onChange={(e) => set("gates", e.target.value)} /></Field>
        </div>
        <div className="lg:col-span-2"><button className="btn-primary btn-lg" disabled={busy}>{busy ? <Spinner className="h-5 w-5" /> : "Save settings"}</button></div>
      </form>
    </div>
  );
}

const LIMIT = 25;
function Emails() {
  const [offset, setOffset] = useState(0);
  const [open, setOpen] = useState(null);
  const { data, loading } = useAsync(() => api.get(`/api/admin/emails${qs({ limit: LIMIT, offset })}`), [offset]);
  return (
    <div>
      <PageHeader eyebrow="System" title="E-mail outbox" subtitle="Every message the platform sends: order confirmations, refunds and cancellations. Nothing leaves the demo server." />
      {loading && !data ? <Skeleton className="h-80" /> : data.items.length === 0 ? <div className="card"><Empty icon={Mail} title="No e-mails yet" /></div> : (
        <AdminTable>
          <table className="tbl"><thead><tr><th>To</th><th>Subject</th><th>Type</th><th>Sent</th></tr></thead>
            <tbody>{data.items.map((m) => <tr key={m.id} className="cursor-pointer" onClick={() => setOpen(m)}><td className="text-muted">{m.recipient}</td><td className="max-w-[360px] truncate font-semibold">{m.subject}</td><td><span className="badge bg-soft text-muted">{m.template}</span></td><td className="whitespace-nowrap text-muted">{dateTime(m.created_at)}</td></tr>)}</tbody>
          </table>
          <Pager total={data.total} limit={LIMIT} offset={offset} onChange={setOffset} />
        </AdminTable>
      )}
      <Drawer open={!!open} onClose={() => setOpen(null)} title={open?.subject ?? ""} subtitle={open && `To ${open.recipient} · ${dateTime(open.created_at)}`}>
        <p className="whitespace-pre-line text-sm leading-relaxed">{open?.body}</p>
      </Drawer>
    </div>
  );
}

function Logs() {
  const [offset, setOffset] = useState(0);
  const { data, loading } = useAsync(() => api.get(`/api/admin/logs${qs({ limit: LIMIT, offset })}`), [offset]);
  return (
    <div>
      <PageHeader eyebrow="System" title="Activity log" subtitle="Who changed what, and when. Admin actions are recorded here." />
      {loading && !data ? <Skeleton className="h-80" /> : data.items.length === 0 ? <div className="card"><Empty icon={ScrollText} title="Nothing logged yet" /></div> : (
        <AdminTable>
          <table className="tbl"><thead><tr><th>When</th><th>Who</th><th>Action</th><th>Target</th><th>Details</th></tr></thead>
            <tbody>{data.items.map((l) => <tr key={l.id}><td className="whitespace-nowrap text-muted">{dateTime(l.created_at)}</td><td className="font-semibold">{l.actor_name}</td><td><span className="badge bg-brand/12 text-brand">{l.action}</span></td><td className="text-muted">{l.entity ? `${l.entity} #${l.entity_id ?? ""}` : "–"}</td><td className="max-w-[320px] truncate font-mono text-xs text-muted">{l.meta ?? ""}</td></tr>)}</tbody>
          </table>
          <Pager total={data.total} limit={LIMIT} offset={offset} onChange={setOffset} />
        </AdminTable>
      )}
    </div>
  );
}
