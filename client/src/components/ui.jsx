import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { AlertCircle, CheckCircle2, ChevronLeft, ChevronRight, Eye, EyeOff } from 'lucide-react';

export function Alert({ kind = 'error', children }) {
  if (!children) return null;
  const Icon = kind === 'error' ? AlertCircle : CheckCircle2;
  return (
    <div className={`alert alert--${kind}`} role={kind === 'error' ? 'alert' : 'status'}>
      <Icon size={18} aria-hidden="true" />
      <div>{children}</div>
    </div>
  );
}

export function Badge({ tone = 'neutral', children }) {
  return <span className={`badge badge--${tone}`}>{children}</span>;
}

// Label, control, hint, and error wired together for screen readers.
export function Field({ label, id, error, hint, as: Tag = 'input', children, ...props }) {
  const describedBy = [hint && `${id}-hint`, error && `${id}-error`].filter(Boolean).join(' ') || undefined;
  return (
    <div className="field">
      <label htmlFor={id}>{label}</label>
      {hint && <p className="field__hint" id={`${id}-hint`}>{hint}</p>}
      <Tag id={id} name={id} aria-invalid={error ? 'true' : undefined} aria-describedby={describedBy} {...props}>{children}</Tag>
      {error && <p className="field__error" id={`${id}-error`}>{error}</p>}
    </div>
  );
}

export function EmptyState({ icon: Icon, title, children, action }) {
  return (
    <div className="empty">
      {Icon && <Icon size={36} aria-hidden="true" />}
      <h3>{title}</h3>
      <p>{children}</p>
      {action}
    </div>
  );
}

export function Pagination({ page, pages, onChange }) {
  if (pages <= 1) return null;
  return (
    <nav className="pagination" aria-label="Pagination">
      <button className="btn btn--secondary" disabled={page <= 1} onClick={() => onChange(page - 1)}><ChevronLeft size={16} aria-hidden="true" />Previous</button>
      <span>Page {page} of {pages}</span>
      <button className="btn btn--secondary" disabled={page >= pages} onClick={() => onChange(page + 1)}>Next<ChevronRight size={16} aria-hidden="true" /></button>
    </nav>
  );
}

export function ItemCard({ item, imageSrc }) {
  const [label, tone] = ITEM_TONES[item.status] || ['', 'neutral'];
  return (
    <article className="card item-card">
      <Link to={`/items/${item.id}`} className="item-card__image" aria-label={`View ${item.title}`}>
        {item.images[0] && <img src={imageSrc(item.images[0].url)} alt={`${item.title}, photo uploaded by the owner`} loading="lazy" />}
      </Link>
      <div className="item-card__body">
        <Badge tone={tone}>{label}</Badge>
        <h3><Link to={`/items/${item.id}`}>{item.title}</Link></h3>
        <p className="muted">{item.campus} · up to {item.maxLoanDays} {item.maxLoanDays === 1 ? 'day' : 'days'}</p>
      </div>
    </article>
  );
}
const ITEM_TONES = { available: ['Available', 'success'], reserved: ['Reserved', 'kraft'], borrowed: ['On loan', 'neutral'], unavailable: ['Paused', 'neutral'] };

export function PageTitle({ children }) {
  // Keeps document.title and the visible heading in sync for screen reader users.
  if (typeof document !== 'undefined') document.title = `${children} | BorrowBox`;
  return <h1 className="page-title">{children}</h1>;
}

export function fieldErrors(error) {
  const map = {};
  (error?.details || []).forEach((d) => { if (d.field && !map[d.field]) map[d.field] = d.message; });
  return map;
}

// Password input with a show/hide control. The value stays in React state and is submitted exactly as before:
// toggling only changes the input type, so nothing is cleared, stored, logged, or sent anywhere.
export function PasswordField({ label, id, error, hint, ...props }) {
  const [shown, setShown] = useState(false);
  const describedBy = [hint && `${id}-hint`, error && `${id}-error`].filter(Boolean).join(' ') || undefined;
  // If the tab is hidden or switched away from, hide the password again.
  useEffect(() => {
    const hide = () => { if (document.visibilityState !== 'visible') setShown(false); };
    document.addEventListener('visibilitychange', hide);
    return () => document.removeEventListener('visibilitychange', hide);
  }, []);
  return (
    <div className="field">
      <label htmlFor={id}>{label}</label>
      {hint && <p className="field__hint" id={`${id}-hint`}>{hint}</p>}
      <div className="password-wrap">
        <input id={id} name={id} type={shown ? 'text' : 'password'} spellCheck={false} autoCapitalize="none" autoCorrect="off"
          aria-invalid={error ? 'true' : undefined} aria-describedby={describedBy} {...props} />
        <button type="button" className="password-toggle" onClick={() => setShown((s) => !s)}
          aria-pressed={shown} aria-controls={id} aria-label={shown ? 'Hide password' : 'Show password'}>
          {shown ? <EyeOff size={20} aria-hidden="true" /> : <Eye size={20} aria-hidden="true" />}
        </button>
      </div>
      {error && <p className="field__error" id={`${id}-error`}>{error}</p>}
    </div>
  );
}
