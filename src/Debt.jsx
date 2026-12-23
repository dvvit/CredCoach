const inr = n => '₹' + Math.round(n).toLocaleString('en-IN');
const span = m => m < 12 ? `${m} month(s)` : `${Math.floor(m / 12)} yr ${m % 12} mo`;

export default function Debt({ profile, set, debt, setMonthly }) {
  const edit = (list, i, k, v) => set(list, profile[list].map((x, j) => j === i ? { ...x, [k]: v } : x));
  const a = debt.avalanche, s = debt.snowball;
  const rows = [...profile.cards.map((c, i) => ['cards', i, c]), ...profile.loans.map((c, i) => ['loans', i, c])];
  if (!debt.total) return <article><p>You have no outstanding debt. Well done.</p></article>;
  return <>
    <article>
      <label>I can pay every month (₹)
        <input type="number" min="0" value={debt.budget} onChange={e => setMonthly(Math.max(0, +e.target.value))} /></label>
      {!a.ok ? <p className="down" role="alert">{a.reason} You need at least {inr(a.needed)} for the minimums. If you cannot manage that, speak to your lender before you miss a payment.</p> : <>
        <p className="lead">Debt free in <b>{span(a.months)}</b>, paying about <b>{inr(a.interest)}</b> in interest.</p>
        <p>Pay the minimum on everything, and put all the rest on one debt at a time in this order:</p>
        <ol>{a.order.map(o => <li key={o.id}><b>{o.name}</b>, cleared in month {o.month}</li>)}</ol>
        <div className="chart" aria-label="Debt remaining over time">{a.balances.filter((_, i) => i % Math.ceil(a.balances.length / 8) === 0 || i === a.balances.length - 1).map((b, i) =>
          <div key={i}><small>{Math.round(b / 1000)}k</small><i style={{ height: b / a.balances[0] * 100 + '%' }} /></div>)}</div>
        <p className="muted">Debt remaining, from today to zero.</p>
      </>}
    </article>
    {a.ok && s.ok && <div className="grid section">
      <div className="box pick"><h3>Highest interest first (recommended)</h3><strong>{inr(a.interest)}</strong><p>interest, {span(a.months)}</p></div>
      <div className="box"><h3>Smallest balance first</h3><strong>{inr(s.interest)}</strong><p>interest, {span(s.months)}</p></div>
    </div>}
    <article className="section">
      <h3>My debts</h3>
      {rows.map(([list, i, d]) => <div className="row" key={d.id}>
        <b className="wide">{d.name}</b>
        {[['balance', 'Owed (₹)'], ['apr', 'Interest % a year'], ['min', 'Minimum (₹)']].map(([k, label]) =>
          <label key={k}>{label}<input type="number" min="0" value={d[k] ?? 0} onChange={e => edit(list, i, k, Math.max(0, +e.target.value))} /></label>)}
        {list === 'loans' && <button onClick={() => set('loans', profile.loans.filter(x => x.id !== d.id))}>Remove</button>}
      </div>)}
      {profile.loans.length < 10 && <button onClick={() => set('loans', [...profile.loans, { id: 'l' + Date.now(), name: `Loan ${profile.loans.length + 1}`, balance: 50000, apr: 14, min: 2500, dueDay: 5 }])}>Add a loan</button>}
      <p className="muted">Check your statements for the real rate and minimum. This assumes monthly interest, a fixed minimum and no new spending.</p>
    </article>
  </>;
}
