/* 统计页骨架 */
export function statsTpl(p) {
  return `
    <header class="bar">
      <button class="bar-ico" data-go="#/" title="返回">${p.icon('back', '1.15em')}</button>
      <div class="bar-title">作业统计<span class="bar-sub">${p.range}</span></div>
      <div class="bar-spacer"></div>
    </header>
    <div class="stats-wrap">
      <div class="stats-cards">${p.cards}</div>
      <div class="stats-block">
        <div class="stats-title">最近 14 天每日总量</div>
        <div class="stats-bars">${p.daily}</div>
      </div>
      <div class="stats-block">
        <div class="stats-title">各科累计</div>
        <div class="stats-subject">${p.subjects}</div>
      </div>
    </div>`;
}
