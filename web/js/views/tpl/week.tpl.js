/* 周视图骨架：一周七列，列出每天各科条数和必交数；底栏与主页一致 */
export function weekTpl(p) {
  return `
    <header class="bar">
      <button class="bar-ico" data-go="#/" title="返回">${p.icon('back', '1.15em')}</button>
      <div class="bar-title">${p.title}<span class="bar-sub">${p.range}</span></div>
      <div class="bar-spacer"></div>
    </header>
    <div class="week-wrap">
      <div class="week-grid">${p.columns}</div>
    </div>
    ${p.foot}`;
}
