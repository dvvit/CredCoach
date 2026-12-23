import { useState } from 'react';

export const when = n => n === 0 ? 'today' : n === 1 ? 'tomorrow' : `in ${n} days`;
const nice = d => new Date(d + 'T00:00:00').toLocaleDateString('en-IN', { day: 'numeric', month: 'long' });

function calendar(items) {
  const esc = s => s.replace(/[\\;,]/g, '\\$&').replace(/[\r\n]+/g, ' ');
  const stamp = new Date().toISOString().replace(/[-:]|\.\d+/g, '');
  const events = items.map(r => {
    // For days 29 to 31, take the last matching day so short months are not skipped.
    const rule = r.dueDay > 28
      ? `BYMONTHDAY=${Array.from({ length: r.dueDay - 27 }, (_, i) => 28 + i)};BYSETPOS=-1` : `BYMONTHDAY=${r.dueDay}`;
    return ['BEGIN:VEVENT', `UID:credcoach-${r.id}@local`, `DTSTAMP:${stamp}`, `DTSTART;VALUE=DATE:${r.date.replaceAll('-', '')}`,
      `RRULE:FREQ=MONTHLY;${rule}`, `SUMMARY:${esc('Payment due: ' + r.name)}`,
      'BEGIN:VALARM', 'TRIGGER:-P3D', 'ACTION:DISPLAY', 'DESCRIPTION:Payment due soon', 'END:VALARM', 'END:VEVENT'].join('\r\n');
  });
  const url = URL.createObjectURL(new Blob([['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//CredCoach//EN', ...events, 'END:VCALENDAR'].join('\r\n')], { type: 'text/calendar' }));
  const a = Object.assign(document.createElement('a'), { href: url, download: 'credcoach-reminders.ics' });
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export default function Reminders({ profile, set, items }) {
  const [note, setNote] = useState('');
  const all = [...profile.cards, ...profile.loans];
  const setDay = (id, v) => {
    for (const list of ['cards', 'loans']) if (profile[list].some(x => x.id === id))
      set(list, profile[list].map(x => x.id === id ? { ...x, dueDay: v } : x));
  };
  async function notify() {
    if (!('Notification' in window)) return setNote('This browser does not support notifications.');
    if (await Notification.requestPermission() !== 'granted') return setNote('Notifications are blocked in your browser.');
    const soon = items.filter(r => r.daysLeft <= 3);
    try {
      new Notification('CredCoach', { body: soon.length ? soon.map(r => `${r.name} is due ${when(r.daysLeft)}`).join('\n') : 'Nothing is due in the next 3 days.' });
      setNote('Notification sent.');
    } catch { setNote('This browser could not show the notification. Use the calendar file.'); }
  }
  return <article>
    <div className="row">
      <button className="primary" onClick={() => calendar(items)} disabled={!items.length}>Add to my calendar</button>
      <button onClick={notify}>Test a notification</button>
    </div>
    <p className="muted">The calendar file repeats monthly and alerts you 3 days early, even when this app is closed. {note}</p>
    {items.map(r => <div className={'swipe' + (r.daysLeft <= 7 ? ' soon' : '')} key={r.id}>
      <div><b>{r.name}</b><p>Due {nice(r.date)}, {when(r.daysLeft)}. Minimum ₹{Math.round(r.min).toLocaleString('en-IN')}</p></div>
      <div className="row">
        <label>Due day<input type="number" min="1" max="31" value={all.find(x => x.id === r.id)?.dueDay ?? r.dueDay}
          onChange={e => setDay(r.id, Math.min(31, Math.max(1, Math.round(+e.target.value))))} /></label>
        <button onClick={() => set('paid', { ...profile.paid, [r.id]: r.date })}>Mark paid</button>
      </div>
    </div>)}
    {Object.keys(profile.paid).length > 0 && <button onClick={() => set('paid', {})}>Undo paid marks</button>}
  </article>;
}
