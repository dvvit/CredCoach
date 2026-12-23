import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as E from '../server/engine.js';
import { app } from '../server/app.js';
import * as F from '../server/features.js';
import { context, reply, ruleReply } from '../server/chat.js';
const profiles = JSON.parse(readFileSync(new URL('../server/profiles.json', import.meta.url)));
const p = profiles[0];
const flagged = { ...p, accounts: F.detectErrors(p.report) };

test('scores stay within 300 to 900', () => {
  for (const x of profiles) assert.ok(E.score(x) >= 300 && E.score(x) <= 900);
});
test('reporting dates', () => {
  assert.equal(E.nextReportingDate('2026-12-22'), '2026-12-23');
  assert.equal(E.nextReportingDate('2026-12-23'), '2026-12-31');
  assert.equal(E.nextReportingDate('2026-12-31'), '2027-01-09');
  assert.equal(E.nextReportingDate('2028-02-23'), '2028-02-29');
});
test('pay plan respects the budget and fixes the worst card first', () => {
  const plan = E.payPlan(p.cards, 10000);
  assert.equal(plan.reduce((s, c) => s + c.pay, 0), 10000);
  assert.equal(plan[0].pay, 10000);
  assert.ok(E.payPlan(p.cards, 1e8).every(c => c.after === 0));
});
test('paying down helps, missing a payment hurts', () => {
  assert.ok(E.simulate(p, { payment: 60000 }).delta > 0);
  assert.ok(E.simulate(p, { missPayment: true }).delta < 0);
});
test('EMI formula', () => {
  assert.equal(Math.round(E.emi(1000000, 12, 1)), 88849);
  assert.equal(E.emi(1200, 0, 1), 100);
});
test('API analyses a profile and rejects bad input', async () => {
  const server = app.listen(0);
  const url = `http://localhost:${server.address().port}/api/analyse`;
  const post = body => fetch(url, { method: 'POST', headers: { 'content-type': 'application/json' }, body });
  try {
    const ok = await post(JSON.stringify({ profile: p, budget: 20000 }));
    assert.equal(ok.status, 200);
    assert.equal((await ok.json()).disputes.length, 3);
    assert.equal((await post('{}')).status, 400);
    assert.equal((await post(JSON.stringify({ profile: p, budget: -1 }))).status, 400);
    assert.equal((await post('{bad')).status, 400);
  } finally { server.close(); }
});

test('roadmap never goes backwards', () => {
  for (const x of profiles) {
    const s = E.roadmap(x, 750).steps.map(y => y.score);
    assert.deepEqual(s, [...s].sort((a, b) => a - b));
  }
});
test('purchase check picks a card with room', () => {
  const r = E.swipeCheck(p, 20000);
  assert.ok(r[0].fits);
  assert.equal(r[0].id, 'c2');
  assert.ok(E.swipeCheck(p, 1e8).every(c => !c.fits));
});

test('recommended payment brings every card to 30% or lower', () => {
  for (const x of profiles)
    assert.ok(E.payPlan(x.cards, E.recommendedPayment(x)).every(c => c.after <= 0.3 + 1e-9));
});
test('recommendations are specific to the profile', () => {
  const titles = x => E.recommend({ ...x, accounts: F.detectErrors(x.report) }, '31 December').map(r => r.title).join('|');
  assert.match(titles(p), /Pay ₹61,000.*Dispute.*auto-pay/);
  assert.doesNotMatch(titles(profiles[1]), /auto-pay|Dispute/);
});
test('chat answers common questions from the user numbers', () => {
  const c = context(flagged, '31 December', '2026-12-23');
  assert.match(ruleReply('how can i improve my score?', c), /1\. Pay ₹61,000/);
  assert.match(ruleReply('How much should I pay?', c), /₹61,000 before 31 December/);
  assert.match(ruleReply('Does checking my score reduce it?', c), /^No\./);
  assert.match(ruleReply('should I close my old card', c), /before closing/);
  assert.match(ruleReply('why is my score low', c), /weakest areas/);
  assert.match(ruleReply('what is a credit score', c), /300 to 900/);
  assert.match(ruleReply('tell me a joke', c), /I can help with/);
});
test('chat uses AI only with a key and falls back when it fails', async () => {
  const c = context(flagged, '31 December', '2026-12-23');
  const good = async () => ({ ok: true, json: async () => ({ content: [{ type: 'text', text: 'AI says' }] }) });
  assert.equal((await reply('hi', c, { key: 'k', fetcher: good })).text, 'AI says');
  assert.equal((await reply('hi', c, { key: '', fetcher: good })).source, 'built-in');
  assert.equal((await reply('hi', c, { key: 'k', fetcher: async () => ({ ok: false, status: 500 }) })).source, 'built-in');
});
test('chat API validates input and limits rate', async () => {
  delete process.env.CREDCOACH_AI_KEY;
  const server = app.listen(0);
  const post = message => fetch(`http://localhost:${server.address().port}/api/chat`, {
    method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ message, profile: p }) });
  try {
    assert.equal((await post('')).status, 400);
    for (let i = 0; i < 20; i++) await post('hi');
    assert.equal((await post('hi')).status, 429);
  } finally { server.close(); }
});

test('report check finds each kind of error and nothing on clean data', () => {
  assert.equal(F.detectErrors(p.report).length, 3);
  const ok = { id: 'x', lender: 'A', number: '1', type: 'card', status: 'Active', balance: 5, mine: true };
  assert.equal(F.detectErrors([ok]).length, 0);
  assert.equal(F.detectErrors([ok, { ...ok, id: 'y' }]).length, 1);
  assert.equal(F.detectErrors([{ ...ok, status: 'Closed' }]).length, 1);
  assert.equal(F.detectErrors([{ ...ok, markedLate: true, dueDate: '2026-01-05', paidDate: '2026-01-09' }]).length, 0);
});
test('debt payoff', () => {
  const debts = [{ id: 'a', name: 'A', balance: 10000, apr: 12, min: 500 }, { id: 'b', name: 'B', balance: 50000, apr: 40, min: 2000 }];
  const av = F.payoff(debts, 6000), sn = F.payoff(debts, 6000, 'snowball');
  assert.ok(av.ok && av.interest < sn.interest);
  assert.equal(av.balances.at(-1), 0);
  assert.equal(F.payoff(debts, 1000).ok, false);
  assert.equal(F.payoff([{ id: 'c', name: 'C', balance: 100000, apr: 48, min: 100 }], 100).ok, false);
  assert.equal(F.payoff([{ id: 'd', name: 'D', balance: 1000, apr: 0, min: 100 }], 500).months, 2);
});
test('reminders handle paid marks and short months', () => {
  const x = { cards: [{ id: 'c', name: 'C', balance: 100, min: 10, dueDay: 31 }], loans: [], paid: {} };
  assert.equal(F.reminders(x, '2027-02-01')[0].date, '2027-02-28');
  assert.equal(F.reminders({ ...x, paid: { c: '2026-12-31' } }, '2026-12-23')[0].date, '2027-01-31');
  assert.equal(F.reminders(x, '2026-12-31')[0].daysLeft, 0);
});

test('chat answers debt and reminder questions', () => {
  const c = context(flagged, '31 December', '2026-12-23');
  assert.match(ruleReply('how do I pay off my debt?', c), /clears your debt/);
  assert.match(ruleReply('when is my next due date?', c), /Everyday card on 27 December/);
});
