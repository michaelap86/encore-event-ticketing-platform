import { useState } from "react";
import { Download, UserPlus, Users } from "lucide-react";
import { api, qs } from "../../lib/api";
import { useToast } from "../../lib/toast";
import { money, dateTime, ago } from "../../lib/format";
import { Confirm, Drawer, Empty, Field, Modal, PageHeader, Pager, Skeleton, Spinner, Status, useAsync } from "../../components/ui";
import { AdminTable, Row, SearchBox, Toolbar } from "./kit";

const LIMIT = 25;

export default function People() {
  const [q, setQ] = useState("");
  const [role, setRole] = useState("");
  const [offset, setOffset] = useState(0);
  const [open, setOpen] = useState(null);
  const [adding, setAdding] = useState(false);
  const { data, loading, reload } = useAsync(() => api.get(`/api/admin/customers${qs({ q, role, limit: LIMIT, offset })}`), [q, role, offset]);
  return (
    <div>
      <PageHeader eyebrow="People" title="Customers & staff" subtitle="Everyone with an account, what they have bought and when they were last seen." actions={<div className="flex gap-2"><a className="btn-soft btn-sm" href="/api/admin/export/customers.csv" download><Download className="h-3.5 w-3.5" />Export CSV</a><button className="btn-primary btn-sm" onClick={() => setAdding(true)}><UserPlus className="h-3.5 w-3.5" />Add person</button></div>} />
      <Toolbar>
        <SearchBox value={q} onChange={(v) => { setQ(v); setOffset(0); }} placeholder="Search name or e-mail…" />
        <select className="input !w-auto !py-2" value={role} onChange={(e) => { setRole(e.target.value); setOffset(0); }} aria-label="Role"><option value="">All roles</option><option value="customer">Customers</option><option value="staff">Gate staff</option><option value="admin">Admins</option></select>
        {data && <span className="ml-auto text-sm text-muted">{data.total} accounts</span>}
      </Toolbar>
      {loading && !data ? <Skeleton className="h-96" /> : data.items.length === 0 ? <div className="card"><Empty icon={Users} title="No accounts match" /></div> : (
        <AdminTable>
          <table className="tbl"><thead><tr><th>Name</th><th>Role</th><th>City</th><th>Orders</th><th>Spent</th><th>Last seen</th><th>Joined</th><th>Status</th></tr></thead>
            <tbody>{data.items.map((u) => (
              <tr key={u.id} className="cursor-pointer" onClick={() => setOpen(u.id)}>
                <td><span className="flex items-center gap-3"><span className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-brand/12 text-sm font-bold text-brand">{u.name[0]}</span><span><span className="block font-semibold">{u.name}</span><span className="text-xs text-muted">{u.email}</span></span></span></td>
                <td><Status value={u.role} /></td><td className="text-muted">{u.city ?? "–"}</td><td>{u.orders}</td><td className="font-semibold">{money(u.spentCents)}</td>
                <td className="text-muted">{u.lastLoginAt ? ago(u.lastLoginAt) : "Never"}</td><td className="whitespace-nowrap text-muted">{dateTime(u.createdAt)}</td><td><Status value={u.status} /></td>
              </tr>
            ))}</tbody>
          </table>
          <Pager total={data.total} limit={LIMIT} offset={offset} onChange={setOffset} />
        </AdminTable>
      )}
      <AddPerson open={adding} onClose={() => setAdding(false)} onDone={() => { setAdding(false); reload(); }} />
      <UserDrawer id={open} onClose={() => setOpen(null)} onChanged={reload} />
    </div>
  );
}

function UserDrawer({ id, onClose, onChanged }) {
  const toast = useToast();
  const { data, loading, reload } = useAsync(() => (id ? api.get(`/api/admin/customers/${id}`) : Promise.resolve(null)), [id]);
  const [confirm, setConfirm] = useState(false);
  const [busy, setBusy] = useState(false);
  const u = data?.user;
  const toggle = async () => {
    setBusy(true);
    try {
      await api.post(`/api/admin/customers/${id}/status`, { status: u.status === "active" ? "suspended" : "active" });
      toast(u.status === "active" ? "Account suspended" : "Account reactivated", "ok");
      setConfirm(false);
      reload();
      onChanged?.();
    } catch (e) {
      toast(e.message, "error");
      setConfirm(false);
    } finally {
      setBusy(false);
    }
  };
  return (
    <Drawer open={!!id} onClose={onClose} title={u?.name ?? "Account"} subtitle={u?.email}>
      {loading || !u ? <Skeleton className="h-64" /> : (
        <div className="space-y-6">
          <div className="flex items-center gap-2"><Status value={u.role} /><Status value={u.status} />{u.isDemo && <span className="badge bg-accent/15 text-accent">Demo account</span>}</div>
          <dl className="card p-4"><Row label="City">{u.city ?? "–"}</Row><Row label="Phone">{u.phone ?? "–"}</Row><Row label="Joined">{dateTime(u.createdAt)}</Row><Row label="Last seen">{u.lastLoginAt ? dateTime(u.lastLoginAt) : "Never"}</Row></dl>
          <div>
            <p className="mb-2 text-xs font-bold uppercase tracking-widest text-muted">Orders ({data.orders.length})</p>
            {data.orders.length === 0 ? <p className="text-sm text-muted">No orders yet.</p> : (
              <div className="divide-y divide-line rounded-xl border border-line">{data.orders.map((o) => (
                <div key={o.id} className="flex items-center justify-between gap-3 px-4 py-3 text-sm"><div className="min-w-0"><p className="truncate font-semibold">{o.event.title}</p><p className="font-mono text-xs text-muted">{o.code} · {dateTime(o.paidAt ?? o.createdAt)}</p></div><div className="shrink-0 text-right"><p className="font-semibold">{money(o.totalCents)}</p><Status value={o.status} /></div></div>
              ))}</div>
            )}
          </div>
          {u.role !== "admin" && <button className={u.status === "active" ? "btn-danger w-full" : "btn-ok w-full"} onClick={() => setConfirm(true)}>{u.status === "active" ? "Suspend account" : "Reactivate account"}</button>}
        </div>
      )}
      <Confirm open={confirm} onClose={() => setConfirm(false)} onConfirm={toggle} busy={busy} danger={u?.status === "active"} confirmText={u?.status === "active" ? "Suspend" : "Reactivate"} title={u?.status === "active" ? "Suspend this account?" : "Reactivate this account?"} text={u?.status === "active" ? "They are signed out and cannot buy tickets until you reactivate them. Existing tickets stay valid." : "They can sign in and buy tickets again."} />
    </Drawer>
  );
}

function AddPerson({ open, onClose, onDone }) {
  const toast = useToast();
  const [f, setF] = useState({ name: "", email: "", password: "", role: "staff" });
  const [busy, setBusy] = useState(false);
  const submit = async (e) => {
    e.preventDefault();
    setBusy(true);
    try {
      await api.post("/api/admin/customers", f);
      toast(f.role === "staff" ? "Gate staff account created" : "Customer account created", "ok");
      setF({ name: "", email: "", password: "", role: "staff" });
      onDone();
    } catch (err) {
      toast(err.message, "error");
    } finally {
      setBusy(false);
    }
  };
  return (
    <Modal open={open} onClose={onClose} title="Add a person">
      <form onSubmit={submit} className="space-y-4">
        <Field label="Role"><select className="input" value={f.role} onChange={(e) => setF({ ...f, role: e.target.value })}><option value="staff">Gate staff (can scan tickets)</option><option value="customer">Customer</option></select></Field>
        <Field label="Full name"><input className="input" value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} required minLength={2} /></Field>
        <Field label="E-mail"><input type="email" className="input" value={f.email} onChange={(e) => setF({ ...f, email: e.target.value })} required /></Field>
        <Field label="Temporary password" hint="At least 8 characters."><input className="input" value={f.password} onChange={(e) => setF({ ...f, password: e.target.value })} required minLength={8} /></Field>
        <button className="btn-primary w-full" disabled={busy}>{busy ? <Spinner className="h-4 w-4" /> : "Create account"}</button>
      </form>
    </Modal>
  );
}
