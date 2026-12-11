import { useEffect, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { api, imageSrc } from '../lib/api.js';
import { CATEGORIES, CONDITIONS } from '../lib/format.js';
import { Alert, Field, PageTitle, fieldErrors } from '../components/ui.jsx';
import { formatDate } from '../lib/format.js';

const EMPTY = { title: '', description: '', category: '', condition: '', pickupLocation: '', pickupPointId: '', maxLoanDays: 7 };
const MAX_IMAGES = 4;
const ACCEPT = ['image/jpeg', 'image/png', 'image/webp'];

export default function ItemForm() {
  const { id } = useParams();
  const editing = Boolean(id);
  const navigate = useNavigate();
  const [form, setForm] = useState(EMPTY);
  const [status, setStatus] = useState('available');
  const [existing, setExisting] = useState([]);
  const [files, setFiles] = useState([]);
  const [error, setError] = useState({ message: '', fields: {} });
  const [loading, setLoading] = useState(editing);
  const [busy, setBusy] = useState(false);
  const [canPause, setCanPause] = useState(true);
  const [points, setPoints] = useState([]);
  useEffect(() => { api('/pickup-points').then((d) => setPoints(d.points)).catch(() => {}); }, []);

  useEffect(() => {
    if (!editing) return;
    api(`/items/${id}`).then(({ item }) => {
      setForm({ title: item.title, description: item.description, category: item.category, condition: item.condition, pickupLocation: item.pickupLocation, pickupPointId: item.pickupPointId || '', maxLoanDays: item.maxLoanDays });
      setExisting(item.images); setStatus(item.status); setCanPause(['available', 'unavailable'].includes(item.status));
    }).catch((e) => setError({ message: e.message, fields: {} })).finally(() => setLoading(false));
  }, [editing, id]);
  useEffect(() => { document.title = `${editing ? 'Edit item' : 'List an item'} | BorrowBox`; }, [editing]);

  const set = (k) => (e) => setForm({ ...form, [k]: e.target.value });

  function pickFiles(e) {
    const picked = Array.from(e.target.files);
    const bad = picked.find((f) => !ACCEPT.includes(f.type) || f.size > 5 * 1024 * 1024);
    if (bad) { setError({ message: 'Each photo must be a JPG, PNG, or WebP image of 5 MB or less.', fields: {} }); e.target.value = ''; return; }
    if (existing.length + picked.length > MAX_IMAGES) { setError({ message: `An item can have at most ${MAX_IMAGES} photos.`, fields: {} }); e.target.value = ''; return; }
    setError({ message: '', fields: {} });
    setFiles(picked);
  }

  async function removeImage(imageId) {
    try { const d = await api(`/items/${id}/images/${imageId}`, { method: 'DELETE' }); setExisting(d.item.images); }
    catch (e) { setError({ message: e.message, fields: {} }); }
  }

  async function submit(e) {
    e.preventDefault(); setBusy(true); setError({ message: '', fields: {} });
    try {
      if (editing) {
        const body = { ...form, maxLoanDays: Number(form.maxLoanDays), ...(canPause ? { status } : {}) };
        if (body.pickupPointId) delete body.pickupLocation;
        await api(`/items/${id}`, { method: 'PATCH', body });
        if (files.length) { const fd = new FormData(); files.forEach((f) => fd.append('images', f)); await api(`/items/${id}/images`, { method: 'POST', body: fd }); }
        navigate(`/items/${id}`);
      } else {
        if (!files.length) { setError({ message: 'Add at least one photo of the item.', fields: {} }); return; }
        const fd = new FormData();
        Object.entries(form).forEach(([k, v]) => { if (k === 'pickupLocation' && form.pickupPointId) return; if (k === 'pickupPointId' && !v) return; fd.append(k, v); });
        files.forEach((f) => fd.append('images', f));
        const d = await api('/items', { method: 'POST', body: fd });
        navigate(`/items/${d.item.id}`);
      }
    } catch (err) { setError({ message: err.message, fields: fieldErrors(err) }); } finally { setBusy(false); }
  }

  async function remove() {
    if (!window.confirm('Delete this listing permanently? This cannot be undone.')) return;
    try { await api(`/items/${id}`, { method: 'DELETE' }); navigate('/dashboard'); }
    catch (e) { setError({ message: e.message, fields: {} }); }
  }

  if (loading) return <div className="container page"><p className="muted" role="status">Loading...</p></div>;
  const f = error.fields;

  return (
    <div className="container page form-wide">
      <PageTitle>{editing ? 'Edit listing' : 'List an item'}</PageTitle>
      <form onSubmit={submit} noValidate>
        <Alert>{error.message}</Alert>
        <Field id="title" label="Title" type="text" value={form.title} onChange={set('title')} error={f.title} maxLength={100} required />
        <Field id="description" label="Description" as="textarea" value={form.description} onChange={set('description')} error={f.description} maxLength={1500} hint="Describe what it is, what is included, and anything the borrower should know." required />
        <Field id="category" label="Category" as="select" value={form.category} onChange={set('category')} error={f.category} required>
          <option value="">Choose a category</option>{CATEGORIES.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
        </Field>
        <Field id="condition" label="Condition" as="select" value={form.condition} onChange={set('condition')} error={f.condition} required>
          <option value="">Choose a condition</option>{CONDITIONS.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
        </Field>
        {points.length > 0 && (
          <Field id="pickupPointId" label="Official campus pickup point" as="select" value={form.pickupPointId} onChange={set('pickupPointId')} error={f.pickupPointId}
            hint="Points are verified by administrators. Choose one for the safest handover, or pick 'Other' and describe a public place.">
            <option value="">Other (describe below)</option>
            {points.map((pt) => <option key={pt.id} value={pt.id}>{pt.name} ({pt.campus})</option>)}
          </Field>
        )}
        {!form.pickupPointId && (
          <Field id="pickupLocation" label="Pickup location" type="text" value={form.pickupLocation} onChange={set('pickupLocation')} error={f.pickupLocation} hint="A public place on campus, for example a library entrance." maxLength={120} required />
        )}
        <Field id="maxLoanDays" label="Longest loan (days)" type="number" min="1" max="30" value={form.maxLoanDays} onChange={set('maxLoanDays')} error={f.maxLoanDays} required />

        {editing && canPause && (
          <Field id="status" label="Listing status" as="select" value={status} onChange={(e) => setStatus(e.target.value)}>
            <option value="available">Available to request</option>
            <option value="unavailable">Paused (hidden from browse)</option>
          </Field>
        )}

        {editing && existing.length > 0 && (
          <fieldset className="field" style={{ border: 0, padding: 0 }}>
            <legend style={{ fontWeight: 600 }}>Current photos</legend>
            <div className="gallery__thumbs">
              {existing.map((img, i) => (
                <div key={img.id}>
                  <img src={imageSrc(img.url)} alt={`Current photo ${i + 1}`} style={{ width: '6rem', height: '6rem', objectFit: 'cover', display: 'block' }} />
                  <button type="button" className="btn btn--secondary btn--small" disabled={existing.length === 1} onClick={() => removeImage(img.id)}>Remove</button>
                </div>
              ))}
            </div>
          </fieldset>
        )}

        <div className="field">
          <label htmlFor="images">{editing ? 'Add photos' : 'Photos'}</label>
          <p className="field__hint" id="images-hint">Upload photos of the actual item. JPG, PNG, or WebP, up to 5 MB each, {MAX_IMAGES} photos in total.</p>
          <input id="images" name="images" type="file" accept={ACCEPT.join(',')} multiple onChange={pickFiles} aria-describedby="images-hint" />
          {files.length > 0 && <p className="muted">{files.length} new {files.length === 1 ? 'photo' : 'photos'} selected: {files.map((x) => x.name).join(', ')}</p>}
        </div>

        <div className="row">
          <button className="btn" type="submit" disabled={busy}>{busy ? 'Saving...' : editing ? 'Save changes' : 'Publish listing'}</button>
          {editing && <button type="button" className="btn btn--danger" onClick={remove}>Delete listing</button>}
        </div>
      </form>
      {editing && <AvailabilityManager itemId={id} />}
    </div>
  );
}

// Owner-only calendar editor. The server enforces ownership, date validity, overlaps, and protection of approved loans.
function AvailabilityManager({ itemId }) {
  const [info, setInfo] = useState(null);
  const [range, setRange] = useState({ start: '', end: '', note: '' });
  const [error, setError] = useState({ message: '', fields: {} });
  const load = () => api(`/items/${itemId}/availability`).then((d) => { setInfo(d); setRange((r) => (r.start ? r : { ...r, start: d.today, end: d.today })); }).catch((e) => setError({ message: e.message, fields: {} }));
  useEffect(() => { load(); }, [itemId]); // eslint-disable-line react-hooks/exhaustive-deps

  async function add(e) {
    e.preventDefault(); setError({ message: '', fields: {} });
    try { await api(`/items/${itemId}/availability`, { method: 'POST', body: range }); setRange({ ...range, note: '' }); await load(); }
    catch (err) { setError({ message: err.message, fields: fieldErrors(err) }); }
  }
  async function remove(rid) {
    try { await api(`/items/${itemId}/availability/${rid}`, { method: 'DELETE' }); await load(); } catch (err) { setError({ message: err.message, fields: {} }); }
  }
  return (
    <section className="card card--pad" style={{ marginTop: 'var(--space-8)' }} aria-labelledby="cal-h">
      <h2 id="cal-h" style={{ fontSize: 'var(--text-xl)' }}>Availability calendar</h2>
      <p className="muted">Block dates when you will not lend this item. Students cannot request those dates. Dates already promised in an approved or active loan cannot be blocked.</p>
      <Alert>{error.message}</Alert>
      {info && info.unavailable.length === 0 && <p className="muted">No dates are blocked. The item can be requested on any day.</p>}
      {info && info.unavailable.length > 0 && (
        <ul className="range-list">{info.unavailable.map((r) => (
          <li key={r.id}><span>{formatDate(r.start)}{r.end !== r.start ? ` to ${formatDate(r.end)}` : ''}{r.note ? ` · ${r.note}` : ''}</span>
            <button type="button" className="btn btn--secondary btn--small" onClick={() => remove(r.id)} aria-label={`Unblock ${formatDate(r.start)}`}>Unblock</button></li>))}
        </ul>
      )}
      <form onSubmit={add} noValidate>
        <div className="filters" style={{ padding: 0 }}>
          <Field id="rangeStart" label="From" type="date" min={info?.today} value={range.start} onChange={(e) => setRange({ ...range, start: e.target.value })} error={error.fields.start} />
          <Field id="rangeEnd" label="To (inclusive)" type="date" min={range.start || info?.today} value={range.end} onChange={(e) => setRange({ ...range, end: e.target.value })} error={error.fields.end} />
          <Field id="rangeNote" label="Private note (optional)" type="text" maxLength={100} value={range.note} onChange={(e) => setRange({ ...range, note: e.target.value })} error={error.fields.note} />
          <button className="btn" type="submit">Block these dates</button>
        </div>
      </form>
    </section>
  );
}
