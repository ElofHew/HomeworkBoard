/* 周视图骨架：一周七列，列出每天各科条数和必交数；底栏与主页一致 */
export function weekTpl(p) {
  return `
    <header class="bar">
      <button class="bar-ico" data-go="#/" title="返回">${p.icon('back', '1.15em')}</button>
      <div class="bar-title">本周作业<span class="bar-sub">${p.range}</span></div>
      <div class="bar-spacer"></div>
      <span class="dim" style="font-size:.8rem">点某一天切过去</span>
    </header>
    <div class="week-wrap">
      <div class="week-grid">${p.columns}</div>
    </div>
    ${p.foot}`;
}
