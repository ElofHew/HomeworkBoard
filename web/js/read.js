/**
 * 早读页要用到的东西：今日励志语、倒计时（高考 / 节日 / 节气）。
 * 励志语来自 ./quotes.js；这里只管「今天用哪一句」和「还有多少天」。
 */
import { state, save } from './state/store.js';
import { allQuotes } from './quotes.js';
import { todayStr } from './util.js';

/* ---------- 句库分类 ---------- */

/** 当前分类表；老数据没这个字段时补上内置三类 */
export function quoteCats() {
  const r = state().settings.read;
  if (!Array.isArray(r.cats) || !r.cats.length) {
    return [
      { id: 'classic', name: '古文名句', on: true, builtin: true },
      { id: 'quote', name: '名人名言', on: true, builtin: true },
      { id: 'modern', name: '现代心语', on: true, builtin: true },
    ];
  }
  return r.cats;
}

export const catById = (id) => quoteCats().find((c) => c.id === id) || null;

/** 某一类有多少句（内置类按句库统计，自建类按自己存的句子） */
export function catCount(cat) {
  if (!cat) return 0;
  if (cat.builtin) return allQuotes().filter((q) => q.k === cat.id).length;
  return (cat.items || []).length;
}

/** 当前启用的句子池：内置类按开关筛，自建类按自己的句子铺 */
export function quotePool() {
  const cats = quoteCats();
  const on = new Set(cats.filter((c) => c.on !== false).map((c) => c.id));
  const out = [];
  for (const q of allQuotes()) if (on.has(q.k)) out.push(q);
  for (const c of cats) {
    if (c.builtin || c.on === false) continue;
    for (const t of c.items || []) {
      const text = String(t || '').trim();
      if (text) out.push({ t: text, s: '', c: c.name, k: c.id });
    }
  }
  return out;
}

export function poolSize() {
  return quotePool().length;
}

/* ---------- 今日励志语 ---------- */

/** 已读记录按句子正文存：换分类、改句子都不会打乱「不重复」 */
function seenOf(pick) {
  return new Set((Array.isArray(pick.seen) ? pick.seen : []).map(String));
}

function rememberPick(date, text, seen) {
  const r = state().settings.read;
  const list = [...seen];
  // 只留最近两轮的记录，别让 app.json 无限长
  r.pick = { date, t: text, seen: list.slice(-2000) };
  save();
}

/**
 * 选句规则（沿用「每日晨读」那套）：
 * - 同一天固定一句，刷新、重开、切模式都不变；
 * - 跨天从未读池里随机抽，抽过的记下来，读完一轮再重来；
 * - 池子读空后从头开始，并避开上一句。
 * 池子为空（所有分类都关掉）时返回 null，展示页就不显示励志语。
 */
export function todayQuote(date = todayStr()) {
  const pool = quotePool();
  if (!pool.length) return null;
  const r = state().settings.read;
  const pick = r.pick && typeof r.pick === 'object' ? r.pick : {};

  if (pick.date === date && pick.t) {
    const hit = pool.find((x) => x.t === pick.t);
    if (hit) return hit;
  }

  const seen = seenOf(pick);
  let rest = pool.filter((x) => !seen.has(x.t));
  if (!rest.length) {
    seen.clear();
    rest = pool.slice();
  }
  // 新一轮的第一句别和上一句撞
  if (rest.length > 1 && pick.t) rest = rest.filter((x) => x.t !== pick.t);

  const q = rest[Math.floor(Math.random() * rest.length)] || pool[0];
  seen.add(q.t);
  rememberPick(date, q.t, seen);
  return q;
}

/**
 * 「换一换」：手动换一句，同样避开读过的和当前这句；
 * 换完在今天之内固定，和自动选出来的没区别。
 */
export function nextQuote(date = todayStr()) {
  const pool = quotePool();
  if (!pool.length) return null;
  if (pool.length < 2) return todayQuote(date);

  const r = state().settings.read;
  const pick = r.pick && typeof r.pick === 'object' ? r.pick : {};
  const seen = seenOf(pick);

  let rest = pool.filter((x) => !seen.has(x.t) && x.t !== pick.t);
  if (!rest.length) {
    seen.clear();
    rest = pool.filter((x) => x.t !== pick.t);
  }
  if (!rest.length) rest = pool.slice();

  const q = rest[Math.floor(Math.random() * rest.length)];
  seen.add(q.t);
  rememberPick(date, q.t, seen);
  return q;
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
