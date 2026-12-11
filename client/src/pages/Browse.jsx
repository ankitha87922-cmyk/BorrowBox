import { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { SearchX } from 'lucide-react';
import { api, imageSrc } from '../lib/api.js';
import { CATEGORIES, CONDITIONS } from '../lib/format.js';
import { Alert, EmptyState, Field, ItemCard, PageTitle, Pagination } from '../components/ui.jsx';

export default function Browse() {
  const [params, setParams] = useSearchParams();
  const [text, setText] = useState(params.get('q') || '');
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const query = params.toString();

  useEffect(() => {
    setData(null); setError('');
    api(`/items?${query}`).then(setData).catch((e) => setError(e.message));
  }, [query]);

  function setParam(key, value) {
    const next = new URLSearchParams(params);
    if (value) next.set(key, value); else next.delete(key);
    if (key !== 'page') next.delete('page');
    setParams(next);
  }

  const hasFilters = ['q', 'category', 'condition', 'campus', 'availability'].some((k) => params.get(k));

  return (
    <div className="container page">
      <PageTitle>Browse items</PageTitle>
      <form className="card filters" role="search" onSubmit={(e) => { e.preventDefault(); setParam('q', text.trim()); }}>
        <Field id="q" label="Search" type="search" value={text} onChange={(e) => setText(e.target.value)} placeholder="Title or description" maxLength={60} />
        <Field id="category" label="Category" as="select" value={params.get('category') || ''} onChange={(e) => setParam('category', e.target.value)}>
          <option value="">All categories</option>
          {CATEGORIES.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
        </Field>
        <Field id="condition" label="Condition" as="select" value={params.get('condition') || ''} onChange={(e) => setParam('condition', e.target.value)}>
          <option value="">Any condition</option>
          {CONDITIONS.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
        </Field>
        <Field key={params.get('campus') || ''} id="campus" label="Campus" type="text" defaultValue={params.get('campus') || ''} onBlur={(e) => setParam('campus', e.target.value.trim())} placeholder="Any campus" maxLength={100} />
        <Field id="availability" label="Availability" as="select" value={params.get('availability') || 'all'} onChange={(e) => setParam('availability', e.target.value === 'all' ? '' : e.target.value)}>
          <option value="all">All items</option>
          <option value="available">Available now</option>
        </Field>
        <Field id="sort" label="Sort by" as="select" value={params.get('sort') || 'newest'} onChange={(e) => setParam('sort', e.target.value === 'newest' ? '' : e.target.value)}>
          <option value="newest">Newest first</option>
          <option value="oldest">Oldest first</option>
          <option value="title">Title A to Z</option>
        </Field>
        <button className="btn" type="submit">Search</button>
      </form>

      <Alert>{error}</Alert>
      {!data && !error && <p className="muted" role="status">Loading items...</p>}
      {data && (
        <>
          <p className="muted" role="status">{data.total} {data.total === 1 ? 'item' : 'items'} found</p>
          {data.items.length === 0 ? (
            <EmptyState icon={SearchX} title={hasFilters ? 'No items match these filters' : 'No items have been listed yet'}
              action={hasFilters ? <button className="btn btn--secondary" onClick={() => { setText(''); setParams({}); }}>Clear filters</button> : null}>
              {hasFilters ? 'Try a different search or remove a filter.' : 'Check back soon, or list an item yourself.'}
            </EmptyState>
          ) : (
            <div className="grid">{data.items.map((i) => <ItemCard key={i.id} item={i} imageSrc={imageSrc} />)}</div>
          )}
          <Pagination page={data.page} pages={data.pages} onChange={(p) => setParam('page', String(p))} />
        </>
      )}
    </div>
  );
}
