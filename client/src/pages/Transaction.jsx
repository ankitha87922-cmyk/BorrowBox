import { useCallback, useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { KeyRound, ShieldCheck } from 'lucide-react';
import { api } from '../lib/api.js';
import { REQUEST_STATUS, formatDate } from '../lib/format.js';
import { Alert, Badge, Field } from '../components/ui.jsx';
import PickupMap from '../components/PickupMap.jsx';
import Chat from '../components/Chat.jsx';

const time = (v) => new Date(v).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });

export default function Transaction() {
  const { id } = useParams();
  const [r, setR] = useState(null);
  const [points, setPoints] = useState([]);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [code, setCode] = useState(null); // the plain code lives only in this component's memory, never in storage or the URL
  const [entered, setEntered] = useState('');
  const [codeError, setCodeError] = useState('');

  const load = useCallback(() => api(`/requests/${id}`).then((d) => setR(d.request)).catch((e) => setError(e.message)), [id]);
  useEffect(() => { load(); document.title = 'Transaction | BorrowBox'; }, [load]);
  useEffect(() => { api('/pickup-points').then((d) => setPoints(d.points)).catch(() => {}); }, []);
  useEffect(() => () => setCode(null), []);

  if (error && !r) return <div className="container page"><Alert>{error}</Alert><Link to="/dashboard">Back to dashboard</Link></div>;
  if (!r) return <div className="container page"><p className="muted" role="status">Loading...</p></div>;

  const isOwner = r.role === 'owner';
  const other = isOwner ? r.borrower : r.owner;
  const [label, tone] = REQUEST_STATUS[r.status];
  const point = points.find((p) => String(p.id) === String(r.pickup?.id));

  async function act(action, method = 'PATCH') {
    setBusy(true); setError('');
    try { const d = await api(`/requests/${id}/${action}`, { method, body: {} }); setR(d.request); window.dispatchEvent(new Event('bb:notifications')); }
    catch (e) { setError(e.message); } finally { setBusy(false); }
  }
  async function createCode() {
    setBusy(true); setError('');
    try { const d = await api(`/requests/${id}/handover-code`, { method: 'POST' }); setCode(d); await load(); }
    catch (e) { setError(e.message); } finally { setBusy(false); }
  }
  async function verify(e) {
    e.preventDefault(); setBusy(true); setCodeError('');
    try { const d = await api(`/requests/${id}/handover/verify`, { method: 'POST', body: { code: entered } }); setR(d.request); setEntered(''); window.dispatchEvent(new Event('bb:notifications')); }
    catch (err) { setCodeError(err.message); setEntered(''); await load(); } finally { setBusy(false); }
  }

  return (
    <div className="container page stack">
      <p><Link to="/dashboard">Back to dashboard</Link></p>
      <div className="row row--between">
        <h1 className="page-title" style={{ marginBottom: 0 }}>{r.item.id ? <Link to={`/items/${r.item.id}`}>{r.item.title}</Link> : r.item.title}</h1>
        <div className="row"><Badge tone={tone}>{label}</Badge>{r.isOverdue && <Badge tone="danger">Overdue</Badge>}</div>
      </div>
      <Alert>{error}</Alert>

      <section className="card card--pad" aria-labelledby="details-h">
        <h2 id="details-h" style={{ fontSize: 'var(--text-xl)' }}>Details</h2>
        <dl className="facts">
          <dt>{isOwner ? 'Borrower' : 'Owner'}</dt><dd>{other.name}{other.campus ? `, ${other.campus}` : ''}</dd>
          <dt>Requested</dt><dd>{r.days} {r.days === 1 ? 'day' : 'days'}, {r.requestedStart ? `${formatDate(r.requestedStart)} to ${formatDate(r.requestedEnd)}` : 'dates not recorded'}</dd>
          {r.message && (<><dt>Message</dt><dd>{r.message}</dd></>)}
          {r.pickup && (<><dt>Pickup point</dt><dd>{r.pickup.name}</dd></>)}
          {r.startedAt && (<><dt>Handed over</dt><dd>{formatDate(r.startedAt)}</dd></>)}
          {r.dueDate && r.status === 'borrowed' && (<><dt>Due back</dt><dd><strong>{formatDate(r.dueDate)}</strong></dd></>)}
          {r.returnedAt && (<><dt>Returned</dt><dd>{formatDate(r.returnedAt)}{r.returnedLate ? `, ${r.lateByDays} ${r.lateByDays === 1 ? 'day' : 'days'} late` : ', on time'}</dd></>)}
          {r.returnRequestedAt && r.status === 'borrowed' && (<><dt>Return</dt><dd>The borrower said the item is ready to return.</dd></>)}
        </dl>
        {r.responseNote && <p className="muted">Note from owner: {r.responseNote}</p>}
        {r.pickup && point && (<><h3 style={{ fontSize: 'var(--text-lg)' }}>Pickup location</h3>{point.description && <p>{point.description}</p>}<PickupMap points={[point]} selectedId={point.id} height={260} /></>)}
        <div className="row">
          {isOwner && r.status === 'pending' && (<><button className="btn" disabled={busy} onClick={() => act('approve')}>Approve</button><button className="btn btn--secondary" disabled={busy} onClick={() => act('decline')}>Decline</button></>)}
          {!isOwner && ['pending', 'approved'].includes(r.status) && <button className="btn btn--secondary" disabled={busy} onClick={() => act('cancel')}>Cancel request</button>}
          {!isOwner && r.status === 'borrowed' && !r.returnRequestedAt && <button className="btn" disabled={busy} onClick={() => act('return-request', 'POST')}>Tell the owner I am ready to return</button>}
          {isOwner && r.status === 'borrowed' && <button className="btn" disabled={busy} onClick={() => act('return')}>Confirm item returned</button>}
        </div>
      </section>

      {r.status === 'approved' && (
        <section className="card card--pad" aria-labelledby="otp-h">
          <h2 id="otp-h" style={{ fontSize: 'var(--text-xl)' }}><KeyRound size={20} aria-hidden="true" style={{ verticalAlign: '-3px' }} /> Handover code</h2>
          {!isOwner ? (
            <>
              <p>When you meet the owner and are ready to take the item, create a six-digit code and read it to them. The item is only marked as borrowed after the owner enters it. Do not send the code in advance or share it with anyone else.</p>
              {code && <p><span className="code-display" aria-label={`Your handover code is ${code.code.split('').join(' ')}`}>{code.code}</span></p>}
              {code && <p className="muted">Valid until {time(code.expiresAt)}. Creating a new code cancels this one.</p>}
              {!code && r.handoverCode.active && <p className="muted">You created a code earlier, valid until {time(r.handoverCode.expiresAt)}. For safety it cannot be shown again. Create a new one if you need it.</p>}
              <button className="btn" disabled={busy} onClick={createCode}>{code || r.handoverCode.active ? 'Create a new code' : 'Create handover code'}</button>
            </>
          ) : (
            <form onSubmit={verify} noValidate>
              <p>Meet the borrower, hand over the item, then ask them for their six-digit code and enter it here. The due date starts when the code is accepted.</p>
              {!r.handoverCode.active && <p className="muted">The borrower has not created a valid code yet. Codes last 10 minutes.</p>}
              <Alert>{codeError}</Alert>
              <Field id="otp" label="Code from the borrower" type="text" inputMode="numeric" pattern="\d{6}" maxLength={6} autoComplete="off" className="code-input"
                value={entered} onChange={(e) => setEntered(e.target.value.replace(/\D/g, ''))} />
              <button className="btn" type="submit" disabled={busy || entered.length !== 6}><ShieldCheck size={16} aria-hidden="true" />Confirm handover</button>
            </form>
          )}
        </section>
      )}

      {r.chat.available && <Chat requestId={id} canSend={r.chat.canSend} />}
      {!r.chat.available && r.status === 'pending' && <p className="muted">Messaging opens once the owner approves this request.</p>}
    </div>
  );
}
