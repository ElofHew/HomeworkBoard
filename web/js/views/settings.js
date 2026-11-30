import {
  state, save, setSetting, plainText,
} from '../state.js';
import { SUBJECTS } from '../palette.js';
import { todayStr as today, dateLabel, esc } from '../util.js';
import { toast, confirmDialog } from '../ui.js';
import {
  dataDir, openDataDir, appInfo, setAutostart, snapshots,
} from '../storage.js';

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
      <span class="dim" style="font-size:.8rem">数据保存在本机数据目录</span>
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
        <div class="setting">
          <div class="setting-main">
            <div class="setting-title">开机自启</div>
            <div class="setting-desc">开机后自动缩到托盘，按 Ctrl+Alt+H 或点托盘图标随时唤起。</div>
          </div>
          <button class="switch" id="autostart" aria-label="切换开机自启"></button>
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

        <div class="setting-group-title">本机数据</div>
        <div class="setting">
          <div class="setting-main">
            <div class="setting-title">数据目录</div>
            <div class="setting-desc" id="data-path">读取中…</div>
          </div>
          <button class="btn" data-act="open-dir">打开文件夹</button>
        </div>
        <div class="setting">
          <div class="setting-main">
            <div class="setting-title">历史快照</div>
            <div class="setting-desc" id="snap-info">每天首次改动前自动留一份，最多保留 30 天。</div>
          </div>
          <button class="btn" data-act="open-snap">查看</button>
        </div>
        <div class="setting">
          <div class="setting-main">
            <div class="setting-title">复制今天的作业</div>
            <div class="setting-desc">拼成一段文字，可以直接发到班级群。</div>
          </div>
          <button class="btn" data-act="copy">复制</button>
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
            <div class="setting-title" id="about-title">班级作业板</div>
            <div class="setting-desc">本机应用，不联网、不上传任何数据。数据直接以 JSON 文件存在数据目录里，可以直接拷贝备份。</div>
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

  dataDir().then((p) => {
    const el = root.querySelector('#data-path');
    if (el && p) el.textContent = p;
  });

  appInfo().then((info) => {
    if (!info) return;
    const btn = root.querySelector('#autostart');
    if (btn) btn.classList.toggle('on', !!info.autostart);
    const title = root.querySelector('#about-title');
    if (title) title.textContent = `班级作业板 v${info.version}`;
  });

  snapshots().then((list) => {
    const el = root.querySelector('#snap-info');
    if (!el) return;
    el.textContent = list && list.length
      ? `已保留 ${list.length} 份，最近一份 ${list[0].name.replace('board-', '').replace('.json', '')}`
      : '每天首次改动前自动留一份，最多保留 30 天。';
  });
}

export function onClick(e) {
  const themeBtn = e.target.closest('[data-seg="theme"] [data-theme]');
  if (themeBtn) {
    setSetting('theme', themeBtn.dataset.theme);
    // 原地改选中态即可，整页重绘会把滚动位置顶回页首
    rootEl.querySelectorAll('[data-seg="theme"] [data-theme]')
      .forEach((b) => b.classList.toggle('on', b === themeBtn));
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
    sw.classList.toggle('on', list.includes(id));
    return;
  }

  const autoBtn = e.target.closest('#autostart');
  if (autoBtn) {
    const next = !autoBtn.classList.contains('on');
    setAutostart(next).then((ok) => {
      autoBtn.classList.toggle('on', !!ok);
      toast(ok ? '已开启开机自启' : '已关闭开机自启');
    });
    return;
  }

  const act = e.target.closest('[data-act]')?.dataset.act;
  if (act === 'open-dir' || act === 'open-snap') {
    openDataDir().then((p) => toast(p ? '已打开数据目录' : '打开失败'));
  } else if (act === 'copy') {
    const text = plainText(today());
    copyText(text).then((ok) => toast(ok ? '已复制，可以粘到群里' : '复制失败，请手动选择'));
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
