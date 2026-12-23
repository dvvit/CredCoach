// Pure functions. Weights and score effects are an illustrative model:
// credit bureaus do not publish their formulas.
export const clamp = (n, lo, hi) => Math.min(hi, Math.max(lo, n));
const DAY = 86400000;
const iso = d => d.toISOString().slice(0, 10);
const sum = (a, f) => a.reduce((s, x) => s + f(x), 0);

export const utilisation = cards => {
  const limit = sum(cards, c => c.limit);
  return limit ? sum(cards, c => c.balance) / limit : 0;
};

export function factors(p) {
  const u = utilisation(p.cards);
  const maxed = p.cards.filter(c => c.balance / c.limit > 0.7).length;
  return [
    { key: 'payments', label: 'Payment history', weight: 0.35,
      health: clamp(1 - p.latePayments12m * 0.22, 0, 1),
      detail: `${p.latePayments12m} late payment(s) in 12 months` },
    { key: 'utilisation', label: 'Credit utilisation', weight: 0.30,
      health: clamp(1 - Math.max(0, u - 0.1) * 0.6 - maxed * 0.05, 0, 1),
      detail: `${Math.round(u * 100)}% of your total limit in use` },
    { key: 'age', label: 'Credit age', weight: 0.15,
      health: clamp(p.oldestAccountYears / 8, 0, 1),
      detail: `Oldest account is ${p.oldestAccountYears} year(s) old` },
    { key: 'enquiries', label: 'Recent enquiries', weight: 0.10,
      health: clamp(1 - p.enquiries6m * 0.2, 0, 1),
      detail: `${p.enquiries6m} hard enquiries in 6 months` },
    { key: 'mix', label: 'Credit mix', weight: 0.10,
      health: p.hasSecuredLoan && p.cards.length ? 1 : 0.55,
      detail: p.hasSecuredLoan ? 'Secured and unsecured credit' : 'Unsecured credit only' }
  ];
}

export const score = p =>
  Math.round(300 + 600 * sum(factors(p), f => f.weight * f.health));

/** Next RBI reference date strictly after `from`: 9, 16, 23 or month end. */
export function nextReportingDate(from) {
  const d = new Date(`${from}T00:00:00Z`);
  for (;;) {
    d.setTime(d.getTime() + DAY);
    const last = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 0)).getUTCDate();
    if ([9, 16, 23, last].includes(d.getUTCDate())) return iso(d);
  }
}

/** Spend `budget` where it helps most: first bring the worst cards under 70%,
 *  then under 30%, then under 10%, then clear what is left. */
export function payPlan(cards, budget) {
  let left = Math.max(0, budget);
  const paid = Object.fromEntries(cards.map(c => [c.id, 0]));
  for (const target of [0.7, 0.3, 0.1, 0]) {
    const order = [...cards].sort((a, b) => b.balance / b.limit - a.balance / a.limit);
    for (const c of order) {
      const need = Math.max(0, c.balance - paid[c.id] - Math.floor(c.limit * target));
      const pay = Math.min(need, left);
      paid[c.id] += pay;
      left -= pay;
    }
  }
  return cards.map(c => ({
    id: c.id, name: c.name, pay: paid[c.id],
    before: c.balance / c.limit, after: (c.balance - paid[c.id]) / c.limit
  }));
}

export function simulate(p, a = {}) {
  const plan = payPlan(p.cards, a.payment || 0);
  const next = {
    ...p,
    cards: p.cards.map((c, i) => ({
      ...c,
      balance: c.balance - plan[i].pay,
      limit: c.limit * (1 + (a.limitIncreasePct || 0) / 100)
    })),
    enquiries6m: p.enquiries6m + (a.newApplications || 0),
    latePayments12m: p.latePayments12m + (a.missPayment ? 1 : 0)
  };
  if (a.monthsOnTime) {
    const m = a.monthsOnTime;
    next.latePayments12m = Math.max(0, next.latePayments12m - Math.floor(m / 6));
    next.enquiries6m = m >= 6 ? (a.newApplications || 0) : next.enquiries6m;
    next.oldestAccountYears = Math.round((p.oldestAccountYears + m / 12) * 10) / 10;
  }
  return { score: score(next), delta: score(next) - score(p), utilisation: utilisation(next.cards) };
}

// Example rate bands, NOT any lender's price list.
export const RATE_BANDS = [[800, 7.5], [750, 7.75], [700, 8.25], [650, 9], [0, 9.75]];
export const rateFor = s => RATE_BANDS.find(([min]) => s >= min)[1];
export const emi = (principal, annualRate, years) => {
  const r = annualRate / 1200, n = years * 12;
  return r ? principal * r / (1 - (1 + r) ** -n) : principal / n;
};

export function loanImpact(current, target, principal, years) {
  const side = s => {
    const rate = rateFor(s), m = emi(principal, rate, years);
    return { score: s, rate, emi: Math.round(m), interest: Math.round(m * years * 12 - principal) };
  };
  const now = side(current), goal = side(target);
  return { now, goal, saved: now.interest - goal.interest };
}

export function disputeCheck(p, today) {
  return p.accounts.filter(a => a.flag).map(a => ({
    id: a.id, lender: a.lender, issue: a.flag,
    letter: `Date: ${today}

To: Grievance Officer, ${a.lender}
Copy: the credit bureau that issued my report

Subject: Correction of credit information, account ${a.number}

Dear Sir/Madam,

My credit report shows the following error on account ${a.number}: ${a.flag}

Please verify your records, correct the information, and send the update to all credit information companies. I have attached supporting documents.

The Reserve Bank of India's Credit Information Reporting Directions provide for resolution within 30 calendar days, and compensation of Rs 100 per calendar day of delay beyond that, subject to the exclusions in the Directions.

Please acknowledge this complaint with a reference number.

Regards,
${p.name}`
  }));
}

export function reportingDates(from, n = 4) {
  const out = [];
  for (let d = from; out.length < n;) out.push(d = nextReportingDate(d));
  return out;
}

/** Cumulative steps toward a target score. */
export function roadmap(p, target) {
  const payment = Math.ceil(sum(p.cards, c => Math.max(0, c.balance - Math.floor(c.limit * 0.3))));
  const steps = [
    { month: 0, title: payment ? 'Bring every card under 30%' : 'Keep every card under 30%',
      how: payment ? `Pay ₹${payment.toLocaleString('en-IN')} across your cards.` : 'You are already there. Avoid large balances on reporting dates.' },
    { month: 6, title: 'Six clean months', how: 'Pay every bill on time and do not apply for new credit.' },
    { month: 12, title: 'One clean year', how: 'Turn on auto-pay so no due date is missed.' },
    { month: 24, title: 'Two clean years', how: 'Keep your oldest card open and keep the same habits.' }
  ].map(s => ({ ...s, score: simulate(p, { payment, monthsOnTime: s.month }).score }));
  return { target, payment, steps, reachedAt: steps.find(s => s.score >= target)?.month ?? null };
}

/** Which card should take a purchase? Highest score wins, then lowest resulting utilisation. */
export function swipeCheck(p, amount) {
  return p.cards.map((c, i) => {
    const cards = p.cards.map((x, j) => i === j ? { ...x, balance: x.balance + amount } : x);
    return { id: c.id, name: c.name, fits: c.balance + amount <= c.limit,
      after: (c.balance + amount) / c.limit, delta: score({ ...p, cards }) - score(p) };
  }).sort((a, b) => b.fits - a.fits || b.delta - a.delta || a.after - b.after);
}

/** Amount that brings every card to 30% or lower. */
export const recommendedPayment = p =>
  Math.ceil(sum(p.cards, c => Math.max(0, c.balance - Math.floor(c.limit * 0.3))));

/** Ranked advice. Points are estimates for that one change alone; null when we cannot estimate. */
export function recommend(p, date) {
  const s = score(p), out = [];
  const gain = changes => Math.max(0, score({ ...p, ...changes }) - s);
  const add = (when, title, why, how, points = null) => out.push({ when, title, why, how, points });
  const amount = recommendedPayment(p);
  if (amount) {
    const split = payPlan(p.cards, amount).filter(c => c.pay).map(c => `₹${c.pay.toLocaleString('en-IN')} to ${c.name}`);
    add('Do now', `Pay ₹${amount.toLocaleString('en-IN')} on your cards`,
      `You are using ${Math.round(utilisation(p.cards) * 100)}% of your total limit. Each card should be 30% or lower.`,
      `Pay ${split.join(', ')} before ${date}. If that is too much, pay what you can on the fullest card first.`,
      Math.max(0, simulate(p, { payment: amount }).delta));
  }
  if (p.accounts.some(a => a.flag)) add('Do now', 'Dispute the errors on your report',
    'A wrong entry can pull your score down.', 'Open Report errors and send the letter with proof.');
  if (p.latePayments12m) add('Do now', 'Turn on auto-pay',
    `${p.latePayments12m} late payment(s) in the last year. Payment history matters most.`,
    'Set auto-pay for at least the minimum due, then pay the rest yourself to avoid interest.', gain({ latePayments12m: 0 }));
  if (p.enquiries6m >= 2) add('Next 6 months', 'Stop applying for new credit',
    `${p.enquiries6m} applications in six months can look like you urgently need money.`,
    'Avoid new cards and loans unless you really need one.', gain({ enquiries6m: 0 }));
  if (utilisation(p.cards) > 0.3) add('Next 6 months', 'Spend less on cards until balances are low',
    'Paying down helps only if the balance does not build up again.', 'Use UPI from your bank account or a debit card for daily spending.');
  if (p.oldestAccountYears < 5) add('Keep doing', 'Keep your oldest card open',
    'A longer history helps.', 'Do not close it, even if you rarely use it. Check its fees first.');
  if (!out.length) add('Keep doing', 'Keep your current habits',
    'Nothing urgent stands out.', 'Pay in full, on time, and check your report once in a while.');
  return out;
}
