import { useState } from "react";
import { Bar, BarChart, CartesianGrid, Cell, Legend as RLegend, Pie, PieChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { Percent, Repeat, ShoppingCart, Users } from "lucide-react";
import { api } from "../../lib/api";
import { money, num, label, eventDay } from "../../lib/format";
import { PageHeader, Skeleton, Stat, Tabs, useAsync } from "../../components/ui";
import { AdminTable, ChartCard, PIE, tooltipProps, useColors } from "./kit";

export default function Reports() {
  const c = useColors();
  const [days, setDays] = useState(30);
  const { data, loading } = useAsync(() => api.get(`/api/admin/reports?days=${days}`), [days]);
  if (loading && !data) return <div className="space-y-4"><PageHeader title="Reports" /><Skeleton className="h-96" /></div>;
  const f = data.funnel;
  const rate = f.started ? Math.round((f.paid / f.started) * 100) : 0;
  const funnel = [
    { name: "Started checkout", value: f.started, color: c.accent },
    { name: "Paid", value: f.paid, color: c.ok },
    { name: "Hold expired", value: f.expired, color: c.muted },
    { name: "Cancelled", value: f.cancelled, color: c.brand2 },
    { name: "Refunded", value: f.refunded, color: c.bad },
  ];
  const hours = data.hours.map((h) => ({ ...h, label: `${h.hour}:00` }));
  const cats = data.byCategory.map((x) => ({ ...x, name: label(x.category) }));
  const TIER = { vip: "VIP", premium: "Premium", standard: "Standard", economy: "Economy" };
  const tiers = data.byTier.map((x) => ({ ...x, name: TIER[x.tier] ?? label(x.tier) }));
  return (
    <div className="space-y-6">
      <PageHeader eyebrow="Insights" title="Reports" subtitle="Where the money comes from, when people buy and how checkout performs." actions={<Tabs value={days} onChange={setDays} tabs={[{ value: 7, label: "7 days" }, { value: 30, label: "30 days" }, { value: 90, label: "90 days" }, { value: 180, label: "6 months" }]} />} />
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <Stat label="Checkout conversion" value={`${rate}%`} icon={Percent} tone="ok" hint={`${num(f.paid)} of ${num(f.started)} checkouts paid`} />
        <Stat label="Hold timeouts" value={num(f.expired)} icon={ShoppingCart} tone="accent" hint="seats released unpaid" />
        <Stat label="Repeat buyers" value={`${data.repeatRate}%`} icon={Repeat} tone="brand" hint="bought more than once" />
        <Stat label="Paying customers" value={num(data.buyers)} icon={Users} tone="brand" hint="all time" />
      </div>

      <div className="grid gap-4 xl:grid-cols-2">
        <ChartCard title="Revenue by venue" subtitle={`Last ${days} days`} height={280}>
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={data.byVenue} margin={{ left: -4, right: 8 }}>
              <CartesianGrid vertical={false} /><XAxis dataKey="name" tickLine={false} axisLine={false} /><YAxis tickFormatter={(v) => money(v, { compact: true, round: true })} tickLine={false} axisLine={false} domain={[0, "auto"]} width={58} />
              <Tooltip {...tooltipProps(c)} formatter={(v) => money(v)} cursor={{ fill: c.soft }} />
              <Bar dataKey="revenue" name="Revenue" radius={[8, 8, 0, 0]} barSize={46}>{data.byVenue.map((_, i) => <Cell key={i} fill={c[PIE[i % PIE.length]]} />)}</Bar>
            </BarChart>
          </ResponsiveContainer>
        </ChartCard>
        <ChartCard title="Revenue by category" subtitle={`Last ${days} days`} height={280}>
          <ResponsiveContainer width="100%" height="100%">
            <PieChart>
              <Pie data={cats} dataKey="revenue" nameKey="name" innerRadius={58} outerRadius={96} paddingAngle={3} stroke="none">{cats.map((_, i) => <Cell key={i} fill={c[PIE[i % PIE.length]]} />)}</Pie>
              <Tooltip {...tooltipProps(c)} formatter={(v) => money(v)} />
              <RLegend iconType="circle" />
            </PieChart>
          </ResponsiveContainer>
        </ChartCard>
        <ChartCard title="When people buy" subtitle="Orders by hour of day (UTC)" height={260}>
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={hours} margin={{ left: -16, right: 8 }}>
              <CartesianGrid vertical={false} /><XAxis dataKey="hour" tickLine={false} axisLine={false} interval={2} /><YAxis allowDecimals={false} tickLine={false} axisLine={false} domain={[0, "auto"]} />
              <Tooltip {...tooltipProps(c)} labelFormatter={(h) => `${h}:00`} cursor={{ fill: c.soft }} />
              <Bar dataKey="orders" name="Orders" fill={c.brand} radius={[5, 5, 0, 0]} />
            </BarChart>
          </ResponsiveContainer>
        </ChartCard>
        <ChartCard title="Checkout funnel" subtitle={`Last ${days} days`} height={260}>
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={funnel} layout="vertical" margin={{ left: 8, right: 24 }}>
              <CartesianGrid horizontal={false} /><XAxis type="number" tickLine={false} axisLine={false} domain={[0, "auto"]} /><YAxis type="category" dataKey="name" width={120} tickLine={false} axisLine={false} />
              <Tooltip {...tooltipProps(c)} cursor={{ fill: c.soft }} />
              <Bar dataKey="value" name="Orders" radius={[0, 8, 8, 0]} barSize={20}>{funnel.map((x) => <Cell key={x.name} fill={x.color} />)}</Bar>
            </BarChart>
          </ResponsiveContainer>
        </ChartCard>
        <ChartCard title="Ticket tiers" subtitle="Tickets sold and revenue" height={330}>
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={tiers} margin={{ left: -4, right: 8 }}>
              <CartesianGrid vertical={false} /><XAxis dataKey="name" tickLine={false} axisLine={false} />
              <YAxis yAxisId="t" allowDecimals={false} tickLine={false} axisLine={false} domain={[0, "auto"]} width={44} />
              <YAxis yAxisId="r" orientation="right" tickFormatter={(v) => money(v, { compact: true, round: true })} tickLine={false} axisLine={false} domain={[0, "auto"]} width={58} />
              <Tooltip {...tooltipProps(c)} formatter={(v, n) => (n === "Revenue" ? money(v) : v)} cursor={{ fill: c.soft }} />
              <Bar yAxisId="t" dataKey="tickets" name="Tickets" fill={c.accent} radius={[6, 6, 0, 0]} barSize={28} />
              <Bar yAxisId="r" dataKey="revenue" name="Revenue" fill={c.brand2} radius={[6, 6, 0, 0]} barSize={28} />
              <RLegend iconType="circle" />
            </BarChart>
          </ResponsiveContainer>
        </ChartCard>
        <div className="card p-5">
          <h3 className="mb-4 text-base font-bold">Fill rate of upcoming events</h3>
          <div className="space-y-3.5">
            {data.fill.slice(0, 9).map((e) => (
              <div key={e.id}><div className="flex items-center justify-between gap-3 text-sm"><span className="truncate font-semibold">{e.title}</span><span className="shrink-0 text-xs text-muted">{eventDay(e.startAt)} · <b className="text-ink">{e.soldPct}%</b></span></div>
                <div className="mt-1 h-2 overflow-hidden rounded-full bg-soft"><div className="h-full rounded-full" style={{ width: `${e.soldPct}%`, backgroundImage: `linear-gradient(90deg, ${c.brand}, ${c.brand2})` }} /></div></div>
            ))}
          </div>
        </div>
      </div>

      <div>
        <h3 className="mb-3 text-base font-bold">Promo code performance</h3>
        <AdminTable>
          <table className="tbl"><thead><tr><th>Code</th><th>Orders</th><th>Discount given</th></tr></thead>
            <tbody>{data.promos.length === 0 ? <tr><td colSpan={3} className="py-8 text-center text-muted">No promo codes used in this period.</td></tr> : data.promos.map((p) => <tr key={p.code}><td className="font-mono font-bold">{p.code}</td><td>{p.uses}</td><td className="font-semibold">{money(p.discount)}</td></tr>)}</tbody>
          </table>
        </AdminTable>
      </div>
    </div>
  );
}
