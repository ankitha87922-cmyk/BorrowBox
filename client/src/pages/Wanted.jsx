import { useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { SearchX } from 'lucide-react';
import { api } from '../lib/api.js';
import { CATEGORIES, categoryLabel, formatDate } from '../lib/format.js';
import { Alert, Badge, EmptyState, Field, PageTitle, Pagination, fieldErrors } from '../components/ui.jsx';
import { useAuth } from '../context/AuthContext.jsx';

function PostCard({ p }) {
  return (
    <li className="card card--pad">
      <h3 style={{ fontSize: 'var(--text-lg)' }}><Link to={`/wanted/${p.id}`}>{p.title}</Link></h3>
      <p className="row" style={{ gap: 8 }}><Badge tone="kraft">{categoryLabel(p.category)}</Badge>{p.status === 'fulfilled' && <Badge tone="success">Found</Badge>}{p.removedByAdmin && <Badge tone="danger">Removed by a moderator</Badge>}</p>
      <p>{p.description.length > 160 ? `${p.description.slice(0, 157)}...` : p.description}</p>
      <p className="muted" style={{ fontSize: 'var(--text-sm)' }}>{p.author.name}, {p.campus} · {formatDate(p.createdAt)}{p.neededBy ? ` · needed by ${formatDate(p.neededBy)}` : ''}{p.responseCount !== undefined ? ` · ${p.responseCount} ${p.responseCount === 1 ? 'response' : 'responses'}` : ''}</p>
    </li>
  );
}

export function WantedList() {
  const [tab, setTab] = useState('browse');
  const [filters, setFilters] = useState({ q: '', category: '' });
  const [applied, setApplied] = useState({ q: '', category: '' });
  const [page, setPage] = useState(1);
  const [data, setData] = useState(null);
  const [mine, setMine] = useState(null);
  const [error, setError] = useState('');

  useEffect(() => {
    if (tab !== 'browse') return;
    const qs = new URLSearchParams({ page, ...(applied.q && { q: applied.q }), ...(applied.category && { category: applied.category }) });
    setData(null); api(`/wanted?${qs}`).then(setData).catch((e) => setError(e.message));
  }, [tab, applied, page]);
  useEffect(() => { if (tab === 'mine') api('/wanted/mine').then((d) => setMine(d.posts)).catch((e) => setError(e.message)); }, [tab]);

  return (
    <div className="container page">
      <div className="row row--between"><PageTitle>Wanted items</PageTitle><Link className="btn" to="/wanted/new">Post what you need</Link></div>
      <p className="muted">Can't find something to borrow? Post it here. If you own it, respond and the poster can request it through the normal BorrowBox flow.</p>
      <div className="tabs" role="tablist" aria-label="Wanted sections">
        {[['browse', 'Browse'], ['mine', 'My posts']].map(([k, l]) => <button key={k} role="tab" aria-selected={tab === k} onClick={() => setTab(k)}>{l}</button>)}
      </div>
      <Alert>{error}</Alert>
      {tab === 'browse' && (
        <>
          <form className="card filters" role="search" onSubmit={(e) => { e.preventDefault(); setApplied(filters); setPage(1); }}>
            <Field id="wq" label="Search" type="search" maxLength={60} value={filters.q} onChange={(e) => setFilters({ ...filters, q: e.target.value })} />
            <Field id="wcat" label="Category" as="select" value={filters.category} onChange={(e) => { const f = { ...filters, category: e.target.value }; setFilters(f); setApplied(f); setPage(1); }}>
              <option value="">All categories</option>{CATEGORIES.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
            </Field>
            <button className="btn" type="submit">Search</button>
          </form>
          {!data && !error && <p className="muted" role="status">Loading...</p>}
          {data?.posts.length === 0 && <EmptyState icon={SearchX} title="No wanted posts match" action={<Link className="btn" to="/wanted/new">Post what you need</Link>}>Nobody is looking for anything that matches. Try another search, or post your own request.</EmptyState>}
          <ul className="list">{data?.posts.map((p) => <PostCard key={p.id} p={p} />)}</ul>
          {data && <Pagination page={data.page} pages={data.pages} onChange={setPage} />}
        </>
      )}
      {tab === 'mine' && (mine?.length === 0
        ? <EmptyState icon={SearchX} title="You have not posted anything" action={<Link className="btn" to="/wanted/new">Post what you need</Link>}>Posts you create appear here.</EmptyState>
        : <ul className="list">{mine?.map((p) => <PostCard key={p.id} p={p} />)}</ul>)}
    </div>
  );
}

export function WantedForm() {
  const { id } = useParams();
  const editing = Boolean(id);
  const { user } = useAuth();
  const navigate = useNavigate();
  const [form, setForm] = useState({ title: '', category: '', description: '', details: '', campus: user.campus, neededBy: '' });
  const [error, setError] = useState({ message: '', fields: {} });
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!editing) return;
    api(`/wanted/${id}`).then(({ post }) => setForm({ title: post.title, category: post.category, description: post.description, details: post.details || '', campus: post.campus, neededBy: post.neededBy || '' }))
      .catch((e) => setError({ message: e.message, fields: {} }));
  }, [editing, id]);
  const set = (k) => (e) => setForm({ ...form, [k]: e.target.value });

  async function submit(e) {
    e.preventDefault(); setBusy(true); setError({ message: '', fields: {} });
    const body = { ...form, neededBy: form.neededBy || undefined };
    if (editing) delete body.status;
    try { const d = await api(editing ? `/wanted/${id}` : '/wanted', { method: editing ? 'PATCH' : 'POST', body }); navigate(`/wanted/${d.post.id}`); }
    catch (err) { setError({ message: err.message, fields: fieldErrors(err) }); } finally { setBusy(false); }
  }
  const f = error.fields;
  return (
    <div className="container page form-wide">
      <PageTitle>{editing ? 'Edit wanted post' : 'Post what you need'}</PageTitle>
      <form onSubmit={submit} noValidate>
        <Alert>{error.message}</Alert>
        <Field id="title" label="Item name" type="text" maxLength={100} value={form.title} onChange={set('title')} error={f.title} required />
        <Field id="category" label="Category" as="select" value={form.category} onChange={set('category')} error={f.category} required><option value="">Choose a category</option>{CATEGORIES.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</Field>
        <Field id="description" label="Description" as="textarea" maxLength={1000} value={form.description} onChange={set('description')} error={f.description} hint="What do you need it for, and what would suit you?" required />
        <Field id="details" label="Extra details (optional)" as="textarea" maxLength={500} value={form.details} onChange={set('details')} error={f.details} />
        <Field id="campus" label="Campus" type="text" maxLength={100} value={form.campus} onChange={set('campus')} error={f.campus} />
        <Field id="neededBy" label="Needed by (optional)" type="date" value={form.neededBy} onChange={set('neededBy')} error={f.neededBy} />
        <button className="btn" type="submit" disabled={busy}>{busy ? 'Saving...' : editing ? 'Save changes' : 'Publish post'}</button>
      </form>
    </div>
  );
}

export function WantedDetail() {
  const { id } = useParams();
  const navigate = useNavigate();
  const [post, setPost] = useState(null);
  const [responses, setResponses] = useState(null);
  const [myItems, setMyItems] = useState([]);
  const [form, setForm] = useState({ itemId: '', message: '' });
  const [msg, setMsg] = useState({ kind: 'error', text: '' });

  useEffect(() => {
    api(`/wanted/${id}`).then(({ post: p }) => {
      setPost(p); document.title = `${p.title} | BorrowBox`;
      if (p.mine) api(`/wanted/${id}/responses`).then((d) => setResponses(d.responses)).catch(() => {});
      else api('/items/mine').then((d) => setMyItems(d.items.filter((i) => i.status === 'available' && !i.removedByAdmin))).catch(() => {});
    }).catch((e) => setMsg({ kind: 'error', text: e.message }));
  }, [id]);

  if (!post) return <div className="container page"><Alert>{msg.text}</Alert><Link to="/wanted">Back to wanted items</Link></div>;

  async function respond(e) {
    e.preventDefault(); setMsg({ kind: 'error', text: '' });
    try { await api(`/wanted/${id}/responses`, { method: 'POST', body: { ...(form.itemId && { itemId: form.itemId }), message: form.message } }); setMsg({ kind: 'success', text: 'Response sent. The poster will be notified and can request your item.' }); setForm({ itemId: '', message: '' }); }
    catch (err) { setMsg({ kind: 'error', text: err.message }); }
  }
  async function setStatus(status) { try { const d = await api(`/wanted/${id}`, { method: 'PATCH', body: { status } }); setPost(d.post); } catch (e) { setMsg({ kind: 'error', text: e.message }); } }
  async function remove() {
    if (!window.confirm('Delete this post and its responses?')) return;
    try { await api(`/wanted/${id}`, { method: 'DELETE' }); navigate('/wanted'); } catch (e) { setMsg({ kind: 'error', text: e.message }); }
  }

  return (
    <div className="container page form-wide stack">
      <p><Link to="/wanted">Back to wanted items</Link></p>
      <h1 className="page-title" style={{ marginBottom: 0 }}>{post.title}</h1>
      <p className="row" style={{ gap: 8 }}><Badge tone="kraft">{categoryLabel(post.category)}</Badge>{post.status === 'fulfilled' && <Badge tone="success">Found</Badge>}{post.removedByAdmin && <Badge tone="danger">Removed by a moderator</Badge>}</p>
      <p style={{ whiteSpace: 'pre-wrap' }}>{post.description}</p>
      {post.details && <p className="muted" style={{ whiteSpace: 'pre-wrap' }}>{post.details}</p>}
      <p className="muted">Posted by {post.author.name}, {post.campus}, on {formatDate(post.createdAt)}{post.neededBy ? `. Needed by ${formatDate(post.neededBy)}.` : '.'}</p>
      <Alert kind={msg.kind}>{msg.text}</Alert>

      {post.mine ? (
        <>
          <div className="row">
            {!post.removedByAdmin && <Link className="btn btn--secondary" to={`/wanted/${id}/edit`}>Edit</Link>}
            {!post.removedByAdmin && <button className="btn btn--secondary" onClick={() => setStatus(post.status === 'active' ? 'fulfilled' : 'active')}>{post.status === 'active' ? 'Mark as found' : 'Reopen'}</button>}
            <button className="btn btn--danger" onClick={remove}>Delete</button>
          </div>
          <section className="card card--pad" aria-labelledby="resp-h">
            <h2 id="resp-h" style={{ fontSize: 'var(--text-xl)' }}>Responses</h2>
            {responses === null && <p className="muted">Loading...</p>}
            {responses?.length === 0 && <p className="muted">No responses yet.</p>}
            <ul className="list">{responses?.map((r) => (
              <li key={r.id} className="card card--pad">
                <p><strong>{r.responder.name}</strong>, {r.responder.campus} · {formatDate(r.createdAt)}</p>
                {r.message && <p>{r.message}</p>}
                {r.item ? <p><Link className="btn btn--small" to={`/items/${r.item.id}`}>View {r.item.title} and request it</Link></p> : <p className="muted">No listing attached.</p>}
              </li>))}</ul>
          </section>
        </>
      ) : (
        post.status === 'active' && !post.removedByAdmin && (
          <form className="card card--pad" onSubmit={respond} noValidate>
            <h2 style={{ fontSize: 'var(--text-xl)' }}>Do you have this?</h2>
            <p className="muted">Attach one of your available listings so the poster can request it the normal way. Your email and other details are not shared.</p>
            <Field id="itemId" label="Your listing (optional)" as="select" value={form.itemId} onChange={(e) => setForm({ ...form, itemId: e.target.value })}>
              <option value="">No listing</option>{myItems.map((i) => <option key={i.id} value={i.id}>{i.title}</option>)}
            </Field>
            <Field id="message" label="Message (optional)" as="textarea" maxLength={300} value={form.message} onChange={(e) => setForm({ ...form, message: e.target.value })} />
            <button className="btn" type="submit" disabled={!form.itemId && !form.message.trim()}>Send response</button>
            {myItems.length === 0 && <p className="muted" style={{ marginTop: 'var(--space-3)' }}>You have no available listings. <Link to="/items/new">List an item</Link> first, or send a message only.</p>}
          </form>
        )
      )}
    </div>
  );
}
