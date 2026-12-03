import { enabledSubjects, getDay, daySummary, estimateOn, viewDate, setViewDate, getNotices } from '../state.js';
import { RAMPS } from '../palette.js';
import { homeTpl } from './tpl/home.tpl.js';
import { icon } from '../icons.js';
import { todayStr, addDays, diffDays, dateLabel, weekday, esc, dueText } from '../util.js';
import { estimateMinutes } from '../compose.js';
import { drawDay } from '../export-image.js';
import { savePng } from '../storage.js';
import { toast } from '../ui.js';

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
        ${filled ? '' : '<span class="subj-badge">未布置</span>'}
        <span class="subj-peek${filled ? '' : ' subj-empty'}">${esc(peek)}</span>
        <span class="subj-foot">${esc(foot)}</span>
      </button>`;
  }).join('');

  const dayBar = [-2, -1, 0, 1, 2].map((n) => {
    const d = addDays(todayStr(), n);
    const label = ['前天', '昨天', '今天', '明天', '后天'][n + 2];
    return `<button class="day-chip${d === date ? ' on' : ''}" data-day="${d}">
        <span>${label}</span><small>${d.slice(5).replace('-', '/')}</small>
      </button>`;
  }).join('');

  const dateSub = `${dateLabel(date)} ${weekday(date)}${diffDays(date, todayStr()) === 0 ? '' : ' · 非今天'}`;

  const notes = getNotices(date);
  const noticeCard = notes.length
    ? `<button class="notice-card" data-go="#/notice">
         <span class="notice-card-tag">通知</span>
         <span class="notice-card-text">${esc(notes[0].text)}</span>
         ${notes.length > 1 ? `<span class="notice-card-more">+${notes.length - 1}</span>` : ''}
       </button>`
    : '';
  root.innerHTML = homeTpl({
    dateSub, cards, dayBar, sum, noticeCard,
    bell: icon('bell', '1.35em'),
    gear: icon('gear', '1.35em'),
  });
}

export function onClick(e) {
  if (e.target.closest('[data-act="export-img"]')) {
    const { name, blob } = drawDay(viewDate());
    savePng(name, blob).then((p) => toast(p ? '已存到数据目录 / exports' : '导出失败'));
    return;
  }

  const chip = e.target.closest('[data-day]');
  if (!chip) return;
  const d = chip.dataset.day;
  if (d === viewDate()) return;
  setViewDate(d);
  render(rootEl);
}
