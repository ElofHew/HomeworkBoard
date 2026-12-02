import { enabledSubjects, getDay, daySummary, estimateOn, viewDate, setViewDate } from '../state.js';
import { RAMPS } from '../palette.js';
import { todayStr, addDays, diffDays, dateLabel, weekday, esc, dueText } from '../util.js';
import { estimateMinutes } from '../compose.js';

export function subjVars(ramp) {
  const r = RAMPS[ramp] || RAMPS.gray;
  const theme = document.documentElement.dataset.theme === 'dark' ? 'dark' : 'light';
  const [bg, fg, ac] = r[theme];
  return `--c-bg:${bg};--c-fg:${fg};--c-ac:${ac};`;
}

let rootEl = null;

export function render(root) {
  rootEl = root;
  const date = viewDate();
  const day = getDay(date);
  const sum = daySummary(date);
  const subs = enabledSubjects();

  const cards = subs.map((s) => {
    const a = day.assignments.find((x) => x.subjectId === s.id);
    const items = a ? a.items : [];
    const filled = items.length > 0;
    const peek = filled
      ? items.map((i) => i.text).slice(0, 2).join('；')
      : '未布置';
    const keys = [...new Set(items.map((i) => `${i.due}|${i.slot || ''}`))].sort();
    const mins = estimateOn()
      ? items.reduce((n, it) => n + (it.minutes || estimateMinutes(it.text, it.type)), 0)
      : 0;
    const foot = filled
      ? `${items.length} 项 · ${keys.map((k) => dueText(...k.split('|'), date)).join(' / ')}${mins ? ` · 约 ${mins} 分` : ''}`
      : '点一下开始布置';

    return `
      <button class="subj-card ${filled ? 'filled' : ''}" style="${subjVars(s.ramp)}"
              data-go="#/s/${esc(s.id)}">
        <span class="subj-name">${esc(s.name)}</span>
        <span class="subj-peek${filled ? '' : ' subj-empty'}">${esc(peek)}</span>
        <span class="subj-foot">${esc(foot)}</span>
      </button>`;
  }).join('');

  root.innerHTML = `
    <header class="bar">
      <div class="bar-title">作业板<span class="bar-sub">${dateLabel(date)} ${weekday(date)}${diffDays(date, todayStr()) === 0 ? '' : ' · 非今天'}</span></div>
      <div class="bar-spacer"></div>
      <button class="btn ghost" data-go="#/notice">班级通知</button>
      <button class="btn primary" data-go="#/display" id="btn-show">展示页</button>
      <button class="btn ghost" data-go="#/settings">设置</button>
    </header>
    <div class="grid-wrap">
      <div class="grid-subjects">${cards}</div>
    </div>
    <footer class="statusbar">
      <div class="day-bar">
        ${[-2, -1, 0, 1, 2].map((n) => {
    const d = addDays(todayStr(), n);
    const label = ['前天', '昨天', '今天', '明天', '后天'][n + 2];
    return `<button class="day-chip${d === date ? ' on' : ''}" data-day="${d}">
        <span>${label}</span><small>${d.slice(5).replace('-', '/')}</small>
      </button>`;
  }).join('')}
      </div>
      <span>共 <b>${sum.items}</b> 项</span>
      <span>今晚必交 <b>${sum.tonight}</b> 项</span>
    </footer>`;
}

export function onClick(e) {
  const chip = e.target.closest('[data-day]');
  if (!chip) return;
  const d = chip.dataset.day;
  if (d === viewDate()) return;
  setViewDate(d);
  render(rootEl);
}
