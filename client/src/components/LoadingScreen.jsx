import Logo from './Logo.jsx';

export default function LoadingScreen({ label = 'Loading BorrowBox' }) {
  return (
    <div
      role="status"
      aria-live="polite"
      style={{ minHeight: '60vh', display: 'grid', placeItems: 'center', gap: 'var(--space-4)', alignContent: 'center' }}
    >
      <Logo size={40} />
      <div className="spinner" aria-hidden="true" />
      <span className="visually-hidden">{label}</span>
      <style>{`
        .spinner { width: 24px; height: 24px; border: 3px solid var(--color-line); border-top-color: var(--color-primary); border-radius: 50%; animation: bb-spin 0.8s linear infinite; }
        @keyframes bb-spin { to { transform: rotate(360deg); } }
      `}</style>
    </div>
  );
}
