import {
  getDay, tonightItems, daySummary, state, setSetting, itemMarks, save, viewDate,
  enabledSubjects, marks as markList, types as typeList, getNotices, readableInk, estimateOn,
} from '../state.js';
import { RAMPS } from '../palette.js';
import { todayStr, dateLabel, weekday, dueText, esc } from '../util.js';
import { askPin, setAwake, goFullscreen, exitFullscreen, toast } from '../ui.js';
import { icon } from '../icons.js';
import { estimateMinutes } from '../compose.js';

let timer = null;
let boardEl = null;
let currentDate = '';
let clockDay = '';
let locked = false;
let isFs = false;
let dragAbort = null;
let tonightData = [];

function rampOf(ramp) {
  return RAMPS[ramp] || RAMPS.gray;
}

function cardVars(ramp) {
  const theme = document.documentElement.dataset.theme === 'dark' ? 'dark' : 'light';
  const [bg, fg, ac] = rampOf(ramp)[theme];
  return `--c-bg:${bg};--c-fg:${fg};--c-ac:${ac};`;
}

function accentOf(subj) {
  const theme = document.documentElement.dataset.theme === 'dark' ? 'dark' : 'light';
  return rampOf(subj?.ramp)[theme][2];
}

function markName(id) {
  return markList().find((m) => m.id === id)?.name || '';
}

function itemLine(it, today) {
  const ty = typeList().find((t) => t.id === it.type) || typeList()[0];
  const flags = itemMarks(it)
    .map((id) => `<span class="cflag${id === 'submit' ? ' hot' : ''}">${esc(markName(id))}</span>`)
    .join('');
  const late = it.due < today;
  return `<div class="line${late ? ' overdue' : ''}">
    <span class="badge" data-type="${esc(it.type)}" title="${esc(ty?.name || '')}作业">${esc(ty?.short || '·')}</span>
    <span class="txt">${esc(it.text)}</span>
    <span class="cflags">${flags}</span>
  </div>`;
}

const SLOT_RANK = ['课前', '早饭后', '午休后', '晚饭后'];
/** 类型优先级：书面 > 自学 > 整理 > 读背，其余按设置里的顺序排后面 */
const TYPE_RANK = ['written', 'preview', 'organize', 'recite'];

function typeWeight(id) {
  const i = TYPE_RANK.indexOf(id);
  if (i >= 0) return i;
  const j = typeList().findIndex((t) => t.id === id);
  return TYPE_RANK.length + (j < 0 ? 99 : j);
}

function slotWeight(slot) {
  const i = SLOT_RANK.indexOf(slot || '');
  return i < 0 ? SLOT_RANK.length : i;
}

function cardHTML(subj, items, today, index = 0) {
  const sorted = items.slice().sort((a, b) => {
    if (a.due !== b.due) return a.due < b.due ? -1 : 1;
    const sa = slotWeight(a.slot);
    const sb = slotWeight(b.slot);
    if (sa !== sb) return sa - sb;
    return typeWeight(a.type) - typeWeight(b.type);
  });
  const groups = [];
  for (const it of sorted) {
    const last = groups[groups.length - 1];
    if (last && last.due === it.due && last.slot === (it.slot || '')) last.items.push(it);
    else groups.push({ due: it.due, slot: it.slot || '', items: [it] });
  }
  const body = groups.map((g) => {
    const late = g.due < today;
    const cls = `due-sep${g.due === today ? ' today' : ''}${late ? ' late' : ''}`;
    return `<div class="${cls}">${esc(dueText(g.due, g.slot, today))}</div>${g.items.map((it) => itemLine(it, today)).join('')}`;
  }).join('');

  const total = items.reduce((n, it) => n + (it.minutes || estimateMinutes(it.text, it.type)), 0);
  const showMin = estimateOn() && state().settings.display.showMinutes;

  return `<article class="card" data-sid="${esc(subj.id)}" style="${cardVars(subj.ramp)}--i:${index}">
    <div class="card-head">
      <span class="card-name">${esc(subj.name)}</span>
      <span class="card-count">${items.length} 项${showMin && total ? ` · 约 ${total} 分` : ''}</span>
    </div>
    <div class="card-items">${body}</div>
  </article>`;
}

/** 手动顺序：先按 display.order，再按科目表顺序；智能：条目多的排前面 */
function orderFor(list) {
  const cfg = state().settings.display;
  if (cfg.layout === 'smart') {
    return list.slice().sort((a, b) => b.a.items.length - a.a.items.length);
  }
  const rank = (id) => {
    const i = cfg.order.indexOf(id);
    return i < 0 ? 999 : i;
  };
  return list.slice().sort((a, b) => rank(a.subj.id) - rank(b.subj.id));
}

export function render(root) {
  const today = viewDate();
  clockDay = todayStr();
  currentDate = today;
  const day = getDay(today);
  const sum = daySummary(today);
  const tonight = tonightItems(today);
  const disp = state().settings.display;

  const base = enabledSubjects()
    .map((subj) => ({ subj, a: day.assignments.find((x) => x.subjectId === subj.id) }))
    .filter((x) => x.a && x.a.items.length);
  const subs = orderFor(base);

  const n = subs.length;
  const cols = n <= 1 ? 'cols-1' : (n === 2 || n === 4) ? 'cols-2' : '';

  tonightData = tonight;
  const tonightHTML = tonight.length
    ? `<div class="tonight">
         <span class="tonight-tag">今晚必交 ${tonight.length} 项</span>
         <div class="tonight-list" id="tonight-list"></div>
       </div>`
    : '';

  const notes = getNotices(today);
  const ncfg = state().settings.notice;
  const noteStyle = `${ncfg.bg ? `background:${esc(ncfg.bg)};color:${readableInk(ncfg.bg)};` : ''}font-size:${Number(ncfg.scale) || 1}em;`;
  const noticeHTML = (ncfg.pos !== 'none' && notes.length)
    ? notes.map((nt) => `<div class="tonight notice-bar" style="${noteStyle}">
         <span class="tonight-tag">通知</span>
         <div class="tonight-list notice"><span class="tonight-item">${esc(nt.text)}</span></div>
       </div>`).join('')
    : '';
  const noticeTop = ncfg.pos === 'top' ? noticeHTML : '';
  const noticeBottom = ncfg.pos === 'bottom' ? noticeHTML : '';

  const totalMin = subs.reduce(
    (acc, x) => acc + x.a.items.reduce((m, it) => m + (it.minutes || estimateMinutes(it.text, it.type)), 0), 0
  );

  root.innerHTML = `
    <div class="view-display${locked ? ' is-locked' : ''}" style="--dsp-scale:${Number(disp.scale) || 1};${disp.bg ? `background:${esc(disp.bg)};` : ''}">
      <header class="dsp-head">
        <div class="dsp-date">${dateLabel(today)}<small>${weekday(today)}</small></div>
        <div style="flex:1"></div>
        <div class="dsp-clock" id="clock">--:--</div>
        <button class="lock-btn" data-act="theme" title="切换主题">${icon('sun')}</button>
        ${locked ? '' : `<button class="lock-btn" data-act="zoom" title="字号">${icon('zoom')}</button>
        <button class="lock-btn" data-act="fs" title="全屏">${icon('expand')}</button>
        <button class="lock-btn" data-act="home" title="返回主页">${icon('home')}</button>`}
        <button class="lock-btn" data-act="lock" title="${locked ? '解锁' : '锁定'}">${icon(locked ? 'unlock' : 'lock')}</button>
      </header>
      ${noticeTop}
      ${tonightHTML}
      ${n ? `<main class="board ${cols}${disp.fill ? ' fill' : ''}" id="board">${subs.map((x, i) => cardHTML(x.subj, x.a.items, today, i)).join('')}</main>`
        : '<div class="empty-board">今天还没有布置作业</div>'}
      ${noticeBottom}
      <footer class="dsp-foot">
        <span>共 ${sum.subjects} 科 · ${sum.items} 项</span>
        ${estimateOn() && disp.showMinutes && totalMin ? `<span>预计 ${totalMin} 分钟</span>` : ''}
        ${sum.tonight ? `<span class="foot-hot">今晚必交 ${sum.tonight} 项</span>` : '<span>今晚无必交作业</span>'}
      </footer>
    </div>`;

  boardEl = root.querySelector('#board');
  tick();
  clearInterval(timer);
  timer = setInterval(tick, 1000);
  fit();
  bindDrag(root);
  setAwake(true);
  window.removeEventListener('resize', fit);
  window.addEventListener('resize', fit);
}

export function destroy() {
  clearInterval(timer);
  timer = null;
  window.removeEventListener('resize', fit);
  dragAbort?.abort();
  dragAbort = null;
  setAwake(false);
}

function tick() {
  const el = document.getElementById('clock');
  if (!el) return;
  const d = new Date();
  el.textContent = `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
  const now = todayStr();
  if (now !== clockDay) {
    clockDay = now;
    currentDate = now;
    const root = document.getElementById('app');
    destroy();
    render(root);
  }
}

/* ---------- 拖动排序（仅手动排布） ---------- */

function bindDrag(root) {
  // 每次重绘都重新绑定，先撤掉上一轮，避免一次拖动触发多次
  dragAbort?.abort();
  dragAbort = null;
  const cfg = state().settings.display;
  if (locked || cfg.layout !== 'manual' || cfg.drag === false) return;
  const cards = Array.from(root.querySelectorAll('.card'));
  if (cards.length < 2) return;
  boardEl?.classList.add('drag-on');

  let card = null;
  let ph = null;
  let origStyle = '';
  let startX = 0;
  let startY = 0;
  let offX = 0;
  let offY = 0;
  let rect = null;
  let moved = false;

  const onDown = (e) => {
    const el = e.target.closest('.card');
    if (!el || e.button !== 0) return;
    card = el;
    moved = false;
    startX = e.clientX;
    startY = e.clientY;
    rect = el.getBoundingClientRect();
    offX = e.clientX - rect.left;
    offY = e.clientY - rect.top;
  };

  const lift = () => {
    origStyle = card.getAttribute('style') || '';
    ph = document.createElement('div');
    ph.className = 'card-ph';
    ph.style.height = `${rect.height}px`;
    card.parentNode.insertBefore(ph, card);
    card.classList.add('dragging');
    card.setAttribute('style', `${origStyle}position:fixed;left:${rect.left}px;top:${rect.top}px;`
      + `width:${rect.width}px;height:${rect.height}px;margin:0;pointer-events:none;z-index:50;animation:none;`);
  };

  const onMove = (e) => {
    if (!card) return;
    if (!moved) {
      if (Math.abs(e.clientX - startX) + Math.abs(e.clientY - startY) < 8) return;
      moved = true;
      lift();
    }
    card.style.left = `${e.clientX - offX}px`;
    card.style.top = `${e.clientY - offY}px`;
    const under = document.elementFromPoint(e.clientX, e.clientY)?.closest('.card');
    if (under && under !== card) {
      const b = under.getBoundingClientRect();
      const before = e.clientY < b.top + b.height / 2;
      under.parentNode.insertBefore(ph, before ? under : under.nextSibling);
    }
  };

  const onUp = () => {
    if (!card) return;
    if (!moved) { card = null; return; }
    ph.replaceWith(card);
    card.classList.remove('dragging');
    card.setAttribute('style', origStyle);
    const order = Array.from(root.querySelectorAll('.card')).map((c) => c.dataset.sid);
    state().settings.display.order = order;
    save();
    fit();
    ph = null;
    card = null;
    moved = false;
  };

  dragAbort = new AbortController();
  const opt = { signal: dragAbort.signal };
  root.addEventListener('pointerdown', onDown, opt);
  window.addEventListener('pointermove', onMove, opt);
  window.addEventListener('pointerup', onUp, opt);
  window.addEventListener('pointercancel', onUp, opt);
}

/** 「今晚必交」：先按条目文字排；放不下就只留科目 + 项数；再放不下才收成 +N */
function renderTonight(mode) {
  const list = document.getElementById('tonight-list');
  if (!list) return;
  if (mode === 'text') {
    list.innerHTML = tonightData.map((x) => `<span class="tonight-item"><i class="dot" style="background:${accentOf(x.subject)}"></i>${esc(x.subject.name)} · ${esc(x.item.text)}</span>`).join('');
    return;
  }
  const by = new Map();
  for (const x of tonightData) {
    const cur = by.get(x.subject.id) || { subj: x.subject, n: 0 };
    cur.n += 1;
    by.set(x.subject.id, cur);
  }
  list.innerHTML = [...by.values()]
    .map((g) => `<span class="tonight-item"><i class="dot" style="background:${accentOf(g.subj)}"></i>${esc(g.subj.name)} <b>${g.n}</b></span>`)
    .join('');
}

function layoutTonight() {
  const list = document.getElementById('tonight-list');
  if (!list) return;
  renderTonight('text');
  if (list.scrollWidth <= list.clientWidth + 1) return;
  renderTonight('count');
  if (list.scrollWidth <= list.clientWidth + 1) return;
  const chips = Array.from(list.children);
  let shown = chips.length;
  const more = document.createElement('span');
  more.className = 'tonight-more';
  while (list.scrollWidth > list.clientWidth + 1 && shown > 1) {
    shown -= 1;
    chips[shown].style.display = 'none';
    more.textContent = `+${chips.length - shown}`;
    if (!more.isConnected) list.appendChild(more);
  }
}

/** 内容超出屏幕时逐级缩小字号，最低到 0.7；内容很少时反过来放大，别留一屏空 */
function fit() {
  if (!boardEl) return;
  layoutTonight();
  const over = () => {
    if (boardEl.scrollHeight > boardEl.clientHeight + 2) return true;
    if (boardEl.scrollWidth > boardEl.clientWidth + 2) return true;
    return Array.from(boardEl.querySelectorAll('.card'))
      .some((c) => c.scrollHeight > c.clientHeight + 2);
  };

  const base = 1;
  boardEl.style.setProperty('--fit', String(base));
  let s = base;
  if (!over()) {
    for (let i = 0; i < 5; i += 1) {
      boardEl.style.setProperty('--fit', String(s + 0.05));
      if (over()) { boardEl.style.setProperty('--fit', String(s)); break; }
      s += 0.05;
    }
  }

  let guard = 0;
  while (over() && s > 0.7 && guard < 12) {
    s -= 0.04;
    guard += 1;
    boardEl.style.setProperty('--fit', String(s));
  }
}

export async function onClick(e) {
  const act = e.target.closest('[data-act]')?.dataset.act;
  if (act === 'theme') {
    const next = state().settings.theme === 'dark' ? 'light' : 'dark';
    setSetting('theme', next);
    const root = document.getElementById('app');
    destroy();
    render(root);
    return;
  }
  if (act === 'zoom') {
    const steps = [0.9, 1, 1.2];
    const labels = ['小', '中', '大'];
    const cur = Number(state().settings.display.scale) || 1;
    let i = steps.findIndex((v) => Math.abs(v - cur) < 0.02);
    if (i < 0) i = 1;
    const next = (i + 1) % steps.length;
    state().settings.display.scale = steps[next];
    save();
    destroy();
    render(document.getElementById('app'));
    toast(`字号：${labels[next]}`);
    return;
  }
  if (act === 'fs') {
    isFs = !isFs;
    if (isFs) goFullscreen(); else exitFullscreen();
    return;
  }
  if (act === 'home') {
    leave();
    return;
  }
  if (act === 'lock') {
    if (locked) {
      const pin = state().settings.pin;
      if (pin && !(await askPin(pin))) return;
      locked = false;
    } else {
      locked = true;
    }
    const root = document.getElementById('app');
    destroy();
    render(root);
  }
}

function leave() {
  if (isFs) { exitFullscreen(); isFs = false; }
  location.hash = '#/';
}
