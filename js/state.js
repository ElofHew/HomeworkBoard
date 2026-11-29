import { store } from './storage.js';
import { SUBJECTS, SUBJECT_MAP, TYPE_MAP } from './palette.js';
import { todayStr, addDays, diffDays, dateLabel, dueLabel, uid } from './util.js';

const SCHEMA = 1;
const KEEP_DAYS = 60;

function defaults() {
  return {
    schemaVersion: SCHEMA,
    settings: {
      theme: 'light',
      pin: '0000',
      enabled: SUBJECTS.map((s) => s.id),
      splitDays: 3,
      rotateSeconds: 15,
    },
    days: {},
    recent: [],
  };
}

let S = null;

export function load() {
  const raw = store.read();
  S = raw && raw.schemaVersion === SCHEMA ? raw : defaults();
  const d = defaults();
  S.settings = { ...d.settings, ...(S.settings || {}) };
  if (!Array.isArray(S.settings.enabled)) S.settings.enabled = d.settings.enabled;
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

export function setting(key) {
  return state().settings[key];
}

export function setSetting(key, value) {
  state().settings[key] = value;
  save();
  if (key === 'theme') applyTheme();
}

export function applyTheme() {
  const t = state().settings.theme === 'dark' ? 'dark' : 'light';
  document.documentElement.dataset.theme = t;
}

export function enabledSubjects() {
  const en = new Set(state().settings.enabled);
  return SUBJECTS.filter((s) => en.has(s.id));
}

/* ---------- 按天存取 ---------- */

export function getDay(date) {
  return state().days[date] || { notice: null, assignments: [] };
}

function dayOf(date, create = false) {
  if (!state().days[date] && create) {
    state().days[date] = { notice: null, assignments: [] };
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

export function setNotice(date, text, author = '') {
  const day = dayOf(date, true);
  const t = (text || '').trim();
  day.notice = t ? { text: t, author, updatedAt: new Date().toISOString() } : null;
  save();
}

/* ---------- 汇总 ---------- */

export function daySummary(date) {
  const day = getDay(date);
  const subjects = day.assignments.length;
  const items = day.assignments.reduce((n, a) => n + a.items.length, 0);
  const tonight = day.assignments.reduce(
    (n, a) => n + a.items.filter((i) => i.due === date).length, 0
  );
  return { subjects, items, tonight };
}

export function tonightItems(date) {
  const out = [];
  for (const a of getDay(date).assignments) {
    for (const it of a.items) {
      if (it.due === date) out.push({ subject: SUBJECT_MAP[a.subjectId], item: it });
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

/* ---------- 备份 ---------- */

export function exportJSON() {
  return JSON.stringify(state(), null, 2);
}

export function importJSON(text) {
  const obj = JSON.parse(text);
  if (!obj || obj.schemaVersion !== SCHEMA || typeof obj.days !== 'object') {
    throw new Error('文件格式不对');
  }
  S = obj;
  const d = defaults();
  S.settings = { ...d.settings, ...(S.settings || {}) };
  S.recent = Array.isArray(S.recent) ? S.recent : [];
  save();
  applyTheme();
  return true;
}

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
  if (day.notice && day.notice.text) lines.push(`通知：${day.notice.text}`, '');
  const order = ['written', 'recite', 'preview'];
  for (const a of day.assignments) {
    const subj = SUBJECT_MAP[a.subjectId];
    if (!subj) continue;
    lines.push(`${subj.name}：`);
    const groups = {};
    for (const it of a.items) (groups[it.due] ||= []).push(it);
    for (const due of Object.keys(groups).sort()) {
      const tag = due === date ? '今晚交' : `${dateLabel(due)}交`;
      lines.push(`  〔${tag}〕`);
      for (const it of groups[due].sort((x, y) => order.indexOf(x.type) - order.indexOf(y.type))) {
        const marks = [];
        if (it.type !== 'written') marks.push(TYPE_MAP[it.type].name);
        if (it.needCheck) marks.push('对答案');
        if (!it.needSubmit) marks.push('不用交');
        lines.push(`  · ${it.text}${marks.length ? `（${marks.join('，')}）` : ''}`);
      }
    }
  }
  return lines.join('\n');
}
