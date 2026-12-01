import {
  getDay, tonightItems, daySummary, state, setSetting, itemMarks, save,
  enabledSubjects, marks as markList, types as typeList, getNotices, readableInk, estimateOn,
} from '../state.js';
import { RAMPS } from '../palette.js';
import { todayStr, dateLabel, weekday, dueText, esc } from '../util.js';
import { askPin, setAwake, goFullscreen, exitFullscreen } from '../ui.js';
import { estimateMinutes } from '../compose.js';

let timer = null;
let boardEl = null;
let currentDate = '';
let locked = false;
let isFs = false;
let dragAbort = null;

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

function cardHTML(subj, items, today, index = 0) {
  const order = typeList().map((t) => t.id);
  const sorted = items.slice().sort((a, b) => (
    a.due < b.due ? -1 : a.due > b.due ? 1 : order.indexOf(a.type) - order.indexOf(b.type)
  ));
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

function lockIcon(open) {
  return open
    ? '<svg width="60%" height="60%" viewBox="0 0 24 24" fill="none" aria-hidden="true">'
      + '<rect x="5" y="10.5" width="14" height="9.5" rx="2.2" stroke="currentColor" stroke-width="2"/>'
      + '<path d="M8 10.5V8a4 4 0 0 1 7.5-2" stroke="currentColor" stroke-width="2" stroke-linecap="round"/>'
      + '</svg>'
    : '<svg width="60%" height="60%" viewBox="0 0 24 24" fill="none" aria-hidden="true">'
      + '<rect x="5" y="10.5" width="14" height="9.5" rx="2.2" fill="currentColor"/>'
      + '<path d="M8 10.5V8a4 4 0 0 1 8 0v2.5" stroke="currentColor" stroke-width="2" stroke-linecap="round"/>'
      + '</svg>';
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
  const today = todayStr();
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

  const tonightHTML = tonight.length
    ? `<div class="tonight">
         <span class="tonight-tag">今晚必交 ${tonight.length} 项</span>
         <div class="tonight-list" id="tonight-list">
           ${tonight.map((x) => `<span class="tonight-item"><i class="dot" style="background:${accentOf(x.subject)}"></i>${esc(x.subject.name)} · ${esc(x.item.text)}</span>`).join('')}
         </div>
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
        <button class="lock-btn" data-act="theme" title="切换主题">
          <svg width="60%" height="60%" viewBox="0 0 24 24" fill="none" aria-hidden="true">
            <path d="M12 3v2.2M12 18.8V21M3 12h2.2M18.8 12H21M5.6 5.6l1.6 1.6M16.8 16.8l1.6 1.6M18.4 5.6l-1.6 1.6M7.2 16.8l-1.6 1.6"
              stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/>
            <circle cx="12" cy="12" r="3.6" stroke="currentColor" stroke-width="1.8"/>
          </svg>
        </button>
        ${locked ? '' : `<button class="lock-btn" data-act="fs" title="全屏">
          <svg width="60%" height="60%" viewBox="0 0 24 24" fill="none" aria-hidden="true">
            <path d="M9 4H4v5M15 4h5v5M15 20h5v-5M9 20H4v-5"
              stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>
          </svg>
        </button>
        <button class="lock-btn wide" data-act="home" title="返回主页">返回主页</button>`}
        <button class="lock-btn" data-act="lock" title="${locked ? '解锁' : '锁定'}">${lockIcon(locked)}</button>
      </header>
      ${noticeTop}
      ${tonightHTML}
      ${n ? `<main class="board ${cols}" id="board">${subs.map((x, i) => cardHTML(x.subj, x.a.items, today, i)).join('')}</main>`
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
  if (now !== currentDate) {
    currentDate = now;
    const root = document.getElementById('app');
    destroy();
    render(root);
  }
}

/* ---------- 拖动排序（仅手动排布） ---------- */

function bindDrag(root) {
  // 每次重绘都重新绑定，先撤掉上一轮的监听，避免一次拖动触发多次
  dragAbort?.abort();
  dragAbort = null;
  if (locked) return;
  if (state().settings.display.layout !== 'manual') return;
  const cards = Array.from(root.querySelectorAll('.card'));
  if (cards.length < 2) return;
  boardEl?.classList.add('drag-on');

  let dragEl = null;
  let startX = 0;
  let startY = 0;
  let moved = false;

  const onDown = (e) => {
    const card = e.target.closest('.card');
    if (!card || e.button !== 0) return;
    dragEl = card;
    startX = e.clientX;
    startY = e.clientY;
    moved = false;
    card.setPointerCapture?.(e.pointerId);
  };

  const onMove = (e) => {
    if (!dragEl) return;
    const dx = e.clientX - startX;
    const dy = e.clientY - startY;
    if (!moved && Math.abs(dx) + Math.abs(dy) < 8) return;
    moved = true;
    dragEl.classList.add('dragging');
    dragEl.style.transform = `translate(${dx}px, ${dy}px)`;
    dragEl.style.zIndex = '5';
  };

  const onUp = () => {
    if (!dragEl) return;
    const el = dragEl;
    const didMove = moved;
    const x = el.getBoundingClientRect().left + el.offsetWidth / 2;
    const y = el.getBoundingClientRect().top + el.offsetHeight / 2;
    el.classList.remove('dragging');
    el.style.transform = '';
    el.style.zIndex = '';
    dragEl = null;
    moved = false;
    if (!didMove) return;

    // 找离落点最近的另一张卡，按它的位置决定插到前面还是后面
    let best = null;
    let bestD = Infinity;
    for (const c of cards) {
      if (c === el) continue;
      const r = c.getBoundingClientRect();
      const d = Math.hypot(r.left + r.width / 2 - x, r.top + r.height / 2 - y);
      if (d < bestD) { bestD = d; best = c; }
    }
    if (!best) return;

    const ids = cards.map((c) => c.dataset.sid);
    const from = ids.indexOf(el.dataset.sid);
    const to = ids.indexOf(best.dataset.sid);
    if (from < 0 || to < 0 || from === to) return;
    const next = ids.slice();
    next.splice(from, 1);
    next.splice(to, 0, el.dataset.sid);
    state().settings.display.order = next;
    save();
    render(document.getElementById('app'));
  };

  dragAbort = new AbortController();
  const opt = { signal: dragAbort.signal };
  root.addEventListener('pointerdown', onDown, opt);
  window.addEventListener('pointermove', onMove, opt);
  window.addEventListener('pointerup', onUp, opt);
  window.addEventListener('pointercancel', onUp, opt);
}

/** 「今晚必交」条放不下时，末尾收成 +N，避免半截省略号 */
function trimTonight() {
  const list = document.getElementById('tonight-list');
  if (!list) return;
  const chips = Array.from(list.children);
  if (!chips.length) return;
  const fits = () => list.scrollWidth <= list.clientWidth + 1;
  let shown = chips.length;
  while (!fits() && shown > 2) {
    shown -= 1;
    chips[shown].style.display = 'none';
  }
  if (shown < chips.length) {
    const more = document.createElement('span');
    more.className = 'tonight-more';
    more.textContent = `+${chips.length - shown}`;
    list.appendChild(more);
    while (!fits() && shown > 1) {
      shown -= 1;
      chips[shown].style.display = 'none';
      more.textContent = `+${chips.length - shown}`;
    }
  }
}

/** 内容超出屏幕时逐级缩小字号，最低到 0.7；内容很少时反过来放大，别留一屏空 */
function fit() {
  if (!boardEl) return;
  trimTonight();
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
