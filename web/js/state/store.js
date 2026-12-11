/**
 * 内存状态与读写：谁都可以拿 state()，改动交给 save() 落到磁盘。
 * 真正的文件写入在 storage.js，这里只管「当前这一份数据」。
 */
import { store } from '../storage.js';
import { todayStr, addDays } from '../util.js';
import { LIMITS, RAMPS, DEFAULT_SUBJECTS, DEFAULT_NOTICE_TEMPLATES } from '../palette.js';
import { SCHEMA, defaults, clone, normalizeEditor, normalizeDay } from './schema.js';

/** 按天的数据保留天数 */
const KEEP_DAYS = 60;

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
 * 只认当前 schema：版本对不上（旧版或被改过）就当全新开始，不做任何转换。
 */
function adopt(raw) {
  if (!raw || typeof raw !== 'object' || Number(raw.schema) !== SCHEMA) return defaults();
  return raw;
}

/** 一天的空结构 */

export function load() {
  S = adopt(store.read());
  const d = defaults();

  S.schema = SCHEMA;
  S.settings = { ...d.settings, ...(S.settings || {}) };

  S.settings.subjects = (Array.isArray(S.settings.subjects) ? S.settings.subjects : [])
    .filter((s) => s && s.id)
    .map((s) => ({
      id: String(s.id),
      name: String(s.name || '未命名'),
      ramp: RAMPS[s.ramp] ? s.ramp : 'gray',
      color: typeof s.color === 'string' && /^#[0-9a-fA-F]{6}$/.test(s.color) ? s.color : '',
      on: s.on !== false,
      // 内置科目不可改名/删色，只能停用；用户自己加的才随便改
      builtin: DEFAULT_SUBJECTS.some((x) => x.id === s.id),
    }));
  if (!S.settings.subjects.length) S.settings.subjects = clone(DEFAULT_SUBJECTS);

  if (!Array.isArray(S.settings.noticeTemplates) || !S.settings.noticeTemplates.length) {
    S.settings.noticeTemplates = clone(DEFAULT_NOTICE_TEMPLATES);
  }
  S.settings.noticeTemplates = S.settings.noticeTemplates.map(String);

  S.settings.editor = normalizeEditor(S.settings.editor);
  // 数量上限兜底：手改过的 JSON 超了就在这里截掉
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
  // 老版本的顶层 glass/motion 是死配置，统一收进 ui 后清掉
  delete S.settings.glass;
  delete S.settings.motion;
  // 轮播秒数早已拆到 display.pagerSeconds / notice.carouselSeconds
  delete S.settings.rotateSeconds;
  S.settings.display = { ...d.settings.display, ...(S.settings.display || {}) };
  // 拖动开关已删除：手动排布一律可拖
  delete S.settings.display.drag;
  S.settings.display.crossDayCutoff = { ...d.settings.display.crossDayCutoff, ...(S.settings.display.crossDayCutoff || {}) };
  if (!Array.isArray(S.settings.display.order)) S.settings.display.order = [];
  S.settings.read = { ...d.settings.read, ...(S.settings.read || {}) };
  S.settings.read.pick = { ...d.settings.read.pick, ...(S.settings.read.pick || {}) };
  // 句库分类：内置三类补回来（改名/删掉的一律还原），自建类只留有名有句的
  {
    const builtin = d.settings.read.cats;
    const raw = Array.isArray(S.settings.read.cats) ? S.settings.read.cats : [];
    const kept = builtin.map((b) => {
      const hit = raw.find((c) => c && c.id === b.id);
      return { ...b, on: hit ? hit.on !== false : true };
    });
    const mine = raw
      .filter((c) => c && typeof c.id === 'string' && !builtin.some((b) => b.id === c.id))
      .map((c) => ({
        id: String(c.id),
        name: String(c.name || '未命名').slice(0, 20),
        on: c.on !== false,
        builtin: false,
        items: (Array.isArray(c.items) ? c.items : []).map((t) => String(t || '').trim()).filter(Boolean).slice(0, 2000),
      }))
      .slice(0, 20);
    S.settings.read.cats = [...kept, ...mine];
  }
  if (!['ring', 'bar', 'number'].includes(S.settings.read.cdStyle)) S.settings.read.cdStyle = 'ring';
  if (!['follow', 'classic'].includes(S.settings.read.theme)) S.settings.read.theme = 'follow';
  if (!['follow', 'own'].includes(S.settings.read.bgMode)) S.settings.read.bgMode = 'follow';
  if (!['cover', 'fill', 'contain'].includes(S.settings.read.bgFit)) S.settings.read.bgFit = 'cover';
  if (!Array.isArray(S.settings.read.pick.seen)) S.settings.read.pick.seen = [];
  S.settings.read.pick.seen = S.settings.read.pick.seen.map(String).slice(-2000);
  {
    const y = Number(S.settings.read.enrollYear);
    S.settings.read.enrollYear = Number.isFinite(y) && y > 2000 && y < 2100 ? y : 0;
  }
  S.settings.snapshotKeep = [7, 14, 30].includes(Number(S.settings.snapshotKeep)) ? Number(S.settings.snapshotKeep) : 30;
  S.settings.notice = { ...d.settings.notice, ...(S.settings.notice || {}) };
  S.settings.update = { ...d.settings.update, ...(S.settings.update || {}) };
  if (!['', 'github', 'gitee'].includes(S.settings.update.source)) S.settings.update.source = '';
  S.settings.autoTheme = { ...d.settings.autoTheme, ...(S.settings.autoTheme || {}) };
  S.settings.ui.glass = { ...d.settings.ui.glass, ...(S.settings.ui.glass || {}) };
  S.settings.background = { ...d.settings.background, ...(S.settings.background || {}) };
  S.settings.display.bgMode = S.settings.display.bgMode || 'follow';

  // 退出密码固定 4 位
  S.settings.pin = String(S.settings.pin || '').replace(/\D/g, '').slice(0, 4);
  S.settings.mode = S.settings.mode === 'read' ? 'read' : 'homework';

  // 按天数据：作业与早读各一份，只留 2000-01-01 这种键，其它键一律不当数据
  const cleanDays = (src) => {
    const out = {};
    for (const [date, day] of Object.entries(src || {})) {
      if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) continue;
      out[date] = normalizeDay(date, day);
    }
    return out;
  };
  S.days = cleanDays(S.days);
  S.reads = cleanDays(S.reads);
  S.recent = Array.isArray(S.recent) ? S.recent.slice(0, 24) : [];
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

/* ---------- 历史 ---------- */

function prune() {
  const limit = addDays(todayStr(), -KEEP_DAYS);
  for (const coll of [S.days, S.reads]) {
    if (!coll) continue;
    for (const k of Object.keys(coll).sort()) {
      if (k < limit) delete coll[k];
    }
    const all = Object.keys(coll).sort();
    while (all.length > 200) delete coll[all.shift()];
  }
}
