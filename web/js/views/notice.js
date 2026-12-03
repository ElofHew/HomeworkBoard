import { getNotices, setNotices, viewDate, noticeTemplates, saveNoticeTemplates } from '../state.js';
import { dateLabel, weekday, esc, uid } from '../util.js';
import { toast, confirmDialog, openModal } from '../ui.js';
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

function refreshRows() {
  const box = rootEl.querySelector('#notice-list');
  if (box) box.innerHTML = rowsHTML();
}

export function render(root) {
  rootEl = root;
  const date = viewDate();
  const dateSub = `${dateLabel(date)} ${weekday(date)}`;
  const templates = noticeTemplates()
    .map((t) => `<button class="tpl" data-tpl="${esc(t)}">${esc(t)}</button>`).join('');
  root.innerHTML = noticeTpl({ dateSub, rows: rowsHTML(), templates });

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
  if (act === 'tpl-edit') {
    templateModal();
    return;
  }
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

/** 管理预设文案：这里允许改内置的，因为文案随时会变 */
function templateModal() {
  const open = () => {
    const items = noticeTemplates();
    openModal(
      `<h3>通知预设</h3>
       <p class="dim" style="font-size:.82rem;margin:0 0 .5rem">点文字直接改，右侧可删除；最后一行加新的。</p>
       <div class="tpl-manage">
         ${items.map((t, i) => `<div class="tpl-manage-row">
           <input class="einput" data-tpl-text="${i}" value="${esc(t)}">
           <button class="icon-btn" data-tpl-remove="${i}" title="删掉">×</button>
         </div>`).join('')}
         <div class="erow add">
           <input class="einput" id="tpl-new" placeholder="再加一条预设">
           <button class="btn small" data-tpl-add>添加</button>
         </div>
       </div>
       <div class="modal-actions"><button class="btn primary" data-k="done">完成</button></div>`,
      (box, close) => {
        const collect = () => [...box.querySelectorAll('[data-tpl-text]')]
          .map((inp) => inp.value.trim())
          .filter(Boolean);

        box.addEventListener('click', (e) => {
          const rm = e.target.closest('[data-tpl-remove]');
          if (rm) {
            saveNoticeTemplates(collect().filter((_, i) => i !== Number(rm.dataset.tplRemove)));
            close();
            render(rootEl);
            return;
          }
          if (e.target.closest('[data-tpl-add]')) {
            const inp = box.querySelector('#tpl-new');
            const v = (inp?.value || '').trim();
            if (!v) { inp?.focus(); return; }
            const next = [...collect(), v];
            saveNoticeTemplates(next);
            close();
            render(rootEl);
            return;
          }
          if (e.target.closest('[data-k="done"]')) {
            const next = collect();
            if (next.length) saveNoticeTemplates(next);
            close();
            render(rootEl);
          }
        });
      }
    );
  };
  open();
}

/** 重绘条目后重新挂监听 */
function bindRows() {
  rootEl.querySelectorAll('.notice-item').forEach((ta) => {
    ta.addEventListener('input', () => { list[Number(ta.dataset.idx)].text = ta.value; });
    ta.addEventListener('focus', () => { lastFocused = Number(ta.dataset.idx); });
  });
}
