/* 主页骨架：数据都算好再传进来，这里只管排版 */
export function homeTpl(p) {
  return `
    <header class="bar">
      <div class="bar-title">作业板<span class="bar-sub">${p.dateSub}</span></div>
      <div class="bar-spacer"></div>
      <button class="head-ico" data-act="theme" title="切换深浅色">${p.themeIcon}</button>
      <button class="head-ico" data-go="#/notice" title="班级通知">${p.bell}</button>
      <button class="head-ico" data-act="help" title="使用说明">${p.help}</button>
      <button class="head-ico" data-go="#/settings" title="设置">${p.gear}</button>
      <button class="btn primary with-ico" data-go="#/display" id="btn-show">${p.screen}<span>展示</span></button>
    </header>
    <div class="grid-wrap">
      ${p.noticeCard}
      <div class="grid-subjects">${p.cards}</div>
    </div>
    ${p.showMode ? `<div class="mode-bar">
      <div class="seg">
        <button data-mode="homework" class="${p.readMode ? '' : 'on'}">作业</button>
        <button data-mode="read" class="${p.readMode ? 'on' : ''}">早读</button>
      </div>
    </div>` : ''}
    ${p.foot}`;
}
