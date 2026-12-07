import { openModal, toast } from './ui.js';
import { state, setSetting } from './state.js';

const core = window.__TAURI__?.core;

/** 打开独立帮助窗口；窗口已存在时由原生侧提到前台 */
export async function openHelp() {
  const theme = document.documentElement.dataset.theme === 'dark' ? 'dark' : 'light';
  if (!core) {
    window.open('help/index.html', '_blank', 'noopener');
    return;
  }
  try {
    // 帮助窗口和主界面同源，用同一个主题键同步深浅色
    try { localStorage.setItem('hwb-help-theme', theme); } catch {}
    await core.invoke('open_help', { theme });
  } catch {
    toast('帮助窗口打开失败');
  }
}

function markWelcomeSeen() {
  const s = state();
  if (!s?.settings?.ui || s.settings.ui.welcomeSeen !== false) return;
  setSetting('ui', { ...s.settings.ui, welcomeSeen: true });
}

/** 数据里没有 welcomeSeen 记录时，启动后展示一次迎新说明 */
export function maybeShowWelcome() {
  const s = state();
  if (!s || s.settings?.ui?.welcomeSeen !== false) return;

  setTimeout(() => {
    if (s.settings.ui.welcomeSeen !== false) return;
    openModal(
      `<div class="welcome">
         <div class="welcome-kicker">班级作业板 · Stable 2.0</div>
         <h3>第一次使用，先认识一下</h3>
         <p>这个窗口可以放在教室大屏上。课代表布置作业，班长写通知，全班切到展示页就能看到。</p>
         <ul class="welcome-list">
           <li>首页点科目卡片，用积木拼出作业。</li>
           <li>右上角「展示」给全班看，点条目可以标记完成。</li>
           <li>「班级通知」离开时自动保存。</li>
           <li>设置 → 关于 → 使用说明书，随时查完整操作。</li>
         </ul>
         <div class="modal-actions">
           <button class="btn ghost" data-k="later">先自己看看</button>
           <button class="btn primary" data-k="help">打开使用说明书</button>
         </div>
       </div>`,
      (box, close) => {
        const finish = (open) => {
          markWelcomeSeen();
          close();
          if (open) setTimeout(openHelp, 80);
        };
        box.querySelector('[data-k="later"]').onclick = () => finish(false);
        box.querySelector('[data-k="help"]').onclick = () => finish(true);
        const mask = box.parentElement;
        if (mask) {
          mask.addEventListener('click', (e) => {
            if (e.target === mask) markWelcomeSeen();
          });
        }
      }
    );
  }, 500);
}
