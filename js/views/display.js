import { getDay, tonightItems, daySummary, state, setSetting } from '../state.js';
import { RAMPS, SUBJECT_MAP, TYPES, TYPE_MAP } from '../palette.js';
import { todayStr, dateLabel, weekday, dueLabel, esc } from '../util.js';
import { askPin, exitFullscreen } from '../ui.js';

let timer = null;
let boardEl = null;
let currentDate = '';
let wakeLock = null;

/** 尽量让屏幕不休眠；仅在 localhost/https 这类安全上下文有效 */
async function keepAwake() {
  try {
    if ('wakeLock' in navigator && !wakeLock) {
      wakeLock = await navigator.wakeLock.request('screen');
      wakeLock.addEventListener('release', () => { wakeLock = null; });
    }
  } catch (e) {
    /* 浏览器不支持或被系统拒绝时静默失败 */
  }
}

async function releaseWake() {
  try {
    if (wakeLock) { await wakeLock.release(); wakeLock = null; }
  } catch (e) { /* ignore */ }
}

function cardVars(ramp) {
  const theme = document.documentElement.dataset.theme === 'dark' ? 'dark' : 'light';
  const [bg, fg, ac] = (RAMPS[ramp] || RAMPS.gray)[theme];
  return `--c-bg:${bg};--c-fg:${fg};--c-ac:${ac};`;
}

function itemLine(it) {
  const t = TYPE_MAP[it.type] || TYPE_MAP.written;
  const flags = [];
  if (it.needSubmit) flags.push('<span class="cflag">交</span>');
  else flags.push('<span class="cflag off">免交</span>');
  if (it.needCheck) flags.push('<span class="cflag">答案</span>');
  return `<div class="line">
    <span class="badge" data-type="${it.type}" title="${t.name}作业">${t.short}</span>
    <span class="txt">${esc(it.text)}</span>
    <span class="cflags">${flags.join('')}</span>
  </div>`;
}

function cardHTML(subj, items, date) {
  const order = TYPES.map((t) => t.id);
  const sorted = items.slice().sort((a, b) => (
    a.due < b.due ? -1 : a.due > b.due ? 1 : order.indexOf(a.type) - order.indexOf(b.type)
  ));
  const groups = [];
  for (const it of sorted) {
    const last = groups[groups.length - 1];
    if (last && last.due === it.due) last.items.push(it);
    else groups.push({ due: it.due, items: [it] });
  }
  const body = groups.map((g) => {
    const label = g.due === date ? '今晚交' : dueLabel(g.due, date).replace('交', '');
    const cls = g.due === date ? 'due-sep today' : 'due-sep';
    return `<div class="${cls}">${esc(label)}</div>${g.items.map(itemLine).join('')}`;
  }).join('');

  return `<article class="card" style="${cardVars(subj.ramp)}">
    <div class="card-head">
      <span class="card-name">${esc(subj.name)}</span>
      <span class="card-count">${items.length} 项</span>
    </div>
    <div class="card-items">${body}</div>
  </article>`;
}

function lockIcon() {
  return '<svg width="60%" height="60%" viewBox="0 0 24 24" fill="none" aria-hidden="true">'
    + '<rect x="5" y="10.5" width="14" height="9.5" rx="2.2" fill="currentColor"/>'
    + '<path d="M8 10.5V8a4 4 0 0 1 8 0v2.5" stroke="currentColor" stroke-width="2" stroke-linecap="round"/>'
    + '</svg>';
}

export function render(root) {
  const date = todayStr();
  currentDate = date;
  const day = getDay(date);
  const sum = daySummary(date);
  const tonight = tonightItems(date);

  const subjects = Object.keys(SUBJECT_MAP)
    .map((id) => ({ subj: SUBJECT_MAP[id], a: day.assignments.find((x) => x.subjectId === id) }))
    .filter((x) => x.a && x.a.items.length);

  const n = subjects.length;
  const cols = n <= 1 ? 'cols-1' : (n === 2 || n === 4) ? 'cols-2' : '';

  const tonightHTML = tonight.length
    ? `<div class="tonight">
         <span class="tonight-tag">今晚必交 ${tonight.length} 项</span>
         <div class="tonight-list" id="tonight-list">
           ${tonight.map((x) => `<span class="tonight-item">${esc(x.subject.name)} · ${esc(x.item.text)}</span>`).join('')}
         </div>
       </div>`
    : '';

  const noticeHTML = day.notice && day.notice.text
    ? `<div class="tonight" style="background:var(--accent-soft);color:var(--accent)">
         <span class="tonight-tag">通知</span>
         <div class="tonight-list notice"><span class="tonight-item">${esc(day.notice.text)}</span></div>
       </div>`
    : '';

  root.innerHTML = `
    <div class="view-display">
      <header class="dsp-head">
        <div class="dsp-date">${dateLabel(date)}<small>${weekday(date)}</small></div>
        <div style="flex:1"></div>
        <div class="dsp-clock" id="clock">--:--</div>
        <button class="lock-btn" data-act="theme" title="切换主题">
          <svg width="60%" height="60%" viewBox="0 0 24 24" fill="none" aria-hidden="true">
            <path d="M12 3v2.2M12 18.8V21M3 12h2.2M18.8 12H21M5.6 5.6l1.6 1.6M16.8 16.8l1.6 1.6M18.4 5.6l-1.6 1.6M7.2 16.8l-1.6 1.6"
              stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/>
            <circle cx="12" cy="12" r="3.6" stroke="currentColor" stroke-width="1.8"/>
          </svg>
        </button>
        <button class="lock-btn" data-act="unlock" title="退出展示">${lockIcon()}</button>
      </header>
      ${noticeHTML}
      ${tonightHTML}
      ${n ? `<main class="board ${cols}" id="board">${subjects.map((x) => cardHTML(x.subj, x.a.items, date)).join('')}</main>`
        : '<div class="empty-board">今天还没有布置作业</div>'}
      <footer class="dsp-foot">
        <span>共 ${sum.subjects} 科 · ${sum.items} 项</span>
        ${sum.tonight ? `<span>今晚必交 ${sum.tonight} 项</span>` : `<span>今晚无必交作业</span>`}
      </footer>
    </div>`;

  boardEl = root.querySelector('#board');
  tick();
  clearInterval(timer);
  timer = setInterval(tick, 1000);
  fit();
  keepAwake();
  window.addEventListener('resize', fit);
  document.addEventListener('visibilitychange', onVisible);
}

function onVisible() {
  if (document.visibilityState === 'visible' && document.getElementById('clock')) keepAwake();
}

export function destroy() {
  clearInterval(timer);
  timer = null;
  window.removeEventListener('resize', fit);
  document.removeEventListener('visibilitychange', onVisible);
  releaseWake();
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

/** 内容超出屏幕时逐级缩小字号，最低到 0.7 */
function fit() {
  if (!boardEl) return;
  trimTonight();
  boardEl.style.setProperty('--fit', '1');
  const over = () => {
    if (boardEl.scrollHeight > boardEl.clientHeight + 2) return true;
    return Array.from(boardEl.querySelectorAll('.card'))
      .some((c) => c.scrollHeight > c.clientHeight + 2);
  };
  let s = 1;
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
  if (act === 'unlock') {
    const pin = state().settings.pin;
    if (!pin) { leave(); return; }
    const ok = await askPin(pin);
    if (ok) leave();
  }
}

function leave() {
  exitFullscreen();
  location.hash = '#/';
}
