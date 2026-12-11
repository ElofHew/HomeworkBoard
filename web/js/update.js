/**
 * 检测更新：比远程 meta.json 与本地版本的版本代码（vercode）。
 *
 * 版本代码是五位数字：1.6.0-alpha.1 → 16011
 *   前三/四位由 主.次.修 组成：1.6.0 → 160
 *   第四位是标识：0 正式 / 1 Alpha / 2 Beta
 *   第五位是测试版序号最后一位：alpha.1 → 1
 *
 * 只做「发现新版本 → 提示 → 跳 Release 页」，不下载、不静默更新。
 */
import { appInfo, openUrl } from './storage.js';
import { state, save } from './state.js';
import { announce, toast, openModal } from './ui.js';
import { esc } from './util.js';

/**
 * 两个更新源：国内默认走 Gitee，国外走 GitHub。
 * 只影响「查版本」和「去 Release 页」，作业数据都在本地，与源无关。
 */
const SOURCES = {
  github: {
    name: 'GitHub',
    meta: 'https://raw.githubusercontent.com/ElofHew/HomeworkBoard/refs/heads/master/meta.json',
    releases: 'https://github.com/ElofHew/HomeworkBoard/releases',
    repo: 'https://github.com/ElofHew/HomeworkBoard',
    label: 'github.com/ElofHew/HomeworkBoard',
  },
  gitee: {
    name: 'Gitee',
    meta: 'https://raw.giteeusercontent.com/ElofHew/HomeworkBoard/raw/master/meta.json',
    releases: 'https://gitee.com/ElofHew/HomeworkBoard/releases',
    repo: 'https://gitee.com/ElofHew/HomeworkBoard',
    label: 'gitee.com/ElofHew/HomeworkBoard',
  },
};

export const SOURCE_IDS = ['github', 'gitee'];

const TIMEOUT = 10000;
const START_DELAY = 3000;

/** 当前更新源；没设过就先按本机地区猜一个 */
export function currentSource() {
  const v = state()?.settings?.update?.source;
  return v === 'gitee' ? 'gitee' : 'github';
}

export function sourceInfo() {
  return SOURCES[currentSource()];
}

/** 中国大陆的时区（含新疆西藏那套）算国内 */
function looksLikeMainland() {
  try {
    const tz = Intl.DateTimeFormat().resolvedOptions().timeZone || '';
    if (/^(Asia\/(Shanghai|Chongqing|Harbin|Urumqi|Kashgar)|PRC)$/i.test(tz)) return true;
    const lang = String(navigator.language || '').toLowerCase();
    if (lang === 'zh-cn' || lang === 'zh-hans-cn') return true;
  } catch { /* 取不到就当国外 */ }
  return false;
}

/** 首次启动定源：大陆用 Gitee，其余用 GitHub；定完就落盘，之后只认设置里的值 */
export function ensureSource() {
  const u = state().settings.update;
  if (u.source === 'github' || u.source === 'gitee') return u.source;
  u.source = looksLikeMainland() ? 'gitee' : 'github';
  save();
  return u.source;
}

const STAGE = { alpha: 1, beta: 2, rc: 2, stable: 0 };

/** 1.6.0-alpha.1 → { major, minor, patch, stage, serial } */
function parseVersion(version) {
  const raw = String(version || '').trim();
  const m = /^(\d+)\.(\d+)\.(\d+)(?:-([A-Za-z]+)\.?(\d*))?/.exec(raw);
  if (!m) return { major: 0, minor: 0, patch: 0, stage: 0, serial: 0, pre: '' };
  const pre = (m[4] || '').toLowerCase();
  return {
    major: Number(m[1]) || 0,
    minor: Number(m[2]) || 0,
    patch: Number(m[3]) || 0,
    stage: STAGE[pre] ?? 0,
    serial: Number(m[5] || 0) || 0,
    pre,
  };
}

/** 真实版本号 → 五位版本代码 */
export function vercodeOf(version) {
  const p = parseVersion(version);
  const main = `${p.major}${p.minor}${p.patch}`;
  // stable 也可能带修订号：2.0.0-stable.1 → 20001
  const serial = p.serial ? String(p.serial).slice(-1) || '0' : '0';
  return Number(`${main}${p.stage}${serial}`);
}

/** 界面上的短名字：1.6.0-alpha.1 → Alpha 1.6；2.1.1-stable → Stable 2.1.1 */
export function vernameOf(version) {
  const p = parseVersion(version);
  const core = `${p.major}.${p.minor}`;
  if (p.stage === 1) return `Alpha ${core}`;
  if (p.stage === 2) return `${p.pre === 'rc' ? 'RC' : 'Beta'} ${core}`;
  if (p.pre === 'stable') {
    // 修订号不为 0 才写出来：2.1.0 → Stable 2.1，2.1.1 → Stable 2.1.1
    const patch = p.patch ? `.${p.patch}` : '';
    return `Stable ${core}${patch}${p.serial ? `.${p.serial}` : ''}`;
  }
  return core;
}

/** 标签名：1.6.0-alpha.1 → Alpha-1.6 */
export function tagOf(version) {
  const p = parseVersion(version);
  const core = `${p.major}.${p.minor}`;
  if (p.stage === 1) return `Alpha-${core}`;
  if (p.stage === 2) return `${p.pre === 'rc' ? 'RC' : 'Beta'}-${core}`;
  if (p.pre === 'stable') return p.serial ? `V${core}.${p.serial}` : `V${core}`;
  return core;
}

/** 本地版本，字段形状和 meta.json 里的一致 */
export async function localMeta() {
  const info = await appInfo();
  const version = String(info?.version || '0.0.0');
  return {
    version,
    vername: vernameOf(version),
    vercode: vercodeOf(version),
    tag: tagOf(version),
  };
}

/** 拉远程 meta.json；只认 release，没有就退回 pre-release */
async function fetchRemote() {
  const ctl = new AbortController();
  const timer = setTimeout(() => ctl.abort(), TIMEOUT);
  try {
    const res = await fetch(`${sourceInfo().meta}?_=${Date.now()}`, { cache: 'no-store', signal: ctl.signal });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const json = await res.json();
    const r = json?.release || json?.['pre-release'] || null;
    if (!r || r.vercode == null) throw new Error('meta.json 里没有版本信息');
    return {
      version: String(r.version || ''),
      vername: String(r.vername || ''),
      vercode: Number(r.vercode),
      tag: String(r.tag || ''),
    };
  } finally {
    clearTimeout(timer);
  }
}

function releaseUrl(tag) {
  const base = sourceInfo().releases;
  return tag ? `${base}/tag/${encodeURIComponent(tag)}` : base;
}

function showNetworkHelp() {
  openModal(
    `<h3>检查更新失败</h3>
     <p>可能是网络问题。可以在「设置 → 关于」里换一个更新源（GitHub / Gitee）再试。</p>
     <p class="dim">作业数据都在本机，不受影响。</p>
     <div class="modal-actions">
       <button class="btn primary" data-k="close">知道了</button>
     </div>`,
    (box, close) => {
      box.querySelector('[data-k="close"]').onclick = () => close();
    }
  );
}

function askToGo(local, remote) {
  const url = releaseUrl(remote.tag);
  openModal(
    `<h3>有新版本可用</h3>
     <p>${esc(local.vername)} → ${esc(remote.vername)}</p>
     <div class="modal-actions">
       <button class="btn ghost" data-k="later">以后再说</button>
       <button class="btn primary" data-k="go">去下载</button>
     </div>`,
    (box, close) => {
      box.querySelector('[data-k="later"]').onclick = () => close();
      box.querySelector('[data-k="go"]').onclick = () => { close(); openUrl(url); };
    }
  );
}

function showBanner(local, remote) {
  announce({
    title: '有新版本可以更新',
    desc: `${local.vername} → ${remote.vername}，点这里去 Release 页`,
    onOpen: () => openUrl(releaseUrl(remote.tag)),
  });
}

/**
 * 查一次更新。
 * manual=true：设置页里点的，结果用弹窗/提示明确告诉你；
 * manual=false：启动后自动查，只有真有新版本才在右上角弹通知。
 */
export async function checkUpdate({ manual = false } = {}) {
  const local = await localMeta();
  if (!local.vercode) {
    if (manual) toast('读不到本地版本号，稍后再试');
    return { ok: false, hasUpdate: false, local };
  }
  let remote;
  try {
    remote = await fetchRemote();
  } catch (e) {
    if (manual) showNetworkHelp();
    return { ok: false, hasUpdate: false, local, error: String(e?.message || e) };
  }

  state().settings.update = { ...(state().settings.update || {}), lastCheck: Date.now() };
  save();

  // 远程没有版本号时按「已是最新」处理，别在教室里弹一堆没用的提示
  const remoteCode = Number(remote.vercode);
  const hasUpdate = Number.isFinite(remoteCode) && remoteCode > local.vercode;
  if (!hasUpdate) {
    if (manual) toast(`已是最新版本（${local.vername}）`);
    return { ok: true, hasUpdate: false, local, remote };
  }

  if (manual) askToGo(local, remote);
  else showBanner(local, remote);
  return { ok: true, hasUpdate: true, local, remote, url: releaseUrl(remote.tag) };
}

/** 启动后延迟 3 秒查一次；关掉自动检测就不查 */
export function startAutoCheck() {
  if (state()?.settings?.update?.auto === false) return;
  ensureSource();
  setTimeout(() => { checkUpdate(); }, START_DELAY);
}
