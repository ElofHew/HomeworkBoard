import { assignmentsOf, getDay, dayMap, enabledSubjects, itemMarks, estimateOn, viewDate, setViewDate, subjectById, typeById, markById, isReadMode, hotMark } from '../state.js';
import { addDays, todayStr, dateLabel, weekday, esc } from '../util.js';
import { estimateMinutes } from '../compose.js';
import { statsTpl } from './tpl/stats.tpl.js';
import { footHTML, pickDay } from './foot.js';
import { icon } from '../icons.js';
import { saveExport, openExports } from '../storage.js';
import { toast } from '../ui.js';
import { drawStats } from '../export-image.js';

/** 统计页的筛选状态：本次会话内保留，切页再回来仍是上次的选择 */
let range = 'week';
let sortBy = 'mins';
let lastRoot = null;
let lastStats = null;

const RANGES = [
  ['today', '今天'],
  ['week', '本周'],
  ['month', '本月'],
  ['all', '全部'],
];

function minsOf(it) {
  if (!estimateOn()) return 0;
  return it.minutes ?? estimateMinutes(it.text, it.type);
}

function csvCell(v) {
  const s = String(v ?? '');
  return /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

/** 把当前范围里的作业铺成一张表；带 BOM，Excel 直接打开不乱码 */
function buildCSV(days) {
  const rows = [['日期', '科目', isReadMode() ? '早读' : '作业', '类型', '处置', '截止', '时点', '用时(分钟)']];
  for (const d of days) {
    for (const a of assignmentsOf(d, set)) {
      const subj = subjectById(a.subjectId);
      if (!subj) continue;
      for (const it of a.items) {
        const mk = itemMarks(it).map((id) => markById(id)?.name).filter(Boolean);
        rows.push([
          d,
          subj.name,
          it.text,
          typeById(it.type).name,
          mk.length ? mk.join('、') : (read ? '' : '无需处置'),
          it.due,
          it.slot || '',
          estimateOn() ? minsOf(it) : '',
        ]);
      }
    }
  }
  return `\uFEFF${rows.map((r) => r.map(csvCell).join(',')).join('\r\n')}`;
}

/** 本周一：周日记成第 0 天，避免把周一算到上周 */
function mondayOf(date) {
  const d = new Date(`${date}T00:00:00`);
  return addDays(date, -((d.getDay() + 6) % 7));
}

/** 统计页看哪一套数据：'days' 作业 / 'reads' 早读，默认跟当前模式走 */
let dataKind = '';

function currentKind() {
  if (dataKind === 'days' || dataKind === 'reads') return dataKind;
  return isReadMode() ? 'reads' : 'days';
}

function daysOf(kind, today, set) {
  if (kind === 'today') return [today];
  if (kind === 'week') {
    const mon = mondayOf(today);
    const n = Math.max(1, (new Date(`${today}T00:00:00`) - new Date(`${mon}T00:00:00`)) / 86400000 + 1);
    return Array.from({ length: n }, (_, i) => addDays(mon, i));
  }
  if (kind === 'month') {
    const first = `${today.slice(0, 7)}-01`;
    const n = Number(today.slice(8));
    return Array.from({ length: n }, (_, i) => addDays(first, i));
  }
  const all = Object.keys(dayMap(set)).filter((d) => d <= today).sort();
  const from = all[0] || today;
  const n = Math.round((new Date(`${today}T00:00:00`) - new Date(`${from}T00:00:00`)) / 86400000) + 1;
  return Array.from({ length: Math.max(1, n) }, (_, i) => addDays(from, i));
}

export function render(root) {
  lastRoot = root;
  const set = currentKind();
  const read = set === 'reads';
  const noun = read ? '早读' : '作业';
  const today = todayStr();
  const days = daysOf(range, today, set);

  let totalItems = 0;
  let totalMins = 0;
  let totalSubmit = 0;
  const byDay = [];
  const bySubj = new Map();

  for (const d of days) {
    const day = getDay(d, set);
    let n = 0;
    let m = 0;
    let hot = 0;
    for (const a of assignmentsOf(d, set)) {
      for (const it of a.items) {
        const mm = minsOf(it);
        n += 1;
        m += mm;
        if (itemMarks(it).includes(hotMark(set))) {
          hot += 1;
          totalSubmit += 1;
        }
        const cur = bySubj.get(a.subjectId) || { n: 0, m: 0 };
        cur.n += 1;
        cur.m += mm;
        bySubj.set(a.subjectId, cur);
      }
    }
    totalItems += n;
    totalMins += m;
    byDay.push({ d, n, m, hot });
  }

  // 天数多的时候柱状图挤成一团，只画最近 30 天
  const chartDays = byDay.slice(-30);
  const peak = Math.max(1, ...chartDays.map((x) => x.n));
  const daily = chartDays.map((x) => `
      <div class="bar-col" title="${dateLabel(x.d)}：${x.n} 项${x.m ? `，约 ${x.m} 分` : ''}">
        <div class="bar-fill" style="height:${Math.round((x.n / peak) * 100)}%"></div>
        <span class="bar-day">${Number(x.d.slice(8))}</span>
      </div>`).join('');

  const list = enabledSubjects().map((s) => ({ s, st: bySubj.get(s.id) || { n: 0, m: 0 } }));
  list.sort((a, b) => (sortBy === 'mins' ? b.st.m - a.st.m : b.st.n - a.st.n));

  const maxVal = Math.max(1, ...list.map((x) => (sortBy === 'mins' ? x.st.m : x.st.n)));
  const subjectRows = list.map(({ s, st }) => {
    const val = sortBy === 'mins' ? st.m : st.n;
    return `
      <div class="subj-stat">
        <span class="subj-stat-name">${esc(s.name)}</span>
        <span class="subj-stat-bar"><i style="width:${Math.round((val / maxVal) * 100)}%"></i></span>
        <span class="subj-stat-val">${st.n} 项${st.m ? ` · ${st.m} 分` : ''}</span>
      </div>`;
  }).join('');

  lastStats = {
    title: read ? '早读统计' : '作业统计',
    subtitle: `${dateLabel(days[0])} — ${dateLabel(days[days.length - 1])}`,
    cards: [
      { value: totalItems, label: `项${noun}` },
      { value: estimateOn() ? totalMins : '—', label: estimateOn() ? '分钟总计' : '用时已关闭' },
      { value: Math.round(totalItems / Math.max(1, days.length)), label: '项 / 天' },
      { value: totalSubmit, label: read ? '项已标注' : '项要上交' },
    ],
    rows: list.map(({ s, st }) => ({
      name: s.name,
      value: sortBy === 'mins' ? st.m : st.n,
      text: `${st.n} 项${st.m ? ` · ${st.m} 分` : ''}`,
    })),
  };

  const cards = `
      <div class="stat-card"><b>${totalItems}</b><span>项${noun}</span></div>
      <div class="stat-card"><b>${estimateOn() ? totalMins : '—'}</b><span>${estimateOn() ? '分钟总计' : '用时已关闭'}</span></div>
      <div class="stat-card"><b>${Math.round(totalItems / Math.max(1, days.length))}</b><span>项 / 天</span></div>
      <div class="stat-card"><b>${totalSubmit}</b><span>${read ? '项已标注' : '项要上交'}</span></div>`;

  const body = `
      <div class="stats-cards">${cards}</div>
      <div class="stats-block">
        <div class="stats-title">每日总量</div>
        <div class="stats-bars">${daily}</div>
      </div>
      <div class="stats-block">
        <div class="stats-title">各科累计${totalItems ? '' : ` · 这段时间还没有${noun}记录`}</div>
        <div class="stats-subject">${subjectRows}</div>
      </div>`;

  root.innerHTML = statsTpl({
    title: read ? '早读统计' : '作业统计',
    range: `${dateLabel(days[0])} — ${dateLabel(days[days.length - 1])} · ${weekday(today)}`,
    body,
    foot: footHTML({ active: 'stats' }),
    icon: (n, sz) => icon(n, sz),
    kindSeg: [['days', '作业'], ['reads', '早读']].map(([k, label]) =>
      `<button data-stats-kind="${k}" class="${set === k ? 'on' : ''}">${label}</button>`).join(''),
    rangeSeg: RANGES.map(([k, label]) =>
      `<button data-range="${k}" class="${range === k ? 'on' : ''}">${label}</button>`).join(''),
    sortSeg: [['count', '条目数'], ['mins', '总时长']].map(([k, label]) =>
      `<button data-sort="${k}" class="${sortBy === k ? 'on' : ''}">${label}</button>`).join(''),
  });
}

/** 只换数据区：顶栏的筛选项留在原地，切换时直接更新内容、不再播过渡 */
function refreshBody() {
  const saved = lastRoot;
  const tmp = document.createElement('div');
  render(tmp);
  lastRoot = saved;

  const fresh = tmp.querySelector('#stats-body');
  const cur = lastRoot.querySelector('#stats-body');
  if (!fresh || !cur) return;
  cur.innerHTML = fresh.innerHTML;
  // 筛选条留在 DOM 里，顶栏的区间文字也要跟着换
  const sub = lastRoot.querySelector('.bar-sub');
  if (sub && lastStats) sub.textContent = `${lastStats.subtitle} · ${weekday(todayStr())}`;
}

export function onClick(e) {
  const png = e.target.closest('[data-act="png"]');
  if (png) {
    if (!lastStats) return;
    const { name, blob } = drawStats(lastStats);
    saveExport(name, blob).then((p) => {
      if (!p) { toast('导出失败'); return; }
      openExports();
      toast('统计图已导出，正在打开文件夹');
    });
    return;
  }
  const csv = e.target.closest('[data-act="csv"]');
  if (csv) {
    const days = daysOf(range, todayStr(), currentKind());
    const name = `stats-${days[0]}_${days[days.length - 1]}.csv`;
    saveExport(name, buildCSV(days, currentKind())).then((p) => {
      if (!p) { toast('导出失败'); return; }
      openExports();
      toast('CSV 已导出，正在打开文件夹');
    });
    return;
  }

  // 底栏时间线：换查看的那天，整页重画（底栏的统计数字也跟着变）
  const d = pickDay(e);
  if (d) {
    if (d !== viewDate()) { setViewDate(d); render(lastRoot); }
    return;
  }
  const k = e.target.closest('[data-stats-kind]');
  if (k && k.dataset.statsKind !== currentKind()) {
    dataKind = k.dataset.statsKind;
    render(lastRoot);
    return;
  }
  const r = e.target.closest('[data-range]');
  if (r && range !== r.dataset.range) {
    range = r.dataset.range;
    lastRoot.querySelectorAll('[data-range]').forEach((b) => b.classList.toggle('on', b === r));
    refreshBody();
    return;
  }
  const s = e.target.closest('[data-sort]');
  if (s && sortBy !== s.dataset.sort) {
    sortBy = s.dataset.sort;
    lastRoot.querySelectorAll('[data-sort]').forEach((b) => b.classList.toggle('on', b === s));
    refreshBody();
  }
}
