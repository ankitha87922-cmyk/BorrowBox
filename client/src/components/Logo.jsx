// BorrowBox wordmark with a simple box mark. Used in the header, footer, and loading screen.
export default function Logo({ size = 28, showWordmark = true }) {
  return (
    <span style={{ display: 'inline-flex', alignItems: 'center', gap: '0.5rem' }}>
      <svg width={size} height={size} viewBox="0 0 64 64" aria-hidden="true" focusable="false">
        <rect width="64" height="64" rx="8" fill="#0F4C4F" />
        <path d="M14 26 32 17l18 9v21l-18 9-18-9z" fill="#C58A3F" />
        <path d="M14 26 32 35l18-9" fill="none" stroke="#0F4C4F" strokeWidth="3" strokeLinejoin="round" />
        <path d="M32 35v21" stroke="#0F4C4F" strokeWidth="3" />
        <path d="M23 21.5 41 30.5" stroke="#0F4C4F" strokeWidth="3" />
      </svg>
      {showWordmark && (
        <span
          style={{
            fontFamily: 'var(--font-heading)',
            fontWeight: 700,
            fontSize: `${size * 0.8}px`,
            letterSpacing: '-0.01em',
            color: 'var(--color-ink)',
          }}
        >
          Borrow<span style={{ color: 'var(--color-kraft-text)' }}>Box</span>
        </span>
      )}
    </span>
  );
}
