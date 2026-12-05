/* 通知页骨架 */
export function noticeTpl(p) {
  return `
    <header class="bar">
      <button class="bar-ico" data-go="#/" title="返回">${p.icon('back', '1.15em')}</button>
      <div class="bar-title">班级通知<span class="bar-sub">${p.dateSub}</span></div>
      <div class="bar-spacer"></div>
      <button class="btn ghost with-ico" data-act="tpl-edit" id="tpl-toggle">${p.icon('pen', '1em')}<span>编辑</span></button>
      <button class="btn" data-act="add-notice">＋ 添加一条</button>
      <button class="btn ghost with-ico" data-act="save">${p.icon('save', '1em')}<span>保存</span></button>
      <button class="btn primary with-ico" data-act="save-show">${p.icon('screen', '1em')}<span>去展示</span></button>
    </header>
    <div class="page-narrow">
      <div class="narrow-inner">
        <div id="notice-list">${p.rows}</div>
        <div class="tpl-list" id="tpl-list">${p.templates}</div>
      </div>
    </div>`;
}
