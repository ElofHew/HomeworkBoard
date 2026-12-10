import { getDay, enabledSubjects, viewDate, setViewDate, itemMarks, isReadMode } from '../state.js';
import { addDays, todayStr, dateLabel, weekday, esc } from '../util.js';
import { weekTpl } from './tpl/week.tpl.js';
import { footHTML, pickDay } from './foot.js';
import { icon } from '../icons.js';
import { subjectAccent } from '../color.js';
import { RAMPS } from '../palette.js';

/** 本周一：把周日当第 0 天算，避免把周一算成上周 */
function mondayOf(date) {
  const d = new Date(`${date}T00:00:00`);
  const shift = (d.getDay() + 6) % 7;
  return addDays(date, -shift);
}

let rootEl = null;

export function render(root) {
  rootEl = root;
  const read = isReadMode();
  const today = todayStr();
  const cur = viewDate();
  const monday = mondayOf(today);
  const days = Array.from({ length: 7 }, (_, i) => addDays(monday, i));

  const columns = days.map((d) => {
    const day = getDay(d);
    const rows = enabledSubjects()
      .map((s) => {
        const a = day.subjects[s.id];
        const items = a?.items || [];
        if (!items.length) return '';
        // 早读没有「上交」，不标必交数
        const hot = read ? 0 : items.filter((i) => itemMarks(i).includes('submit')).length;
        return `<div class="week-row">
            <span class="week-subj" style="--c-fg:${subjectAccent(s, (r) => RAMPS[r] || RAMPS.gray)}">${esc(s.name)}</span>
            <span class="week-n">${items.length} 项${hot ? `<i class="week-hot">${hot}</i>` : ''}</span>
          </div>`;
      })
      .filter(Boolean)
      .join('');

    const cls = [
      'week-col',
      d === today ? 'is-today' : '',
      d === cur ? 'is-cur' : '',
      d > today ? 'is-future' : '',
    ].filter(Boolean).join(' ');

    return `<button class="${cls}" data-day="${d}">
        <span class="week-head">${weekday(d)}<small>${dateLabel(d)}</small></span>
        <span class="week-body">${rows || `<span class="week-empty">没有${read ? '早读' : '作业'}</span>`}</span>
        <span class="week-dow">${weekday(d).slice(-1)}</span>
      </button>`;
  }).join('');

  root.innerHTML = weekTpl({
    title: read ? '本周早读' : '本周作业',
    range: `${dateLabel(monday)} — ${dateLabel(addDays(monday, 6))}`,
    columns,
    foot: footHTML({ active: 'week' }),
    icon: (n, sz) => icon(n, sz),
  });
}

export function onClick(e) {
  // 底栏时间线：只换查看的那天，留在本周页
  const d = pickDay(e);
  if (d) {
    if (d !== viewDate()) { setViewDate(d); render(rootEl); }
    return;
  }
  // 点某一列：切到那天并回主页布置
  const col = e.target.closest('.week-col');
  if (!col) return;
  setViewDate(col.dataset.day);
  location.hash = '#/';
}
