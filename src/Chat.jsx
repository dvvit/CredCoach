import { useEffect, useRef, useState } from 'react';
const API_URL = import.meta.env.VITE_API_URL || '';
const IDEAS = ['How can I improve my score?', 'How much should I pay?', 'Should I close an old card?'];

export default function Chat({ profile }) {
  const [open, setOpen] = useState(false);
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const [log, setLog] = useState([{ who: 'bot', text: 'Hi! Ask me anything about your credit score.' }]);
  const end = useRef(null);
  useEffect(() => { end.current?.scrollIntoView({ block: 'nearest' }); }, [log, open]);

  async function ask(message) {
    if (!message.trim() || busy) return;
    setText(''); setBusy(true);
    setLog(l => [...l, { who: 'me', text: message }]);
    let answer;
    try {
      const r = await fetch(`${API_URL}/api/chat`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ message, profile }) });
      const j = await r.json();
      answer = { who: 'bot', text: r.ok ? j.text : j.error, ai: j.source === 'ai' };
    } catch { answer = { who: 'bot', text: 'I cannot reach the server right now.' }; }
    setLog(l => [...l, answer]); setBusy(false);
  }

  if (!open) return <button className="fab primary" onClick={() => setOpen(true)}>Ask CredCoach</button>;
  return (
    <section className="chat" aria-label="CredCoach chat">
      <div className="chat-head"><b>Ask CredCoach</b><button onClick={() => setOpen(false)}>Close</button></div>
      <div className="chat-log" aria-live="polite">
        {log.map((m, i) => <p key={i} className={m.who}>{m.text}{m.ai && <small>AI answer, check important details</small>}</p>)}
        {busy && <p className="bot">Typing…</p>}
        <div ref={end} />
      </div>
      <div className="chips">{IDEAS.map(q => <button key={q} disabled={busy} onClick={() => ask(q)}>{q}</button>)}</div>
      <form onSubmit={e => { e.preventDefault(); ask(text); }}>
        <input aria-label="Your question" placeholder="Type your question" maxLength="500" value={text} onChange={e => setText(e.target.value)} />
        <button className="primary" disabled={busy}>Send</button>
      </form>
    </section>
  );
}
