import { useState } from 'react';
import { Link, Navigate, useLocation, useNavigate } from 'react-router-dom';
import { Alert, Field, PageTitle, PasswordField, fieldErrors } from '../components/ui.jsx';
import { useAuth } from '../context/AuthContext.jsx';

export default function Login() {
  const { user, login } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const [form, setForm] = useState({ email: '', password: '' });
  const [error, setError] = useState({ message: '', fields: {} });
  const [busy, setBusy] = useState(false);
  const to = location.state?.from || '/dashboard';
  if (user) return <Navigate to={to} replace />;

  async function submit(e) {
    e.preventDefault(); setBusy(true); setError({ message: '', fields: {} });
    try { await login(form.email, form.password); navigate(to, { replace: true }); }
    catch (err) { setError({ message: err.message, fields: fieldErrors(err) }); } finally { setBusy(false); }
  }

  return (
    <div className="container page form-narrow">
      <PageTitle>Log in</PageTitle>
      <form onSubmit={submit} noValidate>
        <Alert>{error.message}</Alert>
        <Field id="email" label="Email address" type="email" autoComplete="email" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} error={error.fields.email} required />
        <PasswordField id="password" label="Password" autoComplete="current-password" value={form.password} onChange={(e) => setForm({ ...form, password: e.target.value })} error={error.fields.password} required />
        <button className="btn" type="submit" disabled={busy}>{busy ? 'Logging in...' : 'Log in'}</button>
      </form>
      <p style={{ marginTop: 'var(--space-6)' }}>New to BorrowBox? <Link to="/register">Create an account</Link></p>
    </div>
  );
}
