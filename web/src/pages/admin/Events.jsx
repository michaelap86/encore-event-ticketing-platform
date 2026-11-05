import { useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { CalendarDays, Plus } from "lucide-react";
import { api, qs } from "../../lib/api";
import { money, dateTime, label } from "../../lib/format";
import Poster from "../../components/Poster";
import { Empty, PageHeader, Skeleton, Status, useAsync } from "../../components/ui";
import { AdminTable, SearchBox, Toolbar } from "./kit";

export default function Events() {
  const nav = useNavigate();
  const [q, setQ] = useState("");
  const [status, setStatus] = useState("");
  const [when, setWhen] = useState("upcoming");
  const [category, setCategory] = useState("");
  const { data, loading } = useAsync(() => api.get(`/api/admin/events${qs({ q, status, when, category })}`), [q, status, when, category]);
  return (
    <div>
      <PageHeader eyebrow="Sales" title="Events" subtitle="Create shows, set prices per section and watch the seats fill up." actions={<button className="btn-primary" onClick={() => nav("/admin/events/new")}><Plus className="h-4 w-4" />New event</button>} />
      <Toolbar>
        <SearchBox value={q} onChange={setQ} placeholder="Search events or artists…" />
        <select className="input !w-auto !py-2" value={status} onChange={(e) => setStatus(e.target.value)} aria-label="Status"><option value="">Any status</option><option value="published">Published</option><option value="draft">Draft</option><option value="cancelled">Cancelled</option></select>
        <select className="input !w-auto !py-2" value={when} onChange={(e) => setWhen(e.target.value)} aria-label="When"><option value="upcoming">Upcoming</option><option value="past">Past</option><option value="">All dates</option></select>
        <select className="input !w-auto !py-2" value={category} onChange={(e) => setCategory(e.target.value)} aria-label="Category"><option value="">All categories</option>{["concert", "theater", "comedy", "festival", "sport", "family"].map((c) => <option key={c} value={c}>{label(c)}</option>)}</select>
        {data && <span className="ml-auto text-sm text-muted">{data.total} events</span>}
      </Toolbar>
      {loading && !data ? <Skeleton className="h-96" /> : data.items.length === 0 ? <div className="card"><Empty icon={CalendarDays} title="No events found" hint="Change the filters or create a new event." /></div> : (
        <AdminTable>
          <table className="tbl">
            <thead><tr><th>Event</th><th>Date</th><th>Venue</th><th>Status</th><th className="min-w-[170px]">Seats sold</th><th>Revenue</th></tr></thead>
            <tbody>
              {data.items.map((e) => (
                <tr key={e.id}>
                  <td><Link to={`/admin/events/${e.id}`} className="flex items-center gap-3"><Poster art={e.art} className="h-11 w-11 shrink-0 rounded-xl" /><span className="min-w-0"><span className="block max-w-[260px] truncate font-semibold hover:text-brand">{e.title}</span><span className="text-xs text-muted">{label(e.category)} · {e.artist}</span></span></Link></td>
                  <td className="whitespace-nowrap">{dateTime(e.startAt)}</td>
                  <td className="text-muted">{e.venue.name}</td>
                  <td><Status value={e.status} />{e.featured && <span className="badge ml-1 bg-accent/15 text-accent">Featured</span>}</td>
                  <td>
                    <div className="flex items-center justify-between text-xs"><span>{e.sold} / {e.capacity}</span><span className="font-bold">{e.soldPct}%</span></div>
                    <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-soft"><div className="h-full rounded-full" style={{ width: `${e.soldPct}%`, backgroundImage: "linear-gradient(90deg, rgb(var(--brand)), rgb(var(--brand2)))" }} /></div>
                  </td>
                  <td className="font-semibold">{money(e.revenue)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </AdminTable>
      )}
    </div>
  );
}
