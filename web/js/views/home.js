import { assignmentOf, enabledSubjects, getDay, estimateOn, viewDate, setViewDate, getNotices, toggleTheme, plainText, isReadMode, setMode, readOn } from '../state.js';
import { RAMPS } from '../palette.js';
import { subjectVars } from '../color.js';
import { homeTpl } from './tpl/home.tpl.js';
import { footHTML, pickDay } from './foot.js';
import { icon } from '../icons.js';
import { todayStr, diffDays, dateLabel, weekday, esc, dueText, copyText } from '../util.js';
import { estimateMinutes } from '../compose.js';
import { drawDay, buildDayHTML } from '../export-image.js';
import { savePng, saveExport, openExports } from '../storage.js';
import { toast } from '../ui.js';
import { openHelp } from '../help.js';

export function subjVars(subject) {
  return subjectVars(subject, (r) => RAMPS[r] || RAMPS.gray);
}

let rootEl = null;

export function render(root) {
  rootEl = root;
  const date = viewDate();
  const day = getDay(date);
  const subs = enabledSubjects();

  const cards = subs.map((s) => {
    const a = assignmentOf(date, s.id);
    const items = a ? a.items : [];
    const filled = items.length > 0;
    const peek = filled
      ? items.map((i) => i.text).slice(0, 2).join('；')
      : '未布置';
    const keys = [...new Set(items.map((i) => `${i.due}|${i.slot || ''}`))].sort();
    const mins = estimateOn()
      ? items.reduce((n, it) => n + (it.minutes ?? estimateMinutes(it.text, it.type)), 0)
      : 0;
    const foot = filled
      ? `${items.length} 项 · ${keys.map((k) => dueText(...k.split('|'), date)).join(' / ')}${mins ? ` · 约 ${mins} 分` : ''}`
      : (isReadMode() ? '点一下添加早读' : '点一下开始布置');

    return `
      <button class="subj-card ${filled ? 'filled' : ''}" style="${subjVars(s)}"
              data-go="#/s/${esc(s.id)}">
        <span class="subj-name">${esc(s.name)}</span>
        ${filled ? '' : '<span class="subj-badge">未布置</span>'}
        <span class="subj-peek${filled ? '' : ' subj-empty'}">${esc(peek)}</span>
        <span class="subj-foot">${esc(foot)}</span>
      </button>`;
  }).join('');

  const dateSub = `${dateLabel(date)} ${weekday(date)}${diffDays(date, todayStr()) === 0 ? '' : ' · 非今天'}`;

  const notes = getNotices(date);
  const noticeCard = notes.length
    ? `<button class="notice-card" data-go="#/notice">
         <span class="notice-card-tag">通知</span>
         <span class="notice-card-text">${esc(notes[0].text)}</span>
         ${notes.length > 1 ? `<span class="notice-card-more">+${notes.length - 1}</span>` : ''}
       </button>`
    : '';
  root.innerHTML = homeTpl({
    dateSub, cards, noticeCard,
    readMode: isReadMode(),
    showMode: readOn(),
    foot: footHTML({ showExport: true }),
    bell: icon('bell', '1.35em'),
    help: icon('help', '1.35em'),
    gear: icon('gear', '1.35em'),
    themeIcon: icon(document.documentElement.dataset.theme === 'dark' ? 'sun' : 'moon', '1.35em'),
    screen: icon('screen', '1.1em'),
  });
}

export function onClick(e) {
  if (e.target.closest('[data-act="help"]')) {
    openHelp();
    return;
  }

  if (e.target.closest('[data-act="theme"]')) {
    const next = toggleTheme();
    toast(next === 'dark' ? '已切到深色' : '已切到浅色');
    render(rootEl);
    return;
  }

  // 作业 / 早读切换：只换看的那一套数据，科目卡片原地重绘
  const modeBtn = e.target.closest('[data-mode]');
  if (modeBtn) {
    const next = modeBtn.dataset.mode === 'read' ? 'read' : 'homework';
    if (next !== (isReadMode() ? 'read' : 'homework')) {
      setMode(next);
      render(rootEl);
    }
    return;
  }

  const menu = rootEl.querySelector('#export-menu');
  if (e.target.closest('[data-act="export"]')) {
    menu.hidden = !menu.hidden;
    return;
  }

  const exp = e.target.closest('[data-export]');
  if (exp) {
    menu.hidden = true;
    const date = viewDate();
    const kind = exp.dataset.export;
    if (kind === 'img') {
      const { name, blob } = drawDay(date);
      savePng(name, blob).then((p) => {
        if (!p) { toast('导出失败'); return; }
        openExports();
        toast('图片已导出，正在打开文件夹');
      });
      return;
    }
    if (kind === 'html') {
      saveExport(`${isReadMode() ? 'read' : 'homework'}-${date}.html`, buildDayHTML(date)).then((p) => {
        if (!p) { toast('导出失败'); return; }
        openExports();
        toast('HTML 已导出，正在打开文件夹');
      });
      return;
    }
    copyText(plainText(date)).then((ok) => toast(ok ? '文字已复制到剪贴板' : '复制失败'));
    return;
  }

  if (menu && !menu.hidden && !e.target.closest('.export-wrap')) menu.hidden = true;

  const d = pickDay(e);
  if (!d || d === viewDate()) return;
  setViewDate(d);
  render(rootEl);
}
