import { useEffect, useState } from 'react';
import { Link, useLocation, useParams } from 'react-router-dom';
import { Bookmark, BookmarkCheck, Flag } from 'lucide-react';
import { api, imageSrc } from '../lib/api.js';
import { categoryLabel, conditionLabel, formatDate, ITEM_STATUS } from '../lib/format.js';
import { Alert, Badge, Field, fieldErrors } from '../components/ui.jsx';
import { useAuth } from '../context/AuthContext.jsx';

const REASONS = [['inaccurate', 'Listing is inaccurate'], ['prohibited', 'Prohibited item'], ['unsafe', 'Unsafe item'], ['spam', 'Spam'], ['other', 'Other']];

export default function ItemDetail() {
  const { id } = useParams();
  const location = useLocation();
  const { user } = useAuth();
  const [item, setItem] = useState(null);
  const [error, setError] = useState('');
  const [active, setActive] = useState(0);
  const [form, setForm] = useState({ days: 1, message: '', startDate: '', pickupPointId: '' });
  const [avail, setAvail] = useState(null);
  const [points, setPoints] = useState([]);
  const [saved, setSaved] = useState(false);
  const [saveError, setSaveError] = useState('');
  const [formError, setFormError] = useState({ message: '', fields: {} });
  const [sent, setSent] = useState(false);
  const [report, setReport] = useState({ open: false, reason: '', details: '', error: '', done: false });

  useEffect(() => {
    api(`/items/${id}`).then((d) => { setItem(d.item); document.title = `${d.item.title} | BorrowBox`; }).catch((e) => setError(e.message));
    api(`/items/${id}/availability`).then((d) => { setAvail(d); setForm((f) => ({ ...f, startDate: d.today })); }).catch(() => {});
    api('/pickup-points').then((d) => setPoints(d.points)).catch(() => {});
    if (user) api('/wishlist/ids').then((d) => setSaved(d.ids.includes(id))).catch(() => {});
  }, [id, user]);

  if (error) return <div className="container page"><Alert>{error}</Alert><Link to="/browse">Back to browse</Link></div>;
  if (!item) return <div className="container page"><p className="muted" role="status">Loading item...</p></div>;

  const isOwner = user && String(user.id) === String(item.owner.id);
  const [statusLabel, statusTone] = ITEM_STATUS[item.status];

  async function submitRequest(e) {
    e.preventDefault();
    setFormError({ message: '', fields: {} });
    try {
      await api('/requests', { method: 'POST', body: { itemId: item.id, days: Number(form.days), message: form.message, startDate: form.startDate || undefined, pickupPointId: form.pickupPointId || undefined } });
      window.dispatchEvent(new Event('bb:notifications'));
      setSent(true);
    } catch (err) { setFormError({ message: err.message, fields: fieldErrors(err) }); }
  }

  async function toggleSave() {
    setSaveError('');
    try {
      if (saved) await api(`/wishlist/${item.id}`, { method: 'DELETE' }); else await api('/wishlist', { method: 'POST', body: { itemId: item.id } });
      setSaved(!saved);
    } catch (err) { setSaveError(err.message); }
  }

  async function submitReport(e) {
    e.preventDefault();
    try {
      await api('/reports', { method: 'POST', body: { itemId: item.id, reason: report.reason, details: report.details } });
      setReport({ ...report, done: true, open: false, error: '' });
    } catch (err) { setReport({ ...report, error: err.message }); }
  }

  return (
    <div className="container page">
      <p><Link to="/browse">Back to browse</Link></p>
      <div className="detail">
        <div>
          {item.images.length > 0 && (
            <div className="gallery">
              <img className="gallery__main" src={imageSrc(item.images[active].url)} alt={`${item.title}, photo ${active + 1} of ${item.images.length}`} />
              {item.images.length > 1 && (
                <div className="gallery__thumbs">
                  {item.images.map((img, i) => (
                    <button key={img.id} type="button" aria-pressed={i === active} aria-label={`Show photo ${i + 1}`} onClick={() => setActive(i)}>
                      <img src={imageSrc(img.url)} alt="" />
                    </button>
                  ))}
                </div>
              )}
            </div>
          )}
          <h1 style={{ marginTop: 'var(--space-6)' }}>{item.title}</h1>
          <p style={{ whiteSpace: 'pre-wrap' }}>{item.description}</p>
        </div>

        <aside className="stack">
          <div className="card card--pad">
            <Badge tone={statusTone}>{statusLabel}</Badge>
            <dl className="facts" style={{ marginTop: 'var(--space-4)' }}>
              <dt>Category</dt><dd>{categoryLabel(item.category)}</dd>
              <dt>Condition</dt><dd>{conditionLabel(item.condition)}</dd>
              <dt>Owner</dt><dd>{item.owner.name}</dd>
              <dt>Campus</dt><dd>{item.campus}</dd>
              <dt>Pickup</dt><dd>{item.pickupLocation}</dd>
              <dt>Longest loan</dt><dd>{item.maxLoanDays} {item.maxLoanDays === 1 ? 'day' : 'days'}</dd>
            </dl>

            {user && !isOwner && (
              <p>
                <button type="button" className="btn btn--secondary btn--small save-btn" aria-pressed={saved} onClick={toggleSave}>
                  {saved ? <BookmarkCheck size={16} aria-hidden="true" /> : <Bookmark size={16} aria-hidden="true" />}{saved ? 'Saved' : 'Save for later'}
                </button>
              </p>
            )}
            <Alert>{saveError}</Alert>

            {avail && (avail.onLoanUntil || avail.unavailable.length > 0) && (
              <div>
                <h2 style={{ fontSize: 'var(--text-lg)' }}>Availability</h2>
                {avail.onLoanUntil && <p>Currently on loan until {formatDate(avail.onLoanUntil)}.</p>}
                {avail.unavailable.length > 0 && (<><p className="muted" style={{ marginBottom: 'var(--space-2)' }}>The owner is not lending on these dates:</p>
                  <ul className="range-list">{avail.unavailable.map((r) => <li key={r.id}>{formatDate(r.start)}{r.end !== r.start ? ` to ${formatDate(r.end)}` : ''}</li>)}</ul></>)}
              </div>
            )}

            {isOwner && <Link className="btn btn--secondary" to={`/items/${item.id}/edit`}>Edit listing and availability</Link>}

            {!isOwner && sent && <Alert kind="success">Request sent. The owner will review it. Track it on your dashboard.</Alert>}
            {!isOwner && !sent && item.status === 'available' && user && (
              <form onSubmit={submitRequest} noValidate>
                <h2 style={{ fontSize: 'var(--text-lg)' }}>Request this item</h2>
                <Alert>{formError.message}</Alert>
                <Field id="startDate" label="Start date" type="date" min={avail?.today} value={form.startDate} onChange={(e) => setForm({ ...form, startDate: e.target.value })} error={formError.fields.startDate} hint="When you would like to collect it. Up to 60 days ahead." />
                <Field id="days" label="Days needed" type="number" min="1" max={item.maxLoanDays} value={form.days} onChange={(e) => setForm({ ...form, days: e.target.value })} error={formError.fields.days} />
                {points.length > 0 && (
                  <Field id="pickupPointId" label="Pickup point" as="select" value={form.pickupPointId} onChange={(e) => setForm({ ...form, pickupPointId: e.target.value })} hint={`Default: ${item.pickupLocation}`}>
                    <option value="">Use the owner's pickup location</option>
                    {points.map((pt) => <option key={pt.id} value={pt.id}>{pt.name}</option>)}
                  </Field>
                )}
                <Field id="message" label="Message to the owner (optional)" as="textarea" maxLength={300} value={form.message} onChange={(e) => setForm({ ...form, message: e.target.value })} error={formError.fields.message} />
                <button className="btn" type="submit">Send request</button>
              </form>
            )}
            {!isOwner && item.status === 'available' && !user && (
              <p><Link className="btn" to="/login" state={{ from: location.pathname }}>Log in to request</Link></p>
            )}
            {!isOwner && item.status !== 'available' && <p className="muted">This item cannot be requested right now.</p>}
          </div>

          {user && !isOwner && (
            <div>
              {report.done && <Alert kind="success">Thanks. A moderator will review your report.</Alert>}
              {!report.done && !report.open && (
                <button type="button" className="btn btn--secondary btn--small" onClick={() => setReport({ ...report, open: true })}>
                  <Flag size={14} aria-hidden="true" />Report this listing
                </button>
              )}
              {report.open && (
                <form className="card card--pad" onSubmit={submitReport}>
                  <h2 style={{ fontSize: 'var(--text-lg)' }}>Report this listing</h2>
                  <Alert>{report.error}</Alert>
                  <Field id="reason" label="Reason" as="select" required value={report.reason} onChange={(e) => setReport({ ...report, reason: e.target.value })}>
                    <option value="">Choose a reason</option>
                    {REASONS.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
                  </Field>
                  <Field id="details" label="Details (optional)" as="textarea" maxLength={500} value={report.details} onChange={(e) => setReport({ ...report, details: e.target.value })} />
                  <div className="row">
                    <button className="btn" type="submit" disabled={!report.reason}>Submit report</button>
                    <button type="button" className="btn btn--secondary" onClick={() => setReport({ ...report, open: false })}>Cancel</button>
                  </div>
                </form>
              )}
            </div>
          )}
        </aside>
      </div>
    </div>
  );
}
