/**
 * 背景图选择器：设置里「外观 → 背景」和「展示页 → 独立图片」共用。
 * 弹窗里只显示等尺寸缩略图（不显示文件名），点一下选中、底部「应用」生效；
 * 「编辑」后每张右上角出现红叉可删除；列表末尾的虚线「添加」再导入一张。
 */
import { listBackgrounds, loadBackground, pickBackground, deleteBackground } from '../storage.js';
import { state, save, applyBackground, applyDisplayBackground } from '../state.js';
import { openModal, toast } from '../ui.js';
import { icon } from '../icons.js';
import { esc } from '../util.js';

/** 缩略图缓存：文件名 → 小图 data URL，避免每次开弹窗都重新读原图 */
const thumbs = new Map();

/** 把原图缩到 360px 宽再进 DOM，30 张全尺寸图会把内存撑得很难看 */
function shrink(url, maxW = 360) {
  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => {
      const k = Math.min(1, maxW / (img.width || 1));
      const c = document.createElement('canvas');
      c.width = Math.max(1, Math.round(img.width * k));
      c.height = Math.max(1, Math.round(img.height * k));
      c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
      resolve(c.toDataURL('image/jpeg', 0.72));
    };
    img.onerror = () => resolve('');
    img.src = url;
  });
}

async function thumbOf(name) {
  if (thumbs.has(name)) return thumbs.get(name);
  const url = await loadBackground(name);
  const small = url ? await shrink(url) : '';
  thumbs.set(name, small);
  return small;
}

/** 删掉的正好是被引用的那张：把设置里的指向清掉，免得留个死文件名 */
function clearRefs(name) {
  const s = state().settings;
  let touched = false;
  if (s.background?.image === name) {
    s.background.image = '';
    if (s.background.kind === 'image') s.background.kind = 'color';
    touched = true;
  }
  if (s.display?.bgImage === name) {
    s.display.bgImage = '';
    if (s.display.bgMode === 'image') s.display.bgMode = 'follow';
    touched = true;
  }
  if (touched) {
    save();
    applyBackground();
    applyDisplayBackground();
  }
  return touched;
}

/**
 * @param {{ title?: string, current?: string, onApply: (name: string) => void }} opt
 */
export function openBgPicker({ title = '背景图', current = '', onApply }) {
  let files = [];
  let selected = current || '';
  let editing = false;
  let token = 0;

  openModal(
    `<h3>${esc(title)}</h3>
     <div class="bg-grid" id="bg-grid"><div class="bg-empty dim">读取中…</div></div>
     <div class="modal-actions">
       <button class="btn ghost" data-k="edit">编辑</button>
       <span class="bar-spacer"></span>
       <button class="btn ghost" data-k="cancel">取消</button>
       <button class="btn primary" data-k="ok">应用</button>
     </div>`,
    (box, close) => {
      box.classList.add('wide');
      const grid = box.querySelector('#bg-grid');
      const editBtn = box.querySelector('[data-k="edit"]');

      const paint = () => {
        const mine = token;
        const cells = files.map((f) => `<div class="bg-cell${f.name === selected ? ' on' : ''}" data-bg="${esc(f.name)}" role="button">
            ${editing ? `<button class="bg-x" data-bg-del="${esc(f.name)}" title="删掉这张">×</button>` : ''}
          </div>`).join('');
        const add = `<button class="bg-cell bg-add" data-bg-add title="导入一张新图片">${icon('plus', '1.5em')}<span>添加</span></button>`;
        grid.innerHTML = (files.length ? cells : '<div class="bg-empty dim">还没有背景图，点下面的「添加」导入一张</div>') + add;

        // 缩略图一张一张补，避免一次性把几十张原图读进内存
        files.forEach(async (f) => {
          const url = await thumbOf(f.name);
          if (mine !== token) return;
          const cell = grid.querySelector(`[data-bg="${CSS.escape(f.name)}"]`);
          if (cell && url) cell.style.backgroundImage = `url("${url}")`;
        });
      };

      const reload = async (keepSelected) => {
        token += 1;
        const list = await listBackgrounds();
        files = (list || []).slice().sort((a, b) => (b.stamp || 0) - (a.stamp || 0));
        if (!keepSelected && !files.some((f) => f.name === selected)) selected = '';
        paint();
      };

      reload(true);

      grid.addEventListener('click', async (e) => {
        // 叉号在缩略图里面，必须先判，否则会被选中逻辑吃掉
        const del = e.target.closest('[data-bg-del]');
        if (del) {
          e.stopPropagation();
          const name = del.dataset.bgDel;
          await deleteBackground(name);
          thumbs.delete(name);
          if (selected === name) selected = '';
          const used = clearRefs(name);
          await reload(true);
          if (used) toast('这张正在用，已经改回纯色');
          return;
        }
        if (e.target.closest('[data-bg-add]')) {
          const name = await pickBackground();
          if (!name) { toast('已取消'); return; }
          selected = name;
          await reload(true);
          toast('已导入，点「应用」换上');
          return;
        }
        const cell = e.target.closest('[data-bg]');
        if (!cell) return;
        selected = cell.dataset.bg;
        grid.querySelectorAll('[data-bg]').forEach((c) => c.classList.toggle('on', c === cell));
      });

      editBtn.onclick = () => {
        editing = !editing;
        editBtn.textContent = editing ? '完成' : '编辑';
        paint();
      };
      box.querySelector('[data-k="cancel"]').onclick = () => close();
      box.querySelector('[data-k="ok"]').onclick = () => {
        if (!selected) { toast('先点一张图'); return; }
        close();
        onApply(selected);
      };
    }
  );
}
