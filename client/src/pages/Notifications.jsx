import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Bell } from 'lucide-react';
import { api } from '../lib/api.js';
import { Alert, EmptyState, PageTitle, Pagination } from '../components/ui.jsx';

const target = (n) => (n.request ? `/requests/${n.request}` : n.wanted ? `/wanted/${n.wanted}` : n.item ? `/items/${n.item}` : null);
const ping = () => window.dispatchEvent(new Event('bb:notifications'));

export default function Notifications() {
  const [data, setData] = useState(null);
  const [page, setPage] = useState(1);
  const [onlyUnread, setOnlyUnread] = useState(false);
  const [error, setError] = useState('');

  const load = useCallback(() => api(`/notifications?page=${page}${onlyUnread ? '&unread=true' : ''}`).then(setData).catch((e) => setError(e.message)), [page, onlyUnread]);
  useEffect(() => { load(); }, [load]);

  async function run(path, method) {
    try { await api(path, { method }); await load(); ping(); } catch (e) { setError(e.message); }
  }

  return (
    <div className="container page">
      <PageTitle>Notifications</PageTitle>
      <Alert>{error}</Alert>
      <div className="row" style={{ marginBottom: 'var(--space-4)' }}>
        <label className="check" style={{ margin: 0 }}><input type="checkbox" checked={onlyUnread} onChange={(e) => { setOnlyUnread(e.target.checked); setPage(1); }} />Unread only</label>
        <button className="btn btn--secondary btn--small" disabled={!data?.unread} onClick={() => run('/notifications/read-all', 'PATCH')}>Mark all as read</button>
        <button className="btn btn--secondary btn--small" onClick={() => run('/notifications', 'DELETE')}>Clear read notifications</button>
      </div>
      {!data && !error && <p className="muted" role="status">Loading...</p>}
      {data?.notifications.length === 0 && <EmptyState icon={Bell} title={onlyUnread ? 'Nothing unread' : 'No notifications yet'}>You will be notified here about requests, approvals, handovers, returns, messages, and replies to your wanted posts. Notifications are kept for 90 days.</EmptyState>}
      <ul className="list">
        {data?.notifications.map((n) => (
          <li key={n.id} className={`card note ${n.unread ? 'note--unread' : ''}`}>
            <div>
              <p>{n.unread && <span className="visually-hidden">Unread. </span>}{n.text}{n.count > 1 ? ` (${n.count} new)` : ''}</p>
              <p className="muted" style={{ fontSize: 'var(--text-sm)' }}>{new Date(n.createdAt).toLocaleString([], { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })}{target(n) && <> · <Link to={target(n)} onClick={() => n.unread && run(`/notifications/${n.id}/read`, 'PATCH')}>Open</Link></>}</p>
            </div>
            <div className="row">
              {n.unread && <button className="btn btn--secondary btn--small" onClick={() => run(`/notifications/${n.id}/read`, 'PATCH')}>Mark read</button>}
              <button className="btn btn--secondary btn--small" aria-label="Delete notification" onClick={() => run(`/notifications/${n.id}`, 'DELETE')}>Delete</button>
            </div>
          </li>
        ))}
      </ul>
      {data && <Pagination page={data.page} pages={data.pages} onChange={setPage} />}
    </div>
  );
}
