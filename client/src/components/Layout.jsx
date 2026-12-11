import { useEffect, useState } from 'react';
import { Link, NavLink, Outlet, useNavigate } from 'react-router-dom';
import { Bell, LogOut } from 'lucide-react';
import { api } from '../lib/api.js';
import Logo from './Logo.jsx';
import { useAuth } from '../context/AuthContext.jsx';

export default function Layout() {
  const { user, logout } = useAuth();
  const navigate = useNavigate();
  const [unread, setUnread] = useState(0);

  // Unread count: database-backed, refreshed every 30 seconds while the tab is visible, and right after the person acts on notifications.
  useEffect(() => {
    if (!user) { setUnread(0); return undefined; }
    let stopped = false;
    const refresh = () => {
      if (document.visibilityState !== 'visible') return;
      api('/notifications/unread-count').then((d) => { if (!stopped) setUnread(d.unread); }).catch(() => {});
    };
    refresh();
    const timer = setInterval(refresh, 30000);
    document.addEventListener('visibilitychange', refresh);
    window.addEventListener('bb:notifications', refresh);
    return () => { stopped = true; clearInterval(timer); document.removeEventListener('visibilitychange', refresh); window.removeEventListener('bb:notifications', refresh); };
  }, [user]);

  return (
    <>
      <a className="skip-link" href="#main">Skip to main content</a>
      <header className="site-header">
        <div className="container site-header__inner">
          <Link to="/" aria-label="BorrowBox home" style={{ textDecoration: 'none' }}><Logo /></Link>
          <nav aria-label="Main">
            <ul className="nav">
              <li><NavLink to="/browse">Browse items</NavLink></li>
              {user && <li><NavLink to="/wanted">Wanted</NavLink></li>}
              <li><NavLink to="/impact">Impact</NavLink></li>
              {user ? (
                <>
                  <li><NavLink to="/dashboard">Dashboard</NavLink></li>
                  <li><NavLink to="/items/new">List an item</NavLink></li>
                  <li>
                    <NavLink to="/notifications" aria-label={unread ? `Notifications, ${unread} unread` : 'Notifications'}>
                      <Bell size={16} aria-hidden="true" style={{ verticalAlign: '-3px', marginRight: 4 }} />Notifications
                      {unread > 0 && <span className="count-badge" aria-hidden="true">{unread > 99 ? '99+' : unread}</span>}
                    </NavLink>
                  </li>
                  <li><NavLink to="/account">Account</NavLink></li>
                  {user.role === 'admin' && <li><NavLink to="/admin">Admin</NavLink></li>}
                  <li>
                    <button type="button" onClick={async () => { await logout(); navigate('/'); }}>
                      <LogOut size={16} aria-hidden="true" style={{ verticalAlign: '-3px', marginRight: 4 }} />Log out
                    </button>
                  </li>
                </>
              ) : (
                <>
                  <li><NavLink to="/login">Log in</NavLink></li>
                  <li><Link className="btn" to="/register">Create account</Link></li>
                </>
              )}
            </ul>
          </nav>
        </div>
      </header>
      <main id="main" tabIndex={-1}><Outlet /></main>
      <footer className="site-footer">
        <div className="container site-footer__inner">
          <Logo size={22} />
          <nav aria-label="Legal">
            <ul className="nav">
              <li><Link to="/privacy">Privacy Policy</Link></li>
              <li><Link to="/terms">Terms and Conditions</Link></li>
            </ul>
          </nav>
        </div>
      </footer>
    </>
  );
}
