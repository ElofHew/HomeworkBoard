/**
 * 配色计算：科目和积木类别都允许用任意 hex，这里把 hex 派生成
 * 「浅底 / 深字 / 强调」三件套，命名色（red、action…）仍走 CSS 变量。
 */

export function isHex(v) {
  return typeof v === 'string' && /^#[0-9a-fA-F]{6}$/.test(v);
}

export function themeName() {
  return document.documentElement.dataset.theme === 'dark' ? 'dark' : 'light';
}

/** 把 a 往 b 方向混，amount 是 b 的占比 */
export function mix(a, b, amount) {
  const pa = hexToRgb(a);
  const pb = hexToRgb(b);
  const t = Math.max(0, Math.min(1, amount));
  const r = Math.round(pa[0] + (pb[0] - pa[0]) * t);
  const g = Math.round(pa[1] + (pb[1] - pa[1]) * t);
  const bl = Math.round(pa[2] + (pb[2] - pa[2]) * t);
  return `#${[r, g, bl].map((n) => n.toString(16).padStart(2, '0')).join('')}`;
}

function hexToRgb(hex) {
  const h = String(hex || '#888888').replace('#', '');
  const full = h.length === 3 ? h.split('').map((c) => c + c).join('') : h;
  return [0, 2, 4].map((i) => parseInt(full.slice(i, i + 2), 16) || 0);
}

function pageBg() {
  return themeName() === 'dark' ? '#14151A' : '#FFFFFF';
}

function readVar(name, fallback) {
  const v = getComputedStyle(document.documentElement).getPropertyValue(name).trim();
  return v || fallback;
}

/** 某个颜色（hex）的浅底色 */
export function softOf(hex) {
  return mix(hex, pageBg(), themeName() === 'dark' ? 0.82 : 0.86);
}

/** 科目卡片：--c-bg / --c-fg / --c-ac；force 用于强制按某个主题取色（早读经典样式） */
export function subjectVars(subject, rampOf, force) {
  const t = force === 'dark' || force === 'light' ? force : themeName();
  if (isHex(subject?.color)) {
    const hex = subject.color;
    const bg = mix(hex, t === 'dark' ? '#14151A' : '#FFFFFF', t === 'dark' ? 0.82 : 0.86);
    return `--c-bg:${bg};--c-fg:${mix(hex, t === 'dark' ? '#FFFFFF' : '#000000', 0.3)};--c-ac:${hex};`;
  }
  const ramp = rampOf(subject?.ramp);
  const [bg, fg, ac] = ramp[t];
  return `--c-bg:${bg};--c-fg:${fg};--c-ac:${ac};`;
}

export function subjectAccent(subject, rampOf) {
  if (isHex(subject?.color)) return subject.color;
  const ramp = rampOf(subject?.ramp);
  return ramp[themeName()][2];
}

/** 积木类别：--blk / --blk-soft，命名色读 CSS 变量 */
export function catVars(color) {
  if (isHex(color)) {
    // 深色主题下把字色提亮一点，否则深底配深字看不清
    const ink = themeName() === 'dark' ? mix(color, '#FFFFFF', 0.32) : color;
    return `--blk:${ink};--blk-soft:${softOf(color)};`;
  }
  const key = color || 'custom';
  return `--blk:${readVar(`--blk-${key}`, '#6B6B66')};--blk-soft:${readVar(`--blk-${key}-soft`, '#EFEFEC')};`;
}

/** 积木文字的前后底色，直接给 token 用 */
export function catInk(color) {
  const v = catVars(color);
  const blk = /--blk:([^;]+);/.exec(v)?.[1] || '#6B6B66';
  const soft = /--blk-soft:([^;]+)/.exec(v)?.[1] || '#EFEFEC';
  return { ink: blk, soft };
}

/** 科目默认颜色的 hex，用于设置里的取色器初始值 */
export function rampHex(rampObj) {
  return rampObj[themeName()][2];
}
