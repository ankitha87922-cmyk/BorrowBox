import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { api } from '../lib/api.js';
import { Alert, Field, PageTitle, PasswordField, fieldErrors } from '../components/ui.jsx';
import { useAuth } from '../context/AuthContext.jsx';

export default function Account() {
  const { user, setUser } = useAuth();
  const navigate = useNavigate();
  const [profile, setProfile] = useState({ name: user.name, campus: user.campus });
  const [pw, setPw] = useState({ currentPassword: '', newPassword: '' });
  const [del, setDel] = useState({ open: false, password: '' });
  const [msg, setMsg] = useState({ profile: null, pw: null, del: null });
  const note = (key, kind, text, fields = {}) => setMsg((m) => ({ ...m, [key]: { kind, text, fields } }));

  async function saveProfile(e) {
    e.preventDefault();
    try { const d = await api('/auth/me', { method: 'PATCH', body: profile }); setUser(d.user); note('profile', 'success', 'Profile saved.'); }
    catch (err) { note('profile', 'error', err.message, fieldErrors(err)); }
  }
  async function changePassword(e) {
    e.preventDefault();
    try { await api('/auth/me/password', { method: 'PATCH', body: pw }); setPw({ currentPassword: '', newPassword: '' }); note('pw', 'success', 'Password changed. Other devices have been signed out.'); }
    catch (err) { note('pw', 'error', err.message, fieldErrors(err)); }
  }
  async function deleteAccount(e) {
    e.preventDefault();
    try { await api('/auth/me', { method: 'DELETE', body: { password: del.password } }); setUser(null); navigate('/'); }
    catch (err) { note('del', 'error', err.message); }
  }
  const m = (k) => msg[k] && <Alert kind={msg[k].kind}>{msg[k].text}</Alert>;

  return (
    <div className="container page form-wide">
      <PageTitle>Account</PageTitle>
      <section className="card card--pad" aria-labelledby="profile-h">
        <h2 id="profile-h" style={{ fontSize: 'var(--text-xl)' }}>Profile</h2>
        <p className="muted">Email: {user.email}</p>
        <form onSubmit={saveProfile} noValidate>
          {m('profile')}
          <Field id="name" label="Full name" type="text" value={profile.name} onChange={(e) => setProfile({ ...profile, name: e.target.value })} error={msg.profile?.fields?.name} />
          <Field id="campus" label="Campus" type="text" value={profile.campus} onChange={(e) => setProfile({ ...profile, campus: e.target.value })} error={msg.profile?.fields?.campus} />
          <button className="btn" type="submit">Save profile</button>
        </form>
      </section>

      <section className="card card--pad" style={{ marginTop: 'var(--space-6)' }} aria-labelledby="pw-h">
        <h2 id="pw-h" style={{ fontSize: 'var(--text-xl)' }}>Change password</h2>
        <form onSubmit={changePassword} noValidate>
          {m('pw')}
          <PasswordField id="currentPassword" label="Current password" autoComplete="current-password" value={pw.currentPassword} onChange={(e) => setPw({ ...pw, currentPassword: e.target.value })} />
          <PasswordField id="newPassword" label="New password" autoComplete="new-password" value={pw.newPassword} onChange={(e) => setPw({ ...pw, newPassword: e.target.value })} hint="At least 10 characters, with a letter and a number. Avoid common passwords and your own name or email." error={msg.pw?.fields?.newPassword} />
          <button className="btn" type="submit">Change password</button>
        </form>
      </section>

      <section className="card card--pad" style={{ marginTop: 'var(--space-6)' }} aria-labelledby="del-h">
        <h2 id="del-h" style={{ fontSize: 'var(--text-xl)' }}>Delete account</h2>
        <p>This permanently deletes your profile, your listings and their photos, and your request history. You cannot delete your account while you have an approved or active loan.</p>
        {!del.open ? <button type="button" className="btn btn--danger" onClick={() => setDel({ ...del, open: true })}>Delete my account</button> : (
          <form onSubmit={deleteAccount} noValidate>
            {m('del')}
            <PasswordField id="deletePassword" label="Enter your password to confirm" autoComplete="current-password" value={del.password} onChange={(e) => setDel({ ...del, password: e.target.value })} />
            <div className="row">
              <button className="btn btn--danger" type="submit">Permanently delete</button>
              <button type="button" className="btn btn--secondary" onClick={() => setDel({ open: false, password: '' })}>Cancel</button>
            </div>
          </form>
        )}
      </section>
    </div>
  );
}
