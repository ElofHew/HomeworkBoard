/**
 * 早读页要用到的东西：今日励志语、倒计时（高考 / 节日 / 节气）。
 * 励志语来自 ./quotes.js；这里只管「今天用哪一句」和「还有多少天」。
 */
import { state, save } from './state/store.js';
import { allQuotes } from './quotes.js';
import { todayStr } from './util.js';

/* ---------- 今日励志语 ---------- */

/**
 * 选句规则（沿用「每日晨读」那套）：
 * - 同一天固定一句，刷新、重开、切模式都不变；
 * - 跨天从未读池里随机抽，抽过的记下来，读完一轮再洗牌重来；
 * - 新一轮的第一句避开上一句，不会相邻两天同句。
 */
export function todayQuote(date = todayStr()) {
  const list = allQuotes();
  const r = state().settings.read;
  const pick = r.pick && typeof r.pick === 'object' ? r.pick : {};
  const n = list.length;

  if (pick.date === date && Number.isInteger(pick.idx) && pick.idx >= 0 && pick.idx < n) {
    return { ...list[pick.idx], idx: pick.idx, cat: list[pick.idx].c };
  }

  const seen = new Set(
    (Array.isArray(pick.seen) ? pick.seen : []).filter((i) => Number.isInteger(i) && i >= 0 && i < n)
  );
  let pool = [];
  for (let i = 0; i < n; i += 1) if (!seen.has(i)) pool.push(i);

  let fresh = false;
  if (!pool.length) {
    fresh = true;
    pool = Array.from({ length: n }, (_, i) => i);
    seen.clear();
  }

  // 洗牌后取第一个
  for (let i = pool.length - 1; i > 0; i -= 1) {
    const j = Math.floor(Math.random() * (i + 1));
    [pool[i], pool[j]] = [pool[j], pool[i]];
  }
  // 新一轮开头别紧接着上一句
  if (fresh && n > 1 && pool[0] === pick.idx) {
    const k = 1 + Math.floor(Math.random() * (n - 1));
    [pool[0], pool[k]] = [pool[k], pool[0]];
  }

  const idx = pool[0];
  seen.add(idx);
  r.pick = { date, idx, seen: [...seen].sort((a, b) => a - b) };
  save();
  return { ...list[idx], idx, cat: list[idx].c };
}

/**
 * 「换一换」：手动换一句。同样避开已经读过的，池子空了就整库重来，
 * 换完这句在今天之内就固定下来，和自动选出来的没区别。
 */
export function nextQuote(date = todayStr()) {
  const list = allQuotes();
  const r = state().settings.read;
  const pick = r.pick && typeof r.pick === 'object' ? r.pick : {};
  const n = list.length;
  if (n < 2) return todayQuote(date);

  const cur = Number.isInteger(pick.idx) ? pick.idx : -1;
  const seen = new Set(
    (Array.isArray(pick.seen) ? pick.seen : []).filter((i) => Number.isInteger(i) && i >= 0 && i < n)
  );

  let pool = [];
  for (let i = 0; i < n; i += 1) if (!seen.has(i) && i !== cur) pool.push(i);
  if (!pool.length) {
    seen.clear();
    for (let i = 0; i < n; i += 1) if (i !== cur) pool.push(i);
  }

  const idx = pool[Math.floor(Math.random() * pool.length)];
  seen.add(idx);
  r.pick = { date, idx, seen: [...seen].sort((a, b) => a - b) };
  save();
  return { ...list[idx], idx, cat: list[idx].c };
}

/* ---------- 日期工具 ---------- */

function dayNo(d) {
  return Math.floor(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) / 86400000);
}

/** 按日历天算差，避免把今天的目标算成负数 */
export function daysBetween(a, b) {
  return Math.round(dayNo(b) - dayNo(a));
}

/* ---------- 节日与节气 ---------- */

const FIXED_HOLIDAYS = [
  [1, 1, '元旦'], [3, 8, '妇女节'], [3, 12, '植树节'], [5, 1, '劳动节'],
  [5, 4, '青年节'], [6, 1, '儿童节'], [7, 1, '建党节'], [8, 1, '建军节'],
  [9, 10, '教师节'], [10, 1, '国庆节'], [12, 25, '圣诞节'],
];

/** 农历节日按公历列出（2035 年中秋为推定值） */
const SPECIAL_HOLIDAYS = {
  2026: [[2, 17, '春节'], [6, 19, '端午节'], [9, 25, '中秋节']],
  2027: [[2, 6, '春节'], [6, 9, '端午节'], [9, 15, '中秋节']],
  2028: [[1, 26, '春节'], [5, 28, '端午节'], [10, 3, '中秋节']],
  2029: [[2, 13, '春节'], [6, 16, '端午节'], [9, 22, '中秋节']],
  2030: [[2, 3, '春节'], [6, 5, '端午节'], [9, 12, '中秋节']],
  2031: [[1, 23, '春节'], [6, 24, '端午节'], [10, 1, '中秋节']],
  2032: [[2, 11, '春节'], [6, 12, '端午节'], [9, 19, '中秋节']],
  2033: [[1, 31, '春节'], [6, 1, '端午节'], [9, 8, '中秋节']],
  2034: [[2, 19, '春节'], [6, 20, '端午节'], [9, 27, '中秋节']],
  2035: [[2, 8, '春节'], [6, 10, '端午节'], [9, 16, '中秋节']],
};

/** 二十四节气，按常年公历日期，个别年份相差一天 */
const SOLAR_TERMS = [
  [2, 4, '立春'], [2, 19, '雨水'], [3, 5, '惊蛰'], [3, 20, '春分'], [4, 5, '清明'], [4, 20, '谷雨'],
  [5, 5, '立夏'], [5, 21, '小满'], [6, 5, '芒种'], [6, 21, '夏至'], [7, 7, '小暑'], [7, 22, '大暑'],
  [8, 7, '立秋'], [8, 23, '处暑'], [9, 7, '白露'], [9, 23, '秋分'], [10, 8, '寒露'], [10, 23, '霜降'],
  [11, 7, '立冬'], [11, 22, '小雪'], [12, 7, '大雪'], [12, 22, '冬至'],
  [1, 5, '小寒'], [1, 20, '大寒'],
];

function yearHolidays(year) {
  const out = FIXED_HOLIDAYS.map(([m, d, n]) => ({ at: new Date(year, m - 1, d), name: n }));
  for (const [m, d, n] of SPECIAL_HOLIDAYS[year] || []) out.push({ at: new Date(year, m - 1, d), name: n });
  return out;
}

function nextHoliday(now) {
  const all = [...yearHolidays(now.getFullYear()), ...yearHolidays(now.getFullYear() + 1)];
  all.sort((a, b) => a.at - b.at);
  return all.find((x) => daysBetween(now, x.at) >= 0) || null;
}

function nextSolarTerm(now) {
  const all = [];
  for (const y of [now.getFullYear(), now.getFullYear() + 1]) {
    for (const [m, d, n] of SOLAR_TERMS) all.push({ at: new Date(y, m - 1, d), name: n });
  }
  all.sort((a, b) => a.at - b.at);
  return all.find((x) => daysBetween(now, x.at) >= 0) || null;
}

/** 入学年份；0 或空按当前学年推算（9 月开学算新学年） */
export function enrollYear(now = new Date()) {
  const v = Number(state().settings.read.enrollYear) || 0;
  if (v > 2000) return v;
  return now.getMonth() >= 8 ? now.getFullYear() : now.getFullYear() - 1;
}

export function gaokaoDate(now = new Date()) {
  return new Date(enrollYear(now) + 3, 5, 7);
}

/* ---------- 倒计时 ---------- */

const GAOKAO_MONTH = 6;
const GAOKAO_DAY = 7;

function item(key, label, days, pct) {
  return { key, label, days: Math.max(0, days), pct: Math.max(0, Math.min(1, pct)) };
}

/**
 * 当前要显示的倒计时，按「高考 → 节日 → 节气」排。
 * pct 是「已经走过多少」，圆环和进度条都用它。
 */
export function countdowns(now = new Date()) {
  const r = state().settings.read;
  const out = [];

  const gk = new Date(enrollYear(now) + 3, GAOKAO_MONTH - 1, GAOKAO_DAY);
  const start = new Date(enrollYear(now), 8, 1);
  const total = Math.max(1, daysBetween(start, gk));
  const left = daysBetween(now, gk);
  out.push(item('gaokao', `距 ${enrollYear(now) + 3} 高考`, left, 1 - left / total));

  if (r.holidays) {
    const hd = nextHoliday(now);
    if (hd) {
      const left2 = daysBetween(now, hd.at);
      out.push(item('holiday', left2 === 0 ? `今日${hd.name}` : `距${hd.name}`, left2, 1 - left2 / 365));
    }
    const term = nextSolarTerm(now);
    if (term) {
      const left3 = daysBetween(now, term.at);
      out.push(item('term', left3 === 0 ? `今日${term.name}` : `距${term.name}`, left3, 1 - left3 / 365));
    }
  }
  return out;
}

/** 早读页顶部那句日期，跟展示页一样用本地日期 */
export function todayLine(date = new Date()) {
  const week = ['星期日', '星期一', '星期二', '星期三', '星期四', '星期五', '星期六'];
  return `${date.getFullYear()}年${date.getMonth() + 1}月${date.getDate()}日 · ${week[date.getDay()]}`;
}
