import { useEffect } from 'react';
import { Link } from 'react-router-dom';
import { PackageOpen } from 'lucide-react';

export default function NotFound() {
  useEffect(() => { document.title = 'Page not found | BorrowBox'; }, []);
  return (
    <section className="container" style={{ paddingBlock: 'var(--space-16)' }}>
      <PackageOpen size={48} color="var(--color-kraft-text)" aria-hidden="true" />
      <h1 style={{ marginTop: 'var(--space-4)' }}>This page is empty</h1>
      <p>The page you asked for does not exist or has moved. Check the address, or go back to the start.</p>
      <Link className="btn" to="/">Go to home page</Link>
    </section>
  );
}
