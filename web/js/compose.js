import { PREFIX_MAP } from './palette.js';
import { joinTokens, needsSpace, todayStr } from './util.js';

export function emptyDraft(due = todayStr()) {
  return {
    action: '',
    material: '',
    custom: [],
    extras: [],
    prefix: 'p',
    num: '',
    type: 'written',
    mark: 'submit',
    slot: '',
    minutes: '',
    due,
  };
}

export function rangeToken(draft, numOverride) {
  const n = String(numOverride ?? draft.num).trim();
  if (!n) return '';
  const p = PREFIX_MAP[draft.prefix] || PREFIX_MAP.p;
  return p.wrap(n);
}

/**
 * 句子的分段组装：行为 → 材料 → 自定义块 → 补充 → 范围。
 * 返回带 kind 的数组，预览据此给每块上色。
 */
export function buildParts(draft) {
  const parts = [];
  if (draft.action) parts.push({ kind: 'action', text: draft.action });
  if (draft.material) parts.push({ kind: 'material', text: draft.material });
  for (const t of draft.custom) parts.push({ kind: 'custom', text: t });
  for (const t of draft.extras) parts.push({ kind: 'extra', text: t });
  const r = rangeToken(draft);
  if (r) parts.push({ kind: 'range', text: r });
  return parts;
}

/** 把分段按中文连写规则接成一句 */
export function joinParts(parts) {
  let out = '';
  for (const p of parts) {
    const t = String(p.text || '').trim();
    if (!t) continue;
    if (!out) { out = t; continue; }
    out += (needsSpace(out, t) ? ' ' : '') + t;
  }
  return out;
}

export function buildText(draft, numOverride) {
  if (numOverride === undefined) return joinParts(buildParts(draft));
  return joinTokens([
    draft.action, draft.material, ...draft.custom,
    ...draft.extras, rangeToken(draft, numOverride),
  ]);
}

export const isDraftReady = (draft) => buildParts(draft).length > 0;

/** 数字键只允许 0-9 - 、 */
export function pressKey(draft, k) {
  if (k === 'back') {
    draft.num = draft.num.slice(0, -1);
    return;
  }
  if (k === 'clear') {
    draft.num = '';
    return;
  }
  if (draft.num.length >= 14) return;
  if (k === '-' && (draft.num === '' || draft.num.endsWith('-'))) return;
  if (k === '、' && (draft.num === '' || draft.num.endsWith('、'))) return;
  draft.num += k;
}

/** 从一句话里粗略推断作业类型，用来给手动输入的条目兜底 */
export function guessType(text) {
  if (/背|默写|熟读|朗读|诵读/.test(text)) return 'recite';
  if (/整理|归纳|梳理/.test(text)) return 'organize';
  if (/预习|先看|自学|阅读课本/.test(text)) return 'preview';
  return 'written';
}

/** 预计用时（分钟）：课代表没填时按类型和字数估一个，取整到 5 分钟 */
const BASE_MINUTES = { written: 8, recite: 12, preview: 8, organize: 5 };

export function estimateMinutes(text, type = 'written') {
  const chars = String(text || '').replace(/\s/g, '').length;
  if (!chars) return 0;
  const raw = (BASE_MINUTES[type] ?? 8) + chars * 0.45;
  return Math.min(90, Math.max(5, Math.round(raw / 5) * 5));
}
