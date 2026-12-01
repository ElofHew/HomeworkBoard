import { enabledSubjects, getDay, daySummary, estimateOn } from '../state.js';
import { RAMPS } from '../palette.js';
import { todayStr, dateLabel, weekday, esc, dueText } from '../util.js';
import { estimateMinutes } from '../compose.js';

export function subjVars(ramp) {
  const r = RAMPS[ramp] || RAMPS.gray;
  const theme = document.documentElement.dataset.theme === 'dark' ? 'dark' : 'light';
  const [bg, fg, ac] = r[theme];
  return `--c-bg:${bg};--c-fg:${fg};--c-ac:${ac};`;
}

export function render(root) {
  const date = todayStr();
  const day = getDay(date);
  const sum = daySummary(date);
  const subs = enabledSubjects();

  const cards = subs.map((s) => {
    const a = day.assignments.find((x) => x.subjectId === s.id);
    const items = a ? a.items : [];
    const filled = items.length > 0;
    const peek = filled
      ? items.map((i) => i.text).slice(0, 2).join('；')
      : '未布置';
    const keys = [...new Set(items.map((i) => `${i.due}|${i.slot || ''}`))].sort();
    const mins = estimateOn()
      ? items.reduce((n, it) => n + (it.minutes || estimateMinutes(it.text, it.type)), 0)
      : 0;
    const foot = filled
      ? `${items.length} 项 · ${keys.map((k) => dueText(...k.split('|'), date)).join(' / ')}${mins ? ` · 约 ${mins} 分` : ''}`
      : '点一下开始布置';

    return `
      <button class="subj-card ${filled ? 'filled' : ''}" style="${subjVars(s.ramp)}"
              data-go="#/s/${esc(s.id)}">
        <span class="subj-name">${esc(s.name)}</span>
        <span class="subj-peek${filled ? '' : ' subj-empty'}">${esc(peek)}</span>
        <span class="subj-foot">${esc(foot)}</span>
      </button>`;
  }).join('');

  root.innerHTML = `
    <header class="bar">
      <div class="bar-title">今日作业<span class="bar-sub">${dateLabel(date)} ${weekday(date)}</span></div>
      <div class="bar-spacer"></div>
      <button class="btn ghost" data-go="#/notice">班级通知</button>
      <button class="btn primary" data-go="#/display" id="btn-show">展示页</button>
      <button class="btn ghost" data-go="#/settings">设置</button>
    </header>
    <div class="grid-wrap">
      <div class="grid-subjects">${cards}</div>
    </div>
    <footer class="statusbar">
      <span>已布置 <b>${sum.subjects}</b> / ${subs.length} 科</span>
      <span>共 ${sum.items} 项</span>
      <span>今晚必交 <b>${sum.tonight}</b> 项</span>
      <span class="dim" style="margin-left:auto">点科目卡片即可布置</span>
    </footer>`;
}
