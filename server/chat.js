import * as E from './engine.js';
import * as F from './features.js';

const rupees = n => '₹' + Math.round(n).toLocaleString('en-IN');
export const niceDate = d => new Date(d + 'T00:00:00Z').toLocaleDateString('en-IN', { day: 'numeric', month: 'long', timeZone: 'UTC' });

/** First matching topic wins, so specific topics come before general ones. */
const TOPICS = [
  [/^\s*(hi|hello|hey|namaste)\b/i, () => 'Hello! Ask me why your score is what it is, how to improve it, or what a credit term means.'],
  [/\bthank/i, () => 'You are welcome.'],
  [/remind|next due|when.*\bdue\b|upcoming/i, c => c.next
    ? `Your next payment is ${c.next.name} on ${niceDate(c.next.date)}. Open Reminders to add all due dates to your calendar.`
    : 'You have no payments coming up.'],
  [/debt|pay ?off|repay|snowball|avalanche/i, c => c.plan.avalanche.ok && c.plan.total
    ? `Paying ${rupees(c.plan.budget)} a month, highest interest first, clears your debt in about ${c.plan.avalanche.months} month(s). Start with ${c.plan.avalanche.order[0].name}. The Debt planner lets you change the amount.`
    : 'Open the Debt planner and enter what you can pay each month.'],
  [/(check|see|view).*(own )?(score|report).*(affect|reduce|lower|hurt|drop)|(affect|reduce|lower|hurt).*check/i,
    () => 'No. Checking your own score or report does not lower it. Applications you make to lenders can.'],
  [/clos(e|ing)|cancel/i, () => 'Think before closing a card. It removes that limit, so your usage percentage can rise, and closing your oldest card can hurt your credit history. If the fee is high, ask the bank to waive it or move you to a free card.'],
  [/error|wrong|mistake|dispute|complain|incorrect/i, () => 'Open Report errors, add the entry and copy the letter. Send it to the lender and the bureau with proof. RBI rules allow 30 days to resolve it, with ₹100 a day for delay beyond that, subject to some exclusions.'],
  [/home loan|house|emi|interest rate/i, () => 'A higher score can help you get a lower rate, though lenders also check income and existing debt. The Home loan page shows an example in rupees.'],
  [/enquir|inquir|apply|applying|new (card|loan)/i, c => `Each application for credit can add a hard enquiry. You have ${c.p.enquiries6m} in the last six months. Apply only when you need to.`],
  [/late|miss|overdue|due date|minimum due|auto.?pay/i, c => `Paying on time matters most. You have ${c.p.latePayments12m} late payment(s) in the last year. Turn on auto-pay. Paying only the minimum due avoids a late mark, but interest still builds up.`],
  [/utili[sz]|limit|30 ?%|usage/i, c => `Utilisation is how much of your card limit you are using. Yours is ${Math.round(c.use * 100)}%. Under 30% is a common target.`],
  [/(how much|what).*(pay)|which card|pay first/i, c => c.amount
    ? `I suggest paying ${rupees(c.amount)} before ${c.date}, which brings every card to 30% or lower. The Pay my cards page shows the split.`
    : 'All your cards are at 30% or lower. Just pay each statement in full by its due date.'],
  [/how long|how soon|when will|how many (days|months)|report(ing)? date/i, c => `The next date I suggest paying before is ${c.date}. A lower balance can show up soon after it is reported. Recovering from late payments takes much longer, often many months.`],
  [/why|low|holding|problem/i, c => `Your estimated score is ${c.score}. The weakest areas are ${c.weak}.`],
  [/improve|increase|boost|better|raise|suggest|advice|what (should|do) i/i, c => 'Here is what I would do, in order:\n' + c.recs.slice(0, 3).map((r, i) => `${i + 1}. ${r.title}`).join('\n')],
  [/(what|explain).*(credit score|cibil)/i, () => 'A credit score is a number from 300 to 900 that sums up how you have handled borrowing. Lenders check it before approving loans and cards. Higher is better.'],
  [/score/i, c => `Your estimated score is ${c.score} out of 900. It is this app's estimate, not your CIBIL score.`]
];

export function context(p, date, today) {
  return {
    plan: F.debtPlan(p), next: F.reminders(p, today)[0],
    p, date, score: E.score(p), use: E.utilisation(p.cards), amount: E.recommendedPayment(p),
    recs: E.recommend(p, date),
    weak: E.factors(p).filter(f => f.health < 0.75).map(f => `${f.label.toLowerCase()} (${f.detail})`).join(', ') || 'none that stand out'
  };
}

export function ruleReply(message, c) {
  const topic = TOPICS.find(([re]) => re.test(message));
  return topic ? topic[1](c)
    : 'I can help with your score, what to pay, late payments, card limits, new applications, closing cards, report errors and home loans. Could you ask about one of those?';
}

/** Uses Claude when CREDCOACH_AI_KEY is set, and falls back to the built-in answers. */
export async function reply(message, c, { key = process.env.CREDCOACH_AI_KEY, fetcher = fetch } = {}) {
  if (key) try {
    const res = await fetcher('https://api.anthropic.com/v1/messages', {
      method: 'POST', signal: AbortSignal.timeout(15000),
      headers: { 'content-type': 'application/json', 'x-api-key': key, 'anthropic-version': '2023-06-01' },
      body: JSON.stringify({
        model: process.env.CREDCOACH_AI_MODEL || 'claude-haiku-5-5', max_tokens: 400,
        system: `You are CredCoach, a credit score helper for users in India. Answer only credit and debt questions, in under 100 plain words, without markdown. Scores are this app's estimates, not bureau scores. Never promise a score change or a loan approval. User facts: ${JSON.stringify({ estimatedScore: c.score, utilisationPercent: Math.round(c.use * 100), latePayments12m: c.p.latePayments12m, enquiries6m: c.p.enquiries6m, suggestedPayment: c.amount, payBefore: c.date, advice: c.recs.map(r => r.title) })}`,
        messages: [{ role: 'user', content: message }]
      })
    });
    if (!res.ok) throw new Error(`AI request failed: ${res.status}`);
    const text = (await res.json()).content?.find(b => b.type === 'text')?.text;
    if (text) return { text, source: 'ai' };
  } catch (e) { console.error(e.message); }
  return { text: ruleReply(message, c), source: 'built-in' };
}
