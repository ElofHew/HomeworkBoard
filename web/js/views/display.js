import {
  getDay, tonightItems, daySummary, assignmentsPendingOn, state, setTheme, itemMarks, save, viewDate,
  getChecks, toggleCheck, applyDisplayBackground, isReadMode, setMode, hotLabel, hotMark, readOn,
  enabledSubjects, marks as markList, types as typeList, getNotices, readableInk, estimateOn,
} from '../state.js';
import { RAMPS } from '../palette.js';
import { subjectVars, subjectAccent } from '../color.js';
import { todayStr, dateLabel, weekday, dueText, esc } from '../util.js';
import { askPin, setAwake, goFullscreen, exitFullscreen, toast, replayEnter } from '../ui.js';
import { icon } from '../icons.js';
import { displayTpl, displayControls } from './tpl/display.tpl.js';
import { estimateMinutes } from '../compose.js';
import { todayQuote, nextQuote, countdowns } from '../read.js';

let timer = null;
let boardEl = null;
let currentDate = '';
let clockDay = '';
let pageTimer = null;
/* 轮播：分页结果、当前页、小点容器 */
let pagerPages = [];
let pagerPage = 0;
let pagerDots = null;
let locked = false;
let isFs = false;
let dragAbort = null;
let themeHandler = null;
let tonightData = [];
let noticeIndex = 0;
let noticeTimer = null;
/* 课堂勾选写在当天的 checks 里，重启后仍然在 */
let renderDate = '';
/* 早读「经典样式」：卡片按深色取色，背景交给 CSS 的暖色渐变 */
let classicMode = false;
/* 全幅显示：所有科目并成一张大卡片，背景取一个科目色，整页不再分卡 */
let bleedMode = false;
/* 今天用哪个科目色当大卡片底色；同一天不来回跳 */
let bleedSid = '';
let bleedDay = '';
/* 经典样式在早读页强制暗色，离开时把原来的主题放回去 */
let themeBeforeClassic = null;

function forceDark(on) {
  const root = document.documentElement;
  if (on) {
    if (themeBeforeClassic === null) themeBeforeClassic = root.dataset.theme || 'light';
    root.dataset.theme = 'dark';
  } else if (themeBeforeClassic !== null) {
    root.dataset.theme = themeBeforeClassic;
    themeBeforeClassic = null;
  }
}

function rampOf(ramp) {
  return RAMPS[ramp] || RAMPS.gray;
}

function cardVars(subject) {
  return subjectVars(subject, (r) => rampOf(r), classicMode ? 'dark' : null);
}

function accentOf(subj) {
  const theme = document.documentElement.dataset.theme === 'dark' ? 'dark' : 'light';
  return rampOf(subj?.ramp)[theme][2];
}

/** 主题切换后只更新卡片里被写死的科目颜色，不重绘整页 */
function paintCards(root) {
  const subs = new Map(enabledSubjects().map((s) => [s.id, s]));
  root.querySelectorAll('.card[data-sid]').forEach((card) => {
    const subj = subs.get(card.dataset.sid);
    if (!subj) return;
    const old = card.getAttribute('style') || '';
    const i = /--i:[^;]+/.exec(old)?.[0] || '--i:0';
    card.setAttribute('style', `${cardVars(subj)}${i}`);
  });
  // 全幅显示的那张大卡片用的是「随机挑中的科目」的颜色
  const bleed = root.querySelector('.card.bleed');
  const owner = bleed && subs.get(bleedSid);
  if (bleed && owner) bleed.setAttribute('style', cardVars(owner));
}

/** 主题变化时只重刷依赖主题的卡片和今日必交，不重绘整页 */
function onThemeChange() {
  const root = document.getElementById('app');
  if (!root) return;
  paintCards(root);
  layoutTonight();
  const btn = root.querySelector('#dsp-controls [data-act="theme"]');
  if (btn) btn.innerHTML = icon(document.documentElement.dataset.theme === 'dark' ? 'sun' : 'moon');
}

function paintNoticeScale(root) {
  const s = Number(state().settings.notice.scale) || 1;
  root.querySelectorAll('.notice-bar').forEach((el) => {
    el.style.fontSize = `calc(var(--dsp) * var(--dsp-scale, 1) * ${s})`;
  });
}

function markName(id) {
  return markList().find((m) => m.id === id)?.name || '';
}

function itemLine(it, today, subj) {
  const ty = typeList().find((t) => t.id === it.type) || typeList()[0];
  const hot = hotMark();
  const flags = itemMarks(it)
    .map((id) => `<span class="cflag${id === hot ? ' hot' : ''}">${esc(markName(id))}</span>`)
    .join('');
  const late = it.due < today;
  const done = (getChecks(today) || []).includes(it.id);
  const tag = subj
    ? `<span class="bsubj" style="color:${subjectAccent(subj, (r) => rampOf(r))}">${esc(subj.name)}</span>`
    : '';
  return `<div class="line${late ? ' overdue' : ''}${done ? ' done' : ''}" data-item="${esc(it.id)}">
    <span class="badge" data-type="${esc(it.type)}" title="${esc(ty?.name || '')}作业">${esc(ty?.short || '·')}</span>
    <span class="txt-wrap"><span class="cflags">${flags}</span>${tag}<span class="txt">${esc(it.text)}</span></span>
  </div>`;
}

const SLOT_RANK = ['课前', '早晨', '上午', '中午', '下午', '傍晚', '晚上'];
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

/** 跨天作业在截止当天的指定时刻后不再显示；只对“今天”生效 */
function crossDayExpired(it, today, cfg) {
  if (it.due !== today || today !== todayStr()) return false;
  const hhmm = cfg?.[it.slot || ''] || cfg?.[''] || '07:00';
  const m = /^(\d{1,2}):(\d{2})$/.exec(hhmm);
  if (!m) return false;
  const now = new Date();
  return now.getHours() * 60 + now.getMinutes() >= Number(m[1]) * 60 + Number(m[2]);
}

function itemOrder(a, b) {
  if (a.due !== b.due) return a.due < b.due ? -1 : 1;
  return slotWeight(a.slot) - slotWeight(b.slot) || typeWeight(a.type) - typeWeight(b.type);
}

function cardHTML(subj, items, today, index = 0, carried = []) {
  const sorted = items.slice().sort(itemOrder);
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
  const carriedSorted = carried.slice().sort((a, b) => {
    if (a.due !== b.due) return a.due < b.due ? -1 : 1;
    return slotWeight(a.slot) - slotWeight(b.slot) || typeWeight(a.type) - typeWeight(b.type);
  });
  const carriedGroups = [];
  for (const it of carriedSorted) {
    const last = carriedGroups[carriedGroups.length - 1];
    if (last && last.due === it.due && last.slot === (it.slot || '')) last.items.push(it);
    else carriedGroups.push({ due: it.due, slot: it.slot || '', items: [it] });
  }
  const carriedBody = carriedGroups.length
    ? `<div class="carried-block">
         ${carriedGroups.map((g) => `<div class="due-sep carried">${esc(dueText(g.due, g.slot, today))}</div>${g.items.map((it) => itemLine(it, today)).join('')}`).join('')}
       </div>`
    : '';

  const all = [...items, ...carried];
  const total = all.reduce((n, it) => n + (it.minutes ?? estimateMinutes(it.text, it.type)), 0);
  const showMin = estimateOn() && state().settings.display.showMinutes;

  return `<article class="card" data-sid="${esc(subj.id)}" style="${cardVars(subj)}--i:${index}">
    <div class="card-head">
      <span class="card-name">${esc(subj.name)}</span>
      <span class="card-count">${all.length} 项${showMin && total ? ` · 约 ${total} 分` : ''}</span>
    </div>
    <div class="card-items">${body}${carriedBody}</div>
  </article>`;
}

/**
 * 全幅显示的大卡片底色：从「有内容的已启用科目」里随机挑一个，
 * 同一天固定（不然每重绘一次换一个色，看着像坏了）。
 */
function pickBleedSubject(list, today) {
  if (!list.length) return null;
  const day = todayStr();
  if (bleedDay === day && bleedSid) {
    const hit = list.find((x) => x.subj.id === bleedSid);
    if (hit) return hit.subj;
  }
  const pick = list[Math.floor(Math.random() * list.length)].subj;
  bleedSid = pick.id;
  bleedDay = day;
  return pick;
}

/** 全幅显示：一张大卡片，条目按设置里的科目顺序排，科目内按截止 / 时点 / 类型 */
function bleedCardHTML(list, today, carriedBy) {
  const subj = pickBleedSubject(list, today) || list[0].subj;
  const rows = [];
  for (const x of list) {
    const own = x.a.items.slice().sort(itemOrder);
    const extra = (carriedBy.get(x.subj.id) || []).slice().sort(itemOrder);
    for (const it of [...own, ...extra]) rows.push(itemLine(it, today, x.subj));
  }
  const title = isReadMode() ? '今日早读' : '今日作业';
  return `<article class="card bleed" style="${cardVars(subj)}">
      <div class="bleed-head">
        <span class="card-name">${title}</span>
        <span class="card-count">${rows.length} 项</span>
      </div>
      <div class="bleed-items">${rows.join('')}</div>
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

function layoutMenuHTML(active) {
  const items = [
    ['auto', '自动'], ['duo', '双列'], ['left', '靠左'], ['right', '靠右'], ['trio', '三列'],
  ];
  return `<div class="layout-menu" id="layout-menu" hidden>
    ${items.map(([v, n]) => `<button data-layout-mode="${v}" class="${active === v ? 'on' : ''}">${n}</button>`).join('')}
  </div>`;
}

/** 底栏最右的作业 / 早读切换；锁屏或早读关掉时不给点 */
function modeBarHTML(read) {
  if (locked || !readOn()) return '';
  return `<span class="dsp-mode">
    <button data-mode="homework" class="${read ? '' : 'on'}">作业</button>
    <button data-mode="read" class="${read ? 'on' : ''}">早读</button>
  </span>`;
}

/* ---------- 早读：励志语与倒计时 ---------- */

/** 最后一个分句用暖色强调，和「每日晨读」一个处理 */
function highlightQuote(text) {
  const raw = String(text || '');
  const tail = raw.replace(/[。！？]$/, '');
  const pos = tail.lastIndexOf('，');
  const seg = tail.length - pos - 1;
  if (pos >= 6 && seg >= 2 && seg <= 14) {
    return `${esc(tail.slice(0, pos + 1))}<em>${esc(tail.slice(pos + 1))}</em>${esc(raw.slice(tail.length))}`;
  }
  return esc(raw);
}

/** 一句励志语的正文（不含外框），换一换时原地替换用 */
function quoteInner(q) {
  return `<div class="q-head">
      <span class="q-eyebrow">每日晨读 · ${esc(q.c)}</span>
      ${locked ? '' : '<button class="q-shuffle" data-act="quote-next">换一换</button>'}
    </div>
    <div class="q-text">${highlightQuote(q.t)}</div>
    ${q.s ? `<div class="q-src">—— ${esc(q.s)}</div>` : ''}`;
}

function quoteHTML(big) {
  const q = todayQuote();
  return q ? `<div class="dsp-quote${big ? ' is-big' : ''}">${quoteInner(q)}</div>` : '';
}

/** 圆环周长：r = 44 */
const RING_C = 2 * Math.PI * 44;

function countdownHTML() {
  const rset = state().settings.read;
  const list = countdowns();
  if (!list.length) return '';
  const style = ['ring', 'bar', 'number'].includes(rset.cdStyle) ? rset.cdStyle : 'ring';

  const body = list.map((c) => {
    const pct = Math.round(c.pct * 1000) / 10;
    if (style === 'ring') {
      const off = (RING_C * (1 - c.pct)).toFixed(1);
      return `<div class="cd-item" data-cd="${c.key}">
          <div class="cd-ring-wrap">
            <svg class="cd-ring" viewBox="0 0 100 100" aria-hidden="true">
              <circle class="cd-track" cx="50" cy="50" r="44"></circle>
              <circle class="cd-fill" cx="50" cy="50" r="44"
                stroke-dasharray="${RING_C.toFixed(1)}" stroke-dashoffset="${off}"></circle>
            </svg>
            <b class="cd-num">${c.days}<small>天</small></b>
          </div>
          <span class="cd-label">${esc(c.label)}</span>
        </div>`;
    }
    if (style === 'bar') {
      return `<div class="cd-item" data-cd="${c.key}">
          <div class="cd-row"><span class="cd-label">${esc(c.label)}</span><b class="cd-num">${c.days}<small>天</small></b></div>
          <div class="cd-track"><i style="width:${pct}%"></i></div>
        </div>`;
    }
    return `<div class="cd-item" data-cd="${c.key}">
        <b class="cd-num">${c.days}<small>天</small></b>
        <span class="cd-label">${esc(c.label)}</span>
      </div>`;
  }).join('');

  return `<div class="dsp-countdown style-${style}">${body}</div>`;
}

export function render(root) {
  const today = viewDate();
  renderDate = today;
  clockDay = todayStr();
  currentDate = today;
  const read = isReadMode();
  // 早读经典样式：卡片按深色取色，背景交给 CSS
  classicMode = read && state().settings.read.theme === 'classic';
  forceDark(classicMode);
  bleedMode = state().settings.display.fullBleed === true;
  const day = getDay(today);
  const sum = daySummary(today);
  const disp = state().settings.display;
  const done = new Set(getChecks(today));
  const keep = (it) => !disp.onlyUndone || !done.has(it.id);
  const tonight = tonightItems(today).filter(keep);

  // 前几天布置、今天截止的作业：单独挂在同一张科目卡片下方
  const carriedBy = new Map();
  if (disp.showCrossDay !== false) {
    for (const rec of assignmentsPendingOn(today, 7)) {
      const list = carriedBy.get(rec.subjectId) || [];
      list.push(...rec.items.filter(keep).filter((it) => !crossDayExpired(it, today, disp.crossDayCutoff)));
      if (list.length) carriedBy.set(rec.subjectId, list);
    }
  }
  const base = enabledSubjects()
    .map((subj) => {
      const a = day.subjects[subj.id];
      return { subj, a: { ...(a || {}), items: a ? a.items.filter((it) => it.due >= today).filter(keep) : [] } };
    })
    .filter((x) => x.a.items.length || carriedBy.has(x.subj.id));
  const subs = orderFor(base);
  const carriedCount = [...carriedBy.values()].reduce((n, list) => n + list.length, 0);
  const visibleCount = base.reduce((n, x) => n + x.a.items.length, 0);
  const boardSum = { ...sum, subjects: subs.length, items: visibleCount + carriedCount, tonight: tonight.length };

  const n = subs.length;
  const mode = disp.layoutMode || 'auto';
  let cols = '';
  let layoutClass = '';
  if (mode === 'duo') cols = 'cols-2';
  else if (mode === 'trio') cols = 'cols-3';
  else if (mode === 'left') layoutClass = 'layout-left';
  else if (mode === 'right') layoutClass = 'layout-right';
  else cols = n <= 1 ? 'cols-1' : (n === 2 || n === 4) ? 'cols-2' : 'cols-3';

  tonightData = tonight;
  const rset = state().settings.read;
  // 早读的「今日检查」横幅有自己的开关，作业模式仍看展示页那个
  const showToday = disp.showToday !== false && (!read || rset.banner !== false);
  const hot = hotLabel();
  const tonightHTML = showToday && tonight.length
    ? `<div class="tonight">
         <span class="tonight-tag">${hot} ${tonight.length} 项</span>
         <div class="tonight-list" id="tonight-list"></div>
       </div>`
    : '';

  const notes = getNotices(today);
  const ncfg = state().settings.notice;
  const noteStyle = `${ncfg.bg ? `background:${esc(ncfg.bg)};color:${readableInk(ncfg.bg)};` : ''}font-size:calc(var(--dsp) * var(--dsp-scale, 1) * ${Number(ncfg.scale) || 1});`;
  if (noticeIndex >= notes.length) noticeIndex = 0;
  const carousel = ncfg.carousel && notes.length > 1;
  const folded = !carousel && ncfg.fold && notes.length > 1;
  const shownNote = notes[noticeIndex] || notes[0];
  const noticeHTML = (ncfg.pos !== 'none' && notes.length)
    ? (carousel
      ? `<div class="tonight notice-bar" data-notice-carousel="1" style="${noteStyle}">
           <span class="tonight-tag">通知 ${noticeIndex + 1}/${notes.length}</span>
           <div class="tonight-list notice"><span class="tonight-item">${esc(shownNote.text)}</span></div>
         </div>`
      : folded
      ? `<div class="tonight notice-bar" style="${noteStyle}">
           <span class="tonight-tag">通知 ${noticeIndex + 1}/${notes.length}</span>
           <div class="tonight-list notice"><span class="tonight-item">${esc(shownNote.text)}</span></div>
           <button class="notice-more" data-act="notice-next">还有 ${notes.length - 1} 条</button>
         </div>`
      : notes.map((nt) => `<div class="tonight notice-bar" style="${noteStyle}">
           <span class="tonight-tag">通知</span>
           <div class="tonight-list notice"><span class="tonight-item">${esc(nt.text)}</span></div>
         </div>`).join(''))
    : '';
  const noticeTop = ncfg.pos === 'top' ? noticeHTML : '';
  const noticeBottom = ncfg.pos === 'bottom' ? noticeHTML : '';

  const totalMin = subs.reduce(
    (acc, x) => acc + x.a.items.reduce((m, it) => m + (it.minutes ?? estimateMinutes(it.text, it.type)), 0), 0
  );

  const style = `--dsp-scale:${Number(disp.scale) || 1};${disp.bg ? `background:${esc(disp.bg)};` : ''}`;
  // 全幅显示：科目顺序严格按设置里的那份（base 就是 enabledSubjects 的顺序），不认手动排布
  const bleedList = base.filter((x) => x.a.items.length || carriedBy.has(x.subj.id));
  const boardHTML = n
    ? bleedMode
      ? `<main class="board bleed" id="board">${bleedCardHTML(bleedList, today, carriedBy)}</main>`
      : `<main class="board ${cols}${layoutClass ? ` ${layoutClass}` : ''}${disp.fill ? ' fill' : ''}" id="board">${subs.map((x, i) => cardHTML(x.subj, x.a.items, today, i, carriedBy.get(x.subj.id) || [])).join('')}</main>`
    : `<div class="empty-board">今天还没有${read ? '早读任务' : '布置作业'}</div>`;

  // 早读页：励志语优先，其次是任务，倒计时排在最后（放不下时先收它）
  const quote = read && rset.quote ? quoteHTML(rset.quoteBig) : '';
  const cd = read && rset.countdown ? countdownHTML() : '';

  root.innerHTML = displayTpl({
    locked,
    compact: !!disp.compactCards,
    classic: read && rset.theme === 'classic',
    readMode: read,
    style,
    dateLabel: dateLabel(today),
    weekday: weekday(today),
    controls: displayControls({
      locked,
      icon,
      showTheme: !classicMode,
      showLayout: !bleedMode,
      theme: document.documentElement.dataset.theme === 'dark' ? 'dark' : 'light',
    }),
    layoutMenu: layoutMenuHTML(mode),
    clock: disp.showClock === false ? '' : '<div class="dsp-clock" id="clock">--:--</div>',
    quote,
    noticeTop,
    tonight: tonightHTML,
    board: boardHTML,
    noticeBottom,
    countdown: cd,
    sum: boardSum,
    hotLabel: hot,
    modeBar: modeBarHTML(read),
    minutes: estimateOn() && disp.showMinutes && totalMin ? totalMin : 0,
  });

  boardEl = root.querySelector('#board');
  tick();
  clearInterval(timer);
  timer = setInterval(tick, 1000);
  layoutTonight();
  fit();
  startNoticeCarousel(notes, ncfg, carousel);
  bindDrag(root);
  // 经典样式自带暖色底，不再铺展示页的背景
  if (classicMode) document.documentElement.style.setProperty('--dsp-bg-color', 'transparent');
  else applyDisplayBackground(root);
  setupPaging();
  setAwake(true);
  window.removeEventListener('resize', fitOnResize);
  window.addEventListener('resize', fitOnResize);
  if (themeHandler) window.removeEventListener('hwb:theme', themeHandler);
  themeHandler = onThemeChange;
  window.addEventListener('hwb:theme', themeHandler);
}

export function destroy() {
  forceDark(false);
  clearInterval(timer);
  timer = null;
  clearInterval(pageTimer);
  pageTimer = null;
  clearInterval(noticeTimer);
  noticeTimer = null;
  pagerDots?.remove();
  pagerDots = null;
  pagerPages = [];
  pagerPage = 0;
  // 展示页可能挂着一张大背景图和整页卡片；离开时主动放掉引用
  const view = document.querySelector('.view-display');
  if (view) view.style.backgroundImage = '';
  delete document.documentElement.dataset.dspImage;
  document.documentElement.style.removeProperty('--dsp-bg-color');
  boardEl = null;
  tonightData = [];
  currentDate = '';
  renderDate = '';
  clockDay = '';
  window.removeEventListener('resize', fitOnResize);
  if (themeHandler) window.removeEventListener('hwb:theme', themeHandler);
  themeHandler = null;
  dragAbort?.abort();
  dragAbort = null;
  document.querySelectorAll('.card.drag-ghost').forEach((el) => el.remove());
  document.querySelectorAll('.card.is-dragging').forEach((el) => el.classList.remove('is-dragging'));
  document.querySelectorAll('.card.drop-before, .card.drop-after').forEach((el) => el.classList.remove('drop-before', 'drop-after'));
  setAwake(false);
}

function tick() {
  // 自动深浅色可能在展示期间触发，经典样式下按住不放
  if (classicMode && document.documentElement.dataset.theme !== 'dark') {
    document.documentElement.dataset.theme = 'dark';
  }
  const d = new Date();
  const el = document.getElementById('clock');
  const txt = `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
  if (el && el.textContent !== txt) el.textContent = txt;
  // 时钟可以关，但跨天刷新不能停
  const now = todayStr();
  if (now !== clockDay) {
    clockDay = now;
    currentDate = now;
    const root = document.getElementById('app');
    destroy();
    render(root);
  }
}

function startNoticeCarousel(notes, cfg, on) {
  clearInterval(noticeTimer);
  noticeTimer = null;
  if (!on) return;
  const sec = Math.max(3, Number(cfg.carouselSeconds) || 8);
  noticeTimer = setInterval(() => {
    noticeIndex = (noticeIndex + 1) % notes.length;
    document.querySelectorAll('[data-notice-carousel]').forEach((bar) => {
      const tag = bar.querySelector('.tonight-tag');
      const item = bar.querySelector('.tonight-item');
      if (tag) tag.textContent = `通知 ${noticeIndex + 1}/${notes.length}`;
      if (item) item.textContent = notes[noticeIndex].text;
      bar.classList.remove('is-switching');
      void bar.offsetWidth;
      bar.classList.add('is-switching');
    });
  }, sec * 1000);
}

/* ---------- 拖动排序（仅手动排布） ---------- */

function bindDrag(root) {
  // 每次重绘都重新绑定，先撤掉上一轮，避免一次拖动触发多次
  dragAbort?.abort();
  dragAbort = null;
  const cfg = state().settings.display;
  // 手动排布就一定能拖；锁屏、智能排布、全幅显示都不给拖
  if (locked || cfg.layout !== 'manual' || bleedMode) return;
  const cards = Array.from(root.querySelectorAll('.card'));
  if (cards.length < 2) return;
  boardEl?.classList.add('drag-on');

  let card = null;
  let ghost = null;
  let startX = 0;
  let startY = 0;
  let offX = 0;
  let offY = 0;
  let rect = null;
  let moved = false;
  let frame = 0;
  let pointer = null;

  const clearDrop = () => {
    root.querySelectorAll('.card.drop-before, .card.drop-after')
      .forEach((el) => el.classList.remove('drop-before', 'drop-after'));
  };

  const onDown = (e) => {
    const el = e.target.closest('.card');
    if (!el || e.button !== 0) return;
    clearDrop();
    card = el;
    moved = false;
    startX = e.clientX;
    startY = e.clientY;
    rect = el.getBoundingClientRect();
    offX = e.clientX - rect.left;
    offY = e.clientY - rect.top;
  };

  const lift = () => {
    // 原卡片留在原地占位（只变淡），用一份浮动副本跟手，布局就不会跳动
    ghost = card.cloneNode(true);
    ghost.classList.add('drag-ghost');
    ghost.style.left = '0px';
    ghost.style.top = '0px';
    ghost.style.width = `${rect.width}px`;
    ghost.style.height = `${rect.height}px`;
    ghost.style.transform = `translate3d(${rect.left}px, ${rect.top}px, 0) scale(1.02)`;
    document.body.appendChild(ghost);
    card.classList.add('is-dragging');
  };

  // pointermove 只记坐标；每帧最多做一次命中判断和一次 ghost 移动
  const applyPointer = () => {
    frame = 0;
    if (!card || !ghost || !pointer) return;
    ghost.style.transform = `translate3d(${pointer.x}px, ${pointer.y}px, 0) scale(1.02)`;

    // 指针压到分页小点上：翻到那一页，这样就能把卡片拖到别的页去
    const hit = document.elementFromPoint(pointer.clientX, pointer.clientY);
    const dot = hit?.closest('.board-pager [data-p]');
    if (dot) {
      const p = Number(dot.dataset.p);
      if (p !== pagerPage) showPage(p);
      return;
    }

    // 指针压到别的卡片上就把原位卡片挪过去，其它卡片顺势让位
    const under = hit?.closest('.card');
    if (!under || under === card || under.classList.contains('drag-ghost')) return;
    const r = under.getBoundingClientRect();
    const before = pointer.clientX < r.left
      || (pointer.clientX <= r.right && pointer.clientY < r.top + r.height / 2);
    clearDrop();
    under.classList.add(before ? 'drop-before' : 'drop-after');
    const board = card.parentNode;
    if (before) {
      if (card.nextSibling !== under) board.insertBefore(card, under);
    } else if (under.nextSibling !== card) {
      board.insertBefore(card, under.nextSibling);
    }
  };

  const onMove = (e) => {
    if (!card) return;
    if (!moved) {
      if (Math.abs(e.clientX - startX) + Math.abs(e.clientY - startY) < 8) return;
      moved = true;
      lift();
    }
    pointer = { x: e.clientX - offX, y: e.clientY - offY, clientX: e.clientX, clientY: e.clientY };
    if (!frame) frame = requestAnimationFrame(applyPointer);
  };

  const onUp = () => {
    if (!card) return;
    if (frame) { cancelAnimationFrame(frame); frame = 0; applyPointer(); }
    pointer = null;
    clearDrop();
    const dragged = card;
    if (!moved) { card = null; return; }
    ghost?.remove();
    ghost = null;
    dragged.classList.remove('is-dragging');
    const order = [...root.querySelectorAll('.card')].map((c) => c.dataset.sid);
    card = null;
    moved = false;
    const before = state().settings.display.order || [];
    if (order.join() !== before.join()) {
      state().settings.display.order = order;
      save();
    }
    // 顺序变了要重新分页，并翻到被拖动的那张所在的页
    setupPaging();
    const idx = pagerPages.findIndex((list) => list.includes(dragged));
    if (idx >= 0 && idx !== pagerPage) showPage(idx);
    else fit();
  };

  dragAbort = new AbortController();
  const opt = { signal: dragAbort.signal };
  root.addEventListener('pointerdown', onDown, opt);
  window.addEventListener('pointermove', onMove, opt);
  window.addEventListener('pointerup', onUp, opt);
  window.addEventListener('pointercancel', onUp, opt);
}

/** 当前这一页放不放得下：整体不溢出，且没有哪张卡片自己被裁 */
function pageFits(current = null) {
  if (!boardEl) return true;
  if (boardEl.scrollHeight > boardEl.clientHeight + 2) return false;
  if (boardEl.scrollWidth > boardEl.clientWidth + 2) return false;
  if (current) return current.scrollHeight <= current.clientHeight + 2;
  return !Array.from(boardEl.querySelectorAll('.card'))
    .some((c) => c.style.display !== 'none' && c.scrollHeight > c.clientHeight + 2);
}

/**
 * 按内容分页：不再固定每页几张。
 * 一张一张往当前页里加，每加一张就实测一次放不放得下；
 * 放不下就把这张挪到下一页，所以每页装几张完全由内容和屏幕决定。
 */
function splitPages(cards) {
  boardEl.style.setProperty('--fit', '1');
  cards.forEach((c) => { c.style.display = 'none'; });

  const pages = [];
  let cur = [];
  for (const c of cards) {
    c.style.display = '';
    cur.push(c);
    // 一张都放不下也照样给它一页，后面 fit() 会把字号缩下去
    if (!pageFits(c) && cur.length > 1) {
      c.style.display = 'none';
      cur.pop();
      // 只隐藏上一页，下一张从当前页重新开始；不再每步全量写一遍 display
      cur.forEach((x) => { x.style.display = 'none'; });
      pages.push(cur);
      cur = [c];
      c.style.display = '';
    }
  }
  if (cur.length) pages.push(cur);
  return pages;
}

function showPage(p) {
  if (!pagerPages.length) return;
  pagerPage = Math.max(0, Math.min(pagerPages.length - 1, p));
  pagerPages.forEach((list, i) => {
    list.forEach((c) => { c.style.display = i === pagerPage ? '' : 'none'; });
  });
  pagerDots?.querySelectorAll('i').forEach((d, i) => d.classList.toggle('on', i === pagerPage));
  fit();
}

/** 轮播：一屏放不下时按内容自动分页，底部给一排小点 */
function setupPaging() {
  clearInterval(pageTimer);
  pageTimer = null;
  pagerDots?.remove();
  pagerDots = null;
  pagerPages = [];
  pagerPage = 0;
  if (!boardEl) return;

  const disp = state().settings.display;
  if (disp.showPager !== true) return;
  const cards = Array.from(boardEl.querySelectorAll('.card'));
  if (cards.length < 2) return;

  const pages = splitPages(cards);
  if (pages.length <= 1) {
    cards.forEach((c) => { c.style.display = ''; });
    fit();
    return;
  }
  pagerPages = pages;

  const dots = document.createElement('div');
  dots.className = 'board-pager';
  dots.innerHTML = pages.map((_, i) => `<i data-p="${i}" class="${i === 0 ? 'on' : ''}"></i>`).join('');
  boardEl.after(dots);
  pagerDots = dots;
  dots.addEventListener('click', (e) => {
    const d = e.target.closest('[data-p]');
    if (d) showPage(Number(d.dataset.p));
  });

  showPage(0);
  // 间隔选「关」＝不自动翻页，只留底部小点手动切
  const sec = Number(disp.pagerSeconds);
  if (sec > 0) {
    pageTimer = setInterval(() => showPage((pagerPage + 1) % pagerPages.length), sec * 1000);
  }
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

function fitOnResize() {
  // 窗口变大后，把上次收起来的倒计时放回来再量
  document.querySelectorAll('.dsp-countdown.is-dropped').forEach((el) => {
    el.classList.remove('is-dropped');
    el.style.display = '';
  });
  layoutTonight();
  fit();
}

/**
 * 早读页放不下时先收倒计时：励志语 >= 早读任务 > 倒计时。
 * 返回是否真的收掉了一块，没得收就返回 false。
 */
function dropCountdown() {
  const el = document.querySelector('.dsp-countdown');
  if (!el || el.classList.contains('is-dropped')) return false;
  el.classList.add('is-dropped');
  el.style.display = 'none';
  return true;
}

/** 内容超出屏幕时用二分法缩小字号；缩到 0.7 仍溢出就允许纵向滚动，不再静默裁切 */
function fit() {
  if (!boardEl) return;
  boardEl.classList.remove('is-overflow');
  const over = () => {
    if (boardEl.scrollHeight > boardEl.clientHeight + 2) return true;
    if (boardEl.scrollWidth > boardEl.clientWidth + 2) return true;
    return Array.from(boardEl.querySelectorAll('.card'))
      .some((c) => c.style.display !== 'none' && c.scrollHeight > c.clientHeight + 2);
  };

  boardEl.style.setProperty('--fit', '1');
  if (!over()) return;

  const MIN = 0.7;
  boardEl.style.setProperty('--fit', String(MIN));
  // 缩到最小仍放不下：早读页先收掉倒计时，给励志语和任务腾地方
  if (over() && dropCountdown()) {
    boardEl.style.setProperty('--fit', '1');
    if (!over()) return;
    boardEl.style.setProperty('--fit', String(MIN));
  }
  if (over()) {
    // 已经到最小字号还放不下：保底让内容能滚动看全
    boardEl.classList.add('is-overflow');
    return;
  }

  // 4 轮精度约 0.019，足够；避免原来 8 轮线性回退整板反复排版
  let lo = MIN;
  let hi = 1;
  for (let i = 0; i < 4; i += 1) {
    const mid = (lo + hi) / 2;
    boardEl.style.setProperty('--fit', String(mid));
    if (over()) hi = mid;
    else lo = mid;
  }
  boardEl.style.setProperty('--fit', String(lo));
}

export async function onClick(e) {
  const line = e.target.closest('[data-item]');
  if (line && !locked) {
    const on = toggleCheck(renderDate, line.dataset.item);
    line.classList.toggle('done', on);
    return;
  }

  // 作业 / 早读切换：整页重绘一次，并重放入场动效（和切主题那种局部刷新不同）
  const modeSwitch = e.target.closest('.dsp-mode [data-mode]');
  if (modeSwitch) {
    const next = modeSwitch.dataset.mode === 'read' ? 'read' : 'homework';
    if (next !== (isReadMode() ? 'read' : 'homework')) {
      setMode(next);
      const root = document.getElementById('app');
      destroy();
      render(root);
      replayEnter(root);
    }
    return;
  }

  const modeBtn = e.target.closest('[data-layout-mode]');
  if (modeBtn) {
    state().settings.display.layoutMode = modeBtn.dataset.layoutMode;
    save();
    render(document.getElementById('app'));
    return;
  }
  const act = e.target.closest('[data-act]')?.dataset.act;
  if (act === 'layout') {
    if (bleedMode) return;
    const menu = document.getElementById('layout-menu');
    if (menu) menu.hidden = !menu.hidden;
    return;
  }
  if (act === 'quote-next') {
    const box = document.querySelector('.dsp-quote');
    const q = box && !locked ? nextQuote() : null;
    if (q) {
      box.innerHTML = quoteInner(q);
      box.classList.remove('is-switching');
      void box.offsetWidth;
      box.classList.add('is-switching');
    }
    return;
  }
  if (act === 'notice-next') {
    noticeIndex += 1;
    render(document.getElementById('app'));
    return;
  }
  if (act === 'theme') {
    // 按实际显示的主题取反；setTheme 会关闭自动切换，并由 hwb:theme 事件刷卡片
    setTheme(document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark');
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
    const root = document.getElementById('app');
    root.querySelector('.view-display')?.style.setProperty('--dsp-scale', steps[next]);
    paintNoticeScale(root);
    layoutTonight();
    fit();
    setupPaging();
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
    root.querySelector('.view-display')?.classList.toggle('is-locked', locked);
    const ctrl = root.querySelector('#dsp-controls');
    if (ctrl) {
      ctrl.innerHTML = displayControls({
        locked,
        icon,
        showTheme: !classicMode,
        showLayout: !bleedMode,
        theme: document.documentElement.dataset.theme === 'dark' ? 'dark' : 'light',
      });
    }
    bindDrag(root);
  }
}

function leave() {
  if (isFs) { exitFullscreen(); isFs = false; }
  location.hash = '#/';
}
