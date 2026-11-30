import {
  getItems, putAssignment, lastAssignments, pushRecent,
} from '../state.js';
import {
  ACTIONS, MATERIALS, EXTRAS, PREFIXES, TYPES, TYPE_MAP, SUBJECT_MAP, RAMPS,
} from '../palette.js';
import {
  todayStr, addDays, diffDays, dateLabel, weekday, dueLabel, uid, esc,
} from '../util.js';
import {
  emptyDraft, buildText, rangeToken, pressKey, splitRange, buildSplitItems, isDraftReady, guessType,
} from '../compose.js';
import { toast, openModal, confirmDialog } from '../ui.js';

let draft = emptyDraft();
let subjectId = 'chinese';
let manual = false;
let rootEl = null;

const date = () => todayStr();

function accentOf(subj) {
  const theme = document.documentElement.dataset.theme === 'dark' ? 'dark' : 'light';
  const ramp = RAMPS[subj.ramp];
  return ramp ? ramp[theme][2] : 'var(--text)';
}

export function init(id) {
  if (id !== subjectId) {
    subjectId = id;
    draft = emptyDraft();
    manual = false;
  }
  draft.due = draft.due || date();
}

function sortedItems() {
  const order = TYPES.map((t) => t.id);
  return getItems(date(), subjectId).sort(
    (a, b) => (a.due < b.due ? -1 : a.due > b.due ? 1 : order.indexOf(a.type) - order.indexOf(b.type))
  );
}

/* ---------- HTML 片段 ---------- */

function previewHTML() {
  if (manual) return '<span class="ph">直接把作业写下来</span>';
  const token = rangeToken(draft);
  const text = buildText(draft);
  if (!text) return '<span class="ph">点下面的词，拼出今天的作业</span>';
  if (!token) return esc(text) + ' <span class="ph">← 用数字键补页码</span>';
  const i = text.lastIndexOf(token);
  return esc(text.slice(0, i)) + '<mark>' + esc(token) + '</mark>' + esc(text.slice(i + token.length));
}

function chipRow(label, list, kind) {
  const on = (v) => (
    kind === 'action' ? draft.action === v
      : kind === 'material' ? draft.material === v
        : draft.extras.includes(v)
  );
  const chips = list.map(
    (v) => `<button class="chip ${on(v) ? 'on' : ''}" data-chip="${kind}" data-v="${esc(v)}">${esc(v)}</button>`
  ).join('');
  return `<div class="chiprow"><span class="row-label">${label}</span><div class="chiprow-scroll">${chips}</div></div>`;
}

function itemRow(it) {
  const t = TYPE_MAP[it.type] || TYPE_MAP.written;
  return `<div class="item-row" data-id="${it.id}">
    <span class="badge" data-type="${it.type}">${t.short}</span>
    <span class="item-text">${esc(it.text)}</span>
    <span class="item-meta">
      <span class="pill due">${esc(dueLabel(it.due, date()))}</span>
      ${it.needSubmit ? '<span class="pill sub">交</span>' : ''}
      ${it.needCheck ? '<span class="pill">答案</span>' : ''}
    </span>
    <button class="icon-btn" data-del="${it.id}" title="删除">×</button>
  </div>`;
}

function listHTML() {
  const items = sortedItems();
  if (!items.length) {
    return '<div class="empty-hint">这一科今天还没有作业<br>拼好一句话，点下面的按钮加入</div>';
  }
  return items.map(itemRow).join('');
}

function flagsHTML() {
  const t = date();
  const dueChips = [0, 1, 2].map((n) => {
    const d = addDays(t, n);
    const label = dueLabel(d, t).replace('交', '');
    return `<button class="chip ${draft.due === d ? 'on' : ''}" data-due="${d}">${label}</button>`;
  }).join('');
  return `
    <div class="flag-line">
      <span class="flag-label">类型</span>
      <div class="seg" data-seg="type">
        ${TYPES.map((x) => `<button data-type="${x.id}" class="${draft.type === x.id ? 'on' : ''}">${x.name}</button>`).join('')}
      </div>
    </div>
    <div class="flag-line">
      <span class="flag-label">标记</span>
      <button class="toggle ${draft.needSubmit ? 'on' : ''}" data-flag="needSubmit">需上交</button>
      <button class="toggle ${draft.needCheck ? 'on' : ''}" data-flag="needCheck">需对答案</button>
    </div>
    <div class="flag-line">
      <span class="flag-label">截止</span>
      ${dueChips}
      <input type="date" class="due-date" id="due-pick" value="${draft.due}">
    </div>`;
}

function numpadHTML() {
  const prefixes = PREFIXES.map(
    (p) => `<button class="key prefix ${draft.prefix === p.id ? 'on' : ''}" data-prefix="${p.id}">${p.label}</button>`
  ).join('');
  const keys = [
    ['1', 'num', '1'], ['2', 'num', '2'], ['3', 'num', '3'], ['⌫', '', 'back'],
    ['4', 'num', '4'], ['5', 'num', '5'], ['6', 'num', '6'], ['-', 'num', '-'],
    ['7', 'num', '7'], ['8', 'num', '8'], ['9', 'num', '9'], ['、', 'num', '、'],
    ['0', 'num wide', '0'], ['清空', 'wide', 'clear'],
  ].map(([label, cls, val]) => `<button class="key ${cls}" data-key="${esc(val)}">${esc(label)}</button>`).join('');
  return `<div class="np-prefix">${prefixes}</div>
    <div class="numpad">${keys}<button class="key split-key" data-act="split">分天布置</button></div>
    <p class="np-hint">范围写成 <b>45-60</b> 这样，可以平均拆到连续几天，各自带交作业日期。</p>`;
}

/* ---------- 渲染 ---------- */

export function render(root) {
  rootEl = root;
  const subj = SUBJECT_MAP[subjectId] || SUBJECT_MAP.chinese;
  const d = date();

  root.innerHTML = `
    <header class="bar">
      <button class="btn ghost" data-go="#/">← 返回</button>
      <div class="bar-title" style="color:${accentOf(subj)}">${esc(subj.name)}<span class="bar-sub">${dateLabel(d)} ${weekday(d)}</span></div>
      <div class="bar-spacer"></div>
      <button class="btn" data-act="copy-last">沿用上次</button>
      <button class="btn primary" data-go="#/display">完成，去展示</button>
    </header>

    <div class="composer">
      <section class="pane pane-compose">
        <div class="preview">
          <span class="preview-label">预览</span>
          <div class="preview-text" id="pv">${previewHTML()}</div>
        </div>

        <div id="build-area">
          <div class="chip-stack">
            ${chipRow('动作', ACTIONS, 'action')}
            ${chipRow('材料', MATERIALS, 'material')}
            ${chipRow('补充', EXTRAS, 'extra')}
          </div>
          <div class="numpad-wrap" id="np">${numpadHTML()}</div>
        </div>

        <div id="manual-area" hidden>
          <textarea class="notice-input" id="manual-input" placeholder="例如：背诵《赤壁赋》全文，明天早读默写第一段"></textarea>
        </div>

        <button class="big-add" id="btn-add" data-act="add">加入这一条</button>
      </section>

      <aside class="side">
        <div class="flags">
          <div class="flag-line" style="justify-content:space-between">
            <div class="seg" data-mode>
              <button data-mode="build" class="${manual ? '' : 'on'}">拼句子</button>
              <button data-mode="manual" class="${manual ? 'on' : ''}">直接写</button>
            </div>
            <span class="dim" style="font-size:.78rem">已布置 <b id="cnt">0</b> 项</span>
          </div>
          <div id="flags-body">${flagsHTML()}</div>
        </div>
        <div class="list" id="list">${listHTML()}</div>
      </aside>
    </div>`;

  const ma = root.querySelector('#manual-area');
  ma.hidden = !manual;
  root.querySelector('#build-area').hidden = manual;
  root.querySelector('#manual-input')?.addEventListener('input', syncAddBtn);
  bindFlags();
  syncCount();
  syncAddBtn();
}

function bindFlags() {
  const body = rootEl.querySelector('#flags-body');
  if (!body) return;
  body.querySelector('#due-pick')?.addEventListener('change', (e) => {
    if (e.target.value) { draft.due = e.target.value; refreshFlags(); }
  });
}

function syncCount() {
  const el = rootEl.querySelector('#cnt');
  if (el) el.textContent = String(getItems(date(), subjectId).length);
}

function syncAddBtn() {
  const btn = rootEl.querySelector('#btn-add');
  if (!btn) return;
  const ok = manual
    ? (rootEl.querySelector('#manual-input')?.value || '').trim().length > 0
    : isDraftReady(draft);
  btn.disabled = !ok;
}

function refreshDraftUI() {
  const pv = rootEl.querySelector('#pv');
  if (pv) pv.innerHTML = previewHTML();
  rootEl.querySelectorAll('[data-chip]').forEach((b) => {
    const kind = b.dataset.chip;
    const v = b.dataset.v;
    const on = kind === 'action' ? draft.action === v
      : kind === 'material' ? draft.material === v
        : draft.extras.includes(v);
    b.classList.toggle('on', on);
  });
  rootEl.querySelectorAll('[data-prefix]').forEach((b) => {
    b.classList.toggle('on', b.dataset.prefix === draft.prefix);
  });
  syncAddBtn();
}

function refreshFlags() {
  const body = rootEl.querySelector('#flags-body');
  if (body) body.innerHTML = flagsHTML();
  bindFlags();
}

function refreshList(newIds = []) {
  const el = rootEl.querySelector('#list');
  if (el) el.innerHTML = listHTML();
  syncCount();
  for (const id of newIds) {
    const row = rootEl.querySelector(`.item-row[data-id="${id}"]`);
    if (!row) continue;
    row.classList.add('is-new');
    row.addEventListener('animationend', () => row.classList.remove('is-new'), { once: true });
  }
}

/* ---------- 动作 ---------- */

function addCurrent() {
  let text = '';
  if (manual) {
    const ta = rootEl.querySelector('#manual-input');
    text = (ta?.value || '').trim();
    if (!text) return;
    if (draft.type === 'written') draft.type = guessType(text);
  } else {
    text = buildText(draft);
    if (!text) return;
  }

  const items = getItems(date(), subjectId);
  const item = {
    id: uid(), text, type: draft.type,
    needCheck: draft.needCheck, needSubmit: draft.needSubmit, due: draft.due,
  };
  items.push(item);
  putAssignment(date(), subjectId, items);
  pushRecent(text);

  if (manual) {
    const ta = rootEl.querySelector('#manual-input');
    if (ta) { ta.value = ''; ta.focus(); }
  } else {
    draft.action = '';
    draft.material = '';
    draft.extras = [];
    draft.num = '';
    refreshDraftUI();
    refreshFlags();
  }
  refreshList([item.id]);
  toast('已加入');
}

function doSplit() {
  if (!splitRange(draft.num, 2)) {
    toast('先把范围写成 45-60 这样的连续区间');
    return;
  }
  const opts = [2, 3, 4, 5, 6];
  openModal(
    `<h3>把这批作业分到几天</h3>
     <p>当前范围 <b>${esc(rangeToken(draft))}</b>。拆分后每天一段，各自带交作业日期，学生照着日期做。</p>
     <div class="flag-line" style="gap:.5rem">
       ${opts.map((n) => {
         const ok = !!splitRange(draft.num, n);
         return `<button class="toggle" data-n="${n}" ${ok ? '' : 'disabled'}>${n} 天</button>`;
       }).join('')}
     </div>
     <div class="modal-actions"><button class="btn ghost" data-k="cancel">取消</button></div>`,
    (box, close) => {
      box.querySelector('[data-k="cancel"]').onclick = () => close();
      box.querySelectorAll('[data-n]').forEach((b) => {
        b.onclick = () => {
          const n = Number(b.dataset.n);
          const chunks = splitRange(draft.num, n);
          if (!chunks) return;
          const made = buildSplitItems(draft, chunks);
          const items = getItems(date(), subjectId);
          const ids = [];
          for (const m of made) {
            const item = {
              id: uid(), text: m.text, type: draft.type,
              needCheck: draft.needCheck, needSubmit: draft.needSubmit, due: m.due,
            };
            ids.push(item.id);
            items.push(item);
          }
          putAssignment(date(), subjectId, items);
          close();
          draft.num = '';
          refreshDraftUI();
          refreshFlags();
          refreshList(ids);
          toast(`已拆成 ${n} 天`);
        };
      });
    }
  );
}

async function copyLast() {
  const last = lastAssignments(subjectId, date());
  if (!last) { toast('还没有历史记录'); return; }
  const delta = diffDays(date(), last.date);
  const ok = await confirmDialog({
    title: `沿用 ${dateLabel(last.date)} 的作业？`,
    message: `会复制 ${last.items.length} 项到今天，交作业日期整体顺延 ${delta} 天。复制完可以逐条删改。`,
    okText: '复制过来',
  });
  if (!ok) return;
  const items = getItems(date(), subjectId);
  const ids = [];
  for (const it of last.items) {
    const copy = { ...it, id: uid(), due: addDays(it.due, delta) };
    ids.push(copy.id);
    items.push(copy);
  }
  putAssignment(date(), subjectId, items);
  refreshList(ids);
  toast(`已复制 ${last.items.length} 项`);
}

function deleteItem(id) {
  const items = sortedItems();
  const idx = items.findIndex((i) => i.id === id);
  if (idx < 0) return;
  const [removed] = items.splice(idx, 1);
  putAssignment(date(), subjectId, items);
  refreshList();
  toast(`已删除「${removed.text.slice(0, 14)}」`, {
    label: '撤销',
    onClick: () => {
      const now = getItems(date(), subjectId);
      now.push(removed);
      putAssignment(date(), subjectId, now);
      refreshList();
    },
  });
}

export function onClick(e) {
  const t = e.target;

  const modeBtn = t.closest('[data-mode] button');
  if (modeBtn) {
    manual = modeBtn.dataset.mode === 'manual';
    render(rootEl);
    if (manual) rootEl.querySelector('#manual-input')?.focus();
    return;
  }

  const chip = t.closest('[data-chip]');
  if (chip) {
    const { chip: kind, v } = chip.dataset;
    if (kind === 'action') draft.action = draft.action === v ? '' : v;
    else if (kind === 'material') draft.material = draft.material === v ? '' : v;
    else {
      const i = draft.extras.indexOf(v);
      if (i >= 0) draft.extras.splice(i, 1);
      else if (draft.extras.length < 3) draft.extras.push(v);
    }
    refreshDraftUI();
    return;
  }

  const pf = t.closest('[data-prefix]');
  if (pf) { draft.prefix = pf.dataset.prefix; refreshDraftUI(); return; }

  const key = t.closest('[data-key]');
  if (key) { pressKey(draft, key.dataset.key); refreshDraftUI(); return; }

  const ty = t.closest('[data-seg="type"] [data-type]');
  if (ty) { draft.type = ty.dataset.type; refreshFlags(); return; }

  const flag = t.closest('[data-flag]');
  if (flag) { draft[flag.dataset.flag] = !draft[flag.dataset.flag]; refreshFlags(); return; }

  const due = t.closest('[data-due]');
  if (due) { draft.due = due.dataset.due; refreshFlags(); return; }

  const del = t.closest('[data-del]');
  if (del) { deleteItem(del.dataset.del); return; }

  const act = t.closest('[data-act]')?.dataset.act;
  if (act === 'add') addCurrent();
  else if (act === 'split') doSplit();
  else if (act === 'copy-last') copyLast();
}
