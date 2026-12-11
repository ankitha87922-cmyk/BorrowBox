import { useEffect, useState, useCallback } from 'react';
import { Link } from 'react-router-dom';
import { Bookmark, Inbox, PackageOpen, Handshake } from 'lucide-react';
import { api, imageSrc } from '../lib/api.js';
import { ITEM_STATUS } from '../lib/format.js';
import { Alert, Badge, EmptyState, ItemCard, PageTitle } from '../components/ui.jsx';
import RequestRow from '../components/RequestRow.jsx';
import { useAuth } from '../context/AuthContext.jsx';

const TABS = [['received', 'Requests received'], ['borrowing', 'My borrowings'], ['items', 'My items'], ['saved', 'Saved items']];

export default function Dashboard() {
  const { user } = useAuth();
  const [tab, setTab] = useState('received');
  const [stats, setStats] = useState(null);
  const [received, setReceived] = useState(null);
  const [borrowing, setBorrowing] = useState(null);
  const [items, setItems] = useState(null);
  const [saved, setSaved] = useState(null);
  const [error, setError] = useState('');

  const load = useCallback(() => {
    Promise.all([api('/dashboard'), api('/requests?as=owner'), api('/requests?as=borrower'), api('/items/mine'), api('/wishlist')])
      .then(([s, o, b, i, w]) => { setStats(s.stats); setReceived(o.requests); setBorrowing(b.requests); setItems(i.items); setSaved(w.items); })
      .catch((e) => setError(e.message));
  }, []);
  useEffect(load, [load]);

  const replace = (setter) => (updated) => { setter((list) => list.map((r) => (r.id === updated.id ? updated : r))); api('/dashboard').then((s) => setStats(s.stats)).catch(() => {}); };

  const cards = stats && [
    ['Items listed', stats.listed], ['Available now', stats.available], ['Lent out', stats.lentOut],
    ['Requests to review', stats.incomingPending], ['Borrowing now', stats.borrowingNow], ['Completed borrowings', stats.returnedLoans],
  ];

  return (
    <div className="container page">
      <PageTitle>Dashboard</PageTitle>
      <p className="muted">Signed in as {user.name}, {user.campus}. <Link to="/history">View your borrowing history</Link></p>
      <Alert>{error}</Alert>
      {(stats?.borrowingOverdue > 0 || stats?.lentOverdue > 0) && (
        <Alert>
          {stats.borrowingOverdue > 0 && <>You have {stats.borrowingOverdue} overdue {stats.borrowingOverdue === 1 ? 'item' : 'items'} to return. </>}
          {stats.lentOverdue > 0 && <>{stats.lentOverdue} of your items {stats.lentOverdue === 1 ? 'is' : 'are'} overdue.</>}
        </Alert>
      )}
      {cards && (
        <div className="stats">
          {cards.map(([label, value]) => (
            <div key={label} className={`card stat ${label === 'Requests to review' && value > 0 ? 'stat--alert' : ''}`}>
              <div className="stat__value">{value}</div><div className="stat__label">{label}</div>
            </div>
          ))}
        </div>
      )}

      <div className="tabs" role="tablist" aria-label="Dashboard sections">
        {TABS.map(([key, label]) => (
          <button key={key} role="tab" id={`tab-${key}`} aria-selected={tab === key} aria-controls="tabpanel" onClick={() => setTab(key)}>{label}</button>
        ))}
      </div>

      <div role="tabpanel" id="tabpanel" aria-labelledby={`tab-${tab}`}>
        {!stats && !error && <p className="muted" role="status">Loading...</p>}

        {tab === 'received' && received && (received.length === 0
          ? <EmptyState icon={Inbox} title="No requests yet">When someone asks to borrow one of your items, it will appear here for you to approve or decline.</EmptyState>
          : <ul className="list">{received.map((r) => <RequestRow key={r.id} request={r} onChange={replace(setReceived)} />)}</ul>)}

        {tab === 'borrowing' && borrowing && (borrowing.length === 0
          ? <EmptyState icon={Handshake} title="You have not requested anything yet" action={<Link className="btn" to="/browse">Browse items</Link>}>Items you request will be tracked here, including due dates.</EmptyState>
          : <ul className="list">{borrowing.map((r) => <RequestRow key={r.id} request={r} onChange={replace(setBorrowing)} />)}</ul>)}

        {tab === 'saved' && saved && (saved.length === 0
          ? <EmptyState icon={Bookmark} title="No saved items" action={<Link className="btn" to="/browse">Browse items</Link>}>Use "Save for later" on an item page to keep it here. Items that a moderator removes are hidden until restored.</EmptyState>
          : (
            <div className="grid">
              {saved.map((i) => (
                <div key={i.id}>
                  <ItemCard item={i} imageSrc={imageSrc} />
                  <button type="button" className="btn btn--secondary btn--small" style={{ marginTop: 'var(--space-2)' }} onClick={async () => { await api(`/wishlist/${i.id}`, { method: 'DELETE' }); setSaved((list) => list.filter((x) => x.id !== i.id)); }}>Remove from saved</button>
                </div>
              ))}
            </div>
          ))}

        {tab === 'items' && items && (items.length === 0
          ? <EmptyState icon={PackageOpen} title="You have not listed any items" action={<Link className="btn" to="/items/new">List an item</Link>}>List something you can lend, with photos of the actual item.</EmptyState>
          : (
            <ul className="list">
              {items.map((i) => {
                const [label, tone] = ITEM_STATUS[i.status];
                return (
                  <li key={i.id} className="card list-row">
                    {i.images[0] ? <img className="list-row__img" src={imageSrc(i.images[0].url)} alt="" /> : <div className="list-row__img" />}
                    <div>
                      <h3><Link to={`/items/${i.id}`}>{i.title}</Link></h3>
                      <p className="row" style={{ gap: 8 }}><Badge tone={tone}>{label}</Badge>{i.removedByAdmin && <Badge tone="danger">Removed by a moderator</Badge>}</p>
                      <Link className="btn btn--secondary btn--small" to={`/items/${i.id}/edit`}>Edit</Link>
                    </div>
                  </li>
                );
              })}
            </ul>
          ))}
      </div>
    </div>
  );
}
