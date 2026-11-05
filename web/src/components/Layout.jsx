import { useEffect, useRef, useState } from "react";
import { Link, NavLink, Navigate, Outlet, useLocation, useNavigate } from "react-router-dom";
import { AnimatePresence, motion } from "framer-motion";
import { ChevronDown, LogOut, Menu, Moon, Search, Sun, X, LayoutDashboard, ScanLine, Sparkles, Ticket, User, ShieldCheck } from "lucide-react";
import { useSession } from "../lib/session";
import { cx, Spinner } from "./ui";

export function Logo({ className }) {
  return (
    <Link to="/" className={cx("flex items-center gap-2.5", className)}>
      <span className="grid h-9 w-9 place-items-center rounded-xl text-white shadow-glow" style={{ backgroundImage: "linear-gradient(135deg, rgb(var(--brand)), rgb(var(--brand2)))" }}>
        <Ticket className="h-[18px] w-[18px] -rotate-12" />
      </span>
      <span className="font-display text-xl font-extrabold tracking-tight">Encore</span>
    </Link>
  );
}

function useOutside(ref, fn) {
  useEffect(() => {
    const h = (e) => ref.current && !ref.current.contains(e.target) && fn();
    document.addEventListener("mousedown", h);
    return () => document.removeEventListener("mousedown", h);
  }, [ref, fn]);
}

function UserMenu() {
  const { user, logout } = useSession();
  const [open, setOpen] = useState(false);
  const ref = useRef(null);
  const nav = useNavigate();
  useOutside(ref, () => setOpen(false));
  const items = [
    { to: "/account", label: "My tickets", icon: Ticket },
    user.role === "staff" || user.role === "admin" ? { to: "/scan", label: "Gate scanner", icon: ScanLine } : null,
    user.role === "admin" ? { to: "/admin", label: "Admin panel", icon: LayoutDashboard } : null,
    { to: "/account?tab=profile", label: "Profile", icon: User },
  ].filter(Boolean);
  return (
    <div className="relative" ref={ref}>
      <button onClick={() => setOpen(!open)} className="flex items-center gap-2 rounded-full bg-soft py-1 pl-1 pr-2.5 transition hover:bg-line">
        <span className="grid h-8 w-8 place-items-center rounded-full text-sm font-bold text-white" style={{ backgroundImage: "linear-gradient(135deg, rgb(var(--brand)), rgb(var(--brand2)))" }}>{user.name[0]}</span>
        <span className="hidden max-w-[110px] truncate text-sm font-semibold sm:block">{user.name.split(" ")[0]}</span>
        <ChevronDown className={cx("h-4 w-4 text-muted transition", open && "rotate-180")} />
      </button>
      <AnimatePresence>
        {open && (
          <motion.div initial={{ opacity: 0, y: -6, scale: 0.97 }} animate={{ opacity: 1, y: 0, scale: 1 }} exit={{ opacity: 0, y: -6, scale: 0.97 }} transition={{ duration: 0.15 }} className="card absolute right-0 top-full z-50 mt-2 w-60 p-1.5 shadow-lift">
            <div className="border-b border-line px-3 py-2.5">
              <p className="truncate text-sm font-semibold">{user.name}</p>
              <p className="truncate text-xs text-muted">{user.email}</p>
            </div>
            {items.map((i) => (
              <Link key={i.to} to={i.to} onClick={() => setOpen(false)} className="flex items-center gap-2.5 rounded-lg px-3 py-2 text-sm font-medium hover:bg-soft"><i.icon className="h-4 w-4 text-muted" />{i.label}</Link>
            ))}
            <button onClick={async () => { await logout(); setOpen(false); nav("/"); }} className="flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-sm font-medium text-bad hover:bg-bad/10"><LogOut className="h-4 w-4" />Sign out</button>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

export function ThemeToggle() {
  const { theme, setTheme } = useSession();
  return (
    <button onClick={() => setTheme(theme === "dark" ? "light" : "dark")} className="btn-ghost !p-2.5" aria-label="Toggle theme">
      <AnimatePresence mode="wait" initial={false}>
        <motion.span key={theme} initial={{ rotate: -90, opacity: 0 }} animate={{ rotate: 0, opacity: 1 }} exit={{ rotate: 90, opacity: 0 }} transition={{ duration: 0.2 }}>
          {theme === "dark" ? <Sun className="h-[18px] w-[18px]" /> : <Moon className="h-[18px] w-[18px]" />}
        </motion.span>
      </AnimatePresence>
    </button>
  );
}

const linkCls = ({ isActive }) => cx("rounded-lg px-3 py-2 text-sm font-semibold transition", isActive ? "text-brand" : "text-muted hover:text-ink");

export function Navbar() {
  const { user, config } = useSession();
  const [q, setQ] = useState("");
  const [menu, setMenu] = useState(false);
  const nav = useNavigate();
  const loc = useLocation();
  useEffect(() => {
    setMenu(false);
  }, [loc.pathname]);
  const submit = (e) => {
    e.preventDefault();
    nav(`/events?q=${encodeURIComponent(q)}`);
  };
  return (
    <header className="glass sticky top-0 z-40 border-x-0 border-t-0">
      <div className="mx-auto flex h-16 max-w-7xl items-center gap-3 px-4 sm:px-6">
        <Logo />
        <nav className="ml-4 hidden items-center lg:flex">
          <NavLink to="/events" end className={linkCls}>All events</NavLink>
          {(config?.categories ?? []).slice(0, 4).map((c) => (
            <NavLink key={c.key} to={`/events?category=${c.key}`} className={() => cx("rounded-lg px-3 py-2 text-sm font-semibold transition", loc.search.includes(`category=${c.key}`) ? "text-brand" : "text-muted hover:text-ink")}>{c.label}</NavLink>
          ))}
        </nav>
        <form onSubmit={submit} className="relative mx-auto hidden max-w-sm flex-1 md:block">
          <Search className="absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted" />
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search artists, shows, venues…" className="input !rounded-full !bg-soft !pl-10" />
        </form>
        <div className="ml-auto flex items-center gap-1 md:ml-0">
          <ThemeToggle />
          {user ? (
            <UserMenu />
          ) : (
            <div className="hidden items-center gap-2 sm:flex">
              <Link to="/login" className="btn-ghost">Sign in</Link>
              <Link to="/register" className="btn-primary">Sign up</Link>
            </div>
          )}
          <button className="btn-ghost !p-2.5 lg:hidden" onClick={() => setMenu(!menu)} aria-label="Menu">{menu ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}</button>
        </div>
      </div>
      <AnimatePresence>
        {menu && (
          <motion.div initial={{ height: 0, opacity: 0 }} animate={{ height: "auto", opacity: 1 }} exit={{ height: 0, opacity: 0 }} className="overflow-hidden border-t border-line lg:hidden">
            <div className="space-y-1 px-4 py-3">
              <form onSubmit={submit} className="relative mb-2">
                <Search className="absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted" />
                <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search events…" className="input !pl-10" />
              </form>
              <NavLink to="/events" end className="block rounded-lg px-3 py-2.5 text-sm font-semibold hover:bg-soft">All events</NavLink>
              {(config?.categories ?? []).map((c) => <Link key={c.key} to={`/events?category=${c.key}`} className="block rounded-lg px-3 py-2.5 text-sm font-semibold hover:bg-soft">{c.label}</Link>)}
              {!user && (
                <div className="flex gap-2 pt-2">
                  <Link to="/login" className="btn-soft flex-1">Sign in</Link>
                  <Link to="/register" className="btn-primary flex-1">Sign up</Link>
                </div>
              )}
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </header>
  );
}

export function DemoStrip() {
  const { user } = useSession();
  if (user) return null;
  return (
    <div className="border-b border-line bg-brand/8 text-center text-xs text-ink">
      <Link to="/login" className="inline-flex flex-wrap items-center justify-center gap-x-1.5 px-4 py-2 font-medium hover:underline">
        <Sparkles className="h-3.5 w-3.5 text-brand" />
        Live demo with made-up events. Sign in as a customer, gate staff or admin with one click. Test card: 4242 4242 4242 4242.
      </Link>
    </div>
  );
}

export function Footer() {
  const { config } = useSession();
  return (
    <footer className="mt-24 border-t border-line bg-surface/60">
      <div className="mx-auto grid max-w-7xl gap-10 px-4 py-14 sm:px-6 md:grid-cols-[1.4fr_1fr_1fr_1fr]">
        <div>
          <Logo />
          <p className="mt-4 max-w-xs text-sm text-muted">Tickets for concerts, theater, comedy and sport. Pick your exact seat, hold it while you pay and walk in with a QR ticket.</p>
          <p className="mt-4 flex items-center gap-2 text-xs font-semibold text-ok"><ShieldCheck className="h-4 w-4" />Signed QR tickets. No duplicates, no fakes.</p>
        </div>
        <div>
          <p className="mb-3 text-xs font-bold uppercase tracking-widest text-muted">Browse</p>
          <ul className="space-y-2 text-sm">{(config?.categories ?? []).slice(0, 4).map((c) => <li key={c.key}><Link className="hover:text-brand" to={`/events?category=${c.key}`}>{c.label}</Link></li>)}</ul>
        </div>
        <div>
          <p className="mb-3 text-xs font-bold uppercase tracking-widest text-muted">Account</p>
          <ul className="space-y-2 text-sm"><li><Link className="hover:text-brand" to="/account">My tickets</Link></li><li><Link className="hover:text-brand" to="/login">Sign in</Link></li><li><Link className="hover:text-brand" to="/register">Create account</Link></li></ul>
        </div>
        <div>
          <p className="mb-3 text-xs font-bold uppercase tracking-widest text-muted">About this demo</p>
          <p className="text-sm text-muted">A portfolio project. Artists, venues, customers and payments are all made up. Nothing here charges a card.</p>
        </div>
      </div>
      <div className="border-t border-line py-5 text-center text-xs text-muted">© {new Date().getFullYear()} Encore demo ticketing</div>
    </footer>
  );
}

export function PublicLayout() {
  const loc = useLocation();
  useEffect(() => {
    window.scrollTo({ top: 0 });
  }, [loc.pathname]);
  return (
    <div className="flex min-h-screen flex-col">
      <DemoStrip />
      <Navbar />
      <main className="flex-1"><Outlet /></main>
      <Footer />
    </div>
  );
}

export function RequireRole({ roles, children }) {
  const { user, ready } = useSession();
  const loc = useLocation();
  if (!ready) return <div className="grid min-h-[50vh] place-items-center"><Spinner className="h-7 w-7 text-brand" /></div>;
  if (!user) return <Navigate to={`/login?next=${encodeURIComponent(loc.pathname)}`} replace />;
  if (!roles.includes(user.role)) return <Navigate to="/account" replace />;
  return children;
}

// Sidebar layout for the account and admin areas.
export function Shell({ title, nav, children, accent }) {
  const loc = useLocation();
  return (
    <div className="mx-auto max-w-7xl gap-8 px-4 py-6 sm:px-6 lg:grid lg:grid-cols-[230px_1fr] lg:py-10">
      <aside className="mb-6 lg:mb-0">
        <div className="lg:sticky lg:top-24">
          <p className="mb-3 hidden px-3 text-xs font-bold uppercase tracking-widest text-muted lg:block">{title}</p>
          <nav className="flex gap-1 overflow-x-auto pb-1 lg:flex-col lg:gap-0.5 lg:overflow-visible lg:pb-0">
            {nav.map((n) =>
              n.heading ? (
                <p key={n.heading} className="hidden px-3 pb-1 pt-4 text-[10px] font-bold uppercase tracking-widest text-muted/70 lg:block">{n.heading}</p>
              ) : (
                <NavLink key={n.to} to={n.to} end={n.end} className={({ isActive }) => cx("relative flex shrink-0 items-center gap-2.5 rounded-xl px-3 py-2.5 text-sm font-semibold transition", isActive ? "text-brand" : "text-muted hover:bg-soft hover:text-ink")}>
                  {({ isActive }) => (
                    <>
                      {isActive && <motion.span layoutId={`shell-${title}`} className="absolute inset-0 rounded-xl bg-brand/10" transition={{ type: "spring", stiffness: 500, damping: 38 }} />}
                      <n.icon className="relative h-[18px] w-[18px]" />
                      <span className="relative whitespace-nowrap">{n.label}</span>
                      {n.badge ? <span className="relative ml-auto rounded-full bg-bad px-1.5 text-[10px] font-bold text-white">{n.badge}</span> : null}
                    </>
                  )}
                </NavLink>
              ),
            )}
          </nav>
          {accent}
        </div>
      </aside>
      <motion.main key={loc.pathname} initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.3 }} className="min-w-0">
        {children ?? <Outlet />}
      </motion.main>
    </div>
  );
}
