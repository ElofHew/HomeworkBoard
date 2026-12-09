/* 布置页骨架：预览、积木区、右侧列表都作为成品 HTML 传入 */
export function subjectTpl(p) {
  return `
    <header class="bar">
      <button class="bar-ico" data-go="#/" title="返回">${p.icon('back', '1.15em')}</button>
      <div class="bar-title" style="color:${p.accent}">${p.name}<span class="bar-sub">${p.dateSub}</span></div>
      <div class="bar-spacer"></div>
      <button class="btn ghost with-ico" data-act="tpl" title="作业模板">${p.icon('calendar', '1em')}<span>模板</span></button>
      <button class="btn ghost with-ico" data-go="#/" title="回到主页">${p.icon('check', '1.05em')}<span>完成</span></button>
      <button class="btn primary with-ico" data-go="#/display">${p.icon('screen', '1.05em')}<span>去展示</span></button>
    </header>

    <div class="composer">
      <section class="pane pane-compose">
        <div class="preview${p.editing ? ' is-editing' : ''}">
          <span class="preview-label">${p.editing ? '编辑中<button class="preview-cancel" data-act="cancel-edit">取消</button>' : '预览'}</span>
          <div class="preview-text" id="pv">${p.preview}</div>
        </div>

        <div id="build-area">
          <div class="chip-stack" id="chip-stack">${p.chips}</div>

          <div class="range-dock" id="range-dock">
            <div class="build-tools">
              <button class="mini icon" data-act="undo" title="撤回一块">${p.icon('undo', '58%')}</button>
              <button class="mini icon" data-act="clear" title="清除这一句">${p.icon('trash', '58%')}</button>
              <button class="mini icon" data-act="move-left" title="选中块左移" disabled>${p.icon('left', '58%')}</button>
              <button class="mini icon" data-act="move-right" title="选中块右移" disabled>${p.icon('right', '58%')}</button>
              <button class="mini icon with-label" data-act="custom" title="临时加一块">${p.icon('pen', '1.05em')}<span>临时加一块</span></button>
              <button class="mini icon" data-act="preset-add" title="添加预设块">${p.icon('plus', '58%')}</button>
              <button class="mini icon${p.presetDel ? ' on' : ''}" data-act="preset-del" title="删除预设块">${p.icon('minus', '58%')}</button>
            </div>
            ${p.range}
          </div>
          <div class="numpad-wrap" id="np">${p.numpad}</div>
        </div>

        <div id="manual-area" hidden>
          <textarea class="notice-input" id="manual-input" maxlength="${p.maxChars}" placeholder="例如：背诵《赤壁赋》全文，明天早读默写第一段">${p.manualText}</textarea>
        </div>

        <button class="big-add" id="btn-add" data-act="add">
          ${p.editing ? p.icon('save', '1.1em') : ''}<span>${p.editing ? '保存修改' : '加入这一条'}</span>
        </button>
      </section>

      <aside class="side">
        <div class="list-wrap">
          <div class="list-head">
            <span>已布置 <b id="cnt">0</b> 项</span>
            <span style="display:flex;align-items:center;gap:.5rem">
              ${p.editing ? '编辑中' : ''}
              <button class="btn small" data-act="batch">${p.batchMode ? '退出批量' : '批量'}</button>
            </span>
          </div>
          <div class="list" id="list">${p.list}</div>
        </div>

        <div class="flags">
          <div class="flag-line" style="justify-content:space-between">
            <div class="seg" data-mode>
              <button data-mode="build" class="${p.manual ? '' : 'on'}">拼句子</button>
              <button data-mode="manual" class="${p.manual ? 'on' : ''}">直接写</button>
            </div>
          </div>
          <div id="flags-body">${p.flags}</div>
        </div>
      </aside>
    </div>`;
}
