import { Link } from "react-router-dom";
import { motion } from "framer-motion";
import { MapPin, Flame, Heart } from "lucide-react";
import { useSaved } from "../lib/saved";
import Poster from "./Poster";
import { money, monthShort, dayNum, eventTime, label } from "../lib/format";
import { cx } from "./ui";

export default function EventCard({ e, index = 0, compact }) {
  const saved = useSaved();
  const liked = saved?.fav.has(e.id);
  const status = e.status === "cancelled" ? "Cancelled" : e.soldOut ? "Sold out" : e.onSaleAt && e.onSaleAt > Date.now() ? "Presale soon" : e.almostGone ? "Almost gone" : null;
  return (
    <motion.div initial={{ opacity: 0, y: 16 }} whileInView={{ opacity: 1, y: 0 }} viewport={{ once: true, margin: "-40px" }} transition={{ duration: 0.45, delay: Math.min(index, 6) * 0.05, ease: [0.16, 1, 0.3, 1] }}>
      <Link to={`/events/${e.slug}`} className="group block">
        <div className="card overflow-hidden transition duration-300 group-hover:-translate-y-1.5 group-hover:shadow-lift">
          <Poster art={e.art} className={cx("w-full", compact ? "aspect-[16/10]" : "aspect-[4/3]")}>
            <div className="absolute left-3 top-3 flex flex-col items-center rounded-xl bg-white/95 px-2.5 py-1.5 text-center text-[#1b1118] shadow-lg">
              <span className="text-[10px] font-extrabold leading-none tracking-wider text-[#e0314f]">{monthShort(e.startAt)}</span>
              <span className="font-display text-xl font-extrabold leading-none">{dayNum(e.startAt)}</span>
            </div>
            <span className="absolute right-3 top-3 rounded-full bg-black/35 px-2.5 py-1 text-[11px] font-bold text-white backdrop-blur">{label(e.category)}</span>
            <button type="button" onClick={(ev) => { ev.preventDefault(); ev.stopPropagation(); saved?.toggleFav(e.id); }} aria-label={liked ? "Remove from saved" : "Save event"} aria-pressed={!!liked} className="absolute bottom-3 right-3 grid h-9 w-9 place-items-center rounded-full bg-black/35 text-white backdrop-blur transition hover:scale-110 hover:bg-black/55">
              <Heart className={cx("h-[18px] w-[18px] transition", liked && "fill-[#ff5470] text-[#ff5470]")} />
            </button>
            {status && (
              <span className={cx("absolute bottom-3 left-3 inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-[11px] font-bold", e.soldOut || e.status === "cancelled" ? "bg-black/70 text-white" : "bg-white text-[#e0314f]")}>
                {e.almostGone && <Flame className="h-3 w-3" />}{status}
              </span>
            )}
          </Poster>
          <div className="p-4">
            <h3 className="line-clamp-1 font-display text-lg font-extrabold leading-snug">{e.title}</h3>
            <p className="mt-0.5 line-clamp-1 text-sm text-muted">{e.artist}</p>
            <div className="mt-3 flex items-center justify-between gap-3 text-sm">
              <span className="flex min-w-0 items-center gap-1.5 text-muted"><MapPin className="h-3.5 w-3.5 shrink-0" /><span className="truncate">{e.venue?.name}, {e.venue?.city}</span></span>
            </div>
            <div className="mt-3 flex items-end justify-between border-t border-line pt-3">
              <span className="text-xs text-muted">{eventTime(e.startAt)}</span>
              <span className="text-sm"><span className="text-muted">from </span><span className="font-display text-lg font-extrabold">{money(e.priceFrom, { round: true })}</span></span>
            </div>
          </div>
        </div>
      </Link>
    </motion.div>
  );
}

export function EventCardSkeleton() {
  return (
    <div className="card overflow-hidden">
      <div className="skeleton aspect-[4/3] w-full !rounded-none" />
      <div className="space-y-3 p-4"><div className="skeleton h-5 w-3/4" /><div className="skeleton h-4 w-1/2" /><div className="skeleton h-4 w-full" /></div>
    </div>
  );
}
