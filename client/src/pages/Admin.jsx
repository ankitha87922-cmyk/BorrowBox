import { useCallback, useEffect, useState } from 'react';
import { api } from '../lib/api.js';
import { categoryLabel, formatDate } from '../lib/format.js';
import { Alert, Badge, EmptyState, Field, PageTitle, Pagination, fieldErrors } from '../components/ui.jsx';
import { useAuth } from '../context/AuthContext.jsx';
import { ShieldCheck } from 'lucide-react';

const TABS = [['overview', 'Overview'], ['users', 'Users'], ['items', 'Items'], ['reports', 'Reports'], ['pickup', 'Pickup points'], ['wanted', 'Wanted posts'], ['audit', 'Audit log']];
const REASON = { inaccurate: 'Inaccurate listing', prohibited: 'Prohibited item', unsafe: 'Unsafe item', spam: 'Spam', other: 'Other' };

function useList(path, enabled) {
  const [page, setPage] = useState(1);
  const [q, setQ] = useState('');
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const load = useCallback(() => {
    if (!enabled) return;
    const sep = path.includes('?') ? '&' : '?';
    api(`${path}${sep}page=${page}${q ? `&q=${encodeURIComponent(q)}` : ''}`).then(setData).catch((e) => setError(e.message));
  }, [path, page, q, enabled]);
  useEffect(load, [load]);
  return { data, error, setError, page, setPage, q, setQ, reload: load };
}

function Search({ onSearch, label }) {
  const [v, setV] = useState('');
  return (
    <form className="row" role="search" onSubmit={(e) => { e.preventDefault(); onSearch(v.trim()); }} style={{ marginBottom: 'var(--space-4)' }}>
      <label className="visually-hidden" htmlFor="admin-search">{label}</label>
      <input id="admin-search" type="search" value={v} onChange={(e) => setV(e.target.value)} placeholder={label} style={{ maxWidth: '20rem' }} />
      <button className="btn" type="submit">Search</button>
    </form>
  );
}

export default function Admin() {
  const { user: me } = useAuth();
  const [tab, setTab] = useState('overview');
  const [stats, setStats] = useState(null);
  const [error, setError] = useState('');
  const users = useList('/admin/users', tab === 'users');
  const items = useList('/admin/items', tab === 'items');
  const reports = useList('/admin/reports', tab === 'reports');

  useEffect(() => { api('/admin/stats').then((d) => setStats(d.stats)).catch((e) => setError(e.message)); }, [tab]);

  async function updateUser(id, body) {
    try { await api(`/admin/users/${id}`, { method: 'PATCH', body }); users.reload(); } catch (e) { setError(e.message); }
  }
  async function moderate(id, removed) {
    let reason = '';
    if (removed) { reason = window.prompt('Reason for removing this listing (shown to the owner):'); if (!reason) return; }
    try { await api(`/admin/items/${id}/moderation`, { method: 'PATCH', body: { removed, reason } }); items.reload(); } catch (e) { setError(e.message); }
  }
  async function resolve(id) {
    const note = window.prompt('Resolution note (optional):') ?? '';
    try { await api(`/admin/reports/${id}/resolve`, { method: 'PATCH', body: { note } }); reports.reload(); } catch (e) { setError(e.message); }
  }

  const cards = stats && [
    ['Users', stats.users], ['Suspended users', stats.suspended], ['Items listed', stats.items], ['Available items', stats.availableItems],
    ['Removed items', stats.removedItems], ['Pending requests', stats.pending], ['Items on loan', stats.borrowed], ['Returned loans', stats.returned],
    ['Overdue loans', stats.overdue], ['Open reports', stats.openReports], ['Active wanted posts', stats.wantedActive], ['Active pickup points', stats.pickupPoints],
  ];

  return (
    <div className="container page">
      <PageTitle>Admin</PageTitle>
      <Alert>{error}</Alert>
      <div className="tabs" role="tablist" aria-label="Admin sections">
        {TABS.map(([k, l]) => <button key={k} role="tab" id={`atab-${k}`} aria-selected={tab === k} aria-controls="apanel" onClick={() => { setTab(k); setError(''); }}>{l}</button>)}
      </div>
      <div role="tabpanel" id="apanel" aria-labelledby={`atab-${tab}`}>
        {tab === 'overview' && cards && <div className="stats">{cards.map(([l, v]) => <div key={l} className="card stat"><div className="stat__value">{v}</div><div className="stat__label">{l}</div></div>)}</div>}

        {tab === 'users' && (<>
          <Search label="Search by name or email" onSearch={(v) => { users.setQ(v); users.setPage(1); }} />
          <Alert>{users.error}</Alert>
          {users.data && <div className="table-wrap"><table>
            <thead><tr><th>Name</th><th>Email</th><th>Campus</th><th>Role</th><th>Status</th><th>Joined</th><th>Actions</th></tr></thead>
            <tbody>{users.data.users.map((u) => (
              <tr key={u.id}>
                <td>{u.name}</td><td>{u.email}</td><td>{u.campus}</td><td>{u.role}</td>
                <td><Badge tone={u.status === 'active' ? 'success' : 'danger'}>{u.status}</Badge></td><td>{formatDate(u.createdAt)}</td>
                <td>{u.id === me.id ? <span className="muted">You</span> : (
                  <div className="row">
                    <button className="btn btn--secondary btn--small" onClick={() => updateUser(u.id, { status: u.status === 'active' ? 'suspended' : 'active' })}>{u.status === 'active' ? 'Suspend' : 'Reactivate'}</button>
                    <button className="btn btn--secondary btn--small" onClick={() => updateUser(u.id, { role: u.role === 'admin' ? 'user' : 'admin' })}>{u.role === 'admin' ? 'Remove admin' : 'Make admin'}</button>
                  </div>)}
                </td>
              </tr>))}</tbody>
          </table></div>}
          {users.data && <Pagination page={users.data.page} pages={users.data.pages} onChange={users.setPage} />}
        </>)}

        {tab === 'items' && (<>
          <Search label="Search by item title" onSearch={(v) => { items.setQ(v); items.setPage(1); }} />
          <Alert>{items.error}</Alert>
          {items.data && (items.data.items.length === 0 ? <EmptyState icon={ShieldCheck} title="No items found">No listings match this search.</EmptyState> : (
            <div className="table-wrap"><table>
              <thead><tr><th>Title</th><th>Owner</th><th>Category</th><th>Status</th><th>Listed</th><th>Actions</th></tr></thead>
              <tbody>{items.data.items.map((i) => (
                <tr key={i.id}>
                  <td>{i.title}</td><td>{i.owner.name}</td><td>{categoryLabel(i.category)}</td>
                  <td>{i.removedByAdmin ? <Badge tone="danger">Removed</Badge> : <Badge>{i.status}</Badge>}</td><td>{formatDate(i.createdAt)}</td>
                  <td><button className="btn btn--secondary btn--small" onClick={() => moderate(i.id, !i.removedByAdmin)}>{i.removedByAdmin ? 'Restore' : 'Remove'}</button></td>
                </tr>))}</tbody>
            </table></div>))}
          {items.data && <Pagination page={items.data.page} pages={items.data.pages} onChange={items.setPage} />}
        </>)}

        {tab === 'pickup' && <PickupAdmin setError={setError} />}
        {tab === 'wanted' && <WantedAdmin setError={setError} />}
        {tab === 'audit' && <AuditAdmin setError={setError} />}

        {tab === 'reports' && (<>
          <Alert>{reports.error}</Alert>
          {reports.data && (reports.data.reports.length === 0 ? <EmptyState icon={ShieldCheck} title="No open reports">Reports submitted by users appear here for review.</EmptyState> : (
            <ul className="list">{reports.data.reports.map((r) => (
              <li key={r.id} className="card card--pad">
                <p><strong>{r.item?.title || 'Deleted item'}</strong> · {REASON[r.reason]} · {formatDate(r.createdAt)}</p>
                {r.details && <p>{r.details}</p>}
                <p className="muted">Reported by {r.reporter?.name || 'unknown'} ({r.reporter?.email || 'no email'})</p>
                <button className="btn btn--small" onClick={() => resolve(r.id)}>Mark as resolved</button>
              </li>))}</ul>))}
          {reports.data && <Pagination page={reports.data.page} pages={reports.data.pages} onChange={reports.setPage} />}
        </>)}
      </div>
    </div>
  );
}

function PickupAdmin({ setError }) {
  const [points, setPoints] = useState(null);
  const [form, setForm] = useState({ name: '', campus: '', description: '', latitude: '', longitude: '' });
  const [err, setErr] = useState({ message: '', fields: {} });
  const load = () => api('/admin/pickup-points').then((d) => setPoints(d.points)).catch((e) => setError(e.message));
  useEffect(() => { load(); }, []); // eslint-disable-line react-hooks/exhaustive-deps

  async function add(e) {
    e.preventDefault(); setErr({ message: '', fields: {} });
    const num = (v) => (v === '' ? null : Number(v));
    try {
      await api('/admin/pickup-points', { method: 'POST', body: { name: form.name, campus: form.campus, description: form.description, latitude: num(form.latitude), longitude: num(form.longitude) } });
      setForm({ name: '', campus: form.campus, description: '', latitude: '', longitude: '' }); load();
    } catch (er) { setErr({ message: er.message, fields: fieldErrors(er) }); }
  }
  async function toggle(p) { try { await api(`/admin/pickup-points/${p.id}`, { method: 'PATCH', body: { active: !p.active } }); load(); } catch (e) { setError(e.message); } }
  async function remove(p) {
    if (!window.confirm(`Remove "${p.name}"? If listings use it, it will be deactivated instead.`)) return;
    try { await api(`/admin/pickup-points/${p.id}`, { method: 'DELETE' }); load(); } catch (e) { setError(e.message); }
  }
  return (
    <>
      <p className="muted">Only administrators can create official pickup points. Enter real campus locations only. A point without coordinates is listed but not drawn on the map, and is marked below as needing configuration.</p>
      <form className="card card--pad" onSubmit={add} noValidate style={{ marginBottom: 'var(--space-6)' }}>
        <Alert>{err.message}</Alert>
        <div className="filters" style={{ padding: 0 }}>
          <Field id="pname" label="Name" type="text" maxLength={80} value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} error={err.fields.name} />
          <Field id="pcampus" label="Campus" type="text" maxLength={100} value={form.campus} onChange={(e) => setForm({ ...form, campus: e.target.value })} error={err.fields.campus} />
          <Field id="plat" label="Latitude (optional)" type="number" step="any" min="-90" max="90" value={form.latitude} onChange={(e) => setForm({ ...form, latitude: e.target.value })} error={err.fields.latitude} />
          <Field id="plng" label="Longitude (optional)" type="number" step="any" min="-180" max="180" value={form.longitude} onChange={(e) => setForm({ ...form, longitude: e.target.value })} error={err.fields.longitude} />
        </div>
        <Field id="pdesc" label="Description (optional)" type="text" maxLength={300} value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} />
        <button className="btn" type="submit">Add pickup point</button>
      </form>
      {points?.length === 0 && <EmptyState icon={ShieldCheck} title="No pickup points yet">Add the official handover locations for your campus. Until you do, students describe their own public pickup place.</EmptyState>}
      {points?.length > 0 && <div className="table-wrap"><table>
        <thead><tr><th scope="col">Name</th><th scope="col">Campus</th><th scope="col">Map</th><th scope="col">Status</th><th scope="col">Actions</th></tr></thead>
        <tbody>{points.map((p) => (
          <tr key={p.id}><td>{p.name}</td><td>{p.campus}</td>
            <td>{p.mapped ? 'On map' : <Badge tone="kraft">Needs configuration</Badge>}</td>
            <td><Badge tone={p.active ? 'success' : 'neutral'}>{p.active ? 'Active' : 'Inactive'}</Badge></td>
            <td><div className="row"><button className="btn btn--secondary btn--small" onClick={() => toggle(p)}>{p.active ? 'Deactivate' : 'Activate'}</button><button className="btn btn--secondary btn--small" onClick={() => remove(p)}>Remove</button></div></td></tr>))}</tbody>
      </table></div>}
    </>
  );
}

function WantedAdmin({ setError }) {
  const list = useList('/admin/wanted', true);
  async function moderate(p, removed) {
    let reason = '';
    if (removed) { reason = window.prompt('Reason for removing this post:'); if (!reason) return; }
    try { await api(`/admin/wanted/${p.id}/moderation`, { method: 'PATCH', body: { removed, reason } }); list.reload(); } catch (e) { setError(e.message); }
  }
  return (
    <>
      <Search label="Search by title" onSearch={(v) => { list.setQ(v); list.setPage(1); }} />
      <Alert>{list.error}</Alert>
      {list.data?.posts.length === 0 && <EmptyState icon={ShieldCheck} title="No wanted posts">Nothing matches this search.</EmptyState>}
      {list.data?.posts.length > 0 && <div className="table-wrap"><table>
        <thead><tr><th scope="col">Title</th><th scope="col">Author</th><th scope="col">Category</th><th scope="col">Status</th><th scope="col">Action</th></tr></thead>
        <tbody>{list.data.posts.map((p) => (
          <tr key={p.id}><td>{p.title}</td><td>{p.author.name}</td><td>{categoryLabel(p.category)}</td>
            <td>{p.removedByAdmin ? <Badge tone="danger">Removed</Badge> : <Badge>{p.status}</Badge>}</td>
            <td><button className="btn btn--secondary btn--small" onClick={() => moderate(p, !p.removedByAdmin)}>{p.removedByAdmin ? 'Restore' : 'Remove'}</button></td></tr>))}</tbody>
      </table></div>}
      {list.data && <Pagination page={list.data.page} pages={list.data.pages} onChange={list.setPage} />}
    </>
  );
}

function AuditAdmin() {
  const list = useList('/admin/audit', true);
  return (
    <>
      <p className="muted">A permanent record of administrator actions. Entries cannot be edited or deleted.</p>
      <Alert>{list.error}</Alert>
      {list.data?.entries.length === 0 && <EmptyState icon={ShieldCheck} title="No actions recorded yet">Moderation, user changes, and pickup point changes appear here.</EmptyState>}
      {list.data?.entries.length > 0 && <div className="table-wrap"><table>
        <thead><tr><th scope="col">When</th><th scope="col">Administrator</th><th scope="col">Action</th><th scope="col">Target</th><th scope="col">Detail</th></tr></thead>
        <tbody>{list.data.entries.map((e) => (
          <tr key={e.id}><td>{new Date(e.createdAt).toLocaleString()}</td><td>{e.actor}</td><td>{e.action}</td><td>{e.targetType}</td><td>{e.summary}</td></tr>))}</tbody>
      </table></div>}
      {list.data && <Pagination page={list.data.page} pages={list.data.pages} onChange={list.setPage} />}
    </>
  );
}
