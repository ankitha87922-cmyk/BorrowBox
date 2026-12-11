import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Sprout } from 'lucide-react';
import { api } from '../lib/api.js';
import { Alert, EmptyState, PageTitle } from '../components/ui.jsx';

const monthLabel = (m) => new Date(`${m}-01T00:00:00`).toLocaleDateString([], { month: 'short' });

export default function Impact() {
  const [d, setD] = useState(null);
  const [error, setError] = useState('');
  useEffect(() => { api('/impact').then((r) => setD(r.impact)).catch((e) => setError(e.message)); }, []);

  const max = d ? Math.max(1, ...d.byMonth.map((m) => m.count)) : 1;
  const catMax = d ? Math.max(1, ...d.byCategory.map((c) => c.count)) : 1;
  return (
    <div className="container page">
      <PageTitle>Campus impact</PageTitle>
      <p className="muted">What BorrowBox has actually done so far. Every number is counted from completed borrowings in the database. No names or individual transactions are shown.</p>
      <Alert>{error}</Alert>
      {!d && !error && <p className="muted" role="status">Loading...</p>}
      {d && d.completedBorrowings === 0 && <EmptyState icon={Sprout} title="No completed borrowings yet" action={<Link className="btn" to="/browse">Browse items</Link>}>These figures will fill in as students borrow and return items.</EmptyState>}
      {d && d.completedBorrowings > 0 && (
        <>
          <div className="stats">
            {[['Completed borrowings', d.completedBorrowings], ['Different items shared', d.uniqueItemsShared], ['Students who took part', d.studentsParticipating], ['Returned on time', `${d.onTimeShare}%`]].map(([label, v]) => (
              <div key={label} className="card stat"><div className="stat__value">{v}</div><div className="stat__label">{label}</div></div>
            ))}
          </div>

          <section className="card card--pad" aria-labelledby="time-h">
            <h2 id="time-h" style={{ fontSize: 'var(--text-xl)' }}>Completed borrowings by month</h2>
            <div className="bars" role="img" aria-label={`Bar chart of completed borrowings per month for the last 12 months. Highest month: ${max}. The same numbers are in the table below.`}>
              {d.byMonth.map((m) => (
                <div key={m.month} className="bars__col" title={`${m.month}: ${m.count}`}>
                  <span className="bars__label">{m.count || ''}</span>
                  <div className="bars__bar" style={{ height: `${(m.count / max) * 100}%` }} />
                  <span className="bars__label">{monthLabel(m.month)}</span>
                </div>
              ))}
            </div>
            <details style={{ marginTop: 'var(--space-3)' }}>
              <summary>View as a table</summary>
              <div className="table-wrap"><table><thead><tr><th scope="col">Month</th><th scope="col">Completed borrowings</th></tr></thead><tbody>{d.byMonth.map((m) => <tr key={m.month}><td>{m.month}</td><td>{m.count}</td></tr>)}</tbody></table></div>
            </details>
          </section>

          <section className="card card--pad" style={{ marginTop: 'var(--space-6)' }} aria-labelledby="cat-h">
            <h2 id="cat-h" style={{ fontSize: 'var(--text-xl)' }}>Reuse by category</h2>
            {d.byCategory.map((c) => (
              <div className="hbar" key={c.category}>
                <span>{c.label}</span>
                <div className="hbar__track" aria-hidden="true"><div className="hbar__fill" style={{ width: `${(c.count / catMax) * 100}%` }} /></div>
                <strong>{c.count}</strong>
              </div>
            ))}
          </section>
        </>
      )}

      {d && (
        <section className="section" aria-labelledby="how-h">
          <h2 id="how-h" style={{ fontSize: 'var(--text-xl)' }}>How these numbers are calculated</h2>
          <ul>{d.methodology.map((m) => <li key={m} style={{ maxWidth: '68ch', marginBottom: 'var(--space-2)' }}>{m}</li>)}</ul>
        </section>
      )}
    </div>
  );
}
