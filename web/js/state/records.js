/**
 * 数据读取：设置里的词表与科目、内置项判定、按天的作业与通知、汇总与导出文字。
 * 只认当前结构，不做任何旧格式兼容。
 */
import { state, save } from './store.js';
import { markDay } from '../storage.js';
import { emptyDay, DEFAULT_CAT_COLORS } from './schema.js';
import {
  DEFAULT_SUBJECTS, DEFAULT_TYPES, DEFAULT_ACTIONS, DEFAULT_MATERIALS, DEFAULT_ADDITIONAL, DEFAULT_EXTRAS,
  DEFAULT_CATS, DEFAULT_PREFIXES, DEFAULT_MARKS,
} from '../palette.js';
import { addDays, dateLabel, dueText, uid } from '../util.js';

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

/* ---------- 模式：作业 / 早读 ---------- */

/** 早读功能开着没有；关掉后整套早读都藏起来，数据仍然留在 reads 里 */
export const readOn = () => state().settings.read?.on !== false;

/** 当前模式：'homework' 作业，'read' 早读；早读关掉时一律按作业算 */
export function mode() {
  return readOn() && state().settings.mode === 'read' ? 'read' : 'homework';
}

export function setMode(m) {
  if (m === 'read' && !readOn()) return;
  state().settings.mode = m === 'read' ? 'read' : 'homework';
  save();
}

export const isReadMode = () => mode() === 'read';

/**
 * 「要交 / 要检查」的那个处置：
 * 作业看「上交」，早读看「检查」，展示页里都加粗。
 */
export const hotMark = (kind) => ((kind || (isReadMode() ? 'reads' : 'days')) === 'reads' ? 'check' : 'submit');

/**
 * 某一套按天数据；作业在 days，早读在 reads。
 * kind 省略时跟当前模式走；统计页要同时看两套，所以显式传。
 */
export function dayMap(kind) {
  const k = kind || (isReadMode() ? 'reads' : 'days');
  return k === 'reads' ? (state().reads || {}) : (state().days || {});
}

/** 标记当前模式对应的那一天有改动，交给存储层落盘 */
function markCurrent(date) {
  markDay(date, isReadMode() ? 'reads' : 'days');
}

/* ---------- 按天存取 ---------- */

export function getDay(date, kind) {
  const day = dayMap(kind)[date];
  if (!day) return emptyDay(date);
  if (!Array.isArray(day.checks)) day.checks = [];
  return day;
}

/** 某科某天的作业记录（{ updatedAt, items }），没有就是 null */
export function assignmentOf(date, subjectId, kind) {
  return getDay(date, kind).subjects[subjectId] || null;
}

/** 某天所有科目的作业记录，遍历用：... 带 subjects：{ [id]: {updatedAt, items} } */
export function assignmentsOf(date, kind) {
  const subs = getDay(date, kind).subjects;
  return Object.entries(subs).map(([subjectId, rec]) => ({ subjectId, ...rec }));
}

/** 课堂勾选：只记当天，写进当天的 checks 里 */

/* ---------- 内置项：软件自带的不可删改，用户新增的才可以 ---------- */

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
  markCurrent(date);
  save();
  return day.checks.includes(id);
}

function dayOf(date, create = false) {
  const coll = dayMap();
  if (!coll[date] && create) coll[date] = emptyDay(date);
  return coll[date];
}

export function getAssignment(date, subjectId) {
  return assignmentOf(date, subjectId);
}

export function getItems(date, subjectId) {
  const a = getAssignment(date, subjectId);
  return a ? a.items.slice() : [];
}

export function putAssignment(date, subjectId, items) {
  const day = dayOf(date, true);
  if (!items || items.length === 0) {
    delete day.subjects[subjectId];
  } else {
    day.subjects[subjectId] = { updatedAt: new Date().toISOString(), items };
  }
  markCurrent(date);
  save();
}

/** 班级通知跟作业/早读无关，永远存在 days 里，切模式也不影响通知条 */
export function getNotices(date) {
  const day = state().days[date];
  return day && Array.isArray(day.notices) ? day.notices : [];
}

export function setNotices(date, list) {
  const days = state().days;
  if (!days[date]) days[date] = emptyDay(date);
  const day = days[date];
  const clean = (list || [])
    .map((n) => ({
      id: n.id || uid(),
      text: String(n.text || '').trim(),
      author: String(n.author || ''),
      at: n.at || new Date().toISOString(),
    }))
    .filter((n) => n.text);
  day.notices = clean;
  markDay(date, 'days');
  save();
}

/* ---------- 汇总 ---------- */

export function itemMarks(it) {
  return Array.isArray(it.marks) ? it.marks : [];
}

/**
 * 按“截止日”找作业：扫最近 lookback 天里所有布置记录，返回今天真正要交的条目。
 * 存储仍按布置日分文件，不改数据格式。
 */
export function assignmentsDueOn(date, lookback = 7) {
  const from = addDays(date, -Math.max(0, lookback));
  const out = [];
  for (const [sourceDate, day] of Object.entries(dayMap())) {
    if (sourceDate < from || sourceDate > date) continue;
    for (const [subjectId, rec] of Object.entries(day.subjects || {})) {
      const subj = subjectById(subjectId);
      if (!subj) continue;
      const items = (rec.items || []).filter((it) => it.due === date);
      if (items.length) out.push({ date: sourceDate, subjectId, subject: subj, items });
    }
  }
  return out;
}

/** 前几天布置、但截止日还没过的作业；用于展示页的“跨天”区 */
export function assignmentsPendingOn(date, lookback = 7) {
  const from = addDays(date, -Math.max(0, lookback));
  const out = [];
  for (const [sourceDate, day] of Object.entries(dayMap())) {
    if (sourceDate < from || sourceDate >= date) continue;
    for (const [subjectId, rec] of Object.entries(day.subjects || {})) {
      const subj = subjectById(subjectId);
      if (!subj) continue;
      const items = (rec.items || []).filter((it) => it.due >= date);
      if (items.length) out.push({ date: sourceDate, subjectId, subject: subj, items });
    }
  }
  return out;
}

export function daySummary(date) {
  const list = assignmentsOf(date);
  const items = list.reduce((n, a) => n + a.items.length, 0);
  // 作业模式只算带「上交」的，早读模式算今天全部任务；包括前几天布置、今天交的条目
  const tonight = tonightItems(date).length;
  return { subjects: list.length, items, tonight };
}

/** 「今日必交」在早读模式下叫「今日检查」 */
export const hotLabel = () => (isReadMode() ? '今日检查' : '今日必交');

export function tonightItems(date) {
  const out = [];
  const shown = new Set(enabledSubjects().map((s) => s.id));
  const mark = hotMark();
  for (const rec of assignmentsDueOn(date)) {
    // 停用科目在首页和展示页都不该出现，今日必交自然也不能算它
    if (!shown.has(rec.subjectId)) continue;
    for (const it of rec.items) {
      // 作业只算「上交」，早读只算「检查」
      if (itemMarks(it).includes(mark)) out.push({ subject: rec.subject, item: it });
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
  const days = Object.keys(dayMap()).sort().reverse();
  for (const d of days) {
    if (d >= before) continue;
    const a = assignmentOf(d, subjectId);
    if (a && a.items.length) return { date: d, items: a.items };
  }
  return null;
}

/* ---------- 复制成文字（发班级群） ---------- */

export function plainText(date) {
  const day = getDay(date);
  const read = isReadMode();
  const lines = [`【${dateLabel(date)} ${read ? '早读' : '作业'}】`];
  const notes = getNotices(date);
  if (notes.length) {
    for (const n of notes) lines.push(`通知：${n.text}`);
    lines.push('');
  }
  const order = types().map((t) => t.id);
  // 早读的默认类型是「读背」，作业是「书面」；和默认一样就不重复标注
  const defaultType = read ? 'recite' : types()[0]?.id;
  for (const a of assignmentsOf(date)) {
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
        // 早读没有「交」这一说，不标「不用交」
        if (!ms.length && !read) tags.push('不用交');
        if (it.type !== defaultType) tags.push(typeById(it.type).name);
        if (it.minutes && estimateOn()) tags.push(`约${it.minutes}分钟`);
        lines.push(`  · ${it.text}${tags.length ? `（${tags.join('，')}）` : ''}`);
      }
    }
  }
  return lines.join('\n');
}
