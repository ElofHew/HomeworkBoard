/**
 * 存储层：
 * - app.json 存 schema、设置与最近用过的句子
 * - days/YYYY-MM-DD.json 存每一天的通知与作业
 * 页面侧只维护内存副本，改动合并成一次落盘；落盘时按天做 diff，只写变化的文件。
 */
const FLUSH_DELAY = 300;

const core = window.__TAURI__.core;

let cache = null;
let pending = null;
let timer = null;
let lastError = null;

/** 上一次落盘的内容，用来做 diff */
let lastSettings = null;
let lastDays = new Map();

function settingsPayload(obj) {
  return JSON.stringify({ schema: obj.schema || 2, settings: obj.settings || {}, recent: obj.recent || [] });
}

function seedLast(obj) {
  lastSettings = settingsPayload(obj);
  lastDays = new Map(Object.entries(obj.days || {}).map(([k, v]) => [k, JSON.stringify(v)]));
}

/** 启动时调用一次，把数据读进内存 */
export async function init() {
  try {
    const raw = await core.invoke('load_state');
    cache = raw ? JSON.parse(raw) : null;
    if (cache) seedLast(cache);
  } catch (e) {
    lastError = e;
    console.warn('读取数据文件失败', e);
    cache = null;
  }
  return cache;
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
  clearTimeout(timer);
  const obj = pending;
  if (!obj) return;
  pending = null;
  try {
    const today = new Date();
    const stamp = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, '0')}-${String(today.getDate()).padStart(2, '0')}`;

    const sp = settingsPayload(obj);
    if (sp !== lastSettings) {
      await core.invoke('save_settings', { payload: sp, today: stamp });
      lastSettings = sp;
    }

    const days = obj.days || {};
    for (const [date, data] of Object.entries(days)) {
      const str = JSON.stringify(data);
      if (lastDays.get(date) === str) continue;
      await core.invoke('save_day', { date, payload: str, today: stamp });
      lastDays.set(date, str);
    }

    for (const date of [...lastDays.keys()]) {
      if (date in days) continue;
      await core.invoke('delete_day', { date });
      lastDays.delete(date);
    }
    lastError = null;
  } catch (e) {
    lastError = e;
    console.warn('落盘失败', e);
  }
}

/** 清空数据后调用：把待写的改动丢掉，避免又把数据写回去 */
export function dropPending() {
  clearTimeout(timer);
  pending = null;
  cache = null;
  lastSettings = null;
  lastDays = new Map();
}

export function lastWriteError() {
  return lastError;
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

export async function restoreSnapshot(name) {
  try {
    return await core.invoke('read_snapshot', { name });
  } catch (e) {
    return null;
  }
}

export async function restoreSnapshotFile(name) {
  try { return await core.invoke('restore_snapshot', { name }); } catch (e) { return ''; }
}

export async function savePng(name, bytes) {
  try { return await core.invoke('save_png', { name, bytes: Array.from(bytes) }); } catch { return ''; }
}

export async function saveExport(name, content) {
  try { return await core.invoke('save_export', { name, content }); } catch { return ''; }
}

export async function openExports() {
  try { return await core.invoke('open_exports'); } catch { return ''; }
}

export async function exportDataZip() {
  try { return await core.invoke('export_data_zip'); } catch { return ''; }
}

export async function importDataZip() {
  try { return await core.invoke('import_data_zip'); } catch (e) { return ''; }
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
  try { return await core.invoke('export_backup'); } catch { return ''; }
}

export async function clearAll() {
  try { return await core.invoke('clear_all'); } catch { return ''; }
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
