/**
 * 主页底栏：本周 / 统计 / 导出（首页）或 主页（子页），加上近五天时间线。
 * 首页、本周、统计三处共用同一份，避免各写一遍。
 */
import { daySummary, viewDate, hotLabel } from '../state.js';
import { todayStr, addDays } from '../util.js';
import { icon } from '../icons.js';

const DAY_LABELS = ['前天', '昨天', '今天', '明天', '后天'];

/**
 * @param {{ active?: 'week'|'stats'|'', showExport?: boolean }} opt
 *   active：当前所在的子页，对应按钮高亮；showExport：首页才放导出菜单，子页换成「主页」
 */
export function footHTML({ active = '', showExport = false } = {}) {
  const date = viewDate();
  const sum = daySummary(date);

  const nav = (key, label, ico, href) =>
    `<button class="foot-btn${active === key ? ' on' : ''}" data-go="${href}">${icon(ico, '1em')}<span>${label}</span></button>`;

  const third = showExport
    ? `<div class="export-wrap">
        <button class="foot-btn" data-act="export">${icon('export', '1em')}<span>导出</span></button>
        <div class="export-menu" id="export-menu" hidden>
          <button data-export="img">${icon('image', '1em')}<span>图片</span></button>
          <button data-export="html">${icon('code', '1em')}<span>HTML</span></button>
          <button data-export="text">${icon('text', '1em')}<span>文字</span></button>
        </div>
      </div>`
    : nav('home', '主页', 'home', '#/');

  const dayBar = [-2, -1, 0, 1, 2].map((n) => {
    const d = addDays(todayStr(), n);
    return `<button class="day-chip${d === date ? ' on' : ''}" data-day="${d}">
        <span>${DAY_LABELS[n + 2]}</span><small>${d.slice(5).replace('-', '/')}</small>
      </button>`;
  }).join('');

  return `<footer class="statusbar">
      ${nav('week', '本周', 'calendar', '#/week')}
      ${nav('stats', '统计', 'chart', '#/stats')}
      ${third}
      <span>共 <b>${sum.items}</b> 项</span>
      <span>${hotLabel()} <b>${sum.tonight}</b> 项</span>
      <div class="day-bar">${dayBar}</div>
    </footer>`;
}

/** 底栏时间线：点某一天就切过去。返回被点的日期，没点到返回 null */
export function pickDay(e) {
  const chip = e.target.closest('.statusbar [data-day]');
  return chip ? chip.dataset.day : null;
}
