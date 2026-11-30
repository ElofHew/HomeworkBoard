export const $ = (sel, root = document) => root.querySelector(sel);
export const $$ = (sel, root = document) => Array.from(root.querySelectorAll(sel));

export const esc = (s) =>
  String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

export const uid = () => Math.random().toString(36).slice(2, 8) + Date.now().toString(36).slice(-3);

export const pad2 = (n) => String(n).padStart(2, '0');

export function parseDate(str) {
  const [y, m, d] = str.split('-').map(Number);
  return new Date(y, m - 1, d);
}

export function dateStr(d = new Date()) {
  return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;
}

export const todayStr = () => dateStr(new Date());

export function addDays(str, n) {
  const d = parseDate(str);
  d.setDate(d.getDate() + n);
  return dateStr(d);
}

export function diffDays(a, b) {
  return Math.round((parseDate(a) - parseDate(b)) / 86400000);
}

const WEEK = ['周日', '周一', '周二', '周三', '周四', '周五', '周六'];

export const dateLabel = (str) => {
  const d = parseDate(str);
  return `${d.getMonth() + 1}月${d.getDate()}日`;
};

export const weekday = (str) => WEEK[parseDate(str).getDay()];

/** 交作业时间的口语说法 */
export function dueLabel(due, base = todayStr()) {
  const n = diffDays(due, base);
  if (n === 0) return '今晚交';
  if (n === 1) return '明天交';
  if (n === 2) return '后天交';
  if (n < 0) return `${dateLabel(due)}已过`;
  return `${dateLabel(due)}交`;
}

/** 带时点的截止说法：今天+课前 → 「课前」，明天+课前 → 「明天课前」 */
export function dueText(due, slot, base = todayStr()) {
  const n = diffDays(due, base);
  const day = n === 0 ? '' : dueLabel(due, base).replace('交', '');
  if (slot) return day ? `${day}${slot}` : slot;
  return n === 0 ? '今晚' : day;
}

/** 中文连写规则：汉字之间不加空格，汉字与拉丁/数字之间加一个空格 */
const CJK_END = /[\u4e00-\u9fa5\u3011\u300b\u3009\u300f\uff09]$/;
const CJK_HEAD = /^[\u4e00-\u9fa5\u3010\u300a\u3008\u300c\uff08]/;
/** 这些标点紧跟在前文后面，不占空格 */
const NO_SPACE_BEFORE = /^[，。、；：）》】”’！？]$/;
/** 这些符号后面不加空格 */
const NO_SPACE_AFTER = /[“‘（【《]$/;

/** 两段文字之间要不要空格 */
export function needsSpace(prev, next) {
  if (!prev || !next) return false;
  if (NO_SPACE_BEFORE.test(next) || NO_SPACE_AFTER.test(prev.slice(-1))) return false;
  return !(CJK_END.test(prev) && CJK_HEAD.test(next));
}

export function joinTokens(tokens) {
  let out = '';
  for (const raw of tokens) {
    const t = String(raw || '').trim();
    if (!t) continue;
    if (!out) { out = t; continue; }
    out += (needsSpace(out, t) ? ' ' : '') + t;
  }
  return out;
}

export function clamp(n, a, b) { return Math.min(b, Math.max(a, n)); }
