/**
 * 存储层：
 * - app.json 存 schema、设置与最近用过的句子
 * - days/YYYY-MM-DD.json 存每一天的通知与作业
 * - reads/YYYY-MM-DD.json 存每一天的早读任务，结构和 days 一样
 * 页面侧只维护内存副本，改动合并成一次落盘；落盘时按天做 diff，只写变化的文件。
 */
const FLUSH_DELAY = 300;

/** 两份按天数据：作业在 days，早读在 reads */
const KINDS = ['days', 'reads'];

const core = window.__TAURI__.core;

let cache = null;
let pending = null;
let timer = null;
let flushing = false;
/** 上一次落盘的内容，用来做 diff */
let lastSettings = null;
/** 每个集合上一次落盘的内容：日期 → JSON 字符串 */
let lastDays = new Map();
let lastReads = new Map();
/** 每个集合改动过的日期；落盘时只 stringify / 写入这些天 */
let dirtyDays = new Set();
let dirtyReads = new Set();
let retryDelay = 1000;
let loadIssue = null;

/**
 * 标记某一天的作业 / 通知有改动。
 * kind 省略时按 days 算；早读要显式传 'reads'。
 */
export function markDay(date, kind) {
  if (!date) return;
  const key = String(date);
  if (kind === 'reads') dirtyReads.add(key); else dirtyDays.add(key);
}

function localDateStamp() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

function localTimeStamp() {
  const d = new Date();
  return `${localDateStamp()}-${String(d.getHours()).padStart(2, '0')}${String(d.getMinutes()).padStart(2, '0')}${String(d.getSeconds()).padStart(2, '0')}`;
}

function settingsPayload(obj) {
  return JSON.stringify({ schema: obj.schema || 2, settings: obj.settings || {}, recent: obj.recent || [] });
}

function seedLast(obj) {
  lastSettings = settingsPayload(obj);
  lastDays = new Map(Object.entries(obj.days || {}).map(([k, v]) => [k, JSON.stringify(v)]));
  lastReads = new Map(Object.entries(obj.reads || {}).map(([k, v]) => [k, JSON.stringify(v)]));
}

/** 启动时调用一次，把数据读进内存 */
export async function init() {
  loadIssue = null;
  try {
    const res = await core.invoke('load_state');
    const raw = res && typeof res === 'object' ? res.state : res;
    loadIssue = (res && typeof res === 'object' ? res.issue : null) || null;
    cache = raw ? JSON.parse(raw) : null;
    if (cache) seedLast(cache);
  } catch (e) {
    console.warn('读取数据文件失败', e);
    cache = null;
    loadIssue = { kind: 'read', file: 'app.json', detail: String(e?.message || e) };
  }
  return cache;
}

export function getLoadIssue() {
  return loadIssue;
}

export function read() {
  return cache;
}

export function write(obj) {
  cache = obj;
  pending = obj;
  clearTimeout(timer);
  timer = setTimeout(flush, FLUSH_DELAY);
  return true;
}

export function clear() {
  cache = null;
}

/** 立刻落盘（切页面、隐藏窗口、退出前调用） */
export async function flush() {
  if (flushing) return;
  clearTimeout(timer);
  const obj = pending;
  if (!obj) return;
  pending = null;
  flushing = true;
  try {
    const today = new Date();
    const stamp = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, '0')}-${String(today.getDate()).padStart(2, '0')}`;

    const sp = settingsPayload(obj);
    if (sp !== lastSettings) {
      await core.invoke('save_settings', { payload: sp, today: stamp });
      lastSettings = sp;
    }

    // 作业与早读各一份，各自 diff、各自落盘
    const sets = {
      days: { src: obj.days || {}, last: lastDays, dirty: dirtyDays },
      reads: { src: obj.reads || {}, last: lastReads, dirty: dirtyReads },
    };
    for (const kind of KINDS) {
      const { src, last, dirty } = sets[kind];
      for (const date of dirty) {
        const data = src[date];
        if (!data) continue;
        const str = JSON.stringify(data);
        if (last.get(date) === str) continue;
        await core.invoke('save_day', { date, payload: str, today: stamp, kind });
        last.set(date, str);
      }

      for (const date of [...last.keys()]) {
        if (date in src) continue;
        await core.invoke('delete_day', { date, kind });
        last.delete(date);
      }
    }
    dirtyDays.clear();
    dirtyReads.clear();
    retryDelay = 1000;
  } catch (e) {
    console.warn('落盘失败', e);
    // 失败时保留这批改动，过一会儿重试；期间的新改动优先保留
    if (!pending) pending = obj;
    clearTimeout(timer);
    const wait = retryDelay;
    retryDelay = Math.min(retryDelay * 2, 30000);
    timer = setTimeout(flush, wait);
  } finally {
    flushing = false;
    // 落盘期间又来了新改动：补一次调度，别把它留在 pending 里过夜
    if (pending) {
      clearTimeout(timer);
      timer = setTimeout(flush, FLUSH_DELAY);
    }
  }
}

/** 清空数据后调用：把待写的改动丢掉，避免又把数据写回去 */
export function dropPending() {
  clearTimeout(timer);
  pending = null;
  flushing = false;
  dirtyDays.clear();
  dirtyReads.clear();
  retryDelay = 1000;
  cache = null;
  lastSettings = null;
  lastDays = new Map();
  lastReads = new Map();
}

export const store = { read, write, clear };

/* ---- 本机数据目录 ---- */

export async function dataDir() {
  try {
    return await core.invoke('data_path');
  } catch (e) {
    return '';
  }
}

export async function openDataDir() {
  try {
    return await core.invoke('open_data_dir');
  } catch (e) {
    return '';
  }
}

/** 用系统默认浏览器打开一个网页 */
export async function openUrl(url) {
  try {
    await core.invoke('open_url', { url });
    return true;
  } catch (e) {
    return false;
  }
}

export async function appInfo() {
  try {
    return await core.invoke('app_info');
  } catch (e) {
    return null;
  }
}

export async function snapshots() {
  try {
    return await core.invoke('list_snapshots');
  } catch (e) {
    return [];
  }
}

export async function restoreSnapshotFile(name) {
  try { return await core.invoke('restore_snapshot', { name, today: localDateStamp() }); } catch (e) { return ''; }
}

export async function backups() {
  try { return await core.invoke('list_backups'); } catch (e) { return []; }
}

export async function restoreBackupFile(name) {
  try { return await core.invoke('restore_backup', { name, today: localDateStamp() }); } catch (e) { return ''; }
}

export async function savePng(name, bytes) {
  try { return await core.invoke('save_png', { name, bytes: Array.from(bytes) }); } catch { return ''; }
}

export async function saveExport(name, content) {
  try {
    const bytes = typeof content === 'string' ? new TextEncoder().encode(content) : content;
    return await core.invoke('save_export', { name, content: Array.from(bytes) });
  } catch { return ''; }
}

export async function openExports() {
  try { return await core.invoke('open_exports'); } catch { return ''; }
}

export async function exportDataZip() {
  try { return await core.invoke('export_data_zip', { today: localDateStamp() }); } catch { return ''; }
}

export async function importDataZip() {
  try { return await core.invoke('import_data_zip', { stamp: localTimeStamp() }); } catch (e) { return ''; }
}

export async function pickBackground() {
  try { return await core.invoke('pick_background'); } catch { return ''; }
}

export async function listBackgrounds() {
  try { return await core.invoke('list_backgrounds'); } catch { return []; }
}

export async function deleteBackground(name) {
  try { return await core.invoke('delete_background', { name }); } catch { return false; }
}

export async function loadBackground(name) {
  try { return await core.invoke('load_background', { name }); } catch { return ''; }
}

export async function dataStats() {
  try { return await core.invoke('data_stats'); } catch { return null; }
}

export async function exportBackup() {
  try { return await core.invoke('export_backup', { today: localDateStamp() }); } catch { return ''; }
}

export async function clearAll() {
  try { return await core.invoke('clear_all', { today: localDateStamp() }); } catch { return ''; }
}

export async function setHotkey(on) {
  try {
    return await core.invoke('set_hotkey', { on });
  } catch (e) {
    return !on;
  }
}

export async function setAutostart(on) {
  try {
    return await core.invoke('set_autostart', { on });
  } catch (e) {
    return false;
  }
}

window.addEventListener('pagehide', () => { flush(); });
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'hidden') flush();
});
