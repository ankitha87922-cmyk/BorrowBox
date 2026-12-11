import { useState } from 'react';
import { Link } from 'react-router-dom';
import { api, imageSrc } from '../lib/api.js';
import { REQUEST_STATUS, formatDate } from '../lib/format.js';
import { Alert, Badge } from './ui.jsx';

// One borrow request, with the actions the current user is allowed to take.
export default function RequestRow({ request: r, onChange }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [label, tone] = REQUEST_STATUS[r.status];
  const other = r.role === 'owner' ? r.borrower : r.owner;

  async function act(action) {
    setBusy(true); setError('');
    try {
      const d = await api(`/requests/${r.id}/${action}`, { method: 'PATCH', body: {} });
      onChange(d.request);
    } catch (e) { setError(e.message); } finally { setBusy(false); }
  }

  const actions = [];
  if (r.role === 'owner') {
    if (r.status === 'pending') actions.push(['approve', 'Approve', ''], ['decline', 'Decline', 'btn--secondary']);
    if (r.status === 'borrowed') actions.push(['return', 'Confirm returned', '']);
  } else if (['pending', 'approved'].includes(r.status)) {
    actions.push(['cancel', 'Cancel request', 'btn--secondary']);
  }

  return (
    <li className="card list-row">
      {r.item.image ? <img className="list-row__img" src={imageSrc(r.item.image)} alt="" /> : <div className="list-row__img" />}
      <div>
        <h3>{r.item.id ? <Link to={`/items/${r.item.id}`}>{r.item.title}</Link> : r.item.title}</h3>
        <p className="row" style={{ gap: 8 }}>
          <Badge tone={tone}>{label}</Badge>
          {r.isOverdue && <Badge tone="danger">Overdue</Badge>}
          {r.returnedLate && <Badge tone="danger">Returned late</Badge>}
        </p>
        <p>{r.role === 'owner' ? 'Requested by' : 'Owner'}: {other.name}{other.campus ? `, ${other.campus}` : ''} · {r.days} {r.days === 1 ? 'day' : 'days'} requested on {formatDate(r.createdAt)}</p>
        {r.message && <p className="muted">Message: {r.message}</p>}
        {r.responseNote && <p className="muted">Note: {r.responseNote}</p>}
        {r.pickup && ['approved', 'borrowed'].includes(r.status) && <p>Pickup: {r.pickup.name}</p>}
        {r.dueDate && r.status === 'borrowed' && <p><strong>Due {formatDate(r.dueDate)}</strong></p>}
        {r.returnedAt && <p>Returned {formatDate(r.returnedAt)}</p>}
        {error && <Alert>{error}</Alert>}
        {r.chat.available && <p><Link to={`/requests/${r.id}`}>{r.status === 'approved' && r.role === 'owner' ? 'Open: enter handover code and message' : 'Open transaction and messages'}</Link></p>}
        {!r.chat.available && <p><Link to={`/requests/${r.id}`}>Open transaction</Link></p>}
        {actions.length > 0 && (
          <div className="row">
            {actions.map(([action, text, cls]) => (
              <button key={action} type="button" className={`btn btn--small ${cls}`} disabled={busy} onClick={() => act(action)}>{text}</button>
            ))}
          </div>
        )}
      </div>
    </li>
  );
}
