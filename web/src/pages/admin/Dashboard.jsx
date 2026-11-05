import { useCallback, useState } from "react";
import { Link } from "react-router-dom";
import { Area, AreaChart, Bar, BarChart, CartesianGrid, Cell, Pie, PieChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { motion } from "framer-motion";
import { CalendarDays, DollarSign, Hourglass, RotateCcw, ScanLine, Ticket, TrendingUp, Users, Zap } from "lucide-react";
import { api } from "../../lib/api";
import { money, num, ago, label } from "../../lib/format";
import { useSocketEvent } from "../../lib/live";
import { PageHeader, Skeleton, Status, useAsync } from "../../components/ui";
import { AdminTable, ChartCard, Kpi, PIE, tooltipProps, useColors } from "./kit";

const dayLabel = (t) => new Date(t).toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: "UTC" });

export default function Dashboard() {
  const c = useColors();
  const { data, loading, reload } = useAsync(() => api.get("/api/admin/overview"), []);
  const [live, setLive] = useState([]);
  useSocketEvent("admin:sale", useCallback((p) => {
    setLive((l) => [{ id: Math.random(), at: Date.now(), ...p }, ...l].slice(0, 6));
  }, []));
  useSocketEvent("checkin", useCallback(() => {}, []));

  if (loading || !data) {
    return <div className="space-y-6"><PageHeader title="Overview" /><div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">{Array.from({ length: 8 }, (_, i) => <Skeleton key={i} className="h-32" />)}</div><Skeleton className="h-80" /></div>;
  }
  const k = data.kpis;
  const spark = data.series.map((d) => ({ v: d.revenue }));
  const sparkOrders = data.series.map((d) => ({ v: d.orders }));
  const catData = data.byCategory.map((x) => ({ name: label(x.category), value: x.revenue }));

  return (
    <div className="space-y-6">
      <PageHeader eyebrow="Dashboard" title="Overview" subtitle="Sales, seats and gate activity across every venue." actions={<button className="btn-soft btn-sm" onClick={reload}>Refresh</button>} />

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <Kpi label="Revenue · 30 days" value={k.revenue30} format={(v) => money(v, { compact: true })} delta={k.revenueChange} hint="vs previous 30 days" icon={DollarSign} spark={spark} sparkColor={c.brand} />
        <Kpi label="Tickets · 30 days" value={k.tickets30} delta={k.ticketsChange} hint="vs previous 30 days" icon={Ticket} tone="accent" spark={sparkOrders} sparkColor={c.accent} />
        <Kpi label="Average order" value={k.avgOrder} format={(v) => money(v)} hint={`${num(k.orders30)} orders`} icon={TrendingUp} tone="ok" />
        <Kpi label="Today" value={k.revenueToday} format={(v) => money(v, { compact: true })} hint={`${k.ordersToday} orders so far`} icon={Zap} tone="brand" />
        <Kpi label="Upcoming events" value={k.upcoming} hint="published and on sale" icon={CalendarDays} tone="accent" />
        <Kpi label="Seats on hold now" value={k.heldSeats} hint={`${k.liveHolds} people checking out`} icon={Hourglass} tone="brand" />
        <Kpi label="Check-ins today" value={k.checkinsToday} hint="scanned at the gates" icon={ScanLine} tone="ok" />
        <Kpi label="Refunds · 30 days" value={k.refunds30} format={(v) => money(v, { compact: true })} hint={`${k.refundCount} orders`} icon={RotateCcw} tone="bad" />
      </div>

      <div className="grid gap-4 xl:grid-cols-[2fr_1fr]">
        <ChartCard title="Revenue" subtitle="Daily ticket revenue and orders, last 30 days" height={300}>
          <ResponsiveContainer width="100%" height="100%">
            <AreaChart data={data.series} margin={{ left: -8, right: 8, top: 8 }}>
              <defs>
                <linearGradient id="rev" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stopColor={c.brand} stopOpacity={0.45} /><stop offset="100%" stopColor={c.brand} stopOpacity={0} /></linearGradient>
              </defs>
              <CartesianGrid vertical={false} />
              <XAxis dataKey="day" tickFormatter={dayLabel} tickLine={false} axisLine={false} minTickGap={24} />
              <YAxis yAxisId="r" tickFormatter={(v) => money(v, { compact: true, round: true })} tickLine={false} axisLine={false} domain={[0, "auto"]} width={58} />
              <YAxis yAxisId="o" orientation="right" hide domain={[0, "auto"]} />
              <Tooltip {...tooltipProps(c)} labelFormatter={dayLabel} formatter={(v, n) => (n === "Revenue" ? money(v) : v)} />
              <Area yAxisId="r" type="monotone" dataKey="revenue" name="Revenue" stroke={c.brand} strokeWidth={2.5} fill="url(#rev)" />
              <Area yAxisId="o" type="monotone" dataKey="orders" name="Orders" stroke={c.accent} strokeWidth={2} fill="none" strokeDasharray="4 4" />
            </AreaChart>
          </ResponsiveContainer>
        </ChartCard>
        <ChartCard title="Revenue by category" subtitle="Last 30 days" height={300}>
          <ResponsiveContainer width="100%" height="100%">
            <PieChart>
              <Pie data={catData} dataKey="value" nameKey="name" innerRadius={62} outerRadius={96} paddingAngle={3} stroke="none">
                {catData.map((_, i) => <Cell key={i} fill={c[PIE[i % PIE.length]]} />)}
              </Pie>
              <Tooltip {...tooltipProps(c)} formatter={(v) => money(v)} />
            </PieChart>
          </ResponsiveContainer>
          <div className="-mt-1 flex flex-wrap justify-center gap-x-4 gap-y-1 text-xs text-muted">{catData.map((x, i) => <span key={x.name} className="flex items-center gap-1.5"><i className="h-2.5 w-2.5 rounded-full" style={{ background: c[PIE[i % PIE.length]] }} />{x.name}</span>)}</div>
        </ChartCard>
      </div>

      <div className="grid gap-4 xl:grid-cols-2">
        <ChartCard title="Top events by revenue" subtitle="All time" height={360}>
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={data.top} layout="vertical" margin={{ left: 8, right: 16 }}>
              <CartesianGrid horizontal={false} />
              <XAxis type="number" tickFormatter={(v) => money(v, { compact: true, round: true })} tickLine={false} axisLine={false} />
              <YAxis type="category" dataKey="title" width={170} tickLine={false} axisLine={false} tickFormatter={(t) => (t.length > 25 ? `${t.slice(0, 24)}…` : t)} />
              <Tooltip {...tooltipProps(c)} formatter={(v) => money(v)} cursor={{ fill: c.soft }} />
              <Bar dataKey="revenue" name="Revenue" fill={c.brand2} radius={[0, 8, 8, 0]} barSize={18} />
            </BarChart>
          </ResponsiveContainer>
        </ChartCard>
        <div className="card p-5">
          <div className="mb-4 flex items-center justify-between"><div><h3 className="text-base font-bold">Selling now</h3><p className="text-xs text-muted">How full the next shows are</p></div><Link to="/admin/events" className="text-sm font-semibold text-brand hover:underline">All events</Link></div>
          <div className="space-y-4">
            {data.next.map((e) => (
              <Link key={e.id} to={`/admin/events/${e.id}`} className="block">
                <div className="flex items-center justify-between gap-3 text-sm"><span className="truncate font-semibold">{e.title}</span><span className="shrink-0 font-bold">{e.soldPct}%</span></div>
                <div className="mt-1.5 h-2 overflow-hidden rounded-full bg-soft"><motion.div initial={{ width: 0 }} animate={{ width: `${e.soldPct}%` }} transition={{ duration: 0.9, ease: [0.16, 1, 0.3, 1] }} className="h-full rounded-full" style={{ backgroundImage: `linear-gradient(90deg, ${c.brand}, ${c.brand2})` }} /></div>
                <p className="mt-1 text-xs text-muted">{e.sold} of {e.capacity} sold · {e.venue.name}</p>
              </Link>
            ))}
          </div>
        </div>
      </div>

      <div className="grid gap-4 2xl:grid-cols-[2fr_1fr]">
        <div>
          <h3 className="mb-3 text-base font-bold">Latest orders</h3>
          <AdminTable>
            <table className="tbl"><thead><tr><th>Order</th><th>Customer</th><th>Event</th><th>Tickets</th><th>Total</th><th>Status</th><th>When</th></tr></thead>
              <tbody>{data.recent.map((o) => (
                <tr key={o.id}><td><Link to={`/admin/orders?q=${o.code}`} className="font-mono text-brand hover:underline">{o.code}</Link></td><td className="font-semibold">{o.customer}</td><td className="max-w-[200px] truncate">{o.event}</td><td>{o.tickets}</td><td className="font-semibold">{money(o.totalCents)}</td><td><Status value={o.status} /></td><td className="text-muted">{ago(o.at)}</td></tr>
              ))}</tbody>
            </table>
          </AdminTable>
        </div>
        <div className="card p-5">
          <div className="mb-3 flex items-center gap-2"><span className="relative flex h-2.5 w-2.5"><span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-ok opacity-60" /><span className="relative inline-flex h-2.5 w-2.5 rounded-full bg-ok" /></span><h3 className="text-base font-bold">Live sales</h3></div>
          {live.length === 0 ? <p className="text-sm text-muted">New sales appear here the moment they happen.</p> : (
            <ul className="space-y-3">{live.map((s) => (
              <motion.li key={s.id} initial={{ opacity: 0, x: 14 }} animate={{ opacity: 1, x: 0 }} className="flex items-center gap-3 text-sm">
                <span className="grid h-9 w-9 place-items-center rounded-xl bg-ok/12 text-ok"><Ticket className="h-4 w-4" /></span>
                <span className="min-w-0 flex-1"><span className="block truncate font-semibold">{s.count} {s.count === 1 ? "ticket" : "tickets"} · {money(s.total)}</span><span className="text-xs text-muted">{ago(s.at)}</span></span>
              </motion.li>
            ))}</ul>
          )}
          <div className="mt-5 grid grid-cols-2 gap-3 border-t border-line pt-4 text-sm">
            <div><p className="text-xs text-muted">Customers</p><p className="font-display text-xl font-extrabold">{num(k.customers)}</p></div>
            <div><p className="text-xs text-muted">New · 30 days</p><p className="font-display text-xl font-extrabold">{num(k.newCustomers)}</p></div>
          </div>
        </div>
      </div>
    </div>
  );
}
