import { PREFIX_MAP } from './palette.js';
import { joinTokens, todayStr, addDays } from './util.js';

export function emptyDraft(due = todayStr()) {
  return {
    action: '',
    material: '',
    extras: [],
    prefix: 'p',
    num: '',
    type: 'written',
    needCheck: false,
    needSubmit: true,
    due,
  };
}

export function rangeToken(draft, numOverride) {
  const n = (numOverride ?? draft.num).trim();
  if (!n) return '';
  const p = PREFIX_MAP[draft.prefix] || PREFIX_MAP.p;
  return p.wrap(n);
}

export function buildText(draft, numOverride) {
  return joinTokens([draft.action, draft.material, rangeToken(draft, numOverride), ...draft.extras]);
}

export const isDraftReady = (draft) => buildText(draft).length > 0;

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

/** 「P45-60」→ [45, 60]，只在单一连续区间时返回 */
export function parseRange(num) {
  const m = /^(\d+)\s*-\s*(\d+)$/.exec((num || '').trim());
  if (!m) return null;
  const a = Number(m[1]);
  const b = Number(m[2]);
  if (!Number.isFinite(a) || !Number.isFinite(b) || b <= a) return null;
  return [a, b];
}

/** 把 a-b 平均拆成 n 段，返回 [[a1,b1],[a2,b2],...] */
export function splitRange(num, n) {
  const r = parseRange(num);
  if (!r) return null;
  const [a, b] = r;
  const total = b - a + 1;
  if (total < n) return null;
  const base = Math.floor(total / n);
  const rem = total % n;
  const out = [];
  let cur = a;
  for (let i = 0; i < n; i += 1) {
    const size = base + (i < rem ? 1 : 0);
    out.push([cur, cur + size - 1]);
    cur += size;
  }
  return out;
}

/** 生成分天作业：每段一条 item，截止日依次推后 */
export function buildSplitItems(draft, chunks) {
  const p = PREFIX_MAP[draft.prefix] || PREFIX_MAP.p;
  return chunks.map(([a, b], i) => {
    const token = p.wrap(`${a}-${b}`);
    const text = joinTokens([draft.action, draft.material, token, ...draft.extras]);
    return {
      text,
      due: addDays(draft.due, i),
    };
  });
}

/** 从一句话里粗略推断作业类型，用来给手动输入的条目兜底 */
export function guessType(text) {
  if (/背|默写|熟读|朗读|诵读/.test(text)) return 'recite';
  if (/预习|先看|自学|阅读课本/.test(text)) return 'preview';
  return 'written';
}
