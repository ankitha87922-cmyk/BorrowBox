import { useCallback, useEffect, useRef, useState } from 'react';
import { Send } from 'lucide-react';
import { api } from '../lib/api.js';
import { Alert } from './ui.jsx';

const MAX = 1000;
const POLL_MS = 5000;

// Private chat for one approved transaction. Message text is rendered as plain text by React (never as HTML).
export default function Chat({ requestId, canSend }) {
  const [messages, setMessages] = useState(null);
  const [error, setError] = useState('');
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const [sendable, setSendable] = useState(canSend);
  const last = useRef(null);
  const endRef = useRef(null);

  const load = useCallback(async (initial) => {
    try {
      const d = await api(`/requests/${requestId}/messages${!initial && last.current ? `?after=${last.current}` : ''}`);
      setSendable(d.canSend);
      setMessages((prev) => {
        const next = initial || !prev ? d.messages : [...prev, ...d.messages.filter((m) => !prev.some((p) => p.id === m.id))];
        last.current = next.length ? next[next.length - 1].id : null;
        return next;
      });
      setError('');
    } catch (e) { if (initial) setError(e.message); }
  }, [requestId]);

  useEffect(() => {
    load(true);
    const tick = () => { if (document.visibilityState === 'visible') load(false); };
    const t = setInterval(tick, POLL_MS);
    return () => clearInterval(t);
  }, [load]);
  useEffect(() => { endRef.current?.scrollIntoView({ block: 'nearest' }); }, [messages?.length]);

  async function send(e) {
    e.preventDefault();
    if (!text.trim()) return;
    setBusy(true); setError('');
    try {
      const d = await api(`/requests/${requestId}/messages`, { method: 'POST', body: { body: text } });
      setMessages((prev) => { const next = [...(prev || []), d.message]; last.current = d.message.id; return next; });
      setText('');
    } catch (err) { setError(err.message); } finally { setBusy(false); }
  }

  return (
    <section className="card card--pad" aria-labelledby="chat-h">
      <h2 id="chat-h" style={{ fontSize: 'var(--text-xl)' }}>Messages</h2>
      <p className="muted">Private between you and the other student. Use it to agree on pickup time, handover, and return. Do not share passwords or payment details.</p>
      <Alert>{error}</Alert>
      <div className="chat" role="log" aria-live="polite" aria-label="Conversation" tabIndex={0}>
        {messages === null && !error && <p className="muted">Loading messages...</p>}
        {messages?.length === 0 && <p className="muted">No messages yet. Say hello and suggest a time to meet.</p>}
        {messages?.map((m) => (
          <div key={m.id} className={`bubble ${m.mine ? 'bubble--mine' : ''}`}>
            <p className="bubble__meta"><strong>{m.mine ? 'You' : m.sender.name}</strong> · <time dateTime={m.createdAt}>{new Date(m.createdAt).toLocaleString([], { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })}</time></p>
            <p className="bubble__text">{m.body}</p>
          </div>
        ))}
        <div ref={endRef} />
      </div>
      {sendable ? (
        <form onSubmit={send} className="chat__form">
          <label htmlFor="chat-input" className="visually-hidden">Write a message</label>
          <textarea id="chat-input" value={text} onChange={(e) => setText(e.target.value)} maxLength={MAX} rows={2} placeholder="Write a message"
            onKeyDown={(e) => { if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) send(e); }} />
          <div className="row row--between">
            <span className="muted" aria-live="polite">{text.length}/{MAX}</span>
            <button className="btn" type="submit" disabled={busy || !text.trim()}><Send size={16} aria-hidden="true" />Send</button>
          </div>
        </form>
      ) : <p className="muted">This conversation is closed. You can read it until it is automatically deleted 90 days after the transaction ends.</p>}
    </section>
  );
}
