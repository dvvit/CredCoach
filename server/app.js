import express from 'express';
import cors from 'cors';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import * as E from './engine.js';
import * as F from './features.js';
import { context, reply, niceDate } from './chat.js';

const profiles = JSON.parse(readFileSync(new URL('./profiles.json', import.meta.url)));
const today = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata' }).format(new Date());

class BadInput extends Error {}
function num(v, name, min, max, fallback) {
  if (v === undefined && fallback !== undefined) return fallback;
  if (typeof v !== 'number' || !Number.isFinite(v) || v < min || v > max)
    throw new BadInput(`${name} must be a number from ${min} to ${max}`);
  return v;
}

// The server is stateless: the client sends the (possibly edited) profile.
function readProfile(b) {
  const p = b?.profile;
  if (!p || !Array.isArray(p.cards) || p.cards.length < 1 || p.cards.length > 10) throw new BadInput('profile with 1 to 10 cards required');
  const text = (v, n) => String(v ?? '').slice(0, n);
  const list = (v, n) => Array.isArray(v) ? v.slice(0, n) : [];
  const terms = (d, apr) => ({
    apr: num(d.apr, 'interest rate', 0, 100, apr),
    min: num(d.min, 'minimum', 0, 1e8, Math.max(500, Math.round(num(d.balance, 'balance', 0, 1e8) * 0.05))),
    dueDay: Math.round(num(d.dueDay, 'due day', 1, 31, 5)) });
  return {
    ...p,
    loans: list(p.loans, 10).map(l => ({ id: text(l.id, 40), name: text(l.name, 40),
      balance: num(l.balance, 'balance', 0, 1e8), ...terms(l, 14) })),
    report: list(p.report, 30).map(r => ({ id: text(r.id, 40), lender: text(r.lender, 60), number: text(r.number, 20),
      type: text(r.type, 30), status: r.status === 'Closed' ? 'Closed' : 'Active', balance: num(r.balance, 'balance', 0, 1e9, 0),
      mine: r.mine !== false, youClosed: r.youClosed === true, markedLate: r.markedLate === true,
      dueDate: text(r.dueDate, 10), paidDate: text(r.paidDate, 10) })),
    paid: Object.fromEntries(Object.entries(p.paid ?? {}).slice(0, 30).map(([k, v]) => [text(k, 40), text(v, 10)])),
    name: String(p.name).slice(0, 60),
    cards: p.cards.map(c => ({ id: String(c.id), name: String(c.name).slice(0, 40),
      limit: num(c.limit, 'limit', 1, 1e8), balance: num(c.balance, 'balance', 0, 1e8), ...terms(c, 42) })),
    latePayments12m: num(p.latePayments12m, 'latePayments12m', 0, 12),
    enquiries6m: num(p.enquiries6m, 'enquiries6m', 0, 50),
    oldestAccountYears: num(p.oldestAccountYears, 'oldestAccountYears', 0, 60),
    accounts: (Array.isArray(p.accounts) ? p.accounts.slice(0, 30) : []).map(a => ({
      id: String(a?.id), lender: String(a?.lender ?? '').slice(0, 60),
      number: String(a?.number ?? '').slice(0, 20), flag: String(a?.flag ?? '').slice(0, 300) })),
    hasSecuredLoan: p.hasSecuredLoan === true
  };
}

// Skip dates too close for a card payment to post.
const earliest = () => new Date(Date.parse(today()) + 2 * 86400000).toISOString().slice(0, 10);

// Errors found automatically join the ones the user typed in.
const withErrors = p => ({ ...p, accounts: [...F.detectErrors(p.report), ...p.accounts.filter(a => a.flag)] });

export const app = express();

app.use(cors({
  origin: process.env.CLIENT_URL || 'http://localhost:5173'
}));

app.use(express.json({ limit: '50kb' }));

app.get('/api/profiles', (_req, res) => res.json(profiles));

app.post('/api/analyse', (req, res) => {
  const own = readProfile(req.body);
  const p = withErrors(own);
  const b = req.body;
  const budget = num(b.budget, 'budget', 0, 1e8, E.recommendedPayment(p));
  const s = E.score(p);
  const now = today();
  const date = E.nextReportingDate(earliest());
  res.json({
    score: s,
    factors: E.factors(p),
    utilisation: E.utilisation(p.cards),
    reportingDate: date,
    plan: E.payPlan(p.cards, budget),
    budget,
    recommended: E.recommendedPayment(p),
    recommendations: E.recommend(p, niceDate(date)),
    afterPlan: E.simulate(p, { payment: budget }),
    loan: E.loanImpact(s, Math.max(s, E.simulate(p, { payment: budget, monthsOnTime: 12 }).score),
      num(b.principal, 'principal', 100000, 1e9, 5000000), num(b.years, 'years', 1, 30, 20)),
    disputes: E.disputeCheck(p, now),
    debt: F.debtPlan(p, b.monthly === undefined ? undefined : num(b.monthly, 'monthly', 0, 1e8)),
    reminders: F.reminders(p, now),
    dates: E.reportingDates(earliest()),
    roadmap: E.roadmap(p, num(b.target, 'target', 300, 900, 750)),
    swipe: E.swipeCheck(p, num(b.purchase, 'purchase', 0, 1e8, 0))
  });
});

// Small per-address limit so a public demo cannot run up a large AI bill.
const hits = new Map();
app.post('/api/chat', async (req, res) => {
  const message = req.body?.message;
  if (typeof message !== 'string' || !message.trim() || message.length > 500)
    throw new BadInput('message must be 1 to 500 characters');
  const p = withErrors(readProfile(req.body));
  const minute = Math.floor(Date.now() / 60000);
  const h = hits.get(req.ip);
  const count = h?.minute === minute ? h.count + 1 : 1;
  hits.set(req.ip, { minute, count });
  if (count > 20) return res.status(429).json({ error: 'Too many messages. Wait a minute and try again.' });
  res.json(await reply(message, context(p, niceDate(E.nextReportingDate(earliest())), today())));
});

app.use(express.static(fileURLToPath(new URL('../dist', import.meta.url))));
app.use((err, _req, res, _next) => {
  const status = err instanceof BadInput ? 400 : err.status || 500;
  res.status(status).json({ error: status === 500 ? 'Something went wrong' : err.message });
});
