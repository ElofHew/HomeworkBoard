/* 主页骨架：数据都算好再传进来，这里只管排版 */
export function homeTpl(p) {
  return `
    <header class="bar">
      <div class="bar-title">作业板<span class="bar-sub">${p.dateSub}</span></div>
      <div class="bar-spacer"></div>
      <button class="head-ico" data-act="theme" title="切换深浅色">${p.themeIcon}</button>
      <button class="head-ico" data-go="#/notice" title="班级通知">${p.bell}</button>
      <button class="head-ico" data-go="#/settings" title="设置">${p.gear}</button>
      <button class="btn primary" data-go="#/display" id="btn-show">展示</button>
    </header>
    <div class="grid-wrap">
      ${p.noticeCard}
      <div class="grid-subjects">${p.cards}</div>
    </div>
    <footer class="statusbar">
      <button class="foot-btn" data-go="#/week">${p.i.calendar}<span>本周</span></button>
      <button class="foot-btn" data-go="#/stats">${p.i.chart}<span>统计</span></button>
      <div class="export-wrap">
        <button class="foot-btn" data-act="export">${p.i.export}<span>导出</span></button>
        <div class="export-menu" id="export-menu" hidden>
          <button data-export="img">${p.i.image}<span>图片</span></button>
          <button data-export="html">${p.i.code}<span>HTML</span></button>
          <button data-export="text">${p.i.text}<span>文字</span></button>
        </div>
      </div>
      <span>共 <b>${p.sum.items}</b> 项</span>
      <span>今日必交 <b>${p.sum.tonight}</b> 项</span>
      <div class="day-bar">${p.dayBar}</div>
    </footer>`;
}
