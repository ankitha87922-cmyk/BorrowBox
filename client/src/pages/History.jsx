import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { History as HistoryIcon } from 'lucide-react';
import { api } from '../lib/api.js';
import { formatDate } from '../lib/format.js';
import { Alert, Badge, EmptyState, PageTitle, Pagination } from '../components/ui.jsx';

export default function History() {
  const [as, setAs] = useState('borrowed');
  const [page, setPage] = useState(1);
  const [summary, setSummary] = useState(null);
  const [data, setData] = useState(null);
  const [error, setError] = useState('');

  useEffect(() => { api('/history/summary').then((d) => setSummary(d.summary)).catch((e) => setError(e.message)); }, []);
  useEffect(() => { setData(null); api(`/history?as=${as}&page=${page}`).then(setData).catch((e) => setError(e.message)); }, [as, page]);

  const b = summary?.borrowed, l = summary?.lent;
  return (
    <div className="container page">
      <PageTitle>Borrowing history</PageTitle>
      <p className="muted">Only you can see this page. It lists completed transactions and whether items came back by the due date, using the return time the system recorded when the owner confirmed it. There are no scores or ratings, and nobody else can see your record.</p>
      <Alert>{error}</Alert>
      {summary && (
        <div className="stats">
          {[['Items borrowed and returned', b.completed], ['Returned on time', b.onTime], ['Returned late', b.late], ['Overdue right now', b.overdueNow], ['Items you lent and got back', l.completed]].map(([label, v]) => (
            <div key={label} className={`card stat ${label === 'Overdue right now' && v > 0 ? 'stat--alert' : ''}`}><div className="stat__value">{v}</div><div className="stat__label">{label}</div></div>
          ))}
        </div>
      )}
      {summary && <p className="muted">Member since {formatDate(summary.memberSince)}.</p>}
      <div className="tabs" role="tablist" aria-label="History type">
        {[['borrowed', 'Items I borrowed'], ['lent', 'Items I lent']].map(([k, label]) => <button key={k} role="tab" aria-selected={as === k} onClick={() => { setAs(k); setPage(1); }}>{label}</button>)}
      </div>
      {!data && !error && <p className="muted" role="status">Loading...</p>}
      {data?.records.length === 0 && <EmptyState icon={HistoryIcon} title="No completed transactions yet">When a loan is finished and the owner confirms the return, it appears here.</EmptyState>}
      <div className="table-wrap" hidden={!data?.records.length}>
        <table>
          <caption className="visually-hidden">Completed transactions</caption>
          <thead><tr><th scope="col">Item</th><th scope="col">{as === 'borrowed' ? 'Owner' : 'Borrower'}</th><th scope="col">Handed over</th><th scope="col">Due</th><th scope="col">Returned</th><th scope="col">Result</th></tr></thead>
          <tbody>{data?.records.map((r) => (
            <tr key={r.id}>
              <td>{r.item.id ? <Link to={`/items/${r.item.id}`}>{r.item.title}</Link> : r.item.title}</td>
              <td>{r.otherParty}</td><td>{formatDate(r.startedAt)}</td><td>{formatDate(r.dueDate)}</td><td>{formatDate(r.returnedAt)}</td>
              <td>{r.returnedLate ? <Badge tone="danger">{r.lateByDays} {r.lateByDays === 1 ? 'day' : 'days'} late</Badge> : <Badge tone="success">On time</Badge>}</td>
            </tr>))}</tbody>
        </table>
      </div>
      {data && <Pagination page={data.page} pages={data.pages} onChange={setPage} />}
    </div>
  );
}
