import { getDay, enabledSubjects, itemMarks, estimateOn } from '../state.js';
import { addDays, todayStr, dateLabel, weekday, esc } from '../util.js';
import { estimateMinutes } from '../compose.js';
import { statsTpl } from './tpl/stats.tpl.js';
import { icon } from '../icons.js';

const SPAN = 14;

function minsOf(it) {
  if (!estimateOn()) return 0;
  return it.minutes || estimateMinutes(it.text, it.type);
}

export function render(root) {
  const today = todayStr();
  const days = Array.from({ length: SPAN }, (_, i) => addDays(today, i - (SPAN - 1)));

  let totalItems = 0;
  let totalMins = 0;
  let totalSubmit = 0;
  const byDay = [];
  const bySubj = new Map();

  for (const d of days) {
    const day = getDay(d);
    let n = 0;
    let m = 0;
    let hot = 0;
    for (const a of day.assignments) {
      for (const it of a.items) {
        n += 1;
        m += minsOf(it);
        if (itemMarks(it).includes('submit')) {
          hot += 1;
          totalSubmit += 1;
        }
        const cur = bySubj.get(a.subjectId) || { n: 0, m: 0 };
        cur.n += 1;
        cur.m += minsOf(it);
        bySubj.set(a.subjectId, cur);
      }
    }
    totalItems += n;
    totalMins += m;
    byDay.push({ d, n, m, hot });
  }

  const peak = Math.max(1, ...byDay.map((x) => x.n));
  const daily = byDay.map((x) => `
      <div class="bar-col" title="${dateLabel(x.d)}：${x.n} 项，约 ${x.m} 分">
        <div class="bar-fill" style="height:${Math.round((x.n / peak) * 100)}%"></div>
        <span class="bar-day">${Number(x.d.slice(8))}</span>
      </div>`).join('');

  const subjects = enabledSubjects().map((s) => {
    const st = bySubj.get(s.id) || { n: 0, m: 0 };
    return { s, st };
  }).sort((a, b) => b.st.n - a.st.n);

  const maxN = Math.max(1, ...subjects.map((x) => x.st.n));
  const subjectRows = subjects.map(({ s, st }) => `
      <div class="subj-stat">
        <span class="subj-stat-name">${esc(s.name)}</span>
        <span class="subj-stat-bar"><i style="width:${Math.round((st.n / maxN) * 100)}%"></i></span>
        <span class="subj-stat-val">${st.n} 项${st.m ? ` · ${st.m} 分` : ''}</span>
      </div>`).join('');

  const cards = `
      <div class="stat-card"><b>${totalItems}</b><span>项作业</span></div>
      <div class="stat-card"><b>${estimateOn() ? totalMins : '—'}</b><span>${estimateOn() ? '分钟总计' : '用时已关闭'}</span></div>
      <div class="stat-card"><b>${Math.round(totalItems / SPAN)}</b><span>项 / 天</span></div>
      <div class="stat-card"><b>${totalSubmit}</b><span>项要上交</span></div>`;

  root.innerHTML = statsTpl({
    range: `${dateLabel(days[0])} — ${dateLabel(days[days.length - 1])} · ${weekday(today)}`,
    cards,
    daily,
    subjects: subjectRows,
    icon: (n, sz) => icon(n, sz),
  });
}
