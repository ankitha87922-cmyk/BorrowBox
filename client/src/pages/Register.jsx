import { useState } from 'react';
import { Link, Navigate, useNavigate } from 'react-router-dom';
import { Alert, Field, PageTitle, PasswordField, fieldErrors } from '../components/ui.jsx';
import { useAuth } from '../context/AuthContext.jsx';

export default function Register() {
  const { user, register } = useAuth();
  const navigate = useNavigate();
  const [form, setForm] = useState({ name: '', email: '', campus: '', password: '', acceptTerms: false });
  const [error, setError] = useState({ message: '', fields: {} });
  const [busy, setBusy] = useState(false);
  if (user) return <Navigate to="/dashboard" replace />;
  const set = (k) => (e) => setForm({ ...form, [k]: e.target.type === 'checkbox' ? e.target.checked : e.target.value });

  async function submit(e) {
    e.preventDefault(); setBusy(true); setError({ message: '', fields: {} });
    try { await register(form); navigate('/dashboard', { replace: true }); }
    catch (err) { setError({ message: err.message, fields: fieldErrors(err) }); } finally { setBusy(false); }
  }

  return (
    <div className="container page form-narrow">
      <PageTitle>Create your account</PageTitle>
      <form onSubmit={submit} noValidate>
        <Alert>{error.message}</Alert>
        <Field id="name" label="Full name" type="text" autoComplete="name" value={form.name} onChange={set('name')} error={error.fields.name} required />
        <Field id="email" label="Email address" type="email" autoComplete="email" value={form.email} onChange={set('email')} error={error.fields.email} required />
        <Field id="campus" label="Campus" type="text" value={form.campus} onChange={set('campus')} error={error.fields.campus} hint="The campus you share and borrow items on." required />
        <PasswordField id="password" label="Password" autoComplete="new-password" value={form.password} onChange={set('password')} error={error.fields.password} hint="At least 10 characters, with a letter and a number. Avoid common passwords and your own name or email." required />
        <div className="field">
          <div className="check">
            <input id="acceptTerms" type="checkbox" checked={form.acceptTerms} onChange={set('acceptTerms')} aria-invalid={error.fields.acceptTerms ? 'true' : undefined} aria-describedby={error.fields.acceptTerms ? 'acceptTerms-error' : undefined} />
            <label htmlFor="acceptTerms" style={{ fontWeight: 400 }}>
              I have read and accept the <Link to="/terms" target="_blank" rel="noopener">Terms and Conditions</Link> and the <Link to="/privacy" target="_blank" rel="noopener">Privacy Policy</Link>.
            </label>
          </div>
          {error.fields.acceptTerms && <p className="field__error" id="acceptTerms-error">{error.fields.acceptTerms}</p>}
        </div>
        <button className="btn" type="submit" disabled={busy}>{busy ? 'Creating account...' : 'Create account'}</button>
      </form>
      <p style={{ marginTop: 'var(--space-6)' }}>Already registered? <Link to="/login">Log in</Link></p>
    </div>
  );
}
