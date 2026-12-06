import { getNotices, setNotices, viewDate, noticeTemplates, saveNoticeTemplates } from '../state.js';
import { dateLabel, weekday, esc, uid } from '../util.js';
import { toast, confirmDialog, openModal } from '../ui.js';
import { icon } from '../icons.js';
import { noticeTpl } from './tpl/notice.tpl.js';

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

function refreshRows(newIdx = -1) {
  const box = rootEl.querySelector('#notice-list');
  if (!box) return;
  box.innerHTML = rowsHTML();
  const row = box.querySelectorAll('.notice-row')[newIdx];
  if (row) {
    row.classList.add('is-new');
    row.addEventListener('animationend', () => row.classList.remove('is-new'), { once: true });
  }
}

export function render(root) {
  rootEl = root;
  const date = viewDate();
  const dateSub = `${dateLabel(date)} ${weekday(date)}`;
  root.innerHTML = noticeTpl({ dateSub, rows: rowsHTML(), templates: tplListHTML(), icon: (n, sz) => icon(n, sz) });

  bindRows();
  bindTplDrag();
}

/** 预设块：编辑态带删除叉和虚线添加按钮 */
function tplListHTML() {
  const items = noticeTemplates()
    .map((t, i) => tplEdit
      ? `<span class="tpl editing" draggable="true" data-idx="${i}" data-tpl="${esc(t)}">${esc(t)}<i class="tpl-x" data-tpl-del="${i}">×</i></span>`
      : `<button class="tpl" data-tpl="${esc(t)}">${esc(t)}</button>`)
    .join('');

  return tplEdit
    ? `${items}<button class="tpl tpl-add" data-act="tpl-new">＋ 添加一个</button>`
    : items;
}

function refreshTplList() {
  const box = rootEl.querySelector('#tpl-list');
  if (box) box.innerHTML = tplListHTML();
  const btn = rootEl.querySelector('#tpl-toggle');
  if (btn) {
    btn.innerHTML = `${icon(tplEdit ? 'check' : 'pen', '1em')}<span>${tplEdit ? '完成' : '编辑'}</span>`;
  }
  bindTplDrag();
}

function bindTplDrag() {
  const list = rootEl.querySelector('#tpl-list');
  if (!list || !tplEdit) return;
  // 每次刷新列表都会调进来，只挂一次；否则拖一次会被处理好几遍、把顺序拖乱
  if (list.dataset.bound === '1') return;
  list.dataset.bound = '1';

  list.addEventListener('dragend', () => { dragIdx = null; });
  list.addEventListener('dragstart', (e) => {
    const el = e.target.closest('[data-idx]');
    if (!el) return;
    dragIdx = Number(el.dataset.idx);
    e.dataTransfer.effectAllowed = 'move';
    e.dataTransfer.setData('text/plain', el.dataset.tpl);
  });
  list.addEventListener('dragover', (e) => {
    if (dragIdx === null) return;
    const el = e.target.closest('[data-idx]');
    if (!el) return;
    e.preventDefault();
  });
  list.addEventListener('drop', (e) => {
    const el = e.target.closest('[data-idx]');
    if (!el || dragIdx === null) return;
    e.preventDefault();
    const from = dragIdx;
    const to = Number(el.dataset.idx);
    dragIdx = null;
    if (Number.isNaN(to) || from === to) { refreshTplList(); return; }
    const arr = [...noticeTemplates()];
    const [moved] = arr.splice(from, 1);
    arr.splice(to, 0, moved);
    saveNoticeTemplates(arr);
    refreshTplList();
  });
}

let lastFocused = 0;
let tplEdit = false;
let dragIdx = null;

export function onClick(e) {
  // 返回主页也顺手保存：这个按钮走的是全局 data-go，这里先接管
  if (e.target.closest('.bar-ico[data-go="#/"]')) {
    e.stopPropagation();
    const n = saveAll();
    if (n) toast(`已保存 ${n} 条通知`);
    location.hash = '#/';
    return;
  }
  // 叉号在预设里面，必须先判，否则会被下面的填充逻辑吃掉
  const delTpl = e.target.closest('[data-tpl-del]');
  if (delTpl) {
    e.stopPropagation();
    const i = Number(delTpl.dataset.tplDel);
    const arr = [...noticeTemplates()];
    arr.splice(i, 1);
    if (!arr.length) { toast('至少留一条预设'); return; }
    saveNoticeTemplates(arr);
    refreshTplList();
    return;
  }

  const tpl = e.target.closest('[data-tpl]');
  if (tpl && !tplEdit) {
    const i = Math.min(lastFocused, list.length - 1);
    list[i].text = tpl.dataset.tpl;
    const ta = rootEl.querySelector(`.notice-item[data-idx="${i}"]`);
    if (ta) { ta.value = tpl.dataset.tpl; ta.focus(); }
    return;
  }

  const del = e.target.closest('[data-del-notice]');
  if (del) {
    const i = Number(del.dataset.delNotice);
    const row = del.closest('.notice-row');
    const drop = () => {
      // 先播退场动画再真的删掉
      const done = () => {
        list.splice(i, 1);
        if (!list.length) list = [{ id: uid(), text: '' }];
        refreshRows();
        bindRows();
      };
      if (row && document.documentElement.dataset.motion !== 'off') {
        row.classList.add('is-out');
        setTimeout(done, 220);
      } else {
        done();
      }
    };
    if ((list[i]?.text || '').trim()) {
      confirmDialog({ title: '删掉这条通知？', okText: '删掉', danger: true }).then((ok) => { if (ok) drop(); });
    } else {
      drop();
    }
    return;
  }

  const act = e.target.closest('[data-act]')?.dataset.act;
  if (act === 'tpl-edit') {
    tplEdit = !tplEdit;
    refreshTplList();
    return;
  }

  if (act === 'tpl-new') {
    openModal(
      `<h3>添加预设</h3>
       <input class="einput" id="tpl-input" placeholder="比如：本周五换座位">
       <div class="modal-actions">
         <button class="btn ghost" data-k="cancel">取消</button>
         <button class="btn primary" data-k="ok">确定</button>
       </div>`,
      (box, close) => {
        const inp = box.querySelector('#tpl-input');
        setTimeout(() => inp.focus(), 30);
        const commit = () => {
          const v = (inp.value || '').trim();
          if (!v) { inp.focus(); return; }
          saveNoticeTemplates([...noticeTemplates(), v]);
          close();
          refreshTplList();
        };
        box.querySelector('[data-k="ok"]').onclick = commit;
        box.querySelector('[data-k="cancel"]').onclick = () => close();
        inp.addEventListener('keydown', (e) => { if (e.key === 'Enter') commit(); });
      }
    );
    return;
  }
  if (act === 'add-notice') {
    list.push({ id: uid(), text: '' });
    refreshRows(list.length - 1);
    bindRows();
    const tas = rootEl.querySelectorAll('.notice-item');
    tas[tas.length - 1]?.focus();
    return;
  }

  if (act === 'save-show') {
    const n = saveAll();
    toast(n ? `已保存 ${n} 条通知` : '通知已清空');
    location.hash = '#/display';
  }
}

/** 把当前编辑的内容落到当天；返回保存了多少条 */
function saveAll() {
  const clean = list.map((n) => ({ ...n, text: (n.text || '').trim() })).filter((n) => n.text);
  setNotices(viewDate(), clean);
  return clean.length;
}

/** 重绘条目后重新挂监听 */
function bindRows() {
  rootEl.querySelectorAll('.notice-item').forEach((ta) => {
    ta.addEventListener('input', () => { list[Number(ta.dataset.idx)].text = ta.value; });
    ta.addEventListener('focus', () => { lastFocused = Number(ta.dataset.idx); });
  });
}
