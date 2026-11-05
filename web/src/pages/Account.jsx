import { useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { Heart, Receipt, Ticket as TicketIcon, User } from "lucide-react";
import EventCard from "../components/EventCard";
import { useSaved } from "../lib/saved";
import { api } from "../lib/api";
import { useSession } from "../lib/session";
import { useToast } from "../lib/toast";
import { money, dateTime } from "../lib/format";
import Ticket from "../components/Ticket";
import { Empty, Field, Skeleton, Spinner, Status, Tabs, useAsync } from "../components/ui";

export default function Account() {
  const { user, refresh } = useSession();
  const toast = useToast();
  const [params, setParams] = useSearchParams();
  const tab = params.get("tab") ?? "tickets";
  const { data, loading } = useAsync(() => api.get("/api/me/tickets"), []);
  const { data: orders, loading: ol } = useAsync(() => (tab === "orders" ? api.get("/api/me/orders") : Promise.resolve(null)), [tab]);
  const saved = useSaved();
  const { data: savedData, loading: sl } = useAsync(() => (tab === "saved" ? api.get("/api/me/saved") : Promise.resolve(null)), [tab, saved?.fav.size, saved?.wait.size]);
  const [f, setF] = useState({ name: user.name, phone: user.phone ?? "", city: user.city ?? "" });
  const [busy, setBusy] = useState(false);

  const save = async (e) => {
    e.preventDefault();
    setBusy(true);
    try {
      await api.patch("/api/auth/me", f);
      await refresh();
      toast("Profile saved", "ok");
    } catch (x) {
      toast(x.message, "error");
    } finally {
      setBusy(false);
    }
  };
  const count = (list) => list?.reduce((n, o) => n + (o.tickets?.length ?? 0), 0) ?? 0;

  return (
    <div className="mx-auto max-w-5xl px-4 py-8 sm:px-6 lg:py-12">
      <div className="mb-6 flex flex-wrap items-end justify-between gap-4">
        <div><h1 className="font-display text-3xl font-extrabold">Hi {user.name.split(" ")[0]}</h1><p className="text-muted">Your tickets, orders and profile.</p></div>
        <Tabs value={tab} onChange={(v) => setParams(v === "tickets" ? {} : { tab: v })} tabs={[{ value: "tickets", label: "Tickets", count: data ? count(data.upcoming) : undefined }, { value: "saved", label: "Saved" }, { value: "orders", label: "Orders" }, { value: "profile", label: "Profile" }]} />
      </div>

      {tab === "tickets" && (
        <div className="space-y-10">
          {loading ? <Skeleton className="h-56 w-full" /> : (
            <>
              <section>
                <h2 className="mb-4 font-display text-xl font-extrabold">Upcoming</h2>
                {data.upcoming.length === 0 ? <div className="card"><Empty icon={TicketIcon} title="No upcoming tickets" hint="Find a show and pick your seats." action={<Link to="/events" className="btn-primary">Browse events</Link>} /></div> : (
                  <div className="space-y-8">
                    {data.upcoming.map((o) => (
                      <div key={o.id}>
                        <div className="mb-3 flex items-center justify-between text-sm"><span className="font-semibold">{o.event.title} <span className="font-normal text-muted">· Order {o.code}</span></span><Link className="text-brand hover:underline" to={`/orders/${o.id}`}>Order details</Link></div>
                        <div className="space-y-4">{o.tickets.map((t, i) => <Ticket key={t.id} ticket={t} event={o.event} index={i} />)}</div>
                      </div>
                    ))}
                  </div>
                )}
              </section>
              {data.past.length > 0 && (
                <section>
                  <h2 className="mb-4 font-display text-xl font-extrabold">Past events</h2>
                  <div className="space-y-4">{data.past.map((o) => o.tickets.map((t, i) => <Ticket key={t.id} ticket={t} event={o.event} index={i} />))}</div>
                </section>
              )}
            </>
          )}
        </div>
      )}

      {tab === "saved" && (
        <div className="space-y-10">
          {sl && !savedData ? <Skeleton className="h-56 w-full" /> : (
            <>
              <section>
                <h2 className="mb-4 font-display text-xl font-extrabold">Saved events</h2>
                {savedData?.favorites.length ? <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">{savedData.favorites.map((e, i) => <EventCard key={e.id} e={e} index={i} />)}</div> : <div className="card"><Empty icon={Heart} title="Nothing saved yet" hint="Tap the heart on any event to keep it here." action={<Link to="/events" className="btn-primary">Browse events</Link>} /></div>}
              </section>
              {savedData?.waitlist.length > 0 && (
                <section>
                  <h2 className="mb-1 font-display text-xl font-extrabold">Waiting list</h2>
                  <p className="mb-4 text-sm text-muted">We e-mail you when seats for these sold-out shows return.</p>
                  <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">{savedData.waitlist.map((e, i) => <EventCard key={e.id} e={e} index={i} />)}</div>
                </section>
              )}
            </>
          )}
        </div>
      )}

      {tab === "orders" && (
        <div className="card overflow-hidden">
          {ol || !orders ? <Skeleton className="h-48 w-full" /> : orders.items.length === 0 ? <Empty icon={Receipt} title="No orders yet" /> : (
            <div className="overflow-x-auto"><table className="tbl">
              <thead><tr><th>Order</th><th>Event</th><th>Tickets</th><th>Total</th><th>Placed</th><th>Status</th></tr></thead>
              <tbody>{orders.items.map((o) => (
                <tr key={o.id}><td><Link className="font-mono text-brand hover:underline" to={`/orders/${o.id}`}>{o.code}</Link></td><td className="font-semibold">{o.event.title}</td><td>{o.items.length}</td><td>{money(o.totalCents)}</td><td className="text-muted">{dateTime(o.paidAt ?? o.createdAt)}</td><td><Status value={o.status} /></td></tr>
              ))}</tbody>
            </table></div>
          )}
        </div>
      )}

      {tab === "profile" && (
        <form onSubmit={save} className="card max-w-xl space-y-4 p-6">
          <div className="flex items-center gap-3"><span className="grid h-12 w-12 place-items-center rounded-full bg-brand/12 text-brand"><User className="h-5 w-5" /></span><div><p className="font-bold">{user.email}</p><Status value={user.role} /></div></div>
          <Field label="Name"><input className="input" value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} required minLength={2} /></Field>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Phone"><input className="input" value={f.phone} onChange={(e) => setF({ ...f, phone: e.target.value })} /></Field>
            <Field label="City"><input className="input" value={f.city} onChange={(e) => setF({ ...f, city: e.target.value })} /></Field>
          </div>
          <button className="btn-primary" disabled={busy}>{busy ? <Spinner className="h-4 w-4" /> : "Save changes"}</button>
        </form>
      )}
    </div>
  );
}
