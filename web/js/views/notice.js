import { getNotices, setNotices, viewDate } from '../state.js';
import { NOTICE_TEMPLATES } from '../palette.js';
import { todayStr, dateLabel, weekday, esc, uid } from '../util.js';
import { toast, confirmDialog } from '../ui.js';

let rootEl = null;
let list = [];

export function init() {
  list = getNotices(viewDate()).map((n) => ({ id: n.id || uid(), text: n.text }));
  if (!list.length) list = [{ id: uid(), text: '' }];
}

function rowsHTML() {
  return list.map((n, i) => `<div class="notice-row">
      <textarea class="notice-input notice-item" data-idx="${i}" maxlength="120"
        placeholder="写一条通知，比如明早体检需要空腹">${esc(n.text)}</textarea>
      <div class="notice-row-foot">
        <span class="dim">第 ${i + 1} 条</span>
        <button class="icon-btn" data-del-notice="${i}" title="删掉这条">×</button>
      </div>
    </div>`).join('');
}

function refreshRows() {
  const box = rootEl.querySelector('#notice-list');
  if (box) box.innerHTML = rowsHTML();
}

export function render(root) {
  rootEl = root;
  const date = viewDate();
  root.innerHTML = `
    <header class="bar">
      <button class="btn ghost" data-go="#/">← 返回</button>
      <div class="bar-title">班级通知<span class="bar-sub">${dateLabel(date)} ${weekday(date)}</span></div>
      <div class="bar-spacer"></div>
      <button class="btn" data-act="add-notice">＋ 添加一条</button>
      <button class="btn primary" data-act="save">保存并展示</button>
    </header>
    <div class="page-narrow">
      <div class="narrow-inner">
        <div id="notice-list">${rowsHTML()}</div>
        <div class="tpl-list">
          ${NOTICE_TEMPLATES.map((t) => `<button class="tpl" data-tpl="${esc(t)}">${esc(t)}</button>`).join('')}
        </div>
      </div>
    </div>`;

  bindRows();
}

let lastFocused = 0;

export function onClick(e) {
  const tpl = e.target.closest('[data-tpl]');
  if (tpl) {
    const i = Math.min(lastFocused, list.length - 1);
    list[i].text = tpl.dataset.tpl;
    const ta = rootEl.querySelector(`.notice-item[data-idx="${i}"]`);
    if (ta) { ta.value = tpl.dataset.tpl; ta.focus(); }
    return;
  }

  const del = e.target.closest('[data-del-notice]');
  if (del) {
    const i = Number(del.dataset.delNotice);
    const drop = () => {
      list.splice(i, 1);
      if (!list.length) list = [{ id: uid(), text: '' }];
      refreshRows();
      bindRows();
    };
    if ((list[i]?.text || '').trim()) {
      confirmDialog({ title: '删掉这条通知？', okText: '删掉', danger: true }).then((ok) => { if (ok) drop(); });
    } else {
      drop();
    }
    return;
  }

  const act = e.target.closest('[data-act]')?.dataset.act;
  if (act === 'add-notice') {
    list.push({ id: uid(), text: '' });
    refreshRows();
    bindRows();
    const tas = rootEl.querySelectorAll('.notice-item');
    tas[tas.length - 1]?.focus();
    return;
  }

  if (act === 'save') {
    const clean = list.map((n) => ({ ...n, text: (n.text || '').trim() })).filter((n) => n.text);
    setNotices(viewDate(), clean);
    toast(clean.length ? `已保存 ${clean.length} 条通知` : '通知已清空');
    location.hash = '#/display';
  }
}

/** 重绘条目后重新挂监听 */
function bindRows() {
  rootEl.querySelectorAll('.notice-item').forEach((ta) => {
    ta.addEventListener('input', () => { list[Number(ta.dataset.idx)].text = ta.value; });
    ta.addEventListener('focus', () => { lastFocused = Number(ta.dataset.idx); });
  });
}
