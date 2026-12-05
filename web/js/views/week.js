import { getDay, enabledSubjects, viewDate, setViewDate, itemMarks } from '../state.js';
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
  const today = todayStr();
  const cur = viewDate();
  const monday = mondayOf(today);
  const days = Array.from({ length: 7 }, (_, i) => addDays(monday, i));

  const columns = days.map((d) => {
    const day = getDay(d);
    const rows = enabledSubjects()
      .map((s) => {
        const a = day.assignments.find((x) => x.subjectId === s.id);
        const items = a?.items || [];
        if (!items.length) return '';
        const hot = items.filter((i) => itemMarks(i).includes('submit')).length;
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
        <span class="week-body">${rows || '<span class="week-empty">没有作业</span>'}</span>
        <span class="week-dow">${weekday(d).slice(-1)}</span>
      </button>`;
  }).join('');

  root.innerHTML = weekTpl({
    range: `${dateLabel(monday)} — ${dateLabel(addDays(monday, 6))}`,
    columns,
    foot: footHTML({ active: 'week' }),
    icon: (n, sz) => icon(n, sz),
  });
}

function accent(ramp) {
  const theme = document.documentElement.dataset.theme === 'dark' ? 'dark' : 'light';
  const table = {
    red: ['#D64545', '#FF8A80'], blue: ['#2C7BC9', '#7EB6F0'], purple: ['#7B5CD6', '#B39DFF'],
    teal: ['#17876D', '#5FD0B4'], amber: ['#B7791F', '#F0C069'], green: ['#2E7D53', '#6FCF97'],
    coral: ['#D9543F', '#FF9E88'], gray: ['#5C6370', '#A6ADBB'], pink: ['#C2447B', '#F08CB4'],
  };
  const pair = table[ramp] || table.gray;
  return theme === 'dark' ? pair[1] : pair[0];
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
