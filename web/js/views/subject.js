import {
  getItems, putAssignment, lastAssignments, pushRecent,
} from '../state.js';
import {
  ACTIONS, MATERIALS, EXTRAS, PREFIXES, TYPES, TYPE_MAP, SUBJECT_MAP, RAMPS, MARKS, SLOTS,
} from '../palette.js';
import {
  todayStr, addDays, diffDays, dateLabel, weekday, dueText, uid, esc, needsSpace,
} from '../util.js';
import {
  emptyDraft, buildText, buildParts, rangeToken, pressKey, isDraftReady,
  guessType, estimateMinutes,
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
  const parts = buildParts(draft).filter((p) => String(p.text).trim());
  if (!parts.length) return '<span class="ph">点下面的积木，拼出今天的作业</span>';
  let out = '';
  let prev = '';
  for (const p of parts) {
    const t = String(p.text).trim();
    if (prev && needsSpace(prev, t)) out += ' ';
    out += `<span class="tok" data-blk="${p.kind}">${esc(t)}</span>`;
    prev = t;
  }
  if (!rangeToken(draft)) out += ' <span class="ph">← 用数字键补数字</span>';
  return out;
}

function chipRow(label, blk, list, kind) {
  const on = (v) => (
    kind === 'action' ? draft.action === v
      : kind === 'material' ? draft.material === v
        : draft.extras.includes(v)
  );
  const chips = list.map(
    (v) => `<button class="chip ${on(v) ? 'on' : ''}" data-chip="${kind}" data-v="${esc(v)}">${esc(v)}</button>`
  ).join('');
  return `<div class="chiprow" data-blk="${blk}">
    <span class="row-label">${label}</span>
    <div class="chiprow-scroll">${chips}</div>
  </div>`;
}

function rangeRow() {
  const chips = PREFIXES.map(
    (p) => `<button class="chip ${draft.prefix === p.id ? 'on' : ''}" data-prefix="${p.id}">${esc(p.label)}</button>`
  ).join('');
  const now = rangeToken(draft);
  return `<div class="chiprow" data-blk="range" id="range-row">
    <span class="row-label">范围</span>
    <div class="chiprow-scroll">
      ${chips}
      ${now ? `<span class="range-now">${esc(now)}</span>` : '<span class="range-tip">用下方数字键填数字</span>'}
    </div>
  </div>`;
}

function customRow() {
  const toks = draft.custom.map((t, i) => `<span class="chip custom-token">${esc(t)}<button
      class="tok-x" data-custom-del="${i}" title="删掉这一块">×</button></span>`).join('');
  return `<div class="chiprow" data-blk="custom" id="custom-row">
    <span class="row-label">自定义</span>
    <div class="chiprow-scroll">
      <button class="chip custom-add" data-act="custom">＋ 新块</button>
      ${toks}
    </div>
  </div>`;
}

function itemRow(it) {
  const t = TYPE_MAP[it.type] || TYPE_MAP.written;
  const mk = it.mark || (it.needSubmit ? 'submit' : it.needCheck ? 'selfcheck' : 'none');
  const mark = MARKS.find((m) => m.id === mk);
  const mins = it.minutes || estimateMinutes(it.text, it.type);
  return `<div class="item-row" data-id="${it.id}">
    <span class="badge" data-type="${it.type}">${t.short}</span>
    <span class="item-text">${esc(it.text)}</span>
    <span class="item-meta">
      <span class="pill due">${esc(dueText(it.due, it.slot, date()))}</span>
      ${mark && mark.id !== 'none' ? `<span class="pill ${mark.id === 'submit' ? 'sub' : ''}">${mark.name}</span>` : ''}
      <span class="pill">${mins}′</span>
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
    return `<button class="chip ${draft.due === d ? 'on' : ''}" data-due="${d}">${['今天', '明天', '后天'][n]}</button>`;
  }).join('');
  const slotChips = SLOTS.map(
    (s) => `<button class="chip slot ${draft.slot === s ? 'on' : ''}" data-slot="${s}">${s}</button>`
  ).join('');
  const est = estimateMinutes(buildText(draft), draft.type);
  return `
    <div class="flag-line">
      <span class="flag-label">类型</span>
      <div class="seg" data-seg="type">
        ${TYPES.map((x) => `<button data-type="${x.id}" class="${draft.type === x.id ? 'on' : ''}">${x.name}</button>`).join('')}
      </div>
    </div>
    <div class="flag-line">
      <span class="flag-label">处置</span>
      <div class="seg" data-seg="mark">
        ${MARKS.map((m) => `<button data-mark="${m.id}" class="${draft.mark === m.id ? 'on' : ''}">${m.name}</button>`).join('')}
      </div>
    </div>
    <div class="flag-line">
      <span class="flag-label">截止</span>
      ${dueChips}
      ${slotChips}
      <input type="date" class="due-date" id="due-pick" value="${draft.due}">
    </div>
    <div class="flag-line">
      <span class="flag-label">用时</span>
      <input class="minute-input" id="minutes" type="number" inputmode="numeric"
             min="0" max="180" step="5" value="${esc(draft.minutes)}"
             placeholder="${est ? `≈${est}` : '—'}">
      <span class="dim">分钟，留空自动估算</span>
    </div>`;
}

function numpadHTML() {
  const keys = [
    ['退格', 'fn', 'back'],
    ['1', 'num', '1'], ['2', 'num', '2'], ['3', 'num', '3'], ['4', 'num', '4'], ['5', 'num', '5'],
    ['、', 'sym', '、'],
    ['清空', 'fn', 'clear'],
    ['6', 'num', '6'], ['7', 'num', '7'], ['8', 'num', '8'], ['9', 'num', '9'], ['0', 'num', '0'],
    ['-', 'sym', '-'],
  ].map(([label, cls, val]) => `<button class="key ${cls}" data-key="${esc(val)}">${esc(label)}</button>`).join('');
  return `<div class="numpad">${keys}</div>`;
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
            ${chipRow('行为', 'action', ACTIONS, 'action')}
            ${chipRow('材料', 'material', MATERIALS, 'material')}
            ${chipRow('补充', 'extra', EXTRAS, 'extra')}
            ${rangeRow()}
            ${customRow()}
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
  body.querySelector('#minutes')?.addEventListener('input', (e) => {
    draft.minutes = e.target.value.replace(/[^\d]/g, '').slice(0, 3);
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

  // 范围行尾部显示当前 token，随数字键输入实时更新
  const holder = rootEl.querySelector('#range-row .chiprow-scroll');
  const token = rangeToken(draft);
  const tail = holder?.querySelector('.range-now, .range-tip');
  if (holder) {
    if (token) {
      if (tail && tail.classList.contains('range-now')) tail.textContent = token;
      else { tail?.remove(); holder.insertAdjacentHTML('beforeend', `<span class="range-now">${esc(token)}</span>`); }
    } else if (tail) {
      if (tail.classList.contains('range-tip')) { /* 已是提示，保持 */ } else {
        tail.remove();
        holder.insertAdjacentHTML('beforeend', '<span class="range-tip">用下方数字键填数字</span>');
      }
    } else {
      holder.insertAdjacentHTML('beforeend', '<span class="range-tip">用下方数字键填数字</span>');
    }
  }
  // 用时框的估算占位随句子变化
  const minInput = rootEl.querySelector('#minutes');
  if (minInput && !draft.minutes) {
    const est = estimateMinutes(buildText(draft), draft.type);
    minInput.placeholder = est ? `≈${est}` : '—';
  }
  syncAddBtn();
}

function refreshFlags() {
  const body = rootEl.querySelector('#flags-body');
  if (body) body.innerHTML = flagsHTML();
  bindFlags();
}

function refreshCustom() {
  const row = rootEl.querySelector('#custom-row');
  if (row) row.outerHTML = customRow();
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
    id: uid(),
    text,
    type: draft.type,
    mark: draft.mark,
    needSubmit: draft.mark === 'submit',
    needCheck: draft.mark === 'selfcheck',
    due: draft.due,
    slot: draft.slot || '',
    minutes: draft.minutes ? Number(draft.minutes) : null,
  };
  items.push(item);
  putAssignment(date(), subjectId, items);
  pushRecent(text);

  if (manual) {
    const ta = rootEl.querySelector('#manual-input');
    if (ta) { ta.value = ''; ta.focus(); }
    draft.minutes = '';
    refreshFlags();
  } else {
    draft.action = '';
    draft.material = '';
    draft.extras = [];
    draft.custom = [];
    draft.num = '';
    draft.minutes = '';
    refreshDraftUI();
    refreshCustom();
    refreshFlags();
  }
  refreshList([item.id]);
  toast('已加入');
}

function addCustom() {
  openModal(
    `<h3>加一块自定义</h3>
     <p>预设积木覆盖不到的写法，自己打一句加进去。它会接在材料后面、补充前面。</p>
     <textarea class="notice-input" id="custom-input" placeholder="例如：第三单元单词表前 20 个"></textarea>
     <div class="modal-actions">
       <button class="btn ghost" data-k="cancel">取消</button>
       <button class="btn primary" data-k="ok">加进去</button>
     </div>`,
    (box, close) => {
      const ta = box.querySelector('#custom-input');
      setTimeout(() => ta.focus(), 30);
      const commit = () => {
        const v = ta.value.trim();
        if (!v) { close(); return; }
        draft.custom.push(v);
        close();
        refreshDraftUI();
        refreshCustom();
      };
      box.querySelector('[data-k="ok"]').onclick = commit;
      box.querySelector('[data-k="cancel"]').onclick = () => close();
      ta.addEventListener('keydown', (e) => {
        if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) commit();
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
      else if (draft.extras.length < 4) draft.extras.push(v);
      else toast('补充最多 4 块');
    }
    refreshDraftUI();
    return;
  }

  const del = t.closest('[data-custom-del]');
  if (del) {
    draft.custom.splice(Number(del.dataset.customDel), 1);
    refreshDraftUI();
    refreshCustom();
    return;
  }

  const pf = t.closest('[data-prefix]');
  if (pf) { draft.prefix = pf.dataset.prefix; refreshDraftUI(); return; }

  const key = t.closest('[data-key]');
  if (key) { pressKey(draft, key.dataset.key); refreshDraftUI(); return; }

  const ty = t.closest('[data-seg="type"] [data-type]');
  if (ty) { draft.type = ty.dataset.type; refreshFlags(); return; }

  const mk = t.closest('[data-mark]');
  if (mk) { draft.mark = mk.dataset.mark; refreshFlags(); return; }

  const due = t.closest('[data-due]');
  if (due) { draft.due = due.dataset.due; refreshFlags(); return; }

  const slot = t.closest('[data-slot]');
  if (slot) {
    draft.slot = draft.slot === slot.dataset.slot ? '' : slot.dataset.slot;
    refreshFlags();
    return;
  }

  const act = t.closest('[data-act]')?.dataset.act;
  if (act === 'add') addCurrent();
  else if (act === 'custom') addCustom();
  else if (act === 'copy-last') copyLast();
}
