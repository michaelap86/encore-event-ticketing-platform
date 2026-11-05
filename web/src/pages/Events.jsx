import { useEffect, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { Search, SlidersHorizontal, X, Ticket } from "lucide-react";
import { api, qs } from "../lib/api";
import { useSession } from "../lib/session";
import EventCard, { EventCardSkeleton } from "../components/EventCard";
import { Empty, Icon, cx, Spinner, useAsync } from "../components/ui";

const DAY = 86400000;
const WHEN = [
  { key: "", label: "Any date" },
  { key: "week", label: "This week" },
  { key: "month", label: "This month" },
  { key: "later", label: "Later" },
];
const range = (k) => {
  const t = Date.now();
  if (k === "week") return { from: t, to: t + 7 * DAY };
  if (k === "month") return { from: t, to: t + 30 * DAY };
  if (k === "later") return { from: t + 30 * DAY };
  return {};
};

export default function Events() {
  const { config } = useSession();
  const [params, setParams] = useSearchParams();
  const category = params.get("category") ?? "";
  const q = params.get("q") ?? "";
  const when = params.get("when") ?? "";
  const sort = params.get("sort") ?? "date";
  const venue = params.get("venue") ?? "";
  const [text, setText] = useState(q);
  const [limit, setLimit] = useState(12);
  const set = (k, v) => {
    const next = new URLSearchParams(params);
    if (v) next.set(k, v);
    else next.delete(k);
    setParams(next, { replace: true });
    setLimit(12);
  };
  useEffect(() => {
    setText(q);
  }, [q]);
  useEffect(() => {
    const t = setTimeout(() => text !== q && set("q", text.trim()), 350);
    return () => clearTimeout(t);
  }, [text]);

  const { data, loading } = useAsync(() => api.get(`/api/events${qs({ q, category, venue, sort, limit, ...range(when) })}`), [q, category, venue, sort, when, limit]);
  const { data: venues } = useAsync(() => api.get("/api/venues"), []);
  const items = data?.items ?? [];
  const active = [category && config?.categories.find((c) => c.key === category)?.label, venue && venues?.items.find((v) => String(v.id) === venue)?.name, when && WHEN.find((w) => w.key === when)?.label, q && `“${q}”`].filter(Boolean);

  return (
    <div className="mx-auto max-w-7xl px-4 py-8 sm:px-6 lg:py-12">
      <h1 className="font-display text-4xl font-extrabold">Find an event</h1>
      <p className="mt-1 text-muted">{data ? `${data.total} upcoming ${data.total === 1 ? "event" : "events"}` : "Loading events…"}</p>

      <div className="mt-6 flex flex-col gap-3 lg:flex-row lg:items-center">
        <div className="relative flex-1">
          <Search className="absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted" />
          <input value={text} onChange={(e) => setText(e.target.value)} placeholder="Search by artist, show, venue or city" className="input !pl-10" />
        </div>
        <div className="flex gap-2">
          <select value={venue} onChange={(e) => set("venue", e.target.value)} className="input !w-auto" aria-label="Venue">
            <option value="">All venues</option>
            {venues?.items.map((v) => <option key={v.id} value={v.id}>{v.name}</option>)}
          </select>
          <select value={sort} onChange={(e) => set("sort", e.target.value === "date" ? "" : e.target.value)} className="input !w-auto" aria-label="Sort">
            <option value="date">Soonest</option>
            <option value="popular">Most popular</option>
            <option value="new">Newly added</option>
          </select>
        </div>
      </div>

      <div className="mt-4 flex flex-wrap gap-2">
        <button onClick={() => set("category", "")} className={cx("rounded-full border px-4 py-1.5 text-sm font-semibold transition", !category ? "border-brand bg-brand text-white shadow-glow" : "border-line bg-surface text-muted hover:text-ink")}>All</button>
        {config?.categories.map((c) => (
          <button key={c.key} onClick={() => set("category", category === c.key ? "" : c.key)} className={cx("flex items-center gap-1.5 rounded-full border px-4 py-1.5 text-sm font-semibold transition", category === c.key ? "border-brand bg-brand text-white shadow-glow" : "border-line bg-surface text-muted hover:text-ink")}>
            <Icon name={c.icon} className="h-4 w-4" />{c.label}
          </button>
        ))}
        <span className="mx-1 hidden w-px bg-line sm:block" />
        {WHEN.map((w) => (
          <button key={w.key} onClick={() => set("when", w.key)} className={cx("rounded-full border px-4 py-1.5 text-sm font-semibold transition", when === w.key ? "border-ink bg-ink text-bg" : "border-line bg-surface text-muted hover:text-ink")}>{w.label}</button>
        ))}
      </div>

      {active.length > 0 && (
        <div className="mt-4 flex items-center gap-2 text-sm text-muted">
          <SlidersHorizontal className="h-4 w-4" />Showing {active.join(" · ")}
          <button onClick={() => { setParams({}, { replace: true }); setText(""); }} className="ml-1 inline-flex items-center gap-1 font-semibold text-brand hover:underline"><X className="h-3.5 w-3.5" />Clear</button>
        </div>
      )}

      <div className="mt-8 grid gap-5 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
        {loading && !items.length ? Array.from({ length: 8 }, (_, i) => <EventCardSkeleton key={i} />) : items.map((e, i) => <EventCard key={e.id} e={e} index={i % 8} />)}
      </div>
      {!loading && !items.length && <div className="card mt-8"><Empty icon={Ticket} title="No events match" hint="Try another date, category or search term." /></div>}
      {data && items.length < data.total && (
        <div className="mt-10 text-center">
          <button className="btn-soft btn-lg" disabled={loading} onClick={() => setLimit((l) => Math.min(l + 12, 60))}>{loading ? <Spinner className="h-4 w-4" /> : `Show more (${data.total - items.length} left)`}</button>
        </div>
      )}
    </div>
  );
}
