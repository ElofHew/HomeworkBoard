/**
 * 存储层：数据落在本机数据目录的 board.json
 * 写入走 Rust 侧，原子替换（临时文件 + rename），每天首次写入前留一份快照。
 * 页面侧只维护内存副本，改动合并成一次落盘，避免频繁 IO。
 */
import { todayStr } from './util.js';

const FLUSH_DELAY = 300;

const core = window.__TAURI__.core;

let cache = null;
let pending = null;
let timer = null;
let lastError = null;

/** 启动时调用一次，把数据读进内存 */
export async function init() {
  try {
    const raw = await core.invoke('load_state');
    cache = raw ? JSON.parse(raw) : null;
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
    await core.invoke('save_state', { payload: JSON.stringify(obj), day: todayStr() });
    lastError = null;
  } catch (e) {
    lastError = e;
    console.warn('落盘失败', e);
  }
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
