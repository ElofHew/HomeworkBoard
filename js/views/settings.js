import {
  state, save, setSetting, exportJSON, importJSON, plainText,
} from '../state.js';
import { SUBJECTS } from '../palette.js';
import { todayStr as today, dateLabel, esc } from '../util.js';
import { toast, confirmDialog } from '../ui.js';

let rootEl = null;

export function render(root) {
  rootEl = root;
  const s = state().settings;
  const enabled = new Set(s.enabled);

  root.innerHTML = `
    <header class="bar">
      <button class="btn ghost" data-go="#/">← 返回</button>
      <div class="bar-title">设置</div>
      <div class="bar-spacer"></div>
      <span class="dim" style="font-size:.8rem">数据保存在本机浏览器</span>
    </header>

    <div class="page-narrow">
      <div class="narrow-inner">

        <div class="setting-group-title">外观</div>
        <div class="setting">
          <div class="setting-main">
            <div class="setting-title">主题</div>
            <div class="setting-desc">晚自习时用深色，屏幕不会太刺眼。</div>
          </div>
          <div class="seg" data-seg="theme">
            <button data-theme="light" class="${s.theme === 'dark' ? '' : 'on'}">浅色</button>
            <button data-theme="dark" class="${s.theme === 'dark' ? 'on' : ''}">深色</button>
          </div>
        </div>

        <div class="setting-group-title">展示屏</div>
        <div class="setting">
          <div class="setting-main">
            <div class="setting-title">退出展示的密码</div>
            <div class="setting-desc">防止同学在展示模式下乱点。留空表示不设密码。</div>
          </div>
          <input class="due-date" id="pin" inputmode="numeric" maxlength="6" value="${esc(s.pin)}"
                 style="width:6rem;text-align:center;font-size:1.05rem;min-height:2.6rem">
        </div>

        <div class="setting-group-title">科目（取消勾选的科目不会出现在编辑台和展示屏）</div>
        ${SUBJECTS.map((sub) => `
          <div class="setting">
            <div class="setting-main">
              <div class="setting-title">${esc(sub.name)}</div>
            </div>
            <button class="switch ${enabled.has(sub.id) ? 'on' : ''}" data-subject="${sub.id}"
                    aria-label="切换 ${esc(sub.name)}"></button>
          </div>`).join('')}

        <div class="setting-group-title">数据</div>
        <div class="setting">
          <div class="setting-main">
            <div class="setting-title">复制今天的作业</div>
            <div class="setting-desc">拼成一段文字，可以直接发到班级群。</div>
          </div>
          <button class="btn" data-act="copy">复制</button>
        </div>
        <div class="setting">
          <div class="setting-main">
            <div class="setting-title">导出备份</div>
            <div class="setting-desc">下载一个 JSON 文件。换电脑、重装系统前请先导出。</div>
          </div>
          <button class="btn" data-act="export">导出</button>
        </div>
        <div class="setting">
          <div class="setting-main">
            <div class="setting-title">导入备份</div>
            <div class="setting-desc">会用文件内容覆盖当前全部数据，操作前建议先导出一份。</div>
          </div>
          <button class="btn" data-act="import">选择文件</button>
          <input type="file" id="file" accept=".json,application/json" hidden>
        </div>
        <div class="setting">
          <div class="setting-main">
            <div class="setting-title" style="color:var(--danger)">清空今天的作业</div>
            <div class="setting-desc">只删 ${dateLabel(today())} 这一天，历史记录不受影响。</div>
          </div>
          <button class="btn danger" data-act="wipe">清空</button>
        </div>

        <div class="setting-group-title">关于</div>
        <div class="setting">
          <div class="setting-main">
            <div class="setting-title">班级作业板 v1.0</div>
            <div class="setting-desc">纯本地网页，不联网、不上传任何数据。数据存在这台电脑的浏览器里，清理浏览器数据会丢失，请定期导出备份。</div>
          </div>
        </div>

      </div>
    </div>`;

  const pin = root.querySelector('#pin');
  pin.addEventListener('change', () => {
    const v = (pin.value || '').replace(/\D/g, '').slice(0, 6);
    pin.value = v;
    setSetting('pin', v);
    toast(v ? '密码已更新' : '已取消密码');
  });

  const file = root.querySelector('#file');
  file.addEventListener('change', async () => {
    const f = file.files && file.files[0];
    if (!f) return;
    const text = await f.text();
    const ok = await confirmDialog({
      title: '用备份覆盖当前数据？',
      message: '当前所有作业和通知会被文件内容替换，无法撤销。',
      okText: '覆盖',
      danger: true,
    });
    if (!ok) { file.value = ''; return; }
    try {
      importJSON(text);
      toast('导入成功');
      render(rootEl);
    } catch (err) {
      toast('导入失败：文件格式不对');
      file.value = '';
    }
  });
}

export function onClick(e) {
  const themeBtn = e.target.closest('[data-seg="theme"] [data-theme]');
  if (themeBtn) {
    setSetting('theme', themeBtn.dataset.theme);
    render(rootEl);
    return;
  }

  const sw = e.target.closest('[data-subject]');
  if (sw) {
    const id = sw.dataset.subject;
    const list = state().settings.enabled.slice();
    const i = list.indexOf(id);
    if (i >= 0) {
      if (list.length <= 1) { toast('至少保留一个科目'); return; }
      list.splice(i, 1);
    } else {
      list.push(id);
    }
    state().settings.enabled = SUBJECTS.map((s) => s.id).filter((x) => list.includes(x));
    save();
    render(rootEl);
    return;
  }

  const act = e.target.closest('[data-act]')?.dataset.act;
  if (act === 'copy') {
    const text = plainText(today());
    copyText(text).then((ok) => toast(ok ? '已复制，可以粘到群里' : '复制失败，请手动选择'));
  } else if (act === 'export') {
    const blob = new Blob([exportJSON()], { type: 'application/json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `作业备份-${today()}.json`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 2000);
    toast('已下载备份文件');
  } else if (act === 'import') {
    rootEl.querySelector('#file').click();
  } else if (act === 'wipe') {
    confirmDialog({
      title: '清空今天的全部作业？',
      message: '这一天的科目作业和通知都会被删除，历史记录不受影响。',
      okText: '清空',
      danger: true,
    }).then((ok) => {
      if (!ok) return;
      delete state().days[today()];
      save();
      toast('已清空今天');
    });
  }
}

async function copyText(text) {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch (err) {
    try {
      const ta = document.createElement('textarea');
      ta.value = text;
      ta.style.position = 'fixed';
      ta.style.opacity = '0';
      document.body.appendChild(ta);
      ta.select();
      const ok = document.execCommand('copy');
      ta.remove();
      return ok;
    } catch (e2) {
      return false;
    }
  }
}
