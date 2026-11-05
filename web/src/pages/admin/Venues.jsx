import { useEffect, useMemo, useState } from "react";
import { Building2, Pencil, Plus, Trash2 } from "lucide-react";
import { api } from "../../lib/api";
import { useToast } from "../../lib/toast";
import SeatMap from "../../components/SeatMap";
import { Confirm, Empty, Field, Modal, PageHeader, Skeleton, Spinner, Status, cx, useAsync } from "../../components/ui";
import { AdminTable } from "./kit";

const TIERS = ["vip", "premium", "standard", "economy"];
const blank = { name: "", kind: "seated", rows: 8, cols: 12, x: 200, y: 200, w: 300, h: 120, curve: 0, tier: "standard" };

const previewMap = (v) => ({
  stageLabel: v.stageLabel,
  sections: v.sections.map((s) => ({
    ...s, priceCents: 0, total: s.capacity, available: s.capacity,
    seats: s.kind === "seated" ? Array.from({ length: s.rows * s.cols }, (_, i) => [s.id * 100000 + i, Math.floor(i / s.cols) + 1, (i % s.cols) + 1, 0]) : undefined,
  })),
});

export default function Venues() {
  const toast = useToast();
  const { data, loading, reload } = useAsync(() => api.get("/api/admin/venues"), []);
  const [sel, setSel] = useState(null);
  const [form, setForm] = useState(null);
  const [section, setSection] = useState(null);
  const [newVenue, setNewVenue] = useState(false);
  const [del, setDel] = useState(null);
  const [busy, setBusy] = useState(false);
  const venue = data?.items.find((v) => v.id === sel) ?? data?.items[0];

  useEffect(() => {
    if (venue) setForm({ name: venue.name, city: venue.city, address: venue.address, description: venue.description, stageLabel: venue.stageLabel, hue: venue.hue });
  }, [venue?.id, data]);
  const map = useMemo(() => (venue ? previewMap(venue) : null), [venue]);

  const run = async (fn, ok) => {
    setBusy(true);
    try {
      await fn();
      toast(ok, "ok");
      await reload();
      return true;
    } catch (e) {
      toast(e.message, "error");
      return false;
    } finally {
      setBusy(false);
    }
  };
  const saveVenue = (e) => { e.preventDefault(); run(() => api.put(`/api/admin/venues/${venue.id}`, { ...form, hue: Number(form.hue) }), "Venue saved"); };
  const saveSection = async (e) => {
    e.preventDefault();
    const s = section;
    const body = { name: s.name, kind: s.kind, rows: s.kind === "seated" ? Number(s.rows) : 1, cols: Number(s.cols), x: Number(s.x), y: Number(s.y), curve: Number(s.curve || 0), tier: s.tier, sort: s.id ? undefined : venue.sections.length, ...(s.kind === "ga" ? { w: Number(s.w), h: Number(s.h) } : {}) };
    const ok = await run(() => (s.id ? api.put(`/api/admin/venues/${venue.id}/sections/${s.id}`, body) : api.post(`/api/admin/venues/${venue.id}/sections`, body)), s.id ? "Section saved" : "Section added");
    if (ok) setSection(null);
  };

  return (
    <div>
      <PageHeader eyebrow="Venues" title="Venues & layouts" subtitle="Design seat maps with sections, rows and standing zones. Events copy the layout when they are created." actions={<button className="btn-primary" onClick={() => setNewVenue(true)}><Plus className="h-4 w-4" />New venue</button>} />
      {loading && !data ? <Skeleton className="h-96" /> : !venue ? <div className="card"><Empty icon={Building2} title="No venues yet" /></div> : (
        <div className="space-y-6">
          <div className="flex gap-2 overflow-x-auto pb-1">
            {data.items.map((v) => (
              <button key={v.id} onClick={() => setSel(v.id)} className={cx("card shrink-0 px-4 py-3 text-left transition", v.id === venue.id ? "!border-brand shadow-glow" : "hover:-translate-y-0.5")}>
                <p className="font-bold">{v.name}</p><p className="text-xs text-muted">{v.city} · {v.capacity.toLocaleString("en-US")} seats · {v.events} events</p>
              </button>
            ))}
          </div>

          <div className="grid gap-6 xl:grid-cols-[1.5fr_1fr]">
            <div className="space-y-4">
              <div><h3 className="mb-3 text-base font-bold">Live layout preview</h3>{map && <SeatMap map={map} selected={new Set()} mode="preview" />}</div>
              <div className="flex items-center justify-between"><h3 className="text-base font-bold">Sections</h3><button className="btn-soft btn-sm" onClick={() => setSection({ ...blank })}><Plus className="h-4 w-4" />Add section</button></div>
              <AdminTable>
                <table className="tbl"><thead><tr><th>Name</th><th>Type</th><th>Layout</th><th>Capacity</th><th>Tier</th><th /></tr></thead>
                  <tbody>{venue.sections.map((s) => (
                    <tr key={s.id}>
                      <td className="font-semibold">{s.name}</td><td>{s.kind === "ga" ? "Standing" : "Seated"}</td>
                      <td className="text-muted">{s.kind === "ga" ? `${s.w}×${s.h} zone` : `${s.rows} rows × ${s.cols} seats`}</td><td>{s.capacity}</td><td><Status value={s.tier} /></td>
                      <td className="whitespace-nowrap text-right"><button className="btn-ghost btn-sm" onClick={() => setSection({ ...s })} aria-label={`Edit ${s.name}`}><Pencil className="h-4 w-4" /></button><button className="btn-ghost btn-sm text-bad" onClick={() => setDel(s)} aria-label={`Delete ${s.name}`}><Trash2 className="h-4 w-4" /></button></td>
                    </tr>
                  ))}</tbody>
                </table>
              </AdminTable>
            </div>

            <form onSubmit={saveVenue} className="card h-fit space-y-4 p-5">
              <h3 className="text-base font-bold">Venue details</h3>
              {form && (
                <>
                  <Field label="Name"><input className="input" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} required /></Field>
                  <div className="grid grid-cols-2 gap-3"><Field label="City"><input className="input" value={form.city} onChange={(e) => setForm({ ...form, city: e.target.value })} required /></Field><Field label="Stage label"><input className="input" value={form.stageLabel} onChange={(e) => setForm({ ...form, stageLabel: e.target.value })} /></Field></div>
                  <Field label="Address"><input className="input" value={form.address} onChange={(e) => setForm({ ...form, address: e.target.value })} required /></Field>
                  <Field label="Description"><textarea className="input min-h-[90px]" value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} /></Field>
                  <button className="btn-primary w-full" disabled={busy}>{busy ? <Spinner className="h-4 w-4" /> : "Save venue"}</button>
                </>
              )}
            </form>
          </div>
        </div>
      )}

      <Modal open={!!section} onClose={() => setSection(null)} title={section?.id ? "Edit section" : "Add a section"}>
        {section && (
          <form onSubmit={saveSection} className="space-y-4">
            <Field label="Name"><input className="input" value={section.name} onChange={(e) => setSection({ ...section, name: e.target.value })} required /></Field>
            <div className="grid grid-cols-2 gap-4">
              <Field label="Type"><select className="input" value={section.kind} onChange={(e) => setSection({ ...section, kind: e.target.value })} disabled={!!section.id}><option value="seated">Seated (rows)</option><option value="ga">Standing zone</option></select></Field>
              <Field label="Price tier"><select className="input" value={section.tier} onChange={(e) => setSection({ ...section, tier: e.target.value })}>{TIERS.map((t) => <option key={t} value={t}>{t[0].toUpperCase() + t.slice(1)}</option>)}</select></Field>
            </div>
            <div className="grid grid-cols-2 gap-4">
              {section.kind === "seated" && <Field label="Rows"><input type="number" min={1} max={60} className="input" value={section.rows} onChange={(e) => setSection({ ...section, rows: e.target.value })} required /></Field>}
              <Field label={section.kind === "seated" ? "Seats per row" : "Capacity"}><input type="number" min={1} max={500} className="input" value={section.cols} onChange={(e) => setSection({ ...section, cols: e.target.value })} required /></Field>
            </div>
            <div className="grid grid-cols-2 gap-4"><Field label="Position X"><input type="number" min={0} max={1000} className="input" value={section.x} onChange={(e) => setSection({ ...section, x: e.target.value })} required /></Field><Field label="Position Y"><input type="number" min={0} max={700} className="input" value={section.y} onChange={(e) => setSection({ ...section, y: e.target.value })} required /></Field></div>
            {section.kind === "ga" ? (
              <div className="grid grid-cols-2 gap-4"><Field label="Zone width"><input type="number" min={40} className="input" value={section.w ?? 300} onChange={(e) => setSection({ ...section, w: e.target.value })} /></Field><Field label="Zone height"><input type="number" min={30} className="input" value={section.h ?? 120} onChange={(e) => setSection({ ...section, h: e.target.value })} /></Field></div>
            ) : (
              <Field label="Curve" hint="Bends the rows around the stage. 0 is straight."><input type="range" min={-30} max={30} className="w-full accent-[rgb(var(--brand))]" value={section.curve ?? 0} onChange={(e) => setSection({ ...section, curve: e.target.value })} /></Field>
            )}
            {section.id && <p className="text-xs text-muted">Rows and seats cannot change once an event uses this section.</p>}
            <button className="btn-primary w-full" disabled={busy}>{busy ? <Spinner className="h-4 w-4" /> : section.id ? "Save section" : "Add section"}</button>
          </form>
        )}
      </Modal>
      <Modal open={newVenue} onClose={() => setNewVenue(false)} title="New venue"><NewVenue onDone={async (id) => { setNewVenue(false); await reload(); setSel(id); }} /></Modal>
      <Confirm open={!!del} onClose={() => setDel(null)} danger busy={busy} confirmText="Delete" title={`Delete ${del?.name}?`} text="Sections that events already use cannot be deleted." onConfirm={async () => { const ok = await run(() => api.del(`/api/admin/venues/${venue.id}/sections/${del.id}`), "Section deleted"); if (ok) setDel(null); else setDel(null); }} />
    </div>
  );
}

function NewVenue({ onDone }) {
  const toast = useToast();
  const [f, setF] = useState({ name: "", city: "", address: "", description: "" });
  const [busy, setBusy] = useState(false);
  return (
    <form className="space-y-4" onSubmit={async (e) => {
      e.preventDefault();
      setBusy(true);
      try {
        const r = await api.post("/api/admin/venues", f);
        toast("Venue created. Add its sections next.", "ok");
        onDone(r.venue.id);
      } catch (err) {
        toast(err.message, "error");
      } finally {
        setBusy(false);
      }
    }}>
      <Field label="Name"><input className="input" value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} required /></Field>
      <div className="grid grid-cols-2 gap-4"><Field label="City"><input className="input" value={f.city} onChange={(e) => setF({ ...f, city: e.target.value })} required /></Field><Field label="Address"><input className="input" value={f.address} onChange={(e) => setF({ ...f, address: e.target.value })} required /></Field></div>
      <Field label="Description"><textarea className="input" value={f.description} onChange={(e) => setF({ ...f, description: e.target.value })} /></Field>
      <button className="btn-primary w-full" disabled={busy}>{busy ? <Spinner className="h-4 w-4" /> : "Create venue"}</button>
    </form>
  );
}
