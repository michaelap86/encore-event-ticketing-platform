import { useState } from "react";
import { Link, Navigate, useNavigate, useSearchParams } from "react-router-dom";
import { motion } from "framer-motion";
import { ScanLine, ShieldCheck, Ticket, User } from "lucide-react";
import { api } from "../lib/api";
import { useSession } from "../lib/session";
import { Field, Spinner } from "../components/ui";
import Poster from "../components/Poster";

const HOME = { customer: "/account", staff: "/scan", admin: "/admin" };

function Frame({ title, subtitle, children }) {
  return (
    <div className="mx-auto grid min-h-[70vh] max-w-6xl items-center gap-10 px-4 py-10 sm:px-6 lg:grid-cols-2">
      <motion.div initial={{ opacity: 0, y: 14 }} animate={{ opacity: 1, y: 0 }} className="card mx-auto w-full max-w-md p-7 sm:p-8">
        <h1 className="font-display text-3xl font-extrabold">{title}</h1>
        <p className="mt-1 text-sm text-muted">{subtitle}</p>
        <div className="mt-6">{children}</div>
      </motion.div>
      <div className="hidden lg:block">
        <Poster art={{ hue: 345, hue2: 28, motif: "rings" }} className="aspect-[4/5] rounded-3xl shadow-lift" intensity={1.3}>
          <div className="absolute inset-0 flex flex-col justify-end bg-gradient-to-t from-black/65 to-transparent p-9 text-white">
            <Ticket className="h-9 w-9" />
            <p className="mt-4 font-display text-3xl font-extrabold leading-tight">Every ticket is signed. Every seat is real.</p>
            <p className="mt-2 text-white/80">Hold your seats, pay in minutes and scan in at the gate.</p>
          </div>
        </Poster>
      </div>
    </div>
  );
}

export function Login() {
  const { user, login, ready } = useSession();
  const [params] = useSearchParams();
  const nav = useNavigate();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  const next = params.get("next");
  if (ready && user) return <Navigate to={next || HOME[user.role]} replace />;
  const go = async (e, p) => {
    setBusy(true);
    setErr("");
    try {
      const u = await login(e, p);
      nav(next || HOME[u.role], { replace: true });
    } catch (x) {
      setErr(x.message);
    } finally {
      setBusy(false);
    }
  };
  return (
    <Frame title="Welcome back" subtitle="Sign in to see your tickets and check out faster.">
      <form onSubmit={(e) => { e.preventDefault(); go(email, password); }} className="space-y-4">
        <Field label="E-mail"><input className="input" type="email" autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} required /></Field>
        <Field label="Password"><input className="input" type="password" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} required /></Field>
        {err && <p className="rounded-xl bg-bad/10 px-4 py-3 text-sm font-medium text-bad" role="alert">{err}</p>}
        <button className="btn-primary btn-lg w-full" disabled={busy}>{busy ? <Spinner className="h-5 w-5" /> : "Sign in"}</button>
      </form>
      <div className="my-6 flex items-center gap-3 text-xs font-semibold uppercase tracking-widest text-muted"><span className="h-px flex-1 bg-line" />Try the demo<span className="h-px flex-1 bg-line" /></div>
      <div className="grid gap-2">
        {[
          { e: "customer@encore.demo", icon: User, t: "Customer", d: "Has tickets for tonight's show" },
          { e: "staff@encore.demo", icon: ScanLine, t: "Gate staff", d: "Scan tickets at the entrance" },
          { e: "admin@encore.demo", icon: ShieldCheck, t: "Admin", d: "Events, sales, reports and more" },
        ].map((d) => (
          <button key={d.e} type="button" disabled={busy} onClick={() => go(d.e, "demo1234")} className="flex items-center gap-3 rounded-xl border border-line px-4 py-3 text-left transition hover:border-brand/50 hover:bg-soft">
            <span className="grid h-9 w-9 place-items-center rounded-lg bg-brand/12 text-brand"><d.icon className="h-4 w-4" /></span>
            <span><span className="block text-sm font-bold">{d.t}</span><span className="text-xs text-muted">{d.d}</span></span>
          </button>
        ))}
      </div>
      <p className="mt-6 text-center text-sm text-muted">New here? <Link to={`/register${next ? `?next=${encodeURIComponent(next)}` : ""}`} className="font-semibold text-brand hover:underline">Create an account</Link></p>
    </Frame>
  );
}

export function Register() {
  const { user, refresh, ready } = useSession();
  const [params] = useSearchParams();
  const nav = useNavigate();
  const [f, setF] = useState({ name: "", email: "", password: "" });
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  const next = params.get("next");
  if (ready && user) return <Navigate to={next || HOME[user.role]} replace />;
  const submit = async (e) => {
    e.preventDefault();
    setBusy(true);
    setErr("");
    try {
      await api.post("/api/auth/register", f);
      await refresh();
      nav(next || "/account", { replace: true });
    } catch (x) {
      setErr(x.message);
    } finally {
      setBusy(false);
    }
  };
  return (
    <Frame title="Create your account" subtitle="It takes a few seconds. No card needed until checkout.">
      <form onSubmit={submit} className="space-y-4">
        <Field label="Full name"><input className="input" autoComplete="name" value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} required /></Field>
        <Field label="E-mail"><input className="input" type="email" autoComplete="email" value={f.email} onChange={(e) => setF({ ...f, email: e.target.value })} required /></Field>
        <Field label="Password" hint="At least 8 characters."><input className="input" type="password" autoComplete="new-password" minLength={8} value={f.password} onChange={(e) => setF({ ...f, password: e.target.value })} required /></Field>
        {err && <p className="rounded-xl bg-bad/10 px-4 py-3 text-sm font-medium text-bad" role="alert">{err}</p>}
        <button className="btn-primary btn-lg w-full" disabled={busy}>{busy ? <Spinner className="h-5 w-5" /> : "Create account"}</button>
      </form>
      <p className="mt-6 text-center text-sm text-muted">Already have an account? <Link to="/login" className="font-semibold text-brand hover:underline">Sign in</Link></p>
    </Frame>
  );
}
