/* 通知页骨架 */
export function noticeTpl(p) {
  return `
    <header class="bar">
      <button class="btn ghost" data-go="#/">← 返回</button>
      <div class="bar-title">班级通知<span class="bar-sub">${p.dateSub}</span></div>
      <div class="bar-spacer"></div>
      <button class="btn ghost" data-act="tpl-edit">预设</button>
      <button class="btn" data-act="add-notice">＋ 添加一条</button>
      <button class="btn primary" data-act="save">保存并展示</button>
    </header>
    <div class="page-narrow">
      <div class="narrow-inner">
        <div id="notice-list">${p.rows}</div>
        <div class="tpl-list">${p.templates}</div>
      </div>
    </div>`;
}
