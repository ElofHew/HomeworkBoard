/* 统计页骨架：底栏与主页一致 */
export function statsTpl(p) {
  return `
    <header class="bar">
      <button class="bar-ico" data-go="#/" title="返回">${p.icon('back', '1.15em')}</button>
      <div class="bar-title">${p.title}<span class="bar-sub">${p.range}</span></div>
      <div class="bar-spacer"></div>
    </header>
    <div class="stats-wrap">
      <div class="stats-toolbar">
        <div class="seg" data-seg="kind">${p.kindSeg}</div>
        <span class="toolbar-label">范围</span>
        <div class="seg" data-seg="range">${p.rangeSeg}</div>
        <span class="toolbar-label">排序</span>
        <div class="seg" data-seg="sort">${p.sortSeg}</div>
        <span class="bar-spacer"></span>
        <button class="btn small with-ico" data-act="png">${p.icon('image', '1em')}<span>导出图片</span></button>
        <button class="btn small with-ico" data-act="csv">${p.icon('download', '1em')}<span>导出 CSV</span></button>
      </div>
      <div id="stats-body">${p.body}</div>
    </div>
    ${p.foot}`;
}
