const sum = (a, f) => a.reduce((s, x) => s + f(x), 0);

/** Likely report errors, based on what the report says versus what the user tells us. */
export function detectErrors(records) {
  const seen = new Set(), out = [];
  for (const r of records) {
    const flags = [];
    const key = `${r.lender}|${r.number}|${r.type}`.toLowerCase();
    if (seen.has(key)) flags.push('The same account is listed more than once.');
    seen.add(key);
    if (!r.mine) flags.push('This account is not mine. I did not open it.');
    if (r.youClosed && r.status === 'Active') flags.push('I closed this account, but it is still shown as active.');
    if (r.status === 'Closed' && r.balance > 0) flags.push('The account is closed but still shows a balance.');
    if (r.markedLate && r.paidDate && r.dueDate && r.paidDate <= r.dueDate)
      flags.push(`A payment is marked late, but it was paid on ${r.paidDate}, on or before the due date ${r.dueDate}.`);
    flags.forEach((flag, i) => out.push({ id: `${r.id}-${i}`, lender: r.lender, number: r.number, flag }));
  }
  return out;
}

export const debtsOf = p => [
  ...p.cards.map(c => ({ id: c.id, name: c.name, balance: c.balance, apr: c.apr, min: c.min })),
  ...p.loans
].filter(d => d.balance > 0);

export const suggestedBudget = debts => Math.ceil(sum(debts, d => Math.min(d.min, d.balance)) * 1.5 / 500) * 500;

/** Month by month payoff. Minimums first, everything spare goes to the target debt. */
export function payoff(debts, budget, method = 'avalanche') {
  const list = debts.map(d => ({ ...d })).sort(method === 'snowball'
    ? (a, b) => a.balance - b.balance : (a, b) => b.apr - a.apr || a.balance - b.balance);
  const needed = Math.ceil(sum(list, d => Math.min(d.min, d.balance)));
  if (budget < needed) return { ok: false, needed, reason: 'Your budget is below the minimum payments.' };
  let interest = 0, months = 0;
  const cleared = [], balances = [Math.round(sum(list, d => d.balance))];
  while (list.some(d => d.balance > 0.5)) {
    if (++months > 600) return { ok: false, needed, reason: 'At this budget the interest keeps the debt from ever clearing. Try a higher amount.' };
    let left = budget;
    for (const d of list) if (d.balance > 0) { const i = d.balance * d.apr / 1200; d.balance += i; interest += i; }
    const pay = (d, n) => { const x = Math.max(0, Math.min(n, d.balance, left)); d.balance -= x; left -= x; };
    for (const d of list) pay(d, d.min);
    for (const d of list) pay(d, left);
    for (const d of list) if (d.balance <= 0.5 && !cleared.some(c => c.id === d.id)) cleared.push({ id: d.id, name: d.name, month: months });
    balances.push(Math.round(sum(list, d => Math.max(0, d.balance))));
  }
  return { ok: true, needed, months, interest: Math.round(interest), order: cleared, balances };
}

export function debtPlan(p, budget) {
  const debts = debtsOf(p);
  const amount = budget ?? suggestedBudget(debts);
  return { budget: amount, total: Math.round(sum(debts, d => d.balance)),
    avalanche: payoff(debts, amount, 'avalanche'), snowball: payoff(debts, amount, 'snowball') };
}

const monthDay = (y, m, day) => {
  const last = new Date(Date.UTC(y, m + 1, 0)).getUTCDate();
  return new Date(Date.UTC(y, m, Math.min(day, last))).toISOString().slice(0, 10);
};

/** Next unpaid due date for every debt that has a balance. */
export function reminders(p, today) {
  const [y, m] = today.split('-').map(Number);
  return [...p.cards, ...p.loans].filter(d => d.balance > 0).map(d => {
    let k = 0, date = monthDay(y, m - 1, d.dueDay);
    while (date < today || (p.paid[d.id] && date <= p.paid[d.id])) date = monthDay(y, m - 1 + ++k, d.dueDay);
    return { id: d.id, name: d.name, date, dueDay: d.dueDay, min: Math.min(d.min, d.balance),
      daysLeft: Math.round((Date.parse(date) - Date.parse(today)) / 86400000) };
  }).sort((a, b) => a.date.localeCompare(b.date));
}
