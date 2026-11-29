import { getDay, setNotice } from '../state.js';
import { NOTICE_TEMPLATES } from '../palette.js';
import { todayStr, dateLabel, weekday, esc } from '../util.js';
import { toast } from '../ui.js';

let rootEl = null;
let draftText = '';

export function init() {
  draftText = (getDay(todayStr()).notice || {}).text || '';
}

export function render(root) {
  rootEl = root;
  const date = todayStr();
  root.innerHTML = `
    <header class="bar">
      <button class="btn ghost" data-go="#/">← 返回</button>
      <div class="bar-title">班级通知<span class="bar-sub">${dateLabel(date)} ${weekday(date)}</span></div>
      <div class="bar-spacer"></div>
      <button class="btn" data-act="clear">清除</button>
      <button class="btn primary" data-act="save">保存并展示</button>
    </header>
    <div class="page-narrow">
      <div class="narrow-inner">
        <div class="dim" style="font-size:.85rem">通知会常驻在展示屏顶部，全班都能看到。</div>
        <textarea class="notice-input" id="nt" placeholder="点下面的模板，或者直接写。" maxlength="120">${esc(draftText)}</textarea>
        <div class="tpl-list">
          ${NOTICE_TEMPLATES.map((t) => `<button class="tpl" data-tpl="${esc(t)}">${esc(t)}</button>`).join('')}
        </div>
      </div>
    </div>`;

  const ta = root.querySelector('#nt');
  ta.addEventListener('input', () => { draftText = ta.value; });
}

export function onClick(e) {
  const tpl = e.target.closest('[data-tpl]');
  if (tpl) {
    const ta = rootEl.querySelector('#nt');
    ta.value = tpl.dataset.tpl;
    draftText = ta.value;
    ta.focus();
    return;
  }
  const act = e.target.closest('[data-act]')?.dataset.act;
  if (act === 'save') {
    const text = (rootEl.querySelector('#nt').value || '').trim();
    setNotice(todayStr(), text);
    toast(text ? '通知已更新' : '通知已清空');
    location.hash = '#/display';
  } else if (act === 'clear') {
    rootEl.querySelector('#nt').value = '';
    draftText = '';
  }
}
