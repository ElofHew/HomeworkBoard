import { uid } from './util.js';
import { prefixes, editor } from './state.js';
import { LIMITS } from './palette.js';

/**
 * 造句草稿：一个有序的积木序列。
 * 点一次积木就往后追加一块，同一块可以反复用，预览按追加顺序排列。
 */
export function emptyDraft(due) {
  return {
    tokens: [],
    lastPrefix: prefixes()[0]?.id || 'p',
    type: 'written',
    marks: ['submit'],
    due,
    slot: '',
    minutes: '',
  };
}

export function prefixOf(id) {
  return prefixes().find((p) => p.id === id) || prefixes()[0] || { id: 'p', before: 'P', after: '' };
}

/** 范围块显示的文字；没有数字时给个占位 */
export function rangeText(tk, placeholder = '…') {
  const p = prefixOf(tk.prefix);
  const num = tk.num || placeholder;
  return `${p.before}${num}${p.after}`;
}

/** 给预览和导出用的分段 */
export function partsOf(draft) {
  return draft.tokens.map((tk) => (
    tk.kind === 'range'
      ? { id: tk.id, kind: 'range', text: rangeText(tk), empty: !tk.num }
      : { id: tk.id, kind: tk.kind, text: tk.text }
  ));
}

/** 结尾是字母/数字 */
const LATIN_END = /[A-Za-z0-9]$/;
/** 开头是字母/数字 */
const LATIN_HEAD = /^[A-Za-z0-9]/;

export function buildText(draft) {
  // 块与块直接相连，只有「字母/数字接字母/数字」才补一个空格（如 P45 T12）；
  // 设置里可以整体关掉。块内部自带的空格（「Unit 」）照旧保留。
  const gap = editor().spaceLatin !== false;
  let out = '';
  for (const p of partsOf(draft)) {
    if (p.empty) continue;
    const t = String(p.text || '').trim();
    if (!t) continue;
    if (out && gap && LATIN_END.test(out) && LATIN_HEAD.test(t)) out += ' ';
    out += t;
  }
  return out;
}

export const isDraftReady = (draft) => buildText(draft).length > 0;

export function pushToken(draft, kind, text) {
  if (draft.tokens.length >= LIMITS.tokensPerItem) return false;
  draft.tokens.push({ id: uid(), kind, text });
  return true;
}

/** 点范围积木：如果末尾正好是个空范围块，就换它的前缀，否则追加一块 */
export function pushRange(draft, prefixId) {
  draft.lastPrefix = prefixId;
  const last = draft.tokens[draft.tokens.length - 1];
  if (last && last.kind === 'range' && !last.num) {
    last.prefix = prefixId;
    return true;
  }
  if (draft.tokens.length >= LIMITS.tokensPerItem) return false;
  draft.tokens.push({ id: uid(), kind: 'range', prefix: prefixId, num: '' });
  return true;
}

export function removeToken(draft, id) {
  const i = draft.tokens.findIndex((t) => t.id === id);
  if (i < 0) return null;
  return draft.tokens.splice(i, 1)[0];
}

export function lastRange(draft) {
  for (let i = draft.tokens.length - 1; i >= 0; i -= 1) {
    if (draft.tokens[i].kind === 'range') return draft.tokens[i];
  }
  return null;
}

/** 把一次按键写进指定的范围块 */
export function applyKey(tk, k) {
  if (!tk) return;
  if (k === 'back') { tk.num = tk.num.slice(0, -1); return; }
  if (k === 'clear') { tk.num = ''; return; }
  if (tk.num.length >= 40) return;
  if (k === '-' && (tk.num === '' || tk.num.endsWith('-'))) return;
  if (k === '、' && (tk.num === '' || tk.num.endsWith('、'))) return;
  tk.num += k;
}

/** 数字键只允许 0-9 - 、，写进最后一个范围块；没有就新建一块 */
export function pressKey(draft, k) {
  let tk = lastRange(draft);
  if (!tk) {
    pushRange(draft, draft.lastPrefix || prefixes()[0]?.id || 'p');
    tk = lastRange(draft);
  }
  applyKey(tk, k);
}

/** 从一句话里粗略推断作业类型，给手动输入的条目兜底 */
export function guessType(text) {
  const list = editor().types.map((t) => t.id);
  const pick = (id, fallback) => (list.includes(id) ? id : fallback);
  if (/背|默写|熟读|朗读|诵读/.test(text)) return pick('recite', 'written');
  if (/整理|归纳|梳理/.test(text)) return pick('organize', 'written');
  if (/预习|先看|自学|阅读课本/.test(text)) return pick('preview', 'written');
  return 'written';
}

/** 预计用时（分钟）：按类型基础值 + 字数，取整到 step，上限 max */
export function estimateMinutes(text, typeId) {
  const cfg = editor().minutes;
  const chars = String(text || '').replace(/\s/g, '').length;
  if (!chars) return 0;
  const base = Number(cfg.base?.[typeId]) || 0;
  const raw = base + chars * (Number(cfg.perChar) || 0);
  const step = Number(cfg.step) || 5;
  const max = Number(cfg.max) || 90;
  return Math.min(max, Math.max(step, Math.round(raw / step) * step));
}

