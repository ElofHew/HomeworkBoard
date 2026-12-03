/* 主页骨架：数据都算好再传进来，这里只管排版 */
export function homeTpl(p) {
  return `
    <header class="bar">
      <div class="bar-title">作业板<span class="bar-sub">${p.dateSub}</span></div>
      <div class="bar-spacer"></div>
      <button class="head-ico" data-go="#/notice" title="班级通知">${p.bell}</button>
      <button class="head-ico" data-go="#/settings" title="设置">${p.gear}</button>
      <button class="btn primary" data-go="#/display" id="btn-show">展示</button>
    </header>
    <div class="grid-wrap">
      ${p.noticeCard}
      <div class="grid-subjects">${p.cards}</div>
    </div>
    <footer class="statusbar">
      <button class="link-btn" data-go="#/week">本周</button>
      <button class="link-btn" data-go="#/stats">统计</button>
      <button class="link-btn" data-act="export-img">导图</button>
      <span>共 <b>${p.sum.items}</b> 项</span>
      <span>今日必交 <b>${p.sum.tonight}</b> 项</span>
      <div class="day-bar">${p.dayBar}</div>
    </footer>`;
}
