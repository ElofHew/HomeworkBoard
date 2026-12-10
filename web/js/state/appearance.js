/**
 * 外观：主题、强调色、缩放、背景图、字体，以及「设置某一项」这个动作。
 * 只改界面上的 CSS 变量与元素样式，不碰数据。
 */
import { state, save } from './store.js';
import { loadBackground } from '../storage.js';
import { mix } from '../color.js';

/** 改一项设置并落盘；改主题统一走 setTheme */
export function setSetting(key, value) {
  if (key === 'theme') return setTheme(value);
  state().settings[key] = value;
  save();
}

const themeName = () => (document.documentElement.dataset.theme === 'dark' ? 'dark' : 'light');

/** 背景图 data URL 缓存：自动深浅色每分钟刷新主题时不再重复读盘 */
const bgCache = new Map();

async function backgroundUrl(name) {
  if (!name) return '';
  if (bgCache.has(name)) return bgCache.get(name);
  const url = await loadBackground(name);
  if (url) bgCache.set(name, url);
  return url;
}

export function clearBackgroundCache(name) {
  if (name) bgCache.delete(name);
  else bgCache.clear();
}

/** 把 hex 颜色按比例混向另一色，用来生成浅底 */

const toMin = (v, fallback) => {
  const m = /^(\d{1,2}):(\d{2})$/.exec(v || '');
  return m ? Number(m[1]) * 60 + Number(m[2]) : fallback;
};

function themePoints(cfg) {
  return [toMin(cfg.lightFrom, 7 * 60), toMin(cfg.darkFrom, 19 * 60)]
    .sort((a, b) => a - b);
}

/** 自动切换的下一个时间点；用于定时和手动覆盖的截止时间 */
function nextAutoBoundary(cfg, from = Date.now()) {
  const now = new Date(from);
  const mins = now.getHours() * 60 + now.getMinutes();
  const points = themePoints(cfg);
  let next = points.find((m) => m > mins);
  let dayOffset = 0;
  if (next === undefined) {
    next = points[0];
    dayOffset = 1;
  }
  const target = new Date(now);
  target.setHours(0, 0, 0, 0);
  target.setMinutes(next);
  target.setDate(target.getDate() + dayOffset);
  return target.getTime();
}

/** 主题 + 积木颜色 + 界面缩放，全部写成 CSS 变量 */
/** 自动深浅色：按时间段决定当前用哪套配色；手动覆盖优先 */
export function resolveTheme() {
  const s = state().settings;
  const cfg = s.autoTheme || {};
  const ov = s.themeOverride;
  if (cfg.on && ov?.theme && Number(ov.until) > Date.now()) return ov.theme;
  if (!cfg.on) return s.theme === 'dark' ? 'dark' : 'light';
  const now = new Date();
  const mins = now.getHours() * 60 + now.getMinutes();
  const light = toMin(cfg.lightFrom, 7 * 60);
  const dark = toMin(cfg.darkFrom, 19 * 60);
  const isLight = light <= dark ? (mins >= light && mins < dark) : (mins >= light || mins < dark);
  return isLight ? 'light' : 'dark';
}

let autoThemeTimer = null;
/** 手动切换至少压过自动切换这么久，避免刚好卡在切换点被立刻盖掉 */
const MANUAL_HOLD_MS = 60 * 1000;

/** 到下一个切换点再重算主题，不再每分钟空跑 */
function scheduleAutoTheme() {
  clearTimeout(autoThemeTimer);
  autoThemeTimer = null;
  const s = state().settings;
  const cfg = s.autoTheme || {};
  if (!cfg.on) return;
  const now = Date.now();
  const boundary = nextAutoBoundary(cfg, now);
  const until = Number(s.themeOverride?.until) || 0;
  const target = until > now ? Math.min(boundary, until) : boundary;
  // 多等 200ms，避免刚好卡在分钟边界上读到旧时间
  autoThemeTimer = setTimeout(applyTheme, Math.max(500, target - now + 200));
}

/** 手动选主题：保留自动开关，只设置一段优先覆盖 */
export function setTheme(mode) {
  const s = state().settings;
  const theme = mode === 'dark' ? 'dark' : 'light';
  s.theme = theme;
  if (s.autoTheme?.on) {
    const now = Date.now();
    s.themeOverride = {
      theme,
      until: Math.max(nextAutoBoundary(s.autoTheme, now), now + MANUAL_HOLD_MS),
    };
  } else {
    s.themeOverride = null;
  }
  save();
  applyTheme();
  return theme;
}

/** 手动切主题：按当前实际显示取反，再交给 setTheme */
export function toggleTheme() {
  const next = document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark';
  return setTheme(next);
}

/**
 * 全局背景：纯色 / 图片。
 * 图片的 data URL 直接写到 #bg-layer 的 background-image 上——不能走 CSS 自定义属性，
 * Chromium 会把超长的变量值截断（约 1.9MB），2MB 以上的图就渲染不出来、回退成纯色。
 */
export async function applyBackground() {
  const b = state().settings.background || {};
  const root = document.documentElement;
  const layer = document.getElementById('bg-layer');
  const fallback = themeName() === 'dark' ? '#14151A' : '#F4F3EF';
  root.style.setProperty('--app-bg', b.color || fallback);

  const url = b.kind === 'image' && b.image ? await backgroundUrl(b.image) : '';
  if (!layer) return;
  if (url) {
    root.dataset.bg = 'image';
    layer.style.backgroundImage = `url("${url}")`;
    layer.style.backgroundSize = b.fit || 'cover';
  } else {
    root.dataset.bg = 'color';
    layer.style.backgroundImage = '';
  }
}

/** 展示页背景：跟随全局就留空，让底下的层透出来；独立图片同样直接写在元素上 */
export async function applyDisplayBackground() {
  const root = document.documentElement;
  const s = state().settings;
  const d = s.display;
  const read = s.read || {};
  const el = document.querySelector('.view-display');
  delete root.dataset.dspImage;
  if (el) el.style.backgroundImage = '';

  // 早读页可以单独挂一张背景图（仅「跟随全局」主题下有效）
  const ownRead = s.mode === 'read' && read.on !== false
    && read.theme !== 'classic' && read.bgMode === 'own' && read.bgImage;
  if (ownRead) {
    const url = await backgroundUrl(read.bgImage);
    root.style.setProperty('--dsp-bg-color', 'transparent');
    if (url) {
      root.dataset.dspImage = '1';
      const target = document.querySelector('.view-display');
      if (target) {
        target.style.backgroundImage = `url("${url}")`;
        target.style.backgroundSize = read.bgFit || 'cover';
      }
    }
    return;
  }

  if (d.bgMode === 'color') {
    root.style.setProperty('--dsp-bg-color', d.bg || (themeName() === 'dark' ? '#14151A' : '#F4F3EF'));
  } else if (d.bgMode === 'image' && d.bgImage) {
    const url = await backgroundUrl(d.bgImage);
    root.style.setProperty('--dsp-bg-color', 'transparent');
    if (url) {
      root.dataset.dspImage = '1';
      const target = document.querySelector('.view-display');
      if (target) {
        target.style.backgroundImage = `url("${url}")`;
        target.style.backgroundSize = d.bgFit || 'cover';
      }
    }
    return;
  } else {
    root.style.setProperty('--dsp-bg-color', 'transparent');
  }
}

export function applyTheme() {
  const s = state().settings;
  if (s.themeOverride && (!s.autoTheme?.on || Number(s.themeOverride.until) <= Date.now())) {
    s.themeOverride = null;
    save();
  }
  const t = resolveTheme();
  const prev = document.documentElement.dataset.theme;
  document.documentElement.dataset.theme = t;
  applyColors();
  applyUi();
  applyBackground();
  scheduleAutoTheme();
  if (prev !== t) {
    window.dispatchEvent(new CustomEvent('hwb:theme', { detail: { theme: t, prev } }));
  }
}

const fontCache = new Map();

/**
 * 本机有没有装这个字体：用 canvas 量同一串字在「指定字体 + 兜底」和「纯兜底」下的宽度，
 * 宽度变了就说明这个字体真的生效了（比 document.fonts.check 可靠）。
 */
export function fontAvailable(name) {
  const key = String(name || '').trim();
  if (!key) return false;
  if (fontCache.has(key)) return fontCache.get(key);

  const probe = 'mmmmmmmmmmlliWQ@#0123';
  const bases = ['monospace', 'sans-serif', 'serif'];
  const ctx = document.createElement('canvas').getContext('2d');
  const ok = bases.some((base) => {
    ctx.font = `72px "${base}"`;
    const w0 = ctx.measureText(probe).width;
    ctx.font = `72px "${key}", "${base}"`;
    const w1 = ctx.measureText(probe).width;
    return Math.abs(w0 - w1) > 0.5;
  });
  fontCache.set(key, ok);
  return ok;
}

/** 页面缩放、正文字号、强调色 */
export function applyUi() {
  const u = state().settings.ui;
  const root = document.documentElement;
  const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
  root.style.setProperty('--ui-scale', String(clamp(Number(u.scale) || 1, 0.75, 1.4)));
  root.style.setProperty('--text-scale', String(clamp(Number(u.text) || 1, 0.85, 1.4)));
  // 优化缩放：按视口宽度长字号；关掉就退回固定基准，交给 WebView
  if (u.optimize === false) root.dataset.fitScale = '0';
  else delete root.dataset.fitScale;
  const accent = /^#[0-9a-fA-F]{6}$/.test(u.accent || '') ? u.accent : '#185FA5';
  root.style.setProperty('--accent', accent);
  root.style.setProperty('--accent-soft', mix(accent, themeName() === 'dark' ? '#14151A' : '#FFFFFF', 0.86));
  root.style.setProperty('--accent-fg', readableInk(accent));
  // 自定义字体：本机没装就当没设，退回默认字体栈
  const font = String(u.font || '').replace(/["\\]/g, '').trim();
  if (font && fontAvailable(font)) root.style.setProperty('--app-font', `"${font}", var(--font-default)`);
  else root.style.removeProperty('--app-font');
  if (u.motion === false) root.dataset.motion = 'off';
  else delete root.dataset.motion;

  const g = u.glass || {};
  if (g.on) {
    root.dataset.glass = '1';
    const blur = Number.isFinite(Number(g.blur)) ? Number(g.blur) : 14;
    const alpha = Number.isFinite(Number(g.alpha)) ? Number(g.alpha) : 0.62;
    root.style.setProperty('--glass-blur', `${Math.max(0, Math.min(40, blur))}px`);
    root.style.setProperty('--glass-alpha', String(Math.max(0.2, Math.min(0.95, alpha))));
  } else {
    delete root.dataset.glass;
  }
}

/** 这个底色上用白字还是深字 */
export function readableInk(hex) {
  const s = String(hex).replace('#', '');
  const [r, g, b] = [0, 2, 4].map((i) => parseInt(s.slice(i, i + 2), 16) || 0);
  const lum = (0.299 * r + 0.587 * g + 0.114 * b) / 255;
  return lum > 0.62 ? '#101318' : '#FFFFFF';
}

export function applyColors() {
  const c = state().settings.editor.colors;
  const root = document.documentElement;
  const dark = themeName() === 'dark';
  for (const key of ['action', 'material', 'extra', 'range', 'custom']) {
    root.style.setProperty(`--blk-${key}`, c[key]);
    root.style.setProperty(`--blk-${key}-soft`, mix(c[key], dark ? '#15171C' : '#FFFFFF', 0.86));
  }
}
