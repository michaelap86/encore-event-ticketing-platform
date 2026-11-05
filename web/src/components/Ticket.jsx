import { motion } from "framer-motion";
import { MapPin, Clock, Armchair, Download } from "lucide-react";
import Poster from "./Poster";
import { Status } from "./ui";
import { eventLong, eventTime } from "../lib/format";

// A ticket with a notch, an exact seat and a signed QR code that the gate scanner reads.
export default function Ticket({ ticket, event, index = 0 }) {
  const dead = ticket.status !== "valid";
  return (
    <motion.article
      initial={{ opacity: 0, y: 18, rotateX: -8 }}
      animate={{ opacity: 1, y: 0, rotateX: 0 }}
      transition={{ duration: 0.5, delay: index * 0.08, ease: [0.16, 1, 0.3, 1] }}
      className="card relative flex flex-col overflow-hidden sm:flex-row"
    >
      <Poster art={event.art} className="h-24 shrink-0 sm:h-auto sm:w-28" intensity={1.1} />
      <div className="min-w-0 flex-1 p-5">
        <div className="flex flex-wrap items-center gap-2">
          <h3 className="font-display text-lg font-extrabold leading-tight">{event.title}</h3>
          {dead && <Status value={ticket.status === "used" ? "used" : "void"} text={ticket.status === "used" ? "Scanned" : "Refunded"} />}
        </div>
        <p className="text-sm text-muted">{event.artist}</p>
        <dl className="mt-4 grid gap-2.5 text-sm sm:grid-cols-2">
          <div className="flex items-start gap-2"><Clock className="mt-0.5 h-4 w-4 shrink-0 text-brand" /><div><dt className="sr-only">When</dt><dd className="font-semibold">{eventLong(event.startAt)}</dd><dd className="text-xs text-muted">Doors {eventTime(event.doorsAt)} · Show {eventTime(event.startAt)}</dd></div></div>
          <div className="flex items-start gap-2"><MapPin className="mt-0.5 h-4 w-4 shrink-0 text-brand" /><div><dt className="sr-only">Where</dt><dd className="font-semibold">{event.venue}</dd><dd className="text-xs text-muted">{event.address}, {event.city}</dd></div></div>
          <div className="flex items-start gap-2 sm:col-span-2"><Armchair className="mt-0.5 h-4 w-4 shrink-0 text-brand" /><div><dt className="sr-only">Seat</dt><dd className="font-semibold">{ticket.label}</dd><dd className="text-xs text-muted">{ticket.holderName} · Ticket {ticket.code}</dd></div></div>
        </dl>
      </div>
      <div className="relative flex items-center justify-center border-t-2 border-dashed border-line p-5 sm:w-52 sm:border-l-2 sm:border-t-0">
        <span className="absolute -top-3 left-1/2 hidden h-6 w-6 -translate-x-1/2 rounded-full bg-bg sm:block" style={{ top: -12 }} />
        <span className="absolute -bottom-3 left-1/2 hidden h-6 w-6 -translate-x-1/2 rounded-full bg-bg sm:block" />
        <span className="absolute -left-3 top-[-14px] h-6 w-6 rounded-full bg-bg sm:hidden" style={{ top: -14 }} />
        <span className="absolute -right-3 top-[-14px] h-6 w-6 rounded-full bg-bg sm:hidden" style={{ top: -14 }} />
        <div className="relative text-center">
          <img src={`/api/tickets/${ticket.code}/qr.svg`} alt={`QR code for ticket ${ticket.code}`} width="148" height="148" className={`mx-auto h-[148px] w-[148px] rounded-xl bg-white p-1.5 ${dead ? "opacity-25 grayscale" : ""}`} />
          <p className="mt-2 font-mono text-xs tracking-widest text-muted">{ticket.code}</p>
          {dead && <span className="absolute inset-0 grid place-items-center"><span className="-rotate-12 rounded-lg border-2 border-bad px-3 py-1 font-display text-sm font-extrabold uppercase tracking-widest text-bad">{ticket.status === "used" ? "Scanned" : "Void"}</span></span>}
        </div>
      </div>
    </motion.article>
  );
}

export function DownloadHint() {
  return <p className="flex items-center gap-1.5 text-xs text-muted"><Download className="h-3.5 w-3.5" />Show the QR on your phone at the gate. Brightness up helps.</p>;
}
