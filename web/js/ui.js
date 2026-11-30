import { $, esc } from './util.js';

let toastTimer = null;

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

export function closeModal() {
  $('#modal-root').innerHTML = '';
}

export function openModal(innerHTML, onMount) {
  const root = $('#modal-root');
  root.innerHTML = `<div class="modal-mask"><div class="modal">${innerHTML}</div></div>`;
  const mask = root.firstElementChild;
  mask.addEventListener('click', (e) => { if (e.target === mask) closeModal(); });
  const close = closeModal;
  if (onMount) onMount(root.querySelector('.modal'), close);
  return close;
}

export function confirmDialog({ title, message = '', okText = '确定', cancelText = '取消', danger = false }) {
  return new Promise((resolve) => {
    openModal(
      `<h3>${esc(title)}</h3>${message ? `<p>${message}</p>` : ''}
       <div class="modal-actions">
         <button class="btn ghost" data-k="cancel">${esc(cancelText)}</button>
         <button class="btn ${danger ? 'danger' : 'primary'}" data-k="ok">${esc(okText)}</button>
       </div>`,
      (box, close) => {
        box.querySelector('[data-k="cancel"]').onclick = () => { close(); resolve(false); };
        box.querySelector('[data-k="ok"]').onclick = () => { close(); resolve(true); };
      }
    );
  });
}

/** 4 位 PIN 输入，正确返回 true */
export function askPin(expected) {
  return new Promise((resolve) => {
    let buf = '';
    const dots = () => [0, 1, 2, 3].map((i) => `<span class="pin-dot ${i < buf.length ? 'on' : ''}"></span>`).join('');
    const pad = ['1','2','3','4','5','6','7','8','9','clear','0','back']
      .map((k) => {
        if (k === 'clear') return '<button class="key" data-k="clear" style="font-size:.95rem">清空</button>';
        if (k === 'back') return '<button class="key" data-k="back" style="font-size:.95rem">删</button>';
        return `<button class="key num" data-k="${k}">${k}</button>`;
      })
      .join('');

    openModal(
      `<h3>请输入管理密码</h3>
       <div class="pin-dots" id="pin-dots">${dots()}</div>
       <div class="pin-pad">${pad}</div>
       <div class="modal-actions"><button class="btn ghost" data-k="cancel">取消</button></div>`,
      (box, close) => {
        const render = () => { box.querySelector('#pin-dots').innerHTML = dots(); };
        box.addEventListener('click', (e) => {
          const b = e.target.closest('[data-k]');
          if (!b) return;
          const k = b.dataset.k;
          if (k === 'cancel') { close(); resolve(false); return; }
          if (k === 'clear') { buf = ''; render(); return; }
          if (k === 'back') { buf = buf.slice(0, -1); render(); return; }
          if (buf.length >= 4) return;
          buf += k;
          render();
          if (buf.length === 4) {
            if (buf === String(expected || '')) { close(); resolve(true); }
            else { buf = ''; render(); toast('密码不对'); }
          }
        });
      }
    );
  });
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
