import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { PackageOpen } from 'lucide-react';
import { api, imageSrc } from '../lib/api.js';
import { CATEGORIES } from '../lib/format.js';
import { Alert, EmptyState, ItemCard } from '../components/ui.jsx';
import { useAuth } from '../context/AuthContext.jsx';

export default function Home() {
  const { user } = useAuth();
  const [items, setItems] = useState(null);
  const [error, setError] = useState('');

  useEffect(() => {
    document.title = 'BorrowBox | Share campus essentials. Borrow what you need.';
    api('/items?limit=4').then((d) => setItems(d.items)).catch((e) => setError(e.message));
  }, []);

  return (
    <>
      <section className="hero">
        <div className="container">
          <h1>Share campus essentials. Borrow what you need.</h1>
          <p>BorrowBox helps students share books, calculators, electronics, sports equipment, and other useful items within their campus.</p>
          <div className="row">
            <Link className="btn" to="/browse">Browse items</Link>
            <Link className="btn btn--secondary" to={user ? '/items/new' : '/register'}>{user ? 'List an item' : 'Create an account'}</Link>
          </div>
        </div>
      </section>

      <div className="container">
        <section className="section" aria-labelledby="how">
          <h2 id="how">How it works</h2>
          <ol className="steps">
            <li><h3>List what you can lend</h3><p>Add a title, description, condition, pickup place, and photos of the actual item.</p></li>
            <li><h3>Send a request</h3><p>Pick an item, choose how many days you need it, and add a short message to the owner.</p></li>
            <li><h3>Meet and hand over</h3><p>Once the owner approves, contact details are shared so you can arrange pickup on campus.</p></li>
            <li><h3>Return on time</h3><p>The owner confirms the return, and the item becomes available for others again.</p></li>
          </ol>
        </section>

        <section className="section" aria-labelledby="recent">
          <h2 id="recent">Recently listed</h2>
          <Alert>{error}</Alert>
          {items === null && !error && <p className="muted">Loading items...</p>}
          {items?.length === 0 && (
            <EmptyState icon={PackageOpen} title="No items have been listed yet"
              action={<Link className="btn" to={user ? '/items/new' : '/register'}>{user ? 'List the first item' : 'Create an account to list an item'}</Link>}>
              Items appear here as soon as students list them. You can be the first.
            </EmptyState>
          )}
          {items?.length > 0 && <div className="grid">{items.map((i) => <ItemCard key={i.id} item={i} imageSrc={imageSrc} />)}</div>}
        </section>

        <section className="section" aria-labelledby="cats">
          <h2 id="cats">Browse by category</h2>
          <ul className="row" style={{ listStyle: 'none', padding: 0 }}>
            {CATEGORIES.map(([value, label]) => (
              <li key={value}><Link className="btn btn--secondary btn--small" to={`/browse?category=${value}`}>{label}</Link></li>
            ))}
          </ul>
        </section>
      </div>
    </>
  );
}
