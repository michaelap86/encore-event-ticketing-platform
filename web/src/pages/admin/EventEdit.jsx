import { useEffect, useMemo, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { Area, AreaChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { ArrowLeft, Ban, Copy, Download, ExternalLink, Eye, EyeOff, Mail, Search, Trash2, Users } from "lucide-react";
import { api } from "../../lib/api";
import { useToast } from "../../lib/toast";
import { money, dateTime, label } from "../../lib/format";
import Poster from "../../components/Poster";
import SeatMap, { Legend } from "../../components/SeatMap";
import { Confirm, Empty, Field, Modal, PageHeader, Skeleton, Spinner, Stat, Status, Tabs, useAsync } from "../../components/ui";
import { AdminTable } from "./kit";
import { ChartCard, Row, tooltipProps, useColors } from "./kit";

const CATS = ["concert", "theater", "comedy", "festival", "sport", "family"];
const MOTIFS = ["rings", "waves", "grid", "burst", "dunes", "dots"];
const toLocal = (t) => {
  if (!t) return "";
  const d = new Date(t);
  const p = (n) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}`;
};
const fromLocal = (s) => (s ? new Date(s).getTime() : null);

export default function EventEdit() {
  const { id } = useParams();
  const isNew = id === "new";
  const nav = useNavigate();
  const toast = useToast();
  const c = useColors();
  const { data, loading, reload } = useAsync(() => (isNew ? Promise.resolve(null) : api.get(`/api/admin/events/${id}`)), [id]);
  const { data: venues } = useAsync(() => api.get("/api/admin/venues"), []);
  const [tab, setTab] = useState(isNew ? "details" : "overview");
  const [f, setF] = useState(null);
  const [busy, setBusy] = useState(false);
  const [confirm, setConfirm] = useState(null);

  useEffect(() => {
    if (isNew) {
      const base = Date.now() + 30 * 86400000;
      const d = new Date(base);
      d.setHours(19, 30, 0, 0);
      setF({ title: "", artist: "", category: "concert", description: "", venueId: "", startAt: toLocal(d.getTime()), doorsAt: toLocal(d.getTime() - 90 * 60000), hue: 280, hue2: 330, motif: "rings", featured: false, maxPerOrder: 6, onSaleAt: "", prices: {} });
    } else if (data) {
      const e = data.event;
      setF({
        title: e.title, artist: e.artist, category: e.category, description: e.description, venueId: e.venue.id, startAt: toLocal(e.startAt), doorsAt: toLocal(e.doorsAt),
        hue: e.art.hue, hue2: e.art.hue2, motif: e.art.motif, featured: e.featured, maxPerOrder: e.maxPerOrder, onSaleAt: toLocal(e.onSaleAt),
        prices: Object.fromEntries(e.prices.map((p) => [p.sectionId, p.priceCents / 100])),
      });
    }
  }, [isNew, data]);

  const venue = useMemo(() => venues?.items.find((v) => v.id === Number(f?.venueId)), [venues, f?.venueId]);
  if (!f || (!isNew && loading) || !venues) return <div className="space-y-4"><Skeleton className="h-16" /><Skeleton className="h-96" /></div>;
  const e = data?.event;
  const hasSales = !!e && e.sold > 0;
  const set = (k, v) => setF((x) => ({ ...x, [k]: v }));

  const save = async (ev) => {
    ev.preventDefault();
    if (!venue) return toast("Choose a venue", "warn");
    setBusy(true);
    try {
      const body = {
        title: f.title, artist: f.artist, category: f.category, description: f.description, venueId: Number(f.venueId),
        startAt: fromLocal(f.startAt), doorsAt: fromLocal(f.doorsAt), hue: Number(f.hue), hue2: Number(f.hue2), motif: f.motif, featured: !!f.featured,
        maxPerOrder: Number(f.maxPerOrder), onSaleAt: fromLocal(f.onSaleAt),
        prices: Object.fromEntries(venue.sections.map((s) => [s.id, Math.round(Number(f.prices[s.id] ?? 0) * 100)])),
      };
      if (isNew) {
        const r = await api.post("/api/admin/events", body);
        toast("Event created as a draft", "ok", "Review it, then publish when you are ready.");
        nav(`/admin/events/${r.id}`, { replace: true });
      } else {
        await api.put(`/api/admin/events/${id}`, body);
        toast("Event saved", "ok");
        reload();
      }
    } catch (err) {
      toast(err.message, "error");
    } finally {
      setBusy(false);
    }
  };
  const setStatus = async (status) => {
    setBusy(true);
    try {
      await api.post(`/api/admin/events/${id}/status`, { status });
      toast(status === "published" ? "Event published" : status === "cancelled" ? "Event cancelled and orders refunded" : "Moved to draft", "ok");
      setConfirm(null);
      reload();
    } catch (err) {
      toast(err.message, "error");
    } finally {
      setBusy(false);
    }
  };
  const duplicate = async () => {
    setBusy(true);
    try {
      const r = await api.post(`/api/admin/events/${id}/duplicate`);
      toast("Copy created as a draft", "ok", "Adjust the date and prices, then publish.");
      nav(`/admin/events/${r.id}`);
    } catch (err) {
      toast(err.message, "error");
    } finally {
      setBusy(false);
    }
  };
  const remove = async () => {
    setBusy(true);
    try {
      await api.del(`/api/admin/events/${id}`);
      toast("Draft deleted", "ok");
      nav("/admin/events");
    } catch (err) {
      toast(err.message, "error");
      setConfirm(null);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-6">
      <Link to="/admin/events" className="inline-flex items-center gap-1.5 text-sm font-semibold text-muted hover:text-ink"><ArrowLeft className="h-4 w-4" />All events</Link>
      <PageHeader
        eyebrow={isNew ? "New event" : label(e.category)}
        title={isNew ? "Create an event" : e.title}
        subtitle={isNew ? "Start with the basics. It stays a draft until you publish it." : `${e.venue.name}, ${e.venue.city} · ${dateTime(e.startAt)}`}
        actions={!isNew && (
          <div className="flex flex-wrap items-center gap-2">
            <Status value={e.status} />
            {e.status !== "cancelled" && <a href={`/events/${e.slug}`} target="_blank" rel="noreferrer" className="btn-soft btn-sm"><ExternalLink className="h-3.5 w-3.5" />View page</a>}
            {e.status === "draft" && <button className="btn-primary btn-sm" onClick={() => setConfirm("publish")}><Eye className="h-3.5 w-3.5" />Publish</button>}
            {e.status === "published" && !hasSales && <button className="btn-soft btn-sm" onClick={() => setStatus("draft")}><EyeOff className="h-3.5 w-3.5" />Unpublish</button>}
            {e.status === "published" && <button className="btn-danger btn-sm" onClick={() => setConfirm("cancel")}><Ban className="h-3.5 w-3.5" />Cancel event</button>}
            <button className="btn-soft btn-sm" onClick={duplicate} disabled={busy}><Copy className="h-3.5 w-3.5" />Duplicate</button>
            {e.status === "draft" && <button className="btn-danger btn-sm" onClick={() => setConfirm("delete")}><Trash2 className="h-3.5 w-3.5" />Delete</button>}
          </div>
        )}
      />
      {!isNew && <Tabs value={tab} onChange={setTab} tabs={[{ value: "overview", label: "Overview" }, { value: "details", label: "Details & pricing" }, { value: "seats", label: "Seat map" }, { value: "guests", label: "Guests" }]} />}

      {tab === "overview" && !isNew && (
        <div className="space-y-6">
          <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
            <Stat label="Revenue" value={money(data.revenue)} hint={`${data.orders} paid orders`} />
            <Stat label="Seats sold" value={`${e.sold} / ${e.capacity}`} hint={`${e.soldPct}% full`} tone="accent" />
            <Stat label="Checked in" value={`${data.checkins.checkedIn} / ${data.checkins.total}`} hint="valid tickets scanned" tone="ok" />
            <Stat label="Page views" value={e.views.toLocaleString("en-US")} hint="event page visits" tone="brand" />
          </div>
          <div className="grid gap-4 xl:grid-cols-[1.6fr_1fr]">
            <ChartCard title="Sales over time" subtitle="Revenue per day" height={260}>
              {data.daily.length < 2 ? <p className="py-16 text-center text-sm text-muted">Not enough sales yet.</p> : (
                <ResponsiveContainer width="100%" height="100%">
                  <AreaChart data={data.daily} margin={{ left: -8, right: 8, top: 8 }}>
                    <defs><linearGradient id="evrev" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stopColor={c.brand} stopOpacity={0.45} /><stop offset="100%" stopColor={c.brand} stopOpacity={0} /></linearGradient></defs>
                    <CartesianGrid vertical={false} />
                    <XAxis dataKey="day" tickFormatter={(t) => new Date(t).toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: "UTC" })} tickLine={false} axisLine={false} minTickGap={28} />
                    <YAxis tickFormatter={(v) => money(v, { compact: true, round: true })} tickLine={false} axisLine={false} domain={[0, "auto"]} width={58} />
                    <Tooltip {...tooltipProps(c)} formatter={(v) => money(v)} labelFormatter={(t) => new Date(t).toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: "UTC" })} />
                    <Area type="monotone" dataKey="revenue" name="Revenue" stroke={c.brand} strokeWidth={2.5} fill="url(#evrev)" />
                  </AreaChart>
                </ResponsiveContainer>
              )}
            </ChartCard>
            <div className="card p-5">
              <h3 className="mb-3 text-base font-bold">Sales by section</h3>
              <div className="space-y-4">
                {data.sections.map((s) => {
                  const sellable = s.total - s.blocked;
                  const pct = sellable ? Math.round((s.sold / sellable) * 100) : 0;
                  return (
                    <div key={s.id}>
                      <div className="flex items-center justify-between text-sm"><span className="font-semibold">{s.name}</span><span className="text-muted">{s.sold}/{sellable} · {money(s.price, { round: true })}</span></div>
                      <div className="mt-1.5 h-2 overflow-hidden rounded-full bg-soft"><div className="h-full rounded-full" style={{ width: `${pct}%`, backgroundImage: `linear-gradient(90deg, ${c.brand}, ${c.brand2})` }} /></div>
                      <p className="mt-1 text-xs text-muted">{s.held} on hold · {s.blocked} blocked · {sellable - s.sold - s.held} available</p>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
          <div className="card p-5"><h3 className="mb-2 text-base font-bold">Event facts</h3><dl>
            <Row label="Starts">{dateTime(e.startAt)}</Row><Row label="Doors open">{dateTime(e.doorsAt)}</Row><Row label="Ticket limit per order">{e.maxPerOrder}</Row>
            <Row label="On sale">{e.onSaleAt ? dateTime(e.onSaleAt) : "Immediately when published"}</Row><Row label="Price range">{money(e.priceFrom, { round: true })} to {money(e.priceTo, { round: true })}</Row>
          </dl></div>
        </div>
      )}

      {tab === "details" && (
        <form onSubmit={save} className="grid gap-6 xl:grid-cols-[1.6fr_1fr]">
          <div className="space-y-6">
            <div className="card space-y-4 p-5">
              <h3 className="text-base font-bold">Basics</h3>
              <Field label="Title"><input className="input" value={f.title} onChange={(x) => set("title", x.target.value)} required minLength={3} /></Field>
              <div className="grid gap-4 sm:grid-cols-2">
                <Field label="Artist or company"><input className="input" value={f.artist} onChange={(x) => set("artist", x.target.value)} /></Field>
                <Field label="Category"><select className="input" value={f.category} onChange={(x) => set("category", x.target.value)}>{CATS.map((k) => <option key={k} value={k}>{label(k)}</option>)}</select></Field>
              </div>
              <Field label="Description"><textarea className="input min-h-[110px]" value={f.description} onChange={(x) => set("description", x.target.value)} /></Field>
              <div className="grid gap-4 sm:grid-cols-3">
                <Field label="Starts"><input type="datetime-local" className="input" value={f.startAt} onChange={(x) => set("startAt", x.target.value)} required /></Field>
                <Field label="Doors open"><input type="datetime-local" className="input" value={f.doorsAt} onChange={(x) => set("doorsAt", x.target.value)} required /></Field>
                <Field label="On sale from" hint="Optional presale date"><input type="datetime-local" className="input" value={f.onSaleAt} onChange={(x) => set("onSaleAt", x.target.value)} /></Field>
              </div>
              <div className="grid gap-4 sm:grid-cols-2">
                <Field label="Tickets per order"><input type="number" min={1} max={20} className="input" value={f.maxPerOrder} onChange={(x) => set("maxPerOrder", x.target.value)} /></Field>
                <label className="mt-6 flex cursor-pointer items-center gap-3 text-sm font-semibold"><input type="checkbox" className="h-4 w-4 accent-[rgb(var(--brand))]" checked={f.featured} onChange={(x) => set("featured", x.target.checked)} />Feature on the home page</label>
              </div>
            </div>

            <div className="card space-y-4 p-5">
              <h3 className="text-base font-bold">Venue and prices</h3>
              <Field label="Venue" hint={hasSales ? "This event has sales, so the venue cannot change." : undefined}>
                <select className="input" value={f.venueId} onChange={(x) => set("venueId", x.target.value)} required disabled={hasSales}><option value="">Choose a venue…</option>{venues.items.map((v) => <option key={v.id} value={v.id}>{v.name} · {v.city} ({v.capacity} seats)</option>)}</select>
              </Field>
              {venue && (
                <div className="grid gap-3 sm:grid-cols-2">
                  {venue.sections.map((s) => (
                    <Field key={s.id} label={`${s.name} · ${s.capacity} ${s.kind === "ga" ? "standing" : "seats"}`}>
                      <div className="relative"><span className="absolute left-3.5 top-1/2 -translate-y-1/2 text-muted">$</span><input type="number" min={0} step="0.5" className="input !pl-7" value={f.prices[s.id] ?? ""} onChange={(x) => set("prices", { ...f.prices, [s.id]: x.target.value })} required /></div>
                    </Field>
                  ))}
                </div>
              )}
            </div>
            <div className="flex gap-3"><button className="btn-primary btn-lg" disabled={busy}>{busy ? <Spinner className="h-5 w-5" /> : isNew ? "Create draft" : "Save changes"}</button></div>
          </div>

          <div className="space-y-6">
            <div className="card overflow-hidden">
              <Poster art={{ hue: Number(f.hue), hue2: Number(f.hue2), motif: f.motif }} className="aspect-[4/3]" intensity={1.2}><div className="absolute inset-0 flex flex-col justify-end bg-gradient-to-t from-black/60 to-transparent p-5 text-white"><p className="font-display text-xl font-extrabold">{f.title || "Event title"}</p><p className="text-sm text-white/80">{f.artist || "Artist"}</p></div></Poster>
              <div className="space-y-4 p-5">
                <h3 className="text-base font-bold">Poster</h3>
                <Field label="Color one"><input type="range" min={0} max={360} value={f.hue} onChange={(x) => set("hue", x.target.value)} className="w-full accent-[rgb(var(--brand))]" /></Field>
                <Field label="Color two"><input type="range" min={0} max={360} value={f.hue2} onChange={(x) => set("hue2", x.target.value)} className="w-full accent-[rgb(var(--brand))]" /></Field>
                <Field label="Pattern"><select className="input" value={f.motif} onChange={(x) => set("motif", x.target.value)}>{MOTIFS.map((m) => <option key={m} value={m}>{label(m)}</option>)}</select></Field>
              </div>
            </div>
          </div>
        </form>
      )}

      {tab === "seats" && !isNew && <SeatBlocking eventId={id} />}
      {tab === "guests" && !isNew && <Guests eventId={id} title={e.title} />}

      <Confirm open={confirm === "publish"} onClose={() => setConfirm(null)} onConfirm={() => setStatus("published")} busy={busy} confirmText="Publish" title="Publish this event?" text="It appears on the site right away and customers can start buying. Check the prices first." />
      <Confirm open={confirm === "cancel"} onClose={() => setConfirm(null)} onConfirm={() => setStatus("cancelled")} busy={busy} danger confirmText="Cancel and refund" title="Cancel this event?" text="Every paid order is refunded in full, tickets are voided and customers are e-mailed. This cannot be undone." />
      <Confirm open={confirm === "delete"} onClose={() => setConfirm(null)} onConfirm={remove} busy={busy} danger confirmText="Delete draft" title="Delete this draft?" text="The draft and its seats are removed for good." />
    </div>
  );
}

function SeatBlocking({ eventId }) {
  const toast = useToast();
  const { data: map, loading, reload } = useAsync(() => api.get(`/api/admin/events/${eventId}/seatmap`), [eventId]);
  const [sel, setSel] = useState(() => new Set());
  const [busy, setBusy] = useState(false);
  if (loading || !map) return <Skeleton className="aspect-[1000/600] w-full" />;
  const toggle = (sid) => setSel((cur) => { const n = new Set(cur); n.has(sid) ? n.delete(sid) : n.add(sid); return n; });
  const info = new Map(map.sections.flatMap((s) => (s.seats ?? []).map((x) => [x[0], x[3]])));
  const act = async (block) => {
    const ids = [...sel].filter((x) => (block ? info.get(x) === 0 : info.get(x) === 3));
    if (!ids.length) return toast(block ? "Select open seats to block" : "Select blocked seats to release", "warn");
    setBusy(true);
    try {
      const r = await api.post(`/api/admin/events/${eventId}/seats/block`, { seatIds: ids, block });
      toast(`${r.changed} seats ${block ? "blocked" : "released"}`, "ok");
      setSel(new Set());
      reload();
    } catch (e) {
      toast(e.message, "error");
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="space-y-4">
      <div className="card flex flex-wrap items-center justify-between gap-3 p-4">
        <p className="text-sm text-muted">Click seats to select them. Blocked seats are kept off sale (sound booths, wheelchair spaces, holds for the artist). Sold and held seats cannot be changed here.</p>
        <div className="flex gap-2"><span className="self-center text-sm font-semibold">{sel.size} selected</span><button className="btn-soft btn-sm" disabled={!sel.size || busy} onClick={() => act(true)}>Block selected</button><button className="btn-soft btn-sm" disabled={!sel.size || busy} onClick={() => act(false)}>Release blocked</button></div>
      </div>
      <SeatMap map={map} selected={sel} onSeat={(sid) => toggle(sid)} mode="admin" />
      <Legend sections={map.sections} />
    </div>
  );
}

function Guests({ eventId, title }) {
  const toast = useToast();
  const { data, loading } = useAsync(() => api.get(`/api/admin/events/${eventId}/guests`), [eventId]);
  const [q, setQ] = useState("");
  const [open, setOpen] = useState(false);
  const [msg, setMsg] = useState({ subject: "", body: "" });
  const [busy, setBusy] = useState(false);
  if (loading || !data) return <Skeleton className="h-80" />;
  const list = data.items.filter((g) => !q || `${g.name} ${g.email} ${g.code} ${g.order}`.toLowerCase().includes(q.toLowerCase()));
  const send = async (e) => {
    e.preventDefault();
    setBusy(true);
    try {
      const r = await api.post(`/api/admin/events/${eventId}/message`, msg);
      toast(`Message sent to ${r.sent} guests`, "ok", "See it in the e-mail outbox.");
      setOpen(false);
      setMsg({ subject: "", body: "" });
    } catch (err) {
      toast(err.message, "error");
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <div className="relative"><Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted" /><input className="input !w-72 !py-2 !pl-9" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search guests, tickets or orders…" /></div>
        <span className="text-sm text-muted">{data.items.length} tickets · {data.checkedIn} checked in</span>
        <div className="ml-auto flex gap-2">
          <button className="btn-soft btn-sm" onClick={() => setOpen(true)} disabled={!data.items.length}><Mail className="h-3.5 w-3.5" />Message guests</button>
          <a className="btn-soft btn-sm" href={`/api/admin/events/${eventId}/guests.csv`} download><Download className="h-3.5 w-3.5" />Export CSV</a>
        </div>
      </div>
      {list.length === 0 ? <div className="card"><Empty icon={Users} title="No guests yet" hint="Guests appear here once tickets are sold." /></div> : (
        <AdminTable>
          <table className="tbl"><thead><tr><th>Guest</th><th>Ticket</th><th>Seat</th><th>Order</th><th>Status</th></tr></thead>
            <tbody>{list.slice(0, 200).map((g) => (
              <tr key={g.id}><td><span className="block font-semibold">{g.name}</span><span className="text-xs text-muted">{g.email}</span></td><td className="font-mono">{g.code}</td><td className="text-muted">{g.label}</td><td className="font-mono text-brand">{g.order}</td><td><Status value={g.status} text={g.status === "used" ? "Checked in" : undefined} /></td></tr>
            ))}</tbody>
          </table>
        </AdminTable>
      )}
      {list.length > 200 && <p className="text-center text-xs text-muted">Showing the first 200. Export the CSV for everyone.</p>}
      <Modal open={open} onClose={() => setOpen(false)} title={`Message guests of ${title}`}>
        <form onSubmit={send} className="space-y-4">
          <Field label="Subject"><input className="input" value={msg.subject} onChange={(e) => setMsg({ ...msg, subject: e.target.value })} required minLength={3} placeholder="Doors now open at 6:30" /></Field>
          <Field label="Message"><textarea className="input min-h-[120px]" value={msg.body} onChange={(e) => setMsg({ ...msg, body: e.target.value })} required minLength={5} /></Field>
          <p className="text-xs text-muted">Sent once to every customer with a paid order for this event.</p>
          <button className="btn-primary w-full" disabled={busy}>{busy ? <Spinner className="h-4 w-4" /> : `Send to ${new Set(data.items.map((g) => g.email)).size} people`}</button>
        </form>
      </Modal>
    </div>
  );
}
