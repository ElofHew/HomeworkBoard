/**
 * 数据结构与默认值：schema 号、默认设置、把文件里的数据补齐成当前结构。
 * 这里不碰磁盘，也不碰界面。
 */
import {
  DEFAULT_NOTICE_TEMPLATES, DEFAULT_SUBJECTS, DEFAULT_TYPES, DEFAULT_ACTIONS, DEFAULT_MATERIALS, DEFAULT_ADDITIONAL, DEFAULT_EXTRAS,
  DEFAULT_CATS, DEFAULT_PREFIXES, DEFAULT_MARKS, DEFAULT_COLORS, DEFAULT_MINUTES, RAMPS,
} from '../palette.js';
import { uid } from '../util.js';

export const SCHEMA = 2;

export const clone = (v) => JSON.parse(JSON.stringify(v));

/** 类别的默认配色（对应 CSS 里的 --blk-*） */
export const DEFAULT_CAT_COLORS = {
  action: 'action', material: 'material', additional: 'custom', extra: 'extra',
};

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
    // 块以字母/数字开头时，前面补一个空格；spaceScope 决定只管范围块还是所有块
    spaceLatin: true,
    spaceScope: 'range',
  };
}

export function defaults() {
  return {
    schema: SCHEMA,
    settings: {
      theme: 'light',
      pin: '0000',
      // 当前看的是作业还是早读：'homework' | 'read'，作业与早读各存一套按天数据
      mode: 'homework',
      subjects: clone(DEFAULT_SUBJECTS),
      editor: defaultEditor(),
      ui: {
        scale: 1, text: 1, accent: '#185FA5', optimize: true, font: '',
        startHidden: false, hotkey: true, welcomeSeen: false,
        motion: true,
        glass: { on: false, blur: 14, alpha: 0.62 },
      },
      display: { scale: 1, showMinutes: true, showToday: true, showCrossDay: true, onlyUndone: false, compactCards: false, fullBleed: false, layoutMode: 'auto', crossDayCutoff: { '': '07:00', '课前': '07:00', '早晨': '08:00', '上午': '12:00', '中午': '14:00', '下午': '18:00', '傍晚': '19:00', '晚上': '22:00' }, bg: '', layout: 'manual', order: [], fill: false, showClock: true, showPager: false, pagerSeconds: 15 },
      // 早读：总开关、励志语、倒计时、今日检查横幅、页面主题与背景
      read: {
        on: true,
        quote: false,
        countdown: false,
        enrollYear: 0,
        holidays: false,
        cdStyle: 'ring',
        banner: true,
        quoteBig: false,
        theme: 'follow',
        bgMode: 'follow',
        bgImage: '',
        bgFit: 'cover',
        // 句库分类：内置三类不能删改名，只能停用；自建的可增删改并自己加句子
        cats: [
          { id: 'classic', name: '古文名句', on: true, builtin: true },
          { id: 'quote', name: '名人名言', on: true, builtin: true },
          { id: 'modern', name: '现代心语', on: true, builtin: true },
        ],
        // 今日励志语的抽签记录：{ date, t, seen[] }
        pick: { date: '', t: '', seen: [] },
      },
      estimateOn: true,
      background: { kind: 'color', color: '', image: '', fit: 'cover' },
      templates: [],
      noticeTemplates: clone(DEFAULT_NOTICE_TEMPLATES),
      autoTheme: { on: false, lightFrom: '07:00', darkFrom: '19:00' },
      themeOverride: null,
      notice: { pos: 'top', scale: 1, bg: '', fold: false, carousel: false, carouselSeconds: 8 },
      // source：更新源，空＝还没定（首次启动按本机地区猜一个），之后只认 github / gitee
      update: { auto: true, lastCheck: 0, source: '' },
      snapshotKeep: 30,
    },
    days: {},
    // 早读任务，结构和 days 一样，存在数据目录的 reads/
    reads: {},
    recent: [],
  };
}

export function normalizeEditor(src) {
  const d = defaultEditor();
  if (!src || typeof src !== 'object') return d;
  const out = { ...d, ...src };
  out.cats = Array.isArray(out.cats) && out.cats.length
    ? out.cats
      .filter((c) => c && c.id)
      .map((c, i) => ({
        id: String(c.id),
        name: String(c.name || `类别${i + 1}`),
        items: Array.isArray(c.items) ? c.items.map(String) : [],
        color: c.color || DEFAULT_CAT_COLORS[c.id] || 'custom',
        builtin: DEFAULT_CATS.some((x) => x.id === c.id),
      }))
    : DEFAULT_CATS.map((c) => ({ ...c, color: DEFAULT_CAT_COLORS[c.id] || 'custom', items: clone(editorItems(c.id)) }));

  for (const key of ['prefixes']) {
    if (!Array.isArray(src[key])) continue;
    out[key] = src[key]
      .filter((x) => x && typeof x === 'object' && x.id)
      .map((x) => ({ ...x, id: String(x.id), name: String(x.name || x.id || '') }));
  }
  // 类型与处置只保留内置预设：不再允许自定义增删改
  out.types = clone(DEFAULT_TYPES);
  out.marks = clone(DEFAULT_MARKS);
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

export function emptyDay(date) {
  return { date, notices: [], subjects: {}, checks: [] };
}

/** 补齐一天的数据；不认识的字段直接丢掉 */
export function normalizeDay(date, raw) {
  const d = emptyDay(date);
  if (!raw || typeof raw !== 'object') return d;
  d.notices = Array.isArray(raw.notices)
    ? raw.notices
      .filter((n) => n && String(n.text || '').trim())
      .map((n) => ({
        id: String(n.id || uid()),
        text: String(n.text),
        author: String(n.author || ''),
        at: String(n.at || ''),
      }))
    : [];
  d.checks = Array.isArray(raw.checks) ? raw.checks.map(String) : [];
  const subs = raw.subjects && typeof raw.subjects === 'object' ? raw.subjects : {};
  for (const [sid, rec] of Object.entries(subs)) {
    if (!rec || !Array.isArray(rec.items) || !rec.items.length) continue;
    d.subjects[String(sid)] = {
      updatedAt: String(rec.updatedAt || ''),
      items: rec.items.filter(Boolean),
    };
  }
  return d;
}
