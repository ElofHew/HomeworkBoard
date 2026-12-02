/* 主页骨架：数据都算好再传进来，这里只管排版 */
export function homeTpl(p) {
  return `
    <header class="bar">
      <div class="bar-title">作业板<span class="bar-sub">${p.dateSub}</span></div>
      <div class="bar-spacer"></div>
      <button class="btn notice-btn" data-go="#/notice">${p.bell}<span>班级通知</span></button>
      <button class="btn primary" data-go="#/display" id="btn-show">展示页</button>
      <button class="btn ghost" data-go="#/settings">设置</button>
    </header>
    <div class="grid-wrap">
      <div class="grid-subjects">${p.cards}</div>
    </div>
    <footer class="statusbar">
      <span>共 <b>${p.sum.items}</b> 项</span>
      <span>今晚必交 <b>${p.sum.tonight}</b> 项</span>
      <div class="day-bar">${p.dayBar}</div>
    </footer>`;
}
