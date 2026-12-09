import {
  getItems, putAssignment, lastAssignments, pushRecent,
  subjectById, types, marks, prefixes, editor, itemMarks, estimateOn, viewDate, save, state,
  isBuiltinPreset,
} from '../state.js';
import { RAMPS, LIMITS } from '../palette.js';
import { subjectAccent, catInk, catVars } from '../color.js';
import {
  addDays, diffDays, dateLabel, weekday, dueText, uid, esc,
} from '../util.js';
import {
  emptyDraft, buildText, partsOf, pushToken, pushRange, removeToken,
  pressKey, applyKey, isDraftReady, guessType, estimateMinutes, lastRange,
} from '../compose.js';
import { toast, openModal, confirmDialog } from '../ui.js';
import { icon } from '../icons.js';
import { subjectTpl } from './tpl/subject.tpl.js';

let draft = emptyDraft();
let subjectId = 'chinese';
let manual = false;
let editingId = null;
let selTok = null;
let presetDel = false;
/* 直接写模式下已键入的文字：放在这里，重绘/刷新属性面板都不会丢 */
let manualText = '';
/* 数字键盘只在「刚加了范围块 / 点了某块范围」时生效，加别的块就自动停用 */
let rangeActive = false;
let rootEl = null;
/* 拖动块后紧跟的 click 不应再当成“选中/编辑” */
let suppressTokClick = false;
let suppressItemClick = false;
let listExpanded = false;
let weeklyPrompted = '';
let batchMode = false;
let batchSel = new Set();

const date = () => viewDate();

function accentOf(id) {
  const subj = subjectById(id);
  return subjectAccent(subj, (r) => RAMPS[r] || RAMPS.gray);
}

export function init(id) {
  if (id !== subjectId) {
    subjectId = id;
    draft = emptyDraft();
    manual = false;
    editingId = null;
    selTok = null;
    presetDel = false;
    rangeActive = false;
    manualText = '';
    listExpanded = false;
    batchMode = false;
    batchSel.clear();
  }
  draft.due = draft.due || date();
  maybePromptWeekly();
}

/** 把条目的积木还原出来；老数据没有 tokens 时整句当一块自定义 */
function tokensOf(it) {
  if (Array.isArray(it.tokens) && it.tokens.length) {
    return it.tokens.map((t) => ({ ...t, id: uid() }));
  }
  return it.text ? [{ id: uid(), kind: 'custom', text: it.text }] : [];
}

function startEdit(id) {
  const it = getItems(date(), subjectId).find((x) => x.id === id);
  if (!it) return;
  editingId = id;
  selTok = null;
  // 直接写出来的条目，改的时候也回到直接写，避免被拆成积木
  const onlyCustom = Array.isArray(it.tokens) && it.tokens.length === 1 && it.tokens[0].kind === 'custom';
  manual = it.manual === true || !Array.isArray(it.tokens) || onlyCustom;
  if (manual) {
    draft = {
      ...emptyDraft(date()),
      type: it.type,
      marks: itemMarks(it).slice(),
      due: it.due,
      slot: it.slot || '',
      minutes: it.minutes ?? '',
    };
    manualText = it.text;
    render(rootEl);
    const ta = rootEl.querySelector('#manual-input');
    if (ta) { ta.value = it.text; ta.focus(); }
    toast('已载入，改完点「保存修改」');
    return;
  }
  draft = {
    ...emptyDraft(date()),
    tokens: tokensOf(it),
    type: it.type,
    marks: itemMarks(it).slice(),
    due: it.due,
    slot: it.slot || '',
    minutes: it.minutes ?? '',
  };
  render(rootEl);
  toast('已载入，改完点「保存修改」');
}

function stopEdit() {
  editingId = null;
  selTok = null;
  manualText = '';
  draft = emptyDraft(date());
  render(rootEl);
}

/** 删掉一块（可撤销） */
function dropToken(id) {
  const removed = removeToken(draft, id);
  if (selTok === id) selTok = null;
  refreshDraftUI();
  if (!removed) return;
  toast('已删掉一块', {
    label: '放回',
    onClick: () => { draft.tokens.push(removed); refreshDraftUI(); },
  });
}

/** 改一块自定义积木：只改这一块，其它块和顺序都不动 */
function editCustom(tk) {
  openModal(
    `<h3>编辑临时块</h3>
     <textarea class="notice-input" id="tok-input">${esc(tk.text)}</textarea>
     <p class="dim" style="font-size:.82rem">清空后保存＝删除这一块</p>
     <div class="modal-actions">
       <button class="btn ghost danger" data-k="del">删除这块</button>
       <button class="btn ghost" data-k="cancel">取消</button>
       <button class="btn primary" data-k="ok">保存</button>
     </div>`,
    (box, close) => {
      const ta = box.querySelector('#tok-input');
      setTimeout(() => { ta.focus(); ta.select(); }, 30);
      const commit = () => {
        const v = ta.value.replace(/[\r\n]+/g, ' ').trim();
        close();
        if (!v) { dropToken(tk.id); return; }
        tk.text = v;
        refreshDraftUI();
      };
      box.querySelector('[data-k="ok"]').onclick = commit;
      box.querySelector('[data-k="del"]').onclick = () => { close(); dropToken(tk.id); };
      ta.addEventListener('keydown', (e) => {
        if (e.key !== 'Enter') return;
        e.preventDefault();
        commit();
      });
      box.querySelector('[data-k="cancel"]').onclick = () => close();
    }
  );
}

function sortedItems() {
  const order = types().map((t) => t.id);
  const items = getItems(date(), subjectId).slice();
  // 手动拖过顺序的，就按 order 排；没拖过的仍按截止 + 类型
  if (items.some((i) => typeof i.order === 'number')) {
    return items.sort((a, b) => (a.order ?? 1e9) - (b.order ?? 1e9));
  }
  return items.sort(
    (a, b) => (a.due < b.due ? -1 : a.due > b.due ? 1 : order.indexOf(a.type) - order.indexOf(b.type))
  );
}

/* ---------- HTML 片段 ---------- */

/** 当前这句话的文字：直接写模式取输入框里的，拼句子模式拼出来 */
function currentText() {
  return manual ? manualText : buildText(draft);
}

/** 这条有没有还没保存的内容 */
function hasUnsaved() {
  if (editingId) return true;
  return currentText().trim().length > 0;
}

function previewHTML() {
  if (manual) return '<span class="ph">直接把作业写下来</span>';
  const parts = partsOf(draft);
  if (!parts.length) return '<span class="ph">点上面的积木搭一句</span>';
  let out = '';
  for (const p of parts) {
    const text = String(p.text || '').trim();
    const cls = ['tok'];
    if (p.empty) cls.push('is-empty');
    if (selTok === p.id) cls.push('is-sel');
    const cat = editor().cats.find((c) => c.id === p.kind);
    const ink = catInk(cat?.color || (p.kind === 'range' ? 'range' : p.kind));
    const style = p.kind === 'range' ? '' : `style="color:${ink.ink};background:${ink.soft}"`;
    out += `<span class="${cls.join(' ')}" data-blk="${esc(p.kind)}" data-tok="${p.id}" ${style}
      >${esc(text)}<button class="tok-x" data-tokdel="${p.id}" title="删掉这块">×</button></span>`;
  }
  return out;
}

function chipRow(label, blk, list, kind) {
  const chips = list.map(
    (v) => `<button class="chip${presetDel ? ' chip-del' : ''}" data-add="${kind}" data-v="${esc(v)}"
      ${presetDel ? `title="点一下删掉这个预设"` : ''}>${esc(v)}${presetDel ? '<i class="chip-x">×</i>' : ''}</button>`
  ).join('');
  return `<div class="chiprow" data-blk="${esc(blk)}" style="${catVars(blk)}">
    <span class="row-label">${label}</span>
    <div class="chiprow-scroll">${chips}</div>
  </div>`;
}

function chipStackHTML() {
  // 「范围」单独停靠在数字键盘上方，这里只排类别积木
  return editor().cats.map((c) => chipRow(c.name, c.color || 'custom', c.items, c.id)).join('');
}

function refreshChips() {
  const box = rootEl.querySelector('.chip-stack');
  if (box) box.innerHTML = chipStackHTML();
}

/** 作业模板：把这一科的一整组作业存下来，下次一键铺上 */
/** 每周模板：当天第一次打开对应科目时问一次，避免每周重复布置 */
function maybePromptWeekly() {
  if (editor().weeklyPrompt === false) return;
  const key = `${date()}:${subjectId}`;
  if (weeklyPrompted === key) return;
  const weekday = new Date(`${date()}T00:00:00`).getDay();
  const tpl = (state().settings.templates || [])
    .find((t) => t.subjectId === subjectId && Number(t.weeklyWeekday) === weekday);
  if (!tpl) return;
  weeklyPrompted = key;
  setTimeout(() => {
    confirmDialog({
      title: '套用每周模板？',
      message: `今天是${weekdayText(date())}，「${tpl.name}」要布置吗？`,
      okText: '套用',
      cancelText: '不用',
    }).then((ok) => { if (ok) applyTemplate(tpl); });
  }, 450);
}

const WEEK_NAMES = ['周日', '周一', '周二', '周三', '周四', '周五', '周六'];
function weekdayText(d) { return WEEK_NAMES[new Date(`${d}T00:00:00`).getDay()]; }

function templateModal() {
  const all = state().settings.templates || [];
  const mine = all.filter((t) => t.subjectId === subjectId);
  const rows = mine.length
    ? mine.map((t) => `<div class="tpl-row">
        <span class="tpl-name">${esc(t.name)}</span>
        <span class="dim">${t.items.length} 项${Number.isFinite(t.weeklyWeekday) ? ` · 每${weekdayText(date()).slice(1)}提示` : ''}</span>
        <button class="btn small" data-tpl-apply="${t.id}">套用</button>
        <button class="btn small danger" data-tpl-del="${t.id}">删</button>
      </div>`).join('')
    : '<p class="dim">还没有模板</p>';

  openModal(
    `<h3>作业模板</h3>
     <div class="tpl-last">
       <button class="btn small" data-k="last">沿用上次</button>
     </div>
     ${rows}
     <div class="erow" style="margin-top:.6rem">
       <input class="einput" id="tpl-name" placeholder="模板名字，比如「常规练习册」">
       <label class="dim"><input type="checkbox" id="tpl-weekly"> 每周${weekdayText(date())}自动提示</label>
       <button class="btn primary" data-k="save">存为模板</button>
     </div>
     <div class="modal-actions"><button class="btn ghost" data-k="close">关闭</button></div>`,
    (box, close) => {
      box.addEventListener('click', (e) => {
        if (e.target.closest('[data-k="last"]')) {
          close();
          copyLast();
          return;
        }
        const ap = e.target.closest('[data-tpl-apply]');
        if (ap) {
          const tpl = all.find((x) => x.id === ap.dataset.tplApply);
          if (tpl) applyTemplate(tpl);
          close();
          return;
        }
        const del = e.target.closest('[data-tpl-del]');
        if (del) {
          const removed = all.find((x) => x.id === del.dataset.tplDel);
          state().settings.templates = all.filter((x) => x.id !== del.dataset.tplDel);
          save();
          close();
          toast('已删除模板', removed ? {
            label: '撤销',
            onClick: () => {
              state().settings.templates = [...(state().settings.templates || []), removed];
              save();
              toast('已恢复模板');
            },
          } : undefined);
          return;
        }
        if (e.target.closest('[data-k="save"]')) {
          const name = (box.querySelector('#tpl-name')?.value || '').trim();
          const items = getItems(date(), subjectId);
          if (!items.length) { toast('这一科还没有作业'); return; }
          if (!name) { box.querySelector('#tpl-name')?.focus(); return; }
          state().settings.templates = [
            ...(state().settings.templates || []),
            {
              id: uid(),
              name,
              subjectId,
              weeklyWeekday: box.querySelector('#tpl-weekly')?.checked ? new Date(`${date()}T00:00:00`).getDay() : null,
              items: items.map(({ id, order, ...rest }) => rest),
            },
          ];
          save();
          close();
          toast('已存为模板');
        }
      });
      box.querySelector('[data-k="close"]').onclick = () => close();
      setTimeout(() => box.querySelector('#tpl-name')?.focus(), 30);
      box.querySelector('#tpl-name')?.addEventListener('keydown', (e) => {
        if (e.key !== 'Enter') return;
        e.preventDefault();
        box.querySelector('[data-k="save"]')?.click();
      });
    }
  );
}

/** 套用模板：条目复制一份，截止日改成当前正在看的那天 */
function applyTemplate(tpl) {
  const now = getItems(date(), subjectId).slice();
  for (const it of tpl.items) {
    now.push({ ...it, id: uid(), due: date(), order: undefined });
  }
  putAssignment(date(), subjectId, now);
  refreshList();
  syncCount();
  toast(`已套用「${tpl.name}」`);
}

/** 快速加一个预设块：选类别 + 起名 */
function addPresetModal() {
  const cats = editor().cats.map((c) => [c.id, c.name]);
  const defaultCat = cats.some(([k]) => k === 'additional') ? 'additional' : cats[0]?.[0];
  openModal(
    `<h3>加一个预设块</h3>
     <div class="seg preset-cat">
       ${cats.map(([k, name]) => `<button data-cat="${k}" class="${k === defaultCat ? 'on' : ''}">${name}</button>`).join('')}
     </div>
     <input class="einput" id="preset-name" placeholder="块的名字，比如「写到作业纸上」">
     <div class="modal-actions">
       <button class="btn ghost" data-k="cancel">取消</button>
       <button class="btn primary" data-k="ok">添加</button>
     </div>`,
    (box, close) => {
      const inp = box.querySelector('#preset-name');
      let cat = defaultCat;
      setTimeout(() => inp.focus(), 30);
      inp.addEventListener('keydown', (e) => {
        if (e.key !== 'Enter') return;
        e.preventDefault();
        commit();
      });
      box.addEventListener('click', (e) => {
        const b = e.target.closest('[data-cat]');
        if (!b) return;
        cat = b.dataset.cat;
        box.querySelectorAll('[data-cat]').forEach((x) => x.classList.toggle('on', x === b));
      });
      const commit = () => {
        const v = inp.value.trim();
        if (!v) { inp.focus(); return; }
        const target = editor().cats.find((c) => c.id === cat);
        const list = target?.items || [];
        if (list.length >= LIMITS.presetPerCat) { toast(`一类最多 ${LIMITS.presetPerCat} 块`); return; }
        if (list.includes(v)) { toast('已经有一个了'); return; }
        list.push(v);
        save();
        close();
        refreshChips();
        toast(`已加到「${cats.find(([k]) => k === cat)[1]}」`);
      };
      box.querySelector('[data-k="ok"]').onclick = commit;
      box.querySelector('[data-k="cancel"]').onclick = () => close();
    }
  );
}

/** 下面那排范围块的高亮：只有选中范围块、或刚加过范围块时才亮 */
function activePrefix() {
  if (!rangeActive) return null;
  const sel = draft.tokens.find((tk) => tk.id === selTok && tk.kind === 'range');
  return sel?.prefix || lastRange(draft)?.prefix || null;
}

function rangeRow() {
  const active = activePrefix();
  const chips = prefixes().map(
    (p) => `<button class="chip ${p.id === active ? 'hint' : ''}" data-range="${esc(p.id)}">${esc(p.label)}</button>`
  ).join('');
  return `<div class="chiprow" data-blk="range">
    <span class="row-label">范围</span>
    <div class="chiprow-scroll">${chips}</div>
  </div>`;
}

function itemRow(it) {
  const ty = types().find((t) => t.id === it.type) || types()[0];
  const mk = itemMarks(it);
  const mins = it.minutes ?? estimateMinutes(it.text, it.type);
  const on = editingId === it.id;
  return `<div class="item-row${on ? ' editing' : ''}" data-edit="${it.id}" title="点一下编辑这一条；拖动排序">
    ${batchMode ? `<input type="checkbox" class="batch-check" data-batch="${it.id}" ${batchSel.has(it.id) ? 'checked' : ''}>` : ''}
    <span class="item-grip" title="拖动排序">${icon('grip', '1em')}</span>
    <span class="badge" data-type="${esc(it.type)}">${esc(ty?.short || '·')}</span>
    <span class="item-text">${esc(it.text)}</span>
    <span class="item-meta">
      <span class="pill due">${esc(dueText(it.due, it.slot, date()))}</span>
      ${mk.map((id) => {
    const m = marks().find((x) => x.id === id);
    return m ? `<span class="pill ${id === 'submit' ? 'sub' : ''}">${esc(m.name)}</span>` : '';
  }).join('')}
      ${estimateOn() ? `<span class="pill">${mins}′</span>` : ''}
    </span>
    <button class="icon-btn danger" data-del="${it.id}" title="删除" aria-label="删除">${icon('close', '1em')}</button>
    <button class="icon-btn" data-up="${it.id}" title="上移" aria-label="上移">${icon('up', '1em')}</button>
    <button class="icon-btn" data-down="${it.id}" title="下移" aria-label="下移">${icon('down', '1em')}</button>
  </div>`;
}

function listHTML() {
  const items = sortedItems();
  if (!items.length) {
    return '<div class="empty-hint">这一科今天还没有作业<br>拼一句，点「加入这一条」</div>';
  }
  const limit = Number(editor().listFold) || 0;
  const folded = limit > 0 && items.length > limit && !listExpanded && !editingId;
  const shown = folded ? items.slice(0, limit) : items;
  const more = folded
    ? `<button class="btn small list-more" data-act="list-more">展开全部 ${items.length} 条</button>`
    : (limit > 0 && items.length > limit && listExpanded
      ? '<button class="btn small list-more" data-act="list-more">收起</button>'
      : '');
  const batchBar = batchMode
    ? `<div class="batch-bar">
         <span>已选 ${batchSel.size} 项</span>
         <button class="btn small" data-batch-due="${date()}">改到今天</button>
         <button class="btn small" data-batch-due="${addDays(date(), 1)}">改到明天</button>
         <button class="btn small" data-batch-slot="课前">改课前</button>
         <button class="btn small" data-batch-slot="晚上">改晚上</button>
         <button class="btn small danger" data-batch-del>删除</button>
         <button class="btn small ghost" data-batch-exit>退出</button>
       </div>`
    : '';
  return `${batchBar}${shown.map(itemRow).join('')}${more}`;
}

function flagsHTML() {
  const t = date();
  const dueChips = [0, 1, 2].map((n) => {
    const d = addDays(t, n);
    return `<button class="chip ${draft.due === d ? 'on' : ''}" data-due="${d}">${['今天', '明天', '后天'][n]}</button>`;
  }).join('');
  const slotChips = ['课前', '早晨', '上午', '中午', '下午', '傍晚', '晚上'].map(
    (s) => `<button class="chip slot ${draft.slot === s ? 'on' : ''}" data-slot="${s}">${s}</button>`
  ).join('');
  const est = estimateMinutes(currentText(), draft.type);
  return `
    <div class="flag-line">
      <span class="flag-label">类型</span>
      <div class="seg" data-seg="type">
        ${types().map((x) => `<button data-type="${esc(x.id)}" class="${draft.type === x.id ? 'on' : ''}">${esc(x.name)}</button>`).join('')}
      </div>
    </div>
    <div class="flag-line">
      <span class="flag-label">处置</span>
      <div class="flag-chips">
        ${marks().map((m) => `<button class="chip mk ${draft.marks.includes(m.id) ? 'on' : ''}"
          data-mark="${esc(m.id)}">${esc(m.name)}</button>`).join('')}
        <span class="dim mark-preview">可多选</span>
      </div>
    </div>
    <div class="flag-line">
      <span class="flag-label">截止</span>
      ${dueChips}
      <input type="date" class="due-date" id="due-pick" value="${draft.due}">
    </div>
    <div class="flag-line sub-line">
      <span class="flag-label">时点</span>
      ${slotChips}
    </div>
    ${estimateOn() ? `<div class="flag-line">
      <span class="flag-label">用时</span>
      <div class="stepper" data-step="minutes">
        <button class="step-btn" data-mins="-5" title="减 5 分钟">−</button>
        <span class="step-val${draft.minutes ? '' : ' auto'}" id="mins-val">${draft.minutes || (est ? `≈${est}` : 0)}</span>
        <button class="step-btn" data-mins="5" title="加 5 分钟">＋</button>
      </div>
      <span class="dim">分钟</span>
    </div>` : ''}`;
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
  const subj = subjectById(subjectId);
  const d = date();

  root.innerHTML = subjectTpl({
    accent: accentOf(subjectId),
    name: esc(subj?.name || '作业'),
    dateSub: `${dateLabel(d)} ${weekday(d)}`,
    editing: !!editingId,
    preview: previewHTML(),
    chips: chipStackHTML(),
    range: rangeRow(),
    presetDel,
    numpad: numpadHTML(),
    list: listHTML(),
    batchMode,
    flags: flagsHTML(),
    manual,
    manualText: esc(manualText),
    maxChars: LIMITS.manualChars,
    icon,
  });

  mountHalfLayer();

  const ma = root.querySelector('#manual-area');
  ma.hidden = !manual;
  root.querySelector('#build-area').hidden = manual;
  root.querySelector('#manual-input')?.addEventListener('input', (e) => {
    // 单行输入：粘贴进来的换行也压掉
    const v = e.target.value.replace(/[\r\n]+/g, ' ');
    if (v !== e.target.value) e.target.value = v;
    manualText = v;
    syncEstimate();
    syncAddBtn();
  });
  // 输入框里不许换行：回车直接加入/保存
  root.querySelector('#manual-input')?.addEventListener('keydown', (e) => {
    if (e.key !== 'Enter' || e.ctrlKey || e.metaKey || e.altKey) return;
    e.preventDefault();
    if (!manualText.trim()) return;
    addCurrent();
  });
  bindFlags();
  syncCount();
  syncAddBtn();
  bindKeys();
  bindPvDrag();
  bindItemDrag();
  syncToolBtns();
}

/** 预览里的积木拖动换顺序：用指针事件，移动超过阈值才算拖，避免和点击打架 */
let pvDragAbort = null;
function bindPvDrag() {
  const pv = rootEl.querySelector('#pv');
  if (!pv) return;
  pvDragAbort?.abort();
  pvDragAbort = new AbortController();
  const opt = { signal: pvDragAbort.signal };

  let dragId = null;
  let startX = 0;
  let startY = 0;
  let moved = false;
  let frame = 0;
  let pointer = null;

  const onDown = (e) => {
    const tok = e.target.closest('[data-tok]');
    if (!tok || e.button !== 0 || e.target.closest('[data-tokdel]')) return;
    dragId = tok.dataset.tok;
    startX = e.clientX;
    startY = e.clientY;
    moved = false;
  };

  const applyPointer = () => {
    frame = 0;
    if (!dragId || !pointer) return;
    const under = document.elementFromPoint(pointer.x, pointer.y)?.closest('[data-tok]');
    const toId = under?.dataset.tok;
    if (!toId || toId === dragId) return;
    const from = draft.tokens.findIndex((t) => t.id === dragId);
    const to = draft.tokens.findIndex((t) => t.id === toId);
    if (from < 0 || to < 0 || from === to) return;
    const [picked] = draft.tokens.splice(from, 1);
    draft.tokens.splice(to, 0, picked);
    selTok = dragId;
    rangeActive = false;
    refreshDraftUI();
  };

  const onMove = (e) => {
    if (!dragId) return;
    if (!moved) {
      if (Math.abs(e.clientX - startX) + Math.abs(e.clientY - startY) < 7) return;
      moved = true;
      suppressTokClick = true;
      pv.classList.add('is-dragging');
    }
    e.preventDefault();
    pointer = { x: e.clientX, y: e.clientY };
    if (!frame) frame = requestAnimationFrame(applyPointer);
  };

  const onUp = () => {
    if (!dragId) return;
    if (frame) { cancelAnimationFrame(frame); frame = 0; applyPointer(); }
    pointer = null;
    if (moved) {
      suppressTokClick = true;
      setTimeout(() => { suppressTokClick = false; }, 0);
    }
    dragId = null;
    moved = false;
    pv.classList.remove('is-dragging');
  };

  pv.addEventListener('pointerdown', onDown, opt);
  window.addEventListener('pointermove', onMove, { ...opt, passive: false });
  window.addEventListener('pointerup', onUp, opt);
  window.addEventListener('pointercancel', onUp, opt);
}

/** 点 ↑ / ↓ 换位置：把新顺序写进每条的 order */
function moveItem(id, delta) {
  const items = sortedItems();
  const i = items.findIndex((x) => x.id === id);
  const j = i + delta;
  if (i < 0 || j < 0 || j >= items.length) return;
  [items[i], items[j]] = [items[j], items[i]];
  items.forEach((x, k) => { x.order = k; });
  putAssignment(date(), subjectId, items);
  refreshList();
}

/** 拖完条目后，把 DOM 顺序写回每条的 order */
function applyItemOrder(ids) {
  const items = sortedItems();
  const byId = new Map(items.map((it) => [it.id, it]));
  const ordered = ids.map((id) => byId.get(id)).filter(Boolean);
  for (const it of items) if (!ordered.includes(it)) ordered.push(it);
  ordered.forEach((it, i) => { it.order = i; });
  putAssignment(date(), subjectId, ordered);
  refreshList();
}

let itemDragAbort = null;
/** 右侧条目拖动排序：移动超过 7px 才算拖，普通点击仍然编辑 */
function bindItemDrag() {
  const listEl = rootEl.querySelector('#list');
  if (!listEl) return;
  itemDragAbort?.abort();
  itemDragAbort = new AbortController();
  const opt = { signal: itemDragAbort.signal };

  let row = null;
  let startX = 0;
  let startY = 0;
  let moved = false;
  let frame = 0;
  let pointer = null;

  const onDown = (e) => {
    const el = e.target.closest('.item-row');
    if (!el || e.button !== 0 || e.target.closest('button')) return;
    // 触摸屏只在左侧把手上拖，避免把列表滚动当成排序
    if (e.pointerType !== 'mouse' && !e.target.closest('.item-grip')) return;
    row = el;
    startX = e.clientX;
    startY = e.clientY;
    moved = false;
  };

  const applyPointer = () => {
    frame = 0;
    if (!row || !pointer) return;
    const under = document.elementFromPoint(pointer.x, pointer.y)?.closest('.item-row');
    if (!under || under === row) return;
    const r = under.getBoundingClientRect();
    const before = pointer.y < r.top + r.height / 2;
    const parent = row.parentNode;
    if (!parent) return;
    if (before) {
      if (row.nextSibling !== under) parent.insertBefore(row, under);
    } else if (under.nextSibling !== row) {
      parent.insertBefore(row, under.nextSibling);
    }
  };

  const onMove = (e) => {
    if (!row) return;
    if (!moved) {
      if (Math.abs(e.clientX - startX) + Math.abs(e.clientY - startY) < 7) return;
      moved = true;
      suppressItemClick = true;
      row.classList.add('is-dragging');
    }
    e.preventDefault();
    pointer = { x: e.clientX, y: e.clientY };
    if (!frame) frame = requestAnimationFrame(applyPointer);
  };

  const onUp = () => {
    if (!row) return;
    if (frame) { cancelAnimationFrame(frame); frame = 0; applyPointer(); }
    pointer = null;
    const dragged = row;
    const didMove = moved;
    row = null;
    moved = false;
    dragged.classList.remove('is-dragging');
    if (didMove) {
      suppressItemClick = true;
      setTimeout(() => { suppressItemClick = false; }, 0);
      const ids = [...listEl.querySelectorAll('.item-row')].map((el) => el.dataset.edit);
      applyItemOrder(ids);
    }
  };

  listEl.addEventListener('pointerdown', onDown, opt);
  window.addEventListener('pointermove', onMove, { ...opt, passive: false });
  window.addEventListener('pointerup', onUp, opt);
  window.addEventListener('pointercancel', onUp, opt);
}

/** 选中预览里的一块后，用工具栏左右移动 */
function moveToken(delta) {
  if (!selTok) { toast('先在预览里选中一块'); return; }
  const i = draft.tokens.findIndex((t) => t.id === selTok);
  const j = i + delta;
  if (i < 0) return;
  if (j < 0 || j >= draft.tokens.length) { toast(delta < 0 ? '已经在最左边' : '已经在最右边'); return; }
  [draft.tokens[i], draft.tokens[j]] = [draft.tokens[j], draft.tokens[i]];
  refreshDraftUI();
}

/** 工具栏按钮状态：临时块文案、左右移动是否可用 */
function syncToolBtns() {
  if (!rootEl) return;
  const i = draft.tokens.findIndex((t) => t.id === selTok);
  const custom = i >= 0 && draft.tokens[i].kind === 'custom';
  const label = rootEl.querySelector('[data-act="custom"] span');
  if (label) label.textContent = custom ? '编辑临时块' : '临时加一块';
  const left = rootEl.querySelector('[data-act="move-left"]');
  const right = rootEl.querySelector('[data-act="move-right"]');
  if (left) left.disabled = i <= 0;
  if (right) right.disabled = i < 0 || i >= draft.tokens.length - 1;
}

/** 编辑器快捷键：Enter 加入 / 保存，Backspace 退格，Esc 取消编辑或取消选中 */
function bindKeys() {
  if (rootEl._keysBound) return;
  rootEl._keysBound = true;
  document.addEventListener('keydown', (e) => {
    if (!rootEl || !document.body.contains(rootEl)) return;
    const t = e.target;
    if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.isContentEditable)) return;
    if (e.metaKey || e.ctrlKey || e.altKey) return;

    if (e.key === 'Enter') {
      const btn = rootEl.querySelector('#btn-add');
      if (btn && !btn.disabled) { e.preventDefault(); addCurrent(); }
      return;
    }
    if (e.key === 'Backspace') {
      if (manual || !rangeActive) return;
      e.preventDefault();
      const sel = draft.tokens.find((tk) => tk.id === selTok && tk.kind === 'range');
      if (sel) applyKey(sel, 'back'); else pressKey(draft, 'back');
      refreshDraftUI();
      return;
    }
    if (e.key === 'Escape') {
      if (document.documentElement.dataset.halfPeek) return;
      if (editingId) { e.preventDefault(); stopEdit(); }
      else if (selTok) { selTok = null; refreshDraftUI(); }
    }
  });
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

/** 直接写模式打字时，实时刷新「≈N 分钟」 */
function syncEstimate() {
  const el = rootEl.querySelector('#mins-val');
  if (!el || draft.minutes) return;
  const est = estimateMinutes(currentText(), draft.type);
  el.textContent = est ? `≈${est}` : '0';
  el.classList.add('auto');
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
  if (selTok && !draft.tokens.some((tk) => tk.id === selTok)) selTok = null;
  const pv = rootEl.querySelector('#pv');
  if (pv) pv.innerHTML = previewHTML();

  const active = activePrefix();
  rootEl.querySelectorAll('[data-range]').forEach((b) => {
    b.classList.toggle('hint', !!active && b.dataset.range === active);
  });

  const minsVal = rootEl.querySelector('#mins-val');
  if (minsVal) {
    if (draft.minutes) {
      minsVal.textContent = draft.minutes;
      minsVal.classList.remove('auto');
    } else {
      const est = estimateMinutes(currentText(), draft.type);
      minsVal.textContent = est ? `≈${est}` : '0';
      minsVal.classList.add('auto');
    }
  }
  syncAddBtn();
  syncToolBtns();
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
    const row = rootEl.querySelector(`.item-row[data-edit="${id}"]`);
    if (!row) continue;
    row.classList.add('is-new');
    row.addEventListener('animationend', () => row.classList.remove('is-new'), { once: true });
  }
}

/* ---------- 半高模式 ---------- */

/** 半高时，上方那块空白是可以点的：点一下临时展开成全屏，右下角给个收回按钮 */
function mountHalfLayer() {
  document.querySelectorAll('.half-layer').forEach((el) => el.remove());
  if (!document.documentElement.dataset.half) return;
  const wrap = document.createElement('div');
  wrap.className = 'half-layer';
  wrap.innerHTML = `<div class="half-peek" data-peek="on" title="点一下临时展开"></div>
    <button class="half-back" data-peek="off">收回下半屏</button>`;
  wrap.addEventListener('click', (e) => {
    const t = e.target.closest('[data-peek]');
    if (!t) return;
    if (t.dataset.peek === 'on') document.documentElement.dataset.halfPeek = '1';
    else delete document.documentElement.dataset.halfPeek;
  });
  document.body.appendChild(wrap);
}

/* ---------- 动效 ---------- */

/** 预览条在加入/保存后轻轻弹一下 */
function bumpPreview() {
  const pv = rootEl.querySelector('.preview');
  if (!pv) return;
  pv.classList.remove('is-bump');
  void pv.offsetWidth;
  pv.classList.add('is-bump');
  setTimeout(() => pv.classList.remove('is-bump'), 320);
}

/** 按数字键时，让正在写入的那个范围块闪一下 */
function pulseRange() {
  const toks = rootEl.querySelectorAll('.tok[data-blk="range"]');
  const tok = toks[toks.length - 1];
  if (!tok) return;
  tok.classList.remove('is-pulse');
  void tok.offsetWidth;
  tok.classList.add('is-pulse');
  setTimeout(() => tok.classList.remove('is-pulse'), 320);
}

/* ---------- 动作 ---------- */

/** 有没保存的内容却要离开时，先问一句：保存 / 不保存 / 取消 */
function askSaveThenGo(target) {
  const what = editingId ? '正在编辑的条目还没保存' : '拼好的这条还没加入';
  openModal(
    `<h3>还没保存</h3>
     <p>${what}，要先保存再走吗？</p>
     <div class="modal-actions">
       <button class="btn ghost" data-k="cancel">取消</button>
       <button class="btn ghost" data-k="drop">不保存</button>
       <button class="btn primary" data-k="save">保存并离开</button>
     </div>`,
    (box, close) => {
      box.querySelector('[data-k="cancel"]').onclick = () => close();
      box.querySelector('[data-k="drop"]').onclick = () => {
        close();
        editingId = null;
        manualText = '';
        draft = emptyDraft(date());
        location.hash = target;
      };
      box.querySelector('[data-k="save"]').onclick = () => {
        close();
        addCurrent();
        location.hash = target;
      };
    }
  );
}

function addCurrent() {
  let text = '';
  if (manual) {
    const ta = rootEl.querySelector('#manual-input');
    if (ta) manualText = ta.value;
    text = manualText.trim();
    if (!text) return;
    if (draft.type === types()[0]?.id) draft.type = guessType(text);
  } else {
    text = buildText(draft);
    if (!text) return;
  }

  const items = getItems(date(), subjectId);
  const fields = {
    text,
    type: draft.type,
    marks: draft.marks.slice(),
    due: draft.due,
    slot: draft.slot || '',
    minutes: estimateOn() && draft.minutes ? Number(draft.minutes) : null,
    manual,
    tokens: manual ? [] : draft.tokens.map((t) => ({ kind: t.kind, text: t.text, prefix: t.prefix, num: t.num })),
  };

  if (editingId) {
    const idx = items.findIndex((x) => x.id === editingId);
    if (idx >= 0) items[idx] = { ...items[idx], ...fields, updatedAt: new Date().toISOString() };
    putAssignment(date(), subjectId, items);
    pushRecent(text);
    editingId = null;
    draft = emptyDraft(date());
    render(rootEl);
    toast('已保存修改');
    return;
  }

  const item = { id: uid(), ...fields };
  items.push(item);
  putAssignment(date(), subjectId, items);
  pushRecent(text);

  if (manual) {
    manualText = '';
    const ta = rootEl.querySelector('#manual-input');
    if (ta) { ta.value = ''; ta.focus(); }
    draft.minutes = '';
    refreshFlags();
  } else {
    draft.tokens = [];
    draft.minutes = '';
    refreshDraftUI();
    refreshFlags();
  }
  refreshList([item.id]);
  bumpPreview();
  toast('已加入');
}

function addCustom() {
  openModal(
    `<h3>临时加一块</h3>
     <p>自己打一句，接在现有积木后面。只对这一条有效。</p>
     <textarea class="notice-input" id="custom-input" placeholder="写点什么"></textarea>
     <div class="modal-actions">
       <button class="btn ghost" data-k="cancel">取消</button>
       <button class="btn primary" data-k="ok">接上去</button>
     </div>`,
    (box, close) => {
      const ta = box.querySelector('#custom-input');
      setTimeout(() => ta.focus(), 30);
      const commit = () => {
        const v = ta.value.replace(/[\r\n]+/g, ' ').trim();
        close();
        if (!v) return;
        if (!pushToken(draft, 'custom', v)) { toast(`一条最多 ${LIMITS.tokensPerItem} 块`); return; }
        selTok = draft.tokens[draft.tokens.length - 1]?.id || null;
        rangeActive = false;
        refreshDraftUI();
      };
      box.querySelector('[data-k="ok"]').onclick = commit;
      box.querySelector('[data-k="cancel"]').onclick = () => close();
      ta.addEventListener('keydown', (e) => {
        if (e.key !== 'Enter') return;
        e.preventDefault();
        commit();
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
  // 删掉的正是编辑中的那条，回到新建状态
  if (editingId === id) {
    editingId = null;
    draft = emptyDraft(date());
    render(rootEl);
  } else {
    refreshList();
  }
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

  // 拖动预览块或条目结束后浏览器还会补一次 click，这里吞掉，不要把拖动当成点选
  if (suppressTokClick || suppressItemClick) {
    suppressTokClick = false;
    suppressItemClick = false;
    return;
  }

  // 「完成 / 去展示 / 返回」：手里还有没保存的内容就先问一句
  const nav = t.closest('[data-go]');
  if (nav && (nav.dataset.go === '#/' || nav.dataset.go === '#/display') && hasUnsaved()) {
    e.stopPropagation();
    askSaveThenGo(nav.dataset.go);
    return;
  }

  const modeBtn = t.closest('[data-mode] button');
  if (modeBtn) {
    if (editingId) { toast('先保存或取消编辑'); return; }
    manual = modeBtn.dataset.mode === 'manual';
    render(rootEl);
    if (manual) rootEl.querySelector('#manual-input')?.focus();
    return;
  }

  const add = t.closest('[data-add]');
  if (add) {
    if (presetDel) {
      const key = add.dataset.add;
      if (isBuiltinPreset(key, add.dataset.v)) {
        toast('内置积木不能删，可以去设置里加自己的');
        return;
      }
      const cat = editor().cats.find((c) => c.id === key);
      const list = cat?.items;
      const i = Array.isArray(list) ? list.indexOf(add.dataset.v) : -1;
      if (i >= 0) {
        list.splice(i, 1);
        save();
        refreshChips();
        toast('已删掉这个预设');
      }
      return;
    }
    if (!pushToken(draft, add.dataset.add, add.dataset.v)) {
      toast(`一条最多 ${LIMITS.tokensPerItem} 块`);
      return;
    }
    rangeActive = false;
    selTok = null;
    refreshDraftUI();
    return;
  }

  if (t.closest('[data-act="list-more"]')) {
    listExpanded = !listExpanded;
    refreshList();
    return;
  }

  if (t.closest('[data-act="batch"]')) {
    batchMode = !batchMode;
    batchSel.clear();
    render(rootEl);
    return;
  }
  if (t.closest('[data-batch-exit]')) {
    batchMode = false;
    batchSel.clear();
    render(rootEl);
    return;
  }
  const batchCheck = t.closest('[data-batch]');
  if (batchCheck) {
    const id = batchCheck.dataset.batch;
    if (batchSel.has(id)) batchSel.delete(id); else batchSel.add(id);
    refreshList();
    return;
  }
  const batchDue = t.closest('[data-batch-due]');
  if (batchDue) {
    if (!batchSel.size) { toast('先勾选要修改的条目'); return; }
    const due = batchDue.dataset.batchDue;
    const items = getItems(date(), subjectId).map((it) => (batchSel.has(it.id) ? { ...it, due } : it));
    putAssignment(date(), subjectId, items);
    batchSel.clear();
    batchMode = false;
    refreshList();
    toast('已修改截止日期');
    return;
  }
  const batchSlot = t.closest('[data-batch-slot]');
  if (batchSlot) {
    if (!batchSel.size) { toast('先勾选要修改的条目'); return; }
    const slot = batchSlot.dataset.batchSlot;
    const items = getItems(date(), subjectId).map((it) => (batchSel.has(it.id) ? { ...it, slot } : it));
    putAssignment(date(), subjectId, items);
    batchSel.clear();
    batchMode = false;
    refreshList();
    toast(`时点已改为「${slot}」`);
    return;
  }
  const batchDel = t.closest('[data-batch-del]');
  if (batchDel) {
    if (!batchSel.size) { toast('先勾选要删除的条目'); return; }
    const all = getItems(date(), subjectId);
    const removed = all.filter((it) => batchSel.has(it.id));
    putAssignment(date(), subjectId, all.filter((it) => !batchSel.has(it.id)));
    batchSel.clear();
    batchMode = false;
    refreshList();
    toast(`已删除 ${removed.length} 项`, {
      label: '撤销',
      onClick: () => {
        const now = getItems(date(), subjectId);
        putAssignment(date(), subjectId, [...now, ...removed]);
        refreshList();
      },
    });
    return;
  }

  // 删除按钮要排在「点条目编辑」前面，否则会被整行吞掉
  const del = t.closest('[data-del]');
  if (del) {
    deleteItem(del.dataset.del);
    return;
  }

  const up = t.closest('[data-up]');
  if (up) { moveItem(up.dataset.up, -1); return; }
  const down = t.closest('[data-down]');
  if (down) { moveItem(down.dataset.down, 1); return; }

  const row = t.closest('[data-edit]');
  if (row) {
    const id = row.dataset.edit;
    if (editingId === id) { stopEdit(); return; }
    startEdit(id);
    return;
  }

  const rng = t.closest('[data-range]');
  if (rng) {
    if (!pushRange(draft, rng.dataset.range)) {
      toast(`一条最多 ${LIMITS.tokensPerItem} 块`);
      return;
    }
    rangeActive = true;
    selTok = lastRange(draft)?.id || null;
    refreshDraftUI();
    return;
  }

  const step = t.closest('[data-mins]');
  if (step) {
    const delta = Number(step.dataset.mins) || 0;
    const shown = (rootEl.querySelector('#mins-val')?.textContent || '').replace(/[^\d]/g, '');
    const base = draft.minutes ? Number(draft.minutes) : (Number(shown) || 0);
    const next = Math.min(300, Math.max(0, Math.round((base + delta) / 5) * 5));
    draft.minutes = String(next);
    refreshFlags();
    return;
  }

  const tokDel = t.closest('[data-tokdel]');
  if (tokDel) { dropToken(tokDel.dataset.tokdel); return; }

  const tok = t.closest('[data-tok]');
  if (tok) {
    const id = tok.dataset.tok;
    const tk = draft.tokens.find((x) => x.id === id);
    if (!tk) return;
    if (tk.kind === 'range') {
      rangeActive = true;
      selTok = selTok === id ? null : id;
      if (selTok) draft.lastPrefix = tk.prefix;
      else rangeActive = false;
    } else {
      // 临时块也先普通选中；编辑从工具栏的「编辑临时块」进
      rangeActive = false;
      selTok = selTok === id ? null : id;
    }
    refreshDraftUI();
    return;
  }

  // 点预览空白处取消选中
  if (t.closest('#pv')) { selTok = null; rangeActive = false; refreshDraftUI(); return; }

  const key = t.closest('[data-key]');
  if (key) {
    if (!rangeActive) { toast('先加一块「范围」再用数字键'); return; }
    const sel = draft.tokens.find((tk) => tk.id === selTok && tk.kind === 'range');
    if (sel) applyKey(sel, key.dataset.key);
    else pressKey(draft, key.dataset.key);
    refreshDraftUI();
    pulseRange();
    return;
  }

  const ty = t.closest('[data-seg="type"] [data-type]');
  if (ty) { draft.type = ty.dataset.type; refreshFlags(); return; }

  const mk = t.closest('[data-mark]');
  if (mk) {
    const id = mk.dataset.mark;
    const i = draft.marks.indexOf(id);
    if (i >= 0) draft.marks.splice(i, 1);
    else draft.marks.push(id);
    refreshFlags();
    return;
  }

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
  else if (act === 'custom') {
    const sel = draft.tokens.find((tk) => tk.id === selTok && tk.kind === 'custom');
    if (sel) editCustom(sel);
    else addCustom();
  }
  else if (act === 'move-left') moveToken(-1);
  else if (act === 'move-right') moveToken(1);
  else if (act === 'preset-add') addPresetModal();
  else if (act === 'tpl') templateModal();
  else if (act === 'preset-del') {
    presetDel = !presetDel;
    refreshChips();
    const btn = rootEl.querySelector('[data-act="preset-del"]');
    if (btn) btn.classList.toggle('on', presetDel);
    toast(presetDel ? '点积木即可删除' : '已退出删除模式');
  }
  else if (act === 'copy-last') copyLast();
  else if (act === 'cancel-edit') stopEdit();
  else if (act === 'undo') {
    const tk = draft.tokens.pop();
    if (tk) { refreshDraftUI(); toast('已撤销一块'); }
  } else if (act === 'clear') {
    if (!draft.tokens.length) return;
    draft.tokens = [];
    refreshDraftUI();
    toast('已清空这一句');
  }
}
