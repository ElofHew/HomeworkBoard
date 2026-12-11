/* 展示页骨架 */
export function displayTpl(p) {
  return `
    <div class="view-display${p.locked ? ' is-locked' : ''}${p.compact ? ' compact' : ''}${p.readMode ? ' is-read' : ''}${p.classic ? ' is-classic' : ''}" style="${p.style}">
      <header class="dsp-head">
        <div class="dsp-date">${p.dateLabel}<small>${p.weekday}</small></div>
        <div style="flex:1"></div>
        ${p.clock}
        <div class="dsp-controls" id="dsp-controls">${p.controls}${p.layoutMenu}</div>
      </header>
      ${p.quote}
      ${p.noticeTop}
      ${p.tonight}
      ${p.board}
      ${p.noticeBottom}
      ${p.countdown}
      <footer class="dsp-foot">
        <span>共 ${p.sum.subjects} 科 · ${p.sum.items} 项</span>
        ${p.minutes ? `<span>预计 ${p.minutes} 分钟</span>` : ''}
        ${p.sum.tonight ? `<span class="foot-hot">${p.hotLabel} ${p.sum.tonight} 项</span>` : `<span>今天没有${p.readMode ? '要检查的早读任务' : '必交作业'}</span>`}
        ${p.modeBar}
      </footer>
    </div>`;
}

/* 右上角按钮：锁定时只剩主题和锁；经典样式下不给切主题 */
export function displayControls(p) {
  return `${p.showTheme === false ? '' : `<button class="lock-btn" data-act="theme" title="切换主题">${p.icon(p.theme === 'dark' ? 'sun' : 'moon')}</button>`}
        ${p.locked ? '' : `${p.showLayout === false ? '' : `<button class="lock-btn" data-act="layout" title="布局">${p.icon('grid')}</button>`}
        <button class="lock-btn" data-act="zoom" title="字号">${p.icon('zoom')}</button>
        <button class="lock-btn" data-act="fs" title="全屏">${p.icon('expand')}</button>
        <button class="lock-btn" data-act="home" title="返回主页">${p.icon('home')}</button>`}
        <button class="lock-btn" data-act="lock" title="${p.locked ? '解锁' : '锁定'}">${p.icon(p.locked ? 'unlock' : 'lock')}</button>`;
}
