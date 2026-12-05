import { store, loadBackground } from './storage.js';
import {
  DEFAULT_NOTICE_TEMPLATES, DEFAULT_SUBJECTS, DEFAULT_TYPES, DEFAULT_ACTIONS, DEFAULT_MATERIALS, DEFAULT_ADDITIONAL, DEFAULT_EXTRAS,
  DEFAULT_CATS,
  DEFAULT_PREFIXES, DEFAULT_MARKS, DEFAULT_COLORS, DEFAULT_MINUTES, RAMPS,
  LEGACY_ACTIONS, LEGACY_MATERIALS, LEGACY_ADDITIONAL, LEGACY_EXTRAS, LEGACY_PREFIX_IDS,
  LIMITS,
} from './palette.js';
import { todayStr, addDays, dateLabel, dueText, uid } from './util.js';
import { mix } from './color.js';

const SCHEMA = 1;
const KEEP_DAYS = 60;

const clone = (v) => JSON.parse(JSON.stringify(v));

/** 老版本把预设按 kind 存在四个数组里，默认值也从那儿来 */
function editorItems(kind) {
  if (kind === 'action') return DEFAULT_ACTIONS;
  if (kind === 'material') return DEFAULT_MATERIALS;
  if (kind === 'additional') return DEFAULT_ADDITIONAL;
  if (kind === 'extra') return DEFAULT_EXTRAS;
  return [];
}

function defaultEditor() {
  return {
    cats: DEFAULT_CATS.map((c) => ({ ...c, color: DEFAULT_CAT_COLORS[c.id] || 'custom', items: clone(editorItems(c.id)) })),
    prefixes: clone(DEFAULT_PREFIXES),
    types: clone(DEFAULT_TYPES),
    marks: clone(DEFAULT_MARKS),
    colors: { ...DEFAULT_COLORS },
    minutes: clone(DEFAULT_MINUTES),
  };
}

function defaults() {
  return {
    schemaVersion: SCHEMA,
    settings: {
      theme: 'light',
      pin: '0000',
      rotateSeconds: 15,
      subjects: clone(DEFAULT_SUBJECTS),
      editor: defaultEditor(),
      ui: { scale: 1, text: 1, accent: '#185FA5', half: 0, optimize: true, font: '', startHidden: false },
      display: { scale: 1, showMinutes: false, bg: '', layout: 'manual', order: [], drag: true, fill: false, showClock: true, showPager: false, pagerSeconds: 15 },
      estimateOn: true,
      motion: true,
      glass: { on: false, blur: 14, alpha: 0.62 },
      background: { kind: 'color', color: '', image: '', fit: 'cover' },
      templates: [],
      noticeTemplates: clone(DEFAULT_NOTICE_TEMPLATES),
      autoTheme: { on: false, lightFrom: '07:00', darkFrom: '19:00' },
      notice: { pos: 'top', scale: 1, bg: '' },
      update: { auto: true, lastCheck: 0 },
      snapshotKeep: 30,
    },
    days: {},
    recent: [],
  };
}

function mergeEditor(src) {
  const d = defaultEditor();
  if (!src || typeof src !== 'object') return d;
  const out = { ...d, ...src };
  // 老数据是 actions/materials/additional/extras 四份独立数组，迁到统一的 cats 里
  if (!Array.isArray(out.cats) || !out.cats.length) {
    out.cats = DEFAULT_CATS.map((c) => ({ ...c, items: clone(editorItems(c.id)) }));
  } else {
    out.cats = out.cats
      .filter((c) => c && c.id)
      .map((c, i) => ({
        id: String(c.id),
        name: String(c.name || `类别${i + 1}`),
        items: Array.isArray(c.items) ? c.items.map(String) : [],
        color: c.color || DEFAULT_CAT_COLORS[c.id] || 'custom',
        builtin: DEFAULT_CATS.some((d) => d.id === c.id),
      }));
  }
  delete out.actions;
  delete out.materials;
  delete out.additional;
  delete out.extras;

  for (const key of ['prefixes', 'types', 'marks']) {
    if (Array.isArray(src[key])) out[key] = src[key];
  }
  out.colors = { ...d.colors, ...(src.colors || {}) };
  const m = src.minutes || {};
  out.minutes = {
    base: { ...d.minutes.base, ...(m.base || {}) },
    perChar: Number.isFinite(m.perChar) ? m.perChar : d.minutes.perChar,
    step: Number.isFinite(m.step) && m.step > 0 ? m.step : d.minutes.step,
    max: Number.isFinite(m.max) && m.max > 0 ? m.max : d.minutes.max,
  };
  return out;
}

const EDITOR_MIGRATION = 'alpha-1.6';

/**
 * 一次性把老配置对齐到新词表。
 * 这一版把自带的预设块整体重排过：老默认块直接换成新表，
 * 只保留用户自己加的块（否则「积累」「周测卷」这类会被当成用户项留下来）。
 */
function migrateEditor(ed) {
  if (ed.migrate === EDITOR_MIGRATION) return;

  const legacy = {
    action: LEGACY_ACTIONS,
    material: LEGACY_MATERIALS,
    extra: LEGACY_EXTRAS,
    additional: LEGACY_ADDITIONAL,
  };
  const fresh = {
    action: DEFAULT_ACTIONS,
    material: DEFAULT_MATERIALS,
    extra: DEFAULT_EXTRAS,
    additional: DEFAULT_ADDITIONAL,
  };

  for (const id of Object.keys(fresh)) {
    const cat = ed.cats.find((c) => c.id === id);
    if (!cat) continue;
    const mine = (cat.items || []).filter((v) => !legacy[id].includes(v) && !fresh[id].includes(v));
    cat.items = [...fresh[id], ...mine].slice(0, LIMITS.presetPerCat);
  }

  // 类别顺序：行为 → 材料 → 补充 → 附加 → 自己加的
  const order = ['action', 'material', 'extra', 'additional'];
  ed.cats = [
    ...order.map((id) => ed.cats.find((c) => c.id === id)).filter(Boolean),
    ...ed.cats.filter((c) => !order.includes(c.id)),
  ];

  // 范围：更新内置前缀文案，去掉「第…套」，补上「§ …」，再按新顺序排
  ed.prefixes = (ed.prefixes || []).filter(
    (p) => !LEGACY_PREFIX_IDS.includes(p.id) || DEFAULT_PREFIXES.some((d) => d.id === p.id)
  );
  for (const d of DEFAULT_PREFIXES) {
    const hit = ed.prefixes.find((p) => p.id === d.id);
    if (hit) Object.assign(hit, { label: d.label, before: d.before, after: d.after });
    else ed.prefixes.push({ ...d });
  }
  const prefOrder = DEFAULT_PREFIXES.map((d) => d.id);
  ed.prefixes = [
    ...prefOrder.map((id) => ed.prefixes.find((p) => p.id === id)).filter(Boolean),
    ...ed.prefixes.filter((p) => !prefOrder.includes(p.id)),
  ].slice(0, LIMITS.presetRange);

  ed.migrate = EDITOR_MIGRATION;
}

let S = null;
/** 当前正在看/编辑的那一天（主页底部可切近 5 天），不落盘 */
let viewDay = null;

export function viewDate() {
  return viewDay || todayStr();
}

export function setViewDate(d) {
  viewDay = d || null;
}

/**
 * 接受任何版本的存档：版本比当前新就只警告、不丢数据；比当前旧则走迁移。
 * 以前的实现是 `schemaVersion === SCHEMA` 才用，版本一变就会把整份数据当空档覆盖掉。
 */
function adopt(raw) {
  if (!raw || typeof raw !== 'object') return defaults();
  const v = Number(raw.schemaVersion) || 0;
  if (v > SCHEMA) {
    console.warn(`数据版本 ${v} 比程序支持的 ${SCHEMA} 新，按兼容方式读取`);
  }
  // 预留：v < SCHEMA 时在这里补字段迁移
  raw.schemaVersion = SCHEMA;
  return raw;
}

export function load() {
  const raw = store.read();
  S = adopt(raw);
  const d = defaults();
  S.settings = { ...d.settings, ...(S.settings || {}) };

  // 科目表：老版本只有 settings.enabled 数组
  if (!Array.isArray(S.settings.subjects) || !S.settings.subjects.length) {
    const en = Array.isArray(S.settings.enabled) ? S.settings.enabled : null;
    S.settings.subjects = clone(DEFAULT_SUBJECTS)
      .map((s) => ({ ...s, on: en ? en.includes(s.id) : true }));
  }
  delete S.settings.enabled;
  delete S.settings.splitDays;

  S.settings.subjects = S.settings.subjects
    .filter((s) => s && s.id)
    .map((s) => ({
      id: String(s.id),
      name: String(s.name || '未命名'),
      ramp: RAMPS[s.ramp] ? s.ramp : 'gray',
      color: typeof s.color === 'string' && /^#[0-9a-fA-F]{6}$/.test(s.color) ? s.color : '',
      on: s.on !== false,
      // 内置科目不可改名/删色，只能停用；用户自己加的才随便改
      builtin: DEFAULT_SUBJECTS.some((d) => d.id === s.id),
    }));

  if (!Array.isArray(S.settings.noticeTemplates) || !S.settings.noticeTemplates.length) {
    S.settings.noticeTemplates = clone(DEFAULT_NOTICE_TEMPLATES);
  }
  S.settings.noticeTemplates = S.settings.noticeTemplates.map(String);

  S.settings.editor = mergeEditor(S.settings.editor);
  migrateEditor(S.settings.editor);
  // 数量上限兜底：老数据或手改过的 JSON 超了就在这里截掉
  {
    const ed = S.settings.editor;
    ed.types = ed.types.slice(0, LIMITS.types);
    ed.marks = ed.marks.slice(0, LIMITS.marks);
    ed.prefixes = ed.prefixes.slice(0, LIMITS.presetRange);
    const builtinCats = ed.cats.filter((c) => c.builtin);
    const userCats = ed.cats.filter((c) => !c.builtin).slice(0, LIMITS.userCats);
    ed.cats = [...builtinCats, ...userCats];
    for (const c of ed.cats) c.items = c.items.slice(0, LIMITS.presetPerCat);
  }
  S.settings.ui = { ...d.settings.ui, ...(S.settings.ui || {}) };
  S.settings.display = { ...d.settings.display, ...(S.settings.display || {}) };
  if (!Array.isArray(S.settings.display.order)) S.settings.display.order = [];
  // 半高档位改成了 60 / 75 / 90：老档位就近迁过去，免得升级后突然变成「关」
  const halfOld = { 50: 60, 65: 75, 80: 90 };
  const halfNow = Number(S.settings.ui.half) || 0;
  if (halfOld[halfNow]) S.settings.ui.half = halfOld[halfNow];
  // 快照保留天数只认 7 / 14 / 30
  S.settings.snapshotKeep = [7, 14, 30].includes(Number(S.settings.snapshotKeep)) ? Number(S.settings.snapshotKeep) : 30;
  S.settings.notice = { ...d.settings.notice, ...(S.settings.notice || {}) };
  S.settings.update = { ...d.settings.update, ...(S.settings.update || {}) };
  S.settings.autoTheme = { ...d.settings.autoTheme, ...(S.settings.autoTheme || {}) };
  S.settings.ui.glass = { ...d.settings.ui.glass, ...(S.settings.ui.glass || {}) };
  S.settings.background = { ...d.settings.background, ...(S.settings.background || {}) };
  S.settings.display.bgMode = S.settings.display.bgMode || 'follow';

  // 时点改过名字：老数据里的叫法统一迁到新叫法
  const slotMap = {
    早饭后: '早晨', 早读: '早晨', 早读后: '早晨',
    午休后: '中午', 午后: '下午',
    晚饭后: '傍晚', 饭后: '傍晚',
    放学后: '晚上',
  };
  for (const day of Object.values(S.days || {})) {
    for (const a of day.assignments || []) {
      for (const it of a.items || []) {
        if (it.slot && slotMap[it.slot]) it.slot = slotMap[it.slot];
      }
    }
  }
  // 退出密码固定 4 位，历史数据里更长的直接截断
  S.settings.pin = String(S.settings.pin || '').replace(/\D/g, '').slice(0, 4);
  S.days = S.days || {};
  S.recent = Array.isArray(S.recent) ? S.recent.slice(0, 30) : [];
  prune();
  return S;
}

export function state() {
  if (!S) load();
  return S;
}

export function save() {
  store.write(S);
}

export function setSetting(key, value) {
  state().settings[key] = value;
  save();
  if (key === 'theme') applyTheme();
}

const themeName = () => (document.documentElement.dataset.theme === 'dark' ? 'dark' : 'light');

/** 把 hex 颜色按比例混向另一色，用来生成浅底 */

/** 主题 + 积木颜色 + 界面缩放，全部写成 CSS 变量 */
/** 自动深浅色：按时间段决定当前用哪套配色 */
export function resolveTheme() {
  const cfg = state().settings.autoTheme || {};
  if (!cfg.on) return state().settings.theme === 'dark' ? 'dark' : 'light';
  const now = new Date();
  const mins = now.getHours() * 60 + now.getMinutes();
  const toMin = (v, fallback) => {
    const m = /^(\d{1,2}):(\d{2})$/.exec(v || '');
    return m ? Number(m[1]) * 60 + Number(m[2]) : fallback;
  };
  const light = toMin(cfg.lightFrom, 7 * 60);
  const dark = toMin(cfg.darkFrom, 19 * 60);
  const isLight = light <= dark ? (mins >= light && mins < dark) : (mins >= light || mins < dark);
  return isLight ? 'light' : 'dark';
}

/** 手动切主题：如果开着自动切换，就顺手关掉，免得一分钟后又跳回去 */
export function toggleTheme() {
  const s = state().settings;
  const next = (document.documentElement.dataset.theme === 'dark') ? 'light' : 'dark';
  s.theme = next;
  if (s.autoTheme?.on) s.autoTheme.on = false;
  applyTheme();
  save();
  return next;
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

  const url = b.kind === 'image' && b.image ? await loadBackground(b.image) : '';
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
  const d = state().settings.display;
  const el = document.querySelector('.view-display');
  delete root.dataset.dspImage;
  if (el) el.style.backgroundImage = '';

  if (d.bgMode === 'color') {
    root.style.setProperty('--dsp-bg-color', d.bg || (themeName() === 'dark' ? '#14151A' : '#F4F3EF'));
  } else if (d.bgMode === 'image' && d.bgImage) {
    const url = await loadBackground(d.bgImage);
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
  const t = resolveTheme();
  document.documentElement.dataset.theme = t;
  applyColors();
  applyUi();
  applyBackground();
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
  const half = [60, 75, 90].includes(Number(u.half)) ? Number(u.half) : 0;
  root.style.setProperty('--half-k', String(half ? half / 100 : 1));
  if (half) root.dataset.half = String(half);
  else delete root.dataset.half;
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
    root.style.setProperty('--glass-blur', `${Math.max(0, Math.min(40, Number(g.blur) || 14))}px`);
    root.style.setProperty('--glass-alpha', String(Math.max(0.2, Math.min(0.95, Number(g.alpha) || 0.62))));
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

/* ---------- 配置读取 ---------- */

export const editor = () => state().settings.editor;
export const types = () => editor().types;
export const marks = () => editor().marks;
export const prefixes = () => editor().prefixes;
export const subjects = () => state().settings.subjects;

export const typeById = (id) => types().find((t) => t.id === id) || types()[0] || { id: 'written', name: '书面', short: '书' };
export const markById = (id) => marks().find((m) => m.id === id) || null;
export const prefixById = (id) => prefixes().find((p) => p.id === id) || prefixes()[0] || { id: 'p', before: 'P', after: '' };
export const subjectById = (id) => subjects().find((s) => s.id === id) || null;

/** 用时估计总开关：关掉后编辑器、列表、展示页都不再显示时间 */
export function estimateOn() {
  return state().settings.estimateOn !== false;
}

export function enabledSubjects() {
  return subjects().filter((s) => s.on);
}

/* ---------- 按天存取 ---------- */

export function getDay(date) {
  const day = state().days[date];
  if (!day) return { notice: null, notices: [], assignments: [], checks: [] };
  if (!Array.isArray(day.checks)) day.checks = [];
  return day;
}

/** 课堂勾选：只记当天，写进当天的 checks 里 */
/* ---------- 内置项：软件自带的不可删改，用户新增的才可以 ---------- */

/** 类别的默认配色（对应 CSS 里的 --blk-*） */
export const DEFAULT_CAT_COLORS = {
  action: 'action', material: 'material', additional: 'custom', extra: 'extra',
};

const BUILTIN_PRESETS = {
  action: DEFAULT_ACTIONS,
  material: DEFAULT_MATERIALS,
  additional: DEFAULT_ADDITIONAL,
  extra: DEFAULT_EXTRAS,
};

export function isBuiltinSubject(id) {
  return DEFAULT_SUBJECTS.some((s) => s.id === id);
}

export function isBuiltinCat(id) {
  return DEFAULT_CATS.some((c) => c.id === id);
}

export function isBuiltinPreset(catId, value) {
  return (BUILTIN_PRESETS[catId] || []).includes(value);
}

export function isBuiltinItem(key, id) {
  if (key === 'prefixes') return DEFAULT_PREFIXES.some((x) => x.id === id);
  if (key === 'types') return DEFAULT_TYPES.some((x) => x.id === id);
  if (key === 'marks') return DEFAULT_MARKS.some((x) => x.id === id);
  return false;
}

export function noticeTemplates() {
  return state().settings.noticeTemplates;
}

export function saveNoticeTemplates(list) {
  state().settings.noticeTemplates = list;
  save();
}

export function getChecks(date) {
  return getDay(date).checks || [];
}

export function toggleCheck(date, id) {
  const day = dayOf(date, true);
  if (!Array.isArray(day.checks)) day.checks = [];
  const i = day.checks.indexOf(id);
  if (i >= 0) day.checks.splice(i, 1); else day.checks.push(id);
  save();
  return day.checks.includes(id);
}

function dayOf(date, create = false) {
  if (!state().days[date] && create) {
    state().days[date] = { notice: null, notices: [], assignments: [] };
  }
  return state().days[date];
}

export function getAssignment(date, subjectId) {
  const day = getDay(date);
  return day.assignments.find((a) => a.subjectId === subjectId) || null;
}

export function getItems(date, subjectId) {
  const a = getAssignment(date, subjectId);
  return a ? a.items.slice() : [];
}

export function putAssignment(date, subjectId, items) {
  const day = dayOf(date, true);
  const idx = day.assignments.findIndex((a) => a.subjectId === subjectId);
  if (!items || items.length === 0) {
    if (idx >= 0) day.assignments.splice(idx, 1);
  } else {
    const rec = { subjectId, items, updatedAt: new Date().toISOString() };
    if (idx >= 0) day.assignments[idx] = rec;
    else day.assignments.push(rec);
  }
  save();
}

/** 通知：新数据存 notices 数组，老数据只有单个 notice，读的时候自动兼容 */
export function getNotices(date) {
  const day = getDay(date);
  if (Array.isArray(day.notices)) return day.notices.filter((n) => n && String(n.text || '').trim());
  if (day.notice && String(day.notice.text || '').trim()) {
    return [{ id: 'legacy', text: day.notice.text, author: day.notice.author || '', at: day.notice.updatedAt || '' }];
  }
  return [];
}

export function setNotices(date, list) {
  const day = dayOf(date, true);
  const clean = (list || [])
    .map((n) => ({
      id: n.id || uid(),
      text: String(n.text || '').trim(),
      author: String(n.author || ''),
      at: n.at || new Date().toISOString(),
    }))
    .filter((n) => n.text);
  if (clean.length) day.notices = clean;
  else delete day.notices;
  delete day.notice;
  save();
}

/* ---------- 汇总 ---------- */

/** 处置：新数据读 marks 数组，老数据从 mark / needSubmit / needCheck 反推 */
export function itemMarks(it) {
  if (Array.isArray(it.marks)) return it.marks;
  if (typeof it.mark === 'string') return it.mark === 'none' ? [] : [it.mark];
  const out = [];
  if (it.needSubmit) out.push('submit');
  if (it.needCheck) out.push('selfcheck');
  return out;
}

export function daySummary(date) {
  const day = getDay(date);
  const subjectCount = day.assignments.length;
  const items = day.assignments.reduce((n, a) => n + a.items.length, 0);
  // 只有带「上交」的才算今天必交；其他标记只是说明怎么处理
  const tonight = day.assignments.reduce(
    (n, a) => n + a.items.filter((i) => i.due === date && itemMarks(i).includes('submit')).length, 0
  );
  return { subjects: subjectCount, items, tonight };
}

export function tonightItems(date) {
  const out = [];
  for (const a of getDay(date).assignments) {
    const subj = subjectById(a.subjectId);
    if (!subj) continue;
    for (const it of a.items) {
      if (it.due === date && itemMarks(it).includes('submit')) out.push({ subject: subj, item: it });
    }
  }
  return out;
}

/* ---------- 最近使用 ---------- */

export function pushRecent(text) {
  if (!text) return;
  const list = state().recent.filter((t) => t !== text);
  list.unshift(text);
  state().recent = list.slice(0, 24);
  save();
}

/** 找该科目最近一次（今天之前 60 天内）的布置，用于「沿用上次」 */
export function lastAssignments(subjectId, before) {
  const days = Object.keys(state().days).sort().reverse();
  for (const d of days) {
    if (d >= before) continue;
    const a = getDay(d).assignments.find((x) => x.subjectId === subjectId);
    if (a && a.items.length) return { date: d, items: a.items };
  }
  return null;
}

/* ---------- 历史 ---------- */

function prune() {
  const keys = Object.keys(S.days).sort();
  const limit = addDays(todayStr(), -KEEP_DAYS);
  for (const k of keys) {
    if (k < limit) delete S.days[k];
  }
  const all = Object.keys(S.days).sort();
  while (all.length > 200) delete S.days[all.shift()];
}

/* ---------- 复制成文字（发班级群） ---------- */

export function plainText(date) {
  const day = getDay(date);
  const lines = [`【${dateLabel(date)} 作业】`];
  const notes = getNotices(date);
  if (notes.length) {
    for (const n of notes) lines.push(`通知：${n.text}`);
    lines.push('');
  }
  const order = types().map((t) => t.id);
  for (const a of day.assignments) {
    const subj = subjectById(a.subjectId);
    if (!subj) continue;
    lines.push(`${subj.name}：`);
    const groups = {};
    // 按「日期 + 时点」分组，课前/晚饭后这类时点也各自成段
    for (const it of a.items) (groups[`${it.due}|${it.slot || ''}`] ||= []).push(it);
    for (const key of Object.keys(groups).sort()) {
      const [due, slot] = key.split('|');
      lines.push(`  〔${dueText(due, slot, date)}〕`);
      for (const it of groups[key].sort((x, y) => order.indexOf(x.type) - order.indexOf(y.type))) {
        const tags = [];
        const ms = itemMarks(it);
        for (const id of ms) {
          const m = markById(id);
          if (m) tags.push(m.name);
        }
        if (!ms.length) tags.push('不用交');
        if (it.type !== types()[0]?.id) tags.push(typeById(it.type).name);
        if (it.minutes && estimateOn()) tags.push(`约${it.minutes}分钟`);
        lines.push(`  · ${it.text}${tags.length ? `（${tags.join('，')}）` : ''}`);
      }
    }
  }
  return lines.join('\n');
}

export { uid };
