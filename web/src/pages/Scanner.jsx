import { useCallback, useEffect, useRef, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { Camera, CameraOff, Check, Keyboard, ScanLine, ShieldAlert, X, Clock, Armchair } from "lucide-react";
import { api } from "../lib/api";
import { useSession } from "../lib/session";
import { useSocketEvent } from "../lib/live";
import { dateTime, eventTime, ago } from "../lib/format";
import { Empty, Skeleton, Spinner, cx, useAsync } from "../components/ui";

const TONE = {
  valid: { bg: "bg-ok", title: "Valid", icon: Check, beep: [880, 1320] },
  already_used: { bg: "bg-accent", title: "Already scanned", icon: ShieldAlert, beep: [330, 330] },
  invalid: { bg: "bg-bad", title: "Invalid ticket", icon: X, beep: [220, 180] },
  wrong_event: { bg: "bg-accent", title: "Wrong event", icon: ShieldAlert, beep: [330, 330] },
  void: { bg: "bg-bad", title: "Ticket cancelled", icon: X, beep: [220, 180] },
};

function beep(freqs) {
  try {
    const Ctx = window.AudioContext || window.webkitAudioContext;
    const ctx = new Ctx();
    freqs.forEach((f, i) => {
      const o = ctx.createOscillator();
      const g = ctx.createGain();
      o.frequency.value = f;
      g.gain.value = 0.08;
      o.connect(g);
      g.connect(ctx.destination);
      o.start(ctx.currentTime + i * 0.12);
      o.stop(ctx.currentTime + i * 0.12 + 0.1);
    });
    setTimeout(() => ctx.close(), 600);
  } catch { /* audio not available */ }
}

export default function Scanner() {
  const { config } = useSession();
  const { data, loading } = useAsync(() => api.get("/api/staff/events"), []);
  const [eventId, setEventId] = useState(null);
  const [gate, setGate] = useState(config?.gates?.[0] ?? "Gate A");
  const [stats, setStats] = useState(null);
  const [result, setResult] = useState(null);
  const [recent, setRecent] = useState([]);
  const [camera, setCamera] = useState("off"); // off | starting | on | denied
  const [manual, setManual] = useState("");
  const [busy, setBusy] = useState(false);
  const reader = useRef(null);
  const last = useRef({ text: "", at: 0 });
  const dismiss = useRef(null);
  const ev = data?.items.find((e) => e.id === eventId);

  useEffect(() => {
    if (!eventId && data?.items.length) setEventId(data.items.find((e) => e.title === "Lunar Drive")?.id ?? data.items[0].id);
  }, [data, eventId]);
  useEffect(() => {
    if (eventId) api.get(`/api/staff/events/${eventId}/stats`).then(setStats).catch(() => {});
  }, [eventId]);
  // other gates scanning at the same time keep our counter right
  useSocketEvent("checkin", useCallback((p) => { if (p.eventId === eventId) api.get(`/api/staff/events/${p.eventId}/stats`).then(setStats).catch(() => {}); }, [eventId]));

  const submit = useCallback(async (token, isManual = false) => {
    if (!eventId) return;
    setBusy(true);
    try {
      const r = await api.post("/api/staff/scan", { token, eventId, gate, manual: isManual });
      setResult(r);
      if (r.stats) setStats(r.stats);
      const t = TONE[r.result] ?? TONE.invalid;
      beep(t.beep);
      navigator.vibrate?.(r.result === "valid" ? 60 : [120, 60, 120]);
      setRecent((l) => [{ id: Math.random(), at: Date.now(), result: r.result, name: r.ticket?.holderName, label: r.ticket?.label }, ...l].slice(0, 12));
      clearTimeout(dismiss.current);
      dismiss.current = setTimeout(() => setResult(null), r.result === "valid" ? 2200 : 3600);
    } catch (e) {
      setResult({ result: "invalid", message: e.message });
    } finally {
      setBusy(false);
    }
  }, [eventId, gate]);

  const onDecode = useCallback((text) => {
    const now = Date.now();
    if (text === last.current.text && now - last.current.at < 3000) return; // same QR still in front of the camera
    last.current = { text, at: now };
    submit(text);
  }, [submit]);
  const decodeRef = useRef(onDecode);
  decodeRef.current = onDecode;

  const stopCamera = useCallback(async () => {
    const r = reader.current;
    reader.current = null;
    if (r) {
      try { if (r.isScanning) await r.stop(); r.clear(); } catch { /* already stopped */ }
    }
    setCamera("off");
  }, []);
  const startCamera = async () => {
    setCamera("starting");
    try {
      const { Html5Qrcode } = await import("html5-qrcode");
      const r = new Html5Qrcode("qr-reader", { verbose: false });
      reader.current = r;
      await r.start({ facingMode: "environment" }, { fps: 10, qrbox: { width: 230, height: 230 }, aspectRatio: 1 }, (t) => decodeRef.current(t), () => {});
      setCamera("on");
    } catch {
      reader.current = null;
      setCamera("denied");
    }
  };
  useEffect(() => () => { reader.current?.isScanning && reader.current.stop().catch(() => {}); clearTimeout(dismiss.current); }, []);
  // keep the phone awake while scanning
  useEffect(() => {
    let lock;
    if (camera === "on") navigator.wakeLock?.request("screen").then((l) => (lock = l)).catch(() => {});
    return () => { lock?.release?.().catch(() => {}); };
  }, [camera]);

  const pct = stats?.total ? Math.round((stats.checkedIn / stats.total) * 100) : 0;
  const tone = result && (TONE[result.result] ?? TONE.invalid);

  return (
    <div className="mx-auto max-w-xl px-4 py-6 sm:py-10">
      <div className="mb-5 flex items-center gap-3"><span className="grid h-11 w-11 place-items-center rounded-2xl text-white shadow-glow" style={{ backgroundImage: "linear-gradient(135deg, rgb(var(--brand)), rgb(var(--brand2)))" }}><ScanLine className="h-5 w-5" /></span><div><h1 className="font-display text-2xl font-extrabold">Gate scanner</h1><p className="text-sm text-muted">Scan tickets at the entrance. Works on any phone.</p></div></div>

      {loading ? <Skeleton className="h-40 w-full" /> : !data.items.length ? <div className="card"><Empty icon={ScanLine} title="No events to scan" hint="Published events starting soon show up here." /></div> : (
        <>
          <div className="card space-y-4 p-4">
            <div className="grid gap-3 sm:grid-cols-[1fr_150px]">
              <select className="input" value={eventId ?? ""} onChange={(e) => setEventId(Number(e.target.value))} aria-label="Event">
                {data.items.map((e) => <option key={e.id} value={e.id}>{e.title} · {eventTime(e.startAt)}</option>)}
              </select>
              <select className="input" value={gate} onChange={(e) => setGate(e.target.value)} aria-label="Gate">{config?.gates.map((g) => <option key={g}>{g}</option>)}</select>
            </div>
            {stats && (
              <div>
                <div className="flex items-end justify-between"><p className="text-sm text-muted">Checked in</p><p className="font-display text-2xl font-extrabold">{stats.checkedIn}<span className="text-base font-semibold text-muted"> / {stats.total}</span></p></div>
                <div className="mt-2 h-2.5 overflow-hidden rounded-full bg-soft"><motion.div className="h-full rounded-full" style={{ backgroundImage: "linear-gradient(90deg, rgb(var(--brand)), rgb(var(--brand2)))" }} animate={{ width: `${pct}%` }} transition={{ type: "spring", stiffness: 120, damping: 20 }} /></div>
              </div>
            )}
          </div>

          <div className="card mt-4 overflow-hidden">
            <div className="relative aspect-square w-full bg-black">
              <div id="qr-reader" className="h-full w-full [&_video]:h-full [&_video]:w-full [&_video]:object-cover" />
              {camera !== "on" && (
                <div className="absolute inset-0 grid place-items-center bg-gradient-to-b from-[#1b1224] to-[#0c0910] p-6 text-center text-white">
                  <div>
                    <span className="mx-auto grid h-16 w-16 place-items-center rounded-full bg-white/10">{camera === "denied" ? <CameraOff className="h-7 w-7" /> : <Camera className="h-7 w-7" />}</span>
                    <p className="mt-4 font-display text-lg font-extrabold">{camera === "denied" ? "Camera not available" : "Ready to scan"}</p>
                    <p className="mt-1 text-sm text-white/70">{camera === "denied" ? "Allow camera access in your browser, or type the ticket code below." : "Tap start and point the camera at a ticket's QR code."}</p>
                    <button className="btn-primary mt-5" onClick={startCamera} disabled={camera === "starting"}>{camera === "starting" ? <Spinner className="h-4 w-4" /> : <><Camera className="h-4 w-4" />{camera === "denied" ? "Try again" : "Start camera"}</>}</button>
                  </div>
                </div>
              )}
              {camera === "on" && (
                <>
                  <div className="pointer-events-none absolute inset-8 rounded-3xl border-2 border-white/70" />
                  <button className="btn-soft btn-sm absolute bottom-3 right-3" onClick={stopCamera}>Stop</button>
                </>
              )}
              <AnimatePresence>
                {result && tone && (
                  <motion.button key="res" onClick={() => setResult(null)} initial={{ opacity: 0, scale: 1.06 }} animate={{ opacity: 1, scale: 1 }} exit={{ opacity: 0 }} className={cx("absolute inset-0 flex flex-col items-center justify-center gap-2 p-6 text-center text-white", tone.bg)}>
                    <motion.span initial={{ scale: 0 }} animate={{ scale: 1 }} transition={{ type: "spring", stiffness: 380, damping: 15 }} className="grid h-20 w-20 place-items-center rounded-full bg-white/25"><tone.icon className="h-11 w-11" strokeWidth={3} /></motion.span>
                    <p className="font-display text-3xl font-extrabold">{tone.title}</p>
                    {result.ticket && <p className="text-lg font-semibold">{result.ticket.holderName}</p>}
                    {result.ticket && <p className="flex items-center gap-1.5 text-sm text-white/90"><Armchair className="h-4 w-4" />{result.ticket.label}</p>}
                    <p className="text-sm text-white/90">{result.message}</p>
                    {result.result === "already_used" && result.usedAt && <p className="flex items-center gap-1.5 text-sm font-semibold"><Clock className="h-4 w-4" />First scanned {dateTime(result.usedAt)}{result.gate ? ` at ${result.gate}` : ""}</p>}
                  </motion.button>
                )}
              </AnimatePresence>
            </div>
          </div>

          <form onSubmit={(e) => { e.preventDefault(); if (manual.trim()) { submit(manual.trim(), true); setManual(""); } }} className="card mt-4 flex gap-2 p-3">
            <div className="relative flex-1"><Keyboard className="absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted" /><input className="input !pl-10 font-mono uppercase" placeholder="Ticket code, e.g. 7K3M9QXP2A" value={manual} onChange={(e) => setManual(e.target.value)} maxLength={40} aria-label="Ticket code" /></div>
            <button className="btn-soft" disabled={busy || !manual.trim()}>{busy ? <Spinner className="h-4 w-4" /> : "Check in"}</button>
          </form>

          {recent.length > 0 && (
            <div className="card mt-4 p-4">
              <p className="mb-2 text-xs font-bold uppercase tracking-widest text-muted">This session</p>
              <ul className="divide-y divide-line">
                {recent.map((r) => (
                  <li key={r.id} className="flex items-center gap-3 py-2.5 text-sm">
                    <span className={cx("grid h-7 w-7 shrink-0 place-items-center rounded-full text-white", (TONE[r.result] ?? TONE.invalid).bg)}>{r.result === "valid" ? <Check className="h-4 w-4" /> : <X className="h-4 w-4" />}</span>
                    <span className="min-w-0 flex-1"><span className="block truncate font-semibold">{r.name ?? "Unknown ticket"}</span><span className="block truncate text-xs text-muted">{r.label ?? (TONE[r.result] ?? TONE.invalid).title}</span></span>
                    <span className="text-xs text-muted">{ago(r.at)}</span>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </>
      )}
    </div>
  );
}
