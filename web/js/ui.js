import { $, esc } from './util.js';
import { icon } from './icons.js';

let toastTimer = null;
let noticeTimer = null;

export function toast(msg, action) {
  const el = $('#toast');
  el.innerHTML = `<span>${esc(msg)}</span>${action ? `<button type="button">${esc(action.label)}</button>` : ''}`;
  el.classList.add('show');
  if (action) {
    el.querySelector('button').addEventListener('click', () => {
      el.classList.remove('show');
      action.onClick();
    });
  }
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { el.classList.remove('show'); }, action ? 5200 : 2400);
}

/**
 * 右上角常驻通知卡：点卡片执行 onOpen，点 × 收起；timeout>0 时自动收起。
 * 一次只留一张，后来的顶掉前一张。
 */
export function announce({ title, desc = '', onOpen = null, timeout = 15000 }) {
  const el = $('#app-notice');
  if (!el) return;
  el.innerHTML = `
    <button class="app-notice-close" type="button" title="关掉">×</button>
    <div class="app-notice-title">${esc(title)}</div>
    ${desc ? `<div class="app-notice-desc">${esc(desc)}</div>` : ''}`;
  el.classList.add('show');
  el.querySelector('.app-notice-close').addEventListener('click', (e) => {
    e.stopPropagation();
    dismissNotice();
  });
  el.onclick = () => {
    dismissNotice();
    if (onOpen) onOpen();
  };
  clearTimeout(noticeTimer);
  if (timeout > 0) noticeTimer = setTimeout(dismissNotice, timeout);
}

export function dismissNotice() {
  const el = $('#app-notice');
  if (el) el.classList.remove('show');
  clearTimeout(noticeTimer);
}

export function closeModal() {
  const root = $('#modal-root');
  const mask = root.firstElementChild;
  if (!mask) return;
  // 关动效关闭时直接移除；正常走一遍淡出，避免只剩进场没有出场
  if (document.documentElement.dataset.motion === 'off') {
    root.innerHTML = '';
    return;
  }
  if (mask.dataset.closing === '1') return;
  mask.dataset.closing = '1';
  mask.classList.add('is-closing');
  const clear = () => {
    if (root.firstElementChild === mask) root.innerHTML = '';
  };
  mask.addEventListener('animationend', clear, { once: true });
  // 兜底：窗口被挂起或动画被跳过时也能收尾
  setTimeout(clear, 260);
}

export function openModal(innerHTML, onMount, onDismiss) {
  const root = $('#modal-root');
  root.innerHTML = `<div class="modal-mask"><div class="modal">${innerHTML}</div></div>`;
  const mask = root.firstElementChild;
  // 点遮罩属于「取消」，要让 confirmDialog / pinPrompt 的 Promise 收到结果
  const close = (dismissed = false) => {
    closeModal();
    if (dismissed) onDismiss?.();
  };
  mask.addEventListener('click', (e) => { if (e.target === mask) close(true); });
  if (onMount) onMount(root.querySelector('.modal'), () => close(false));
  return () => close(false);
}

export function confirmDialog({ title, message = '', okText = '确定', cancelText = '取消', danger = false }) {
  return new Promise((resolve) => {
    openModal(
      `<h3>${esc(title)}</h3>${message ? `<p>${esc(message)}</p>` : ''}
       <div class="modal-actions">
         <button class="btn ghost" data-k="cancel">${esc(cancelText)}</button>
         <button class="btn ${danger ? 'danger' : 'primary'}" data-k="ok">${esc(okText)}</button>
       </div>`,
      (box, close) => {
        box.querySelector('[data-k="cancel"]').onclick = () => { close(); resolve(false); };
        box.querySelector('[data-k="ok"]').onclick = () => { close(); resolve(true); };
      },
      () => resolve(false)
    );
  });
}

/** 4 位 PIN 输入，正确返回 true */
/** 屏幕密码键盘：输入满 4 位后 resolve 出这 4 位；取消返回 null */
function pinPrompt(title, subtitle = '') {
  return new Promise((resolve) => {
    let buf = '';
    const dots = () => [0, 1, 2, 3].map((i) => `<span class="pin-dot ${i < buf.length ? 'on' : ''}"></span>`).join('');
    const pad = ['1', '2', '3', '4', '5', '6', '7', '8', '9', 'clear', '0', 'back']
      .map((k) => {
        if (k === 'clear') return '<button class="key" data-k="clear" style="font-size:.95rem">清空</button>';
        if (k === 'back') return `<button class="key" data-k="back" title="退格">${icon('backspace', '1.05em')}</button>`;
        return `<button class="key num" data-k="${k}">${k}</button>`;
      })
      .join('');

    openModal(
      `<h3>${title}</h3>
       ${subtitle ? `<p>${subtitle}</p>` : ''}
       <div class="pin-dots" id="pin-dots">${dots()}</div>
       <div class="pin-pad">${pad}</div>
       <div class="modal-actions"><button class="btn ghost" data-k="cancel">取消</button></div>`,
      (box, close) => {
        const render = () => { box.querySelector('#pin-dots').innerHTML = dots(); };
        box.addEventListener('click', (e) => {
          const b = e.target.closest('[data-k]');
          if (!b) return;
          const k = b.dataset.k;
          if (k === 'cancel') { close(); resolve(null); return; }
          if (k === 'clear') { buf = ''; render(); return; }
          if (k === 'back') { buf = buf.slice(0, -1); render(); return; }
          if (buf.length >= 4) return;
          buf += k;
          render();
          if (buf.length === 4) { close(); resolve(buf); }
        });
      },
      () => resolve(null)
    );
  });
}

export async function askPin(expected) {
  // 没设密码就别弹窗，直接放行
  if (!String(expected || '')) return true;
  const got = await pinPrompt('请输入管理密码');
  if (got === null) return false;
  if (got === String(expected || '')) return true;
  toast('密码不对');
  return false;
}

/** 设置密码：输两次，两次一样才保存。返回新密码（空串表示不要密码），取消返回 null */
export async function setPinFlow() {
  const first = await pinPrompt('设置 4 位密码', '设置后退出展示、解锁都要输它');
  if (first === null) return null;
  const again = await pinPrompt('再输一次', '两次要一样');
  if (again === null) return null;
  if (again !== first) {
    toast('两次不一样，再来一次');
    return setPinFlow();
  }
  return first;
}

const core = window.__TAURI__.core;

/** 全屏 / 退出全屏，交给原生窗口处理 */
export function goFullscreen() {
  core.invoke('set_fullscreen', { on: true }).catch(() => {});
}

export function exitFullscreen() {
  core.invoke('set_fullscreen', { on: false }).catch(() => {});
}

/** 展示期间阻止屏幕休眠 */
export function setAwake(on) {
  core.invoke('set_awake', { on }).catch(() => {});
}

/** 重放一次整页入场动效：切页、以及展示页原地换模式都用它 */
let enterTimer = 0;
export function replayEnter(root = document.getElementById('app')) {
  if (!root) return;
  root.classList.remove('view-enter');
  void root.offsetWidth;
  root.classList.add('view-enter');
  // 动画只放一次：留在类上会让后续局部重绘（如点条目编辑）重新播一遍
  clearTimeout(enterTimer);
  enterTimer = setTimeout(() => root.classList.remove('view-enter'), 420);
}
