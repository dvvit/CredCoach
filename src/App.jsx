import { useEffect, useState } from 'react';
import Chat from './Chat.jsx';
import Debt from './Debt.jsx';
import Reminders, { when } from './Reminders.jsx';
import Report from './Report.jsx';

const API_URL = import.meta.env.VITE_API_URL || '';
const inr = n => '₹' + Math.round(n).toLocaleString('en-IN');
const pct = n => Math.round(n * 100) + '%';
const day = s => new Date(s + 'T00:00:00').toLocaleDateString('en-IN', { day: 'numeric', month: 'long' });
const TABS = ['Home', 'My plan', 'Pay my cards', 'My goal', 'Debt planner', 'Reminders', 'Before I buy', 'Home loan', 'Report check', 'My details'];
const MINE = { id: 'me', name: 'Me', story: 'My own details', latePayments12m: 0, enquiries6m: 0, oldestAccountYears: 2,
  hasSecuredLoan: false, cards: [{ id: 'm1', name: 'My card', limit: 100000, balance: 40000, apr: 42, min: 2000, dueDay: 5 }], accounts: [], loans: [], report: [], paid: {} };
const complete = p => p && { ...MINE, ...p };
const HELP = {
  'Home': 'Where you stand today and what to do next.',
  'Pay my cards': 'Enter what you can pay. We split it across your cards.',
  'My goal': 'Pick a target score and follow the steps.',
  'Before I buy': 'Planning a purchase? See which card hurts your score least.',
  'My plan': 'Our recommendations for you, most urgent first.',
  'Home loan': 'What a better score could be worth in rupees.',
  'Report check': 'We look for likely errors and write the complaint for you.',
  'Debt planner': 'The fastest, cheapest way out of your debts.',
  'Reminders': 'Never miss a due date.',
  'My details': 'Replace the sample numbers with your own. They are saved in this browser and sent to this app. If AI chat is switched on, a summary goes to Anthropic.'
};
const verdict = s => s >= 750 ? 'Good. Lenders are likely to view this well.' : s >= 650 ? 'Fair. There is clear room to improve.' : 'Weak. Start with the first step below.';
const saved = () => { try { return JSON.parse(localStorage.getItem('credcoach2') || localStorage.getItem('credcoach')) || {}; } catch { return {}; } };

function Gauge({ score }) {
  const f = (score - 300) / 600;
  return (
    <svg viewBox="0 0 220 128" className="gauge" role="img" aria-label={`Estimated score ${score} out of 900`}>
      <path d="M20 110 A90 90 0 0 1 200 110" pathLength="100" className="track" />
      <path d="M20 110 A90 90 0 0 1 200 110" pathLength="100" className="fill" strokeDasharray={`${f * 100} 100`} />
      <text x="110" y="96" className="big">{score}</text>
      <text x="110" y="118" className="small">estimated, 300 to 900</text>
    </svg>
  );
}

function Range({ label, value, set, min = 0, max, step = 1, show = v => v }) {
  return (
    <label className="range">
      <span>{label}<b>{show(value)}</b></span>
      <input type="range" min={min} max={max} step={step} value={value} onChange={e => set(+e.target.value)} />
    </label>
  );
}

export default function App() {
  const [profiles, setProfiles] = useState([]);
  const [profile, setProfile] = useState(saved().profile?.id === 'me' ? complete(saved().profile) : undefined);
  const [budget, setBudget] = useState(null);
  const [tab, setTab] = useState(TABS[0]);
  const [mine, setMine] = useState(complete(saved().mine) || MINE);
  const [monthly, setMonthly] = useState(null);
  const [target, setTarget] = useState(750);
  const [purchase, setPurchase] = useState(15000);
  const [issue, setIssue] = useState({ lender: '', number: '', flag: '' });
  const [loan, setLoan] = useState({ principal: 5000000, years: 20 });
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const [copied, setCopied] = useState('');

  useEffect(() => {
    fetch(`${API_URL}/api/profiles`).then(r => r.json()).then(list => {
      setProfiles(list);
      setProfile(p => p || list[0]);
    }).catch(() => setError('Cannot reach the server. Is it running?'));
  }, []);

  useEffect(() => {
    if (!profile) return;
    if (profile.id === 'me') setMine(profile);
    const ctl = new AbortController();
    try { localStorage.setItem('credcoach2', JSON.stringify({ profile, mine: profile.id === 'me' ? profile : mine })); } catch {}
    fetch(`${API_URL}/api/analyse`, {
      method: 'POST', signal: ctl.signal, headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ profile, ...(budget !== null && { budget }), ...(monthly !== null && { monthly }), target, purchase, ...loan })
    }).then(async r => {
      const j = await r.json();
      if (!r.ok) throw new Error(j.error);
      setData(j); setError('');
    }).catch(e => e.name !== 'AbortError' && setError(e.message));
    return () => ctl.abort();
  }, [profile, budget, loan, target, purchase, monthly]);

  if (!data || !data.roadmap) return <main><p>{error || 'Loading…'}</p></main>;

  const total = profile.cards.reduce((s, c) => s + c.balance, 0);
  const set = (k, v) => setProfile(p => ({ ...p, [k]: v }));
  const pick = id => (setBudget(null), setMonthly(null), setProfile(id === 'me' ? mine : profiles.find(p => p.id === id)));
  const useMine = () => { setBudget(null); setMonthly(null); setProfile(mine); setTab('My details'); };
  const addIssue = e => { e.preventDefault(); set('accounts', [...profile.accounts, { ...issue, id: String(Date.now()) }]); setIssue({ lender: '', number: '', flag: '' }); };
  const editCard = (i, k, v) => setProfile(p => ({ ...p, cards: p.cards.map((c, j) => j === i ? { ...c, [k]: v } : c) }));
  const worst = data.factors.filter(f => !['age', 'mix'].includes(f.key)).sort((a, b) => b.weight * (1 - b.health) - a.weight * (1 - a.health))[0];
  const copy = async d => {
    try { await navigator.clipboard.writeText(d.letter); setCopied(d.id); } catch { setError('Copy failed. Select the text instead.'); }
  };

  return (
    <div className="shell">
      <aside>
        <h1>Cred<em>Coach</em></h1>
        <nav aria-label="Sections">{TABS.map(t => <button key={t} aria-current={t === tab ? 'page' : undefined} onClick={() => setTab(t)}>{t}</button>)}</nav>
      </aside>
    <main>
      <header>
        <div><h2 className="title">{tab}</h2><p>{HELP[tab]}</p></div>
        <div className="who">
          <label>Showing
            <select value={profile.id} onChange={e => pick(e.target.value)}>
              {profiles.map(p => <option key={p.id} value={p.id}>Sample: {p.name}</option>)}
              <option value="me">My own details</option>
            </select>
          </label>
          {profile.id !== 'me' && <button className="primary" onClick={useMine}>Use my details</button>}
        </div>
      </header>
      {error && <p className="error" role="alert">{error}</p>}

      {tab === 'Home' && <>
        {data.reminders[0]?.daysLeft <= 7 && <p className="alert"><span><b>{data.reminders[0].name}</b> payment is due {when(data.reminders[0].daysLeft)}.</span><button onClick={() => setTab('Reminders')}>View reminders</button></p>}
        <section className="hero">
          <Gauge score={data.score} />
          <div>
            <p className="verdict">{verdict(data.score)}</p>
            <h2>Your next move</h2>
            {data.budget > 0 && total > 0
              ? <p className="lead">Pay <b>{inr(Math.min(data.budget, total))}</b> towards your cards before <b>{day(data.reportingDate)}</b>.</p>
              : <p className="lead">Keep card balances low before <b>{day(data.reportingDate)}</b>.</p>}
            <p>Estimated gain <b className="up">+{data.afterPlan.delta} points</b>. Card limit in use: {pct(data.utilisation)} → {pct(data.afterPlan.utilisation)}.</p>
            <button className="primary" onClick={() => setTab('Pay my cards')}>See which card to pay</button> <button className="ghost" onClick={() => setTab('My plan')}>See my full plan</button>
          </div>
        </section>
        <article>
          <h3>Upcoming bureau reporting dates</h3>
          <ol className="dates">{data.dates.map((d, i) => <li key={d}><b>{day(d)}</b><small>{i ? 'Stay low' : 'Act before this'}</small></li>)}</ol>
        </article>
        <h3 className="section">Why your score is {data.score}</h3>
        <div className="grid">
          {data.factors.map(f => <article key={f.key}>
            <h3>{f.label}<span>{f.health > .75 ? 'Good' : f.health > .45 ? 'Needs work' : 'Weak'}</span></h3>
            <div className="bar"><i style={{ width: pct(f.health), background: f.health > .75 ? 'var(--good)' : f.health > .45 ? 'var(--warn)' : 'var(--bad)' }} /></div>
            <p>{f.detail}</p>
          </article>)}
        </div>
        <p className="muted">Biggest thing you can act on now: {worst.label.toLowerCase()}.</p>
      </>}

      {tab === 'My goal' && <article>
        <Range label="Target score" value={target} set={setTarget} min={600} max={850} step={10} />
        <p className="lead">{data.score >= target ? 'You are already at this target.' : data.roadmap.reachedAt === null
          ? 'This target is not reached within 24 months in our model. Try a lower one.'
          : data.roadmap.reachedAt === 0 ? 'Reachable as soon as the first step is reported.' : `Reachable in about ${data.roadmap.reachedAt} months.`}</p>
        <ol className="road">{data.roadmap.steps.map(s => <li key={s.month} className={s.score >= target ? 'hit' : ''}>
          <div><small>{s.month ? `Month ${s.month}` : 'This week'}</small><h3>{s.title}</h3><p>{s.how}</p></div>
          <strong>{s.score}</strong>
        </li>)}</ol>
      </article>}

      {tab === 'Before I buy' && <article>
        <label>Purchase amount (₹)<input type="number" min="0" value={purchase} onChange={e => setPurchase(Math.max(0, +e.target.value))} /></label>
        <p className="lead">{data.swipe[0].fits ? <>Use your <b>{data.swipe[0].name}</b>.</> : 'This is more than the free limit on any single card.'}</p>
        <p className="muted">If the points tie, we pick the card that stays least used.</p>
        {data.swipe.map((c, i) => <div className={'swipe' + (!i && c.fits ? ' best' : '')} key={c.id}>
          <div><b>{c.name}</b><p>{c.fits ? `${pct(c.after)} of limit in use after buying` : 'Not enough limit'}</p></div>
          {c.fits && <span className={c.delta < 0 ? 'down' : 'up'}>{c.delta >= 0 ? '+' : ''}{c.delta} points</span>}
        </div>)}
      </article>}

      {tab === 'My details' && (profile.id !== 'me'
        ? <article><p>You are viewing sample data.</p><button className="primary" onClick={useMine}>Use my own details</button></article>
        : <article>
          <h3>My cards</h3>
          {profile.cards.map((c, i) => <div className="row" key={c.id}>
            <label>Card name<input value={c.name} onChange={e => editCard(i, 'name', e.target.value)} /></label>
            <label>Limit (₹)<input type="number" min="1" value={c.limit} onChange={e => editCard(i, 'limit', Math.max(1, +e.target.value))} /></label>
            <label>Used now (₹)<input type="number" min="0" value={c.balance} onChange={e => editCard(i, 'balance', Math.max(0, +e.target.value))} /></label>
            {profile.cards.length > 1 && <button onClick={() => set('cards', profile.cards.filter(x => x.id !== c.id))}>Remove</button>}
          </div>)}
          {profile.cards.length < 10 && <button onClick={() => set('cards', [...profile.cards, { id: String(Date.now()), name: 'New card', limit: 50000, balance: 0, apr: 42, min: 500, dueDay: 5 }])}>Add a card</button>}
          <h3 className="section">My history</h3>
          <Range label="Late payments in the last 12 months" value={profile.latePayments12m} set={v => set('latePayments12m', v)} max={12} />
          <Range label="Loan or card applications in the last 6 months" value={profile.enquiries6m} set={v => set('enquiries6m', v)} max={10} />
          <Range label="Age of my oldest account (years)" value={profile.oldestAccountYears} set={v => set('oldestAccountYears', v)} max={25} />
          <label className="check"><input type="checkbox" checked={profile.hasSecuredLoan} onChange={e => set('hasSecuredLoan', e.target.checked)} /> I have a home, car or other secured loan</label>
          <p><button className="primary" onClick={() => setTab('Home')}>See my result</button></p>
        </article>)}

      {tab === 'My plan' && <>
        {data.recommendations.map((r, i) => <article className="rec" key={r.title}>
          <span className="num">{i + 1}</span>
          <div>
            <small className={r.when === 'Do now' ? 'tag now' : 'tag'}>{r.when}</small>
            <h3>{r.title}</h3><p>{r.why}</p><p><b>How:</b> {r.how}</p>
          </div>
          {r.points > 0 && <strong className="up">+{r.points}<small>est. points</small></strong>}
        </article>)}
        <p className="muted">Each estimate is for that change alone, so they do not add up exactly. Some take months to show.</p>
      </>}

      {tab === 'Pay my cards' && <article>
        <h2>Reporting day planner</h2>
        <p>Lenders report on the 9th, 16th, 23rd and last day of each month. We suggest an amount that brings each card to 30% or lower. Move the slider if you can pay more or less.</p>
        <Range label={budget === null ? 'Recommended payment' : 'Your amount'} value={Math.min(data.budget, total)} set={setBudget} max={total} step={1} show={inr} />
        <div className="scroll"><table>
          <thead><tr><th>Card</th><th>Limit (₹)</th><th>Balance (₹)</th><th>Pay now</th><th>Utilisation</th></tr></thead>
          <tbody>{data.plan.map((c, i) => <tr key={c.id}>
            <td>{c.name}</td>
            {['limit', 'balance'].map(k => <td key={k}><input type="number" aria-label={`${c.name} ${k}`} min={k === 'limit' ? 1 : 0}
              value={profile.cards[i][k]} onChange={e => editCard(i, k, Math.max(k === 'limit' ? 1 : 0, +e.target.value))} /></td>)}
            <td><b>{inr(c.pay)}</b></td>
            <td>{pct(c.before)} → <b>{pct(c.after)}</b></td>
          </tr>)}</tbody>
        </table></div>
        <p className="muted">Payments can take a day or two to post, so we skip dates less than three days away. Still pay your statement bill by its due date. This plan is extra timing on top, not a replacement.</p>
      </article>}

      {tab === 'Home loan' && <article>
        <h2>What is a better score worth?</h2>
        <Range label="Loan amount" value={loan.principal} set={v => setLoan({ ...loan, principal: v })} min={1000000} max={20000000} step={100000} show={inr} />
        <Range label="Tenure" value={loan.years} set={v => setLoan({ ...loan, years: v })} min={5} max={30} show={v => v + ' years'} />
        <div className="grid">{[['Today', data.loan.now], ['After 12 on-time months', data.loan.goal]].map(([t, x]) => <div className="box" key={t}>
          <h3>{t}</h3><p>Score {x.score}, example rate {x.rate}%</p><strong>{inr(x.emi)}<small> / month</small></strong><p>Total interest {inr(x.interest)}</p>
        </div>)}</div>
        <p className="lead">{data.loan.saved > 0 ? <>Possible interest saved: <b className="up">{inr(data.loan.saved)}</b></> : 'Both scores fall in the same example rate band.'}</p>
        <p className="muted">Rates are examples for illustration, not an offer. Lenders also weigh income, property and existing debt.</p>
      </article>}

      {tab === 'Debt planner' && <Debt profile={profile} set={set} debt={data.debt} setMonthly={setMonthly} />}
      {tab === 'Reminders' && <Reminders profile={profile} set={set} items={data.reminders} />}
      {tab === 'Report check' && <Report profile={profile} set={set} />}

      {tab === 'Report check' && <article className="section">
        <h2>{data.disputes.length} possible error(s) found</h2>
        {!data.disputes.length && <p>No mismatches found in the accounts above.</p>}
        <p className="muted">Something else wrong? Add it here.</p>
        <form className="row" onSubmit={addIssue}>
          <label>Lender<input required value={issue.lender} onChange={e => setIssue({ ...issue, lender: e.target.value })} /></label>
          <label>Account ending<input required value={issue.number} onChange={e => setIssue({ ...issue, number: e.target.value })} /></label>
          <label className="wide">What is wrong?<input required value={issue.flag} onChange={e => setIssue({ ...issue, flag: e.target.value })} /></label>
          <button className="primary">Create letter</button>
        </form>
        {data.disputes.map(d => <details key={d.id}>
          <summary><b>{d.lender}</b>: {d.issue}</summary>
          <pre>{d.letter}</pre>
          <button onClick={() => copy(d)}>{copied === d.id ? 'Copied' : 'Copy letter'}</button>
        </details>)}
      </article>}

      <footer>{profile.id === 'me' ? 'Based on the details you entered.' : 'Sample data.'} Scores are estimates from a transparent sample model, not a CIBIL or bureau score.</footer>
    </main>
    <Chat key={profile.id} profile={profile} />
    </div>
  );
}
