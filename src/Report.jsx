import { useState } from 'react';

const COLS = ['lender', 'number', 'type', 'status', 'balance', 'youClosed', 'mine', 'markedLate', 'dueDate', 'paidDate'];
const TEMPLATE = COLS.join(',') + '\nExample Bank,1234,Credit card,Active,0,yes,yes,no,,\n';

export function parseCsv(text) {
  const [head, ...lines] = text.trim().split(/\r?\n/);
  const names = head.split(',').map(s => s.trim());
  if (!COLS.every(c => names.includes(c))) throw new Error('Columns do not match the template.');
  return lines.filter(l => l.trim()).slice(0, 30).map((line, i) => {
    const v = line.split(',').map(s => s.trim()), r = { id: `r${Date.now()}-${i}` };
    COLS.forEach(c => r[c] = v[names.indexOf(c)] ?? '');
    for (const c of ['youClosed', 'mine', 'markedLate']) r[c] = /^(yes|true|1)$/i.test(r[c]);
    r.balance = Math.max(0, Number(r.balance) || 0);
    r.status = /closed/i.test(r.status) ? 'Closed' : 'Active';
    return r;
  });
}

export default function Report({ profile, set }) {
  const [msg, setMsg] = useState('');
  const edit = (i, k, v) => set('report', profile.report.map((r, j) => j === i ? { ...r, [k]: v } : r));
  const load = async e => {
    const file = e.target.files[0];
    e.target.value = '';
    if (!file) return;
    try { const rows = parseCsv(await file.text()); set('report', rows); setMsg(`${rows.length} account(s) loaded.`); }
    catch (x) { setMsg(x.message); }
  };
  return <article>
    <h3>Accounts on my report</h3>
    <p className="muted">Copy each account from your credit report, then tick what is true. We check for mismatches automatically. Dates are year-month-day. Do not use commas inside a value.</p>
    <div className="row">
      <label>Import CSV<input type="file" accept=".csv,text/csv" onChange={load} /></label>
      <a href={'data:text/csv;charset=utf-8,' + encodeURIComponent(TEMPLATE)} download="report-template.csv">Download template</a>
      <span role="status">{msg}</span>
    </div>
    {profile.report.map((r, i) => <fieldset className="row" key={r.id}>
      <label>Lender<input value={r.lender} onChange={e => edit(i, 'lender', e.target.value)} /></label>
      <label>Account ending<input value={r.number} onChange={e => edit(i, 'number', e.target.value)} /></label>
      <label>Report shows<select value={r.status} onChange={e => edit(i, 'status', e.target.value)}><option>Active</option><option>Closed</option></select></label>
      <label>Balance shown (₹)<input type="number" min="0" value={r.balance} onChange={e => edit(i, 'balance', Math.max(0, +e.target.value))} /></label>
      {[['mine', 'This is my account'], ['youClosed', 'I closed it'], ['markedLate', 'Marked late']].map(([k, label]) =>
        <label className="check" key={k}><input type="checkbox" checked={r[k]} onChange={e => edit(i, k, e.target.checked)} /> {label}</label>)}
      {r.markedLate && [['dueDate', 'Due date'], ['paidDate', 'Date I paid']].map(([k, label]) =>
        <label key={k}>{label}<input type="date" value={r[k]} onChange={e => edit(i, k, e.target.value)} /></label>)}
      <button onClick={() => set('report', profile.report.filter(x => x.id !== r.id))}>Remove</button>
    </fieldset>)}
    {profile.report.length < 30 && <button onClick={() => set('report', [...profile.report, { id: 'r' + Date.now(), lender: '', number: '', type: 'Credit card', status: 'Active', balance: 0, mine: true, youClosed: false, markedLate: false, dueDate: '', paidDate: '' }])}>Add an account</button>}
  </article>;
}
