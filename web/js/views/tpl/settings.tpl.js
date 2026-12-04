/* 设置页骨架：左侧分区导航 + 右侧面板 */
export function settingsTpl(p) {
  return `
    <header class="bar">
      <button class="bar-ico" data-go="#/" title="返回">${p.icon('back', '1.15em')}</button>
      <div class="bar-title">设置</div>
      <div class="bar-spacer"></div>
      <input class="set-search" id="set-search" placeholder="搜索设置项">
      <span class="dim" style="font-size:.8rem">改动即时保存</span>
    </header>
    <div class="set-shell">
      <nav class="set-nav">${p.nav}</nav>
      <div class="set-body" id="set-body">${p.panes}</div>
    </div>`;
}
