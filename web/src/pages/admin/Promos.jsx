import { useState } from "react";
import { Plus, TicketPercent } from "lucide-react";
import { api } from "../../lib/api";
import { useToast } from "../../lib/toast";
import { money, dateOnly } from "../../lib/format";
import { Empty, Field, Modal, PageHeader, Skeleton, Spinner, Status, useAsync } from "../../components/ui";
import { AdminTable } from "./kit";

export default function Promos() {
  const toast = useToast();
  const { data, loading, reload } = useAsync(() => api.get("/api/admin/promos"), []);
  const { data: events } = useAsync(() => api.get("/api/admin/events?when=upcoming&status=published"), []);
  const [open, setOpen] = useState(false);
  const [f, setF] = useState({ code: "", kind: "percent", value: 10, maxUses: "", eventId: "", expires: "" });
  const [busy, setBusy] = useState(false);
  const create = async (e) => {
    e.preventDefault();
    setBusy(true);
    try {
      await api.post("/api/admin/promos", {
        code: f.code, kind: f.kind, value: f.kind === "fixed" ? Math.round(Number(f.value) * 100) : Number(f.value),
        maxUses: f.maxUses ? Number(f.maxUses) : null, eventId: f.eventId ? Number(f.eventId) : null, expiresAt: f.expires ? new Date(f.expires).getTime() : null,
      });
      toast("Promo code created", "ok");
      setOpen(false);
      setF({ code: "", kind: "percent", value: 10, maxUses: "", eventId: "", expires: "" });
      reload();
    } catch (err) {
      toast(err.message, "error");
    } finally {
      setBusy(false);
    }
  };
  const toggle = async (p) => {
    await api.patch(`/api/admin/promos/${p.id}`, { active: !p.active });
    reload();
  };
  return (
    <div>
      <PageHeader eyebrow="Sales" title="Promo codes" subtitle="Percentage or fixed discounts, with limits and expiry dates." actions={<button className="btn-primary" onClick={() => setOpen(true)}><Plus className="h-4 w-4" />New code</button>} />
      {loading && !data ? <Skeleton className="h-64" /> : data.items.length === 0 ? <div className="card"><Empty icon={TicketPercent} title="No promo codes yet" /></div> : (
        <AdminTable>
          <table className="tbl">
            <thead><tr><th>Code</th><th>Discount</th><th>Applies to</th><th>Used</th><th>Expires</th><th>Status</th><th /></tr></thead>
            <tbody>{data.items.map((p) => (
              <tr key={p.id}>
                <td className="font-mono font-bold">{p.code}</td>
                <td className="font-semibold">{p.kind === "percent" ? `${p.value}% off` : `${money(p.value)} off`}</td>
                <td className="max-w-[220px] truncate text-muted">{p.event ?? "All events"}</td>
                <td>{p.used}{p.maxUses ? ` / ${p.maxUses}` : ""}</td>
                <td className="text-muted">{p.expiresAt ? dateOnly(p.expiresAt) : "Never"}</td>
                <td><Status value={p.active && !(p.expiresAt && p.expiresAt < Date.now()) ? "active" : "expired"} text={p.active ? (p.expiresAt && p.expiresAt < Date.now() ? "Expired" : "Active") : "Paused"} /></td>
                <td className="text-right"><button className="btn-ghost btn-sm" onClick={() => toggle(p)}>{p.active ? "Pause" : "Activate"}</button></td>
              </tr>
            ))}</tbody>
          </table>
        </AdminTable>
      )}
      <Modal open={open} onClose={() => setOpen(false)} title="New promo code">
        <form onSubmit={create} className="space-y-4">
          <Field label="Code"><input className="input font-mono uppercase" value={f.code} onChange={(e) => setF({ ...f, code: e.target.value })} placeholder="SPRING20" required minLength={3} maxLength={24} /></Field>
          <div className="grid grid-cols-2 gap-4">
            <Field label="Type"><select className="input" value={f.kind} onChange={(e) => setF({ ...f, kind: e.target.value })}><option value="percent">Percent off</option><option value="fixed">Fixed amount off</option></select></Field>
            <Field label={f.kind === "percent" ? "Percent" : "Amount (USD)"}><input type="number" min={1} max={f.kind === "percent" ? 100 : undefined} step={f.kind === "percent" ? 1 : 0.5} className="input" value={f.value} onChange={(e) => setF({ ...f, value: e.target.value })} required /></Field>
          </div>
          <Field label="Event" hint="Leave empty to allow it on every event."><select className="input" value={f.eventId} onChange={(e) => setF({ ...f, eventId: e.target.value })}><option value="">All events</option>{events?.items.map((ev) => <option key={ev.id} value={ev.id}>{ev.title}</option>)}</select></Field>
          <div className="grid grid-cols-2 gap-4">
            <Field label="Max uses"><input type="number" min={1} className="input" value={f.maxUses} onChange={(e) => setF({ ...f, maxUses: e.target.value })} placeholder="Unlimited" /></Field>
            <Field label="Expires"><input type="date" className="input" value={f.expires} onChange={(e) => setF({ ...f, expires: e.target.value })} /></Field>
          </div>
          <button className="btn-primary w-full" disabled={busy}>{busy ? <Spinner className="h-4 w-4" /> : "Create code"}</button>
        </form>
      </Modal>
    </div>
  );
}
