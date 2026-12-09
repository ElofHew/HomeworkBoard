import { load, applyTheme, setViewDate, viewDate } from './state.js';
import { todayStr } from './util.js';
import { maybeShowWelcome } from './help.js';
import { startAutoCheck } from './update.js';
import { init as initStorage, getLoadIssue, openDataDir, flush } from './storage.js';
import { confirmDialog } from './ui.js';
import * as home from './views/home.js';
import * as subject from './views/subject.js';
import * as display from './views/display.js';
import * as notice from './views/notice.js';
import * as settings from './views/settings.js';
import * as week from './views/week.js';
import * as stats from './views/stats.js';

const root = document.getElementById('app');
let current = null;
let viewEnterTimer = 0;

/**
 * WebView2 会记住输入框里以前打过字，下次聚焦弹一个「建议框」。
 * 教室里加块、加模板时这个框很碍事，统一关掉。
 */
function killAutofill(scope) {
  const list = scope.querySelectorAll ? scope.querySelectorAll('input, textarea') : [];
  for (const el of list) {
    if (el.getAttribute('autocomplete') === 'off') continue;
    el.setAttribute('autocomplete', 'off');
    el.setAttribute('spellcheck', 'false');
    el.setAttribute('autocorrect', 'off');
    el.setAttribute('autocapitalize', 'off');
  }
}

// 弹窗里的输入框是后来插进 DOM 的，聚焦时再兜一次
document.addEventListener('focusin', (e) => {
  const t = e.target;
  if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA') && t.getAttribute('autocomplete') !== 'off') {
    killAutofill({ querySelectorAll: () => [t] });
  }
}, true);

/**
 * 教室场景：整页右键菜单和 Ctrl+P 打印都关掉；输入框里保留右键（选字、粘贴）。
 * Ctrl+R 刷新、Ctrl +/-/0 缩放照常交给 WebView。
 */
function isEditable(el) {
  return !!el && (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA' || el.isContentEditable);
}

document.addEventListener('contextmenu', (e) => {
  if (!isEditable(e.target)) e.preventDefault();
}, true);

document.addEventListener('keydown', (e) => {
  if ((e.ctrlKey || e.metaKey) && !e.shiftKey && !e.altKey && (e.key === 'p' || e.key === 'P')) {
    e.preventDefault();
    e.stopPropagation();
  }
}, true);

function parseRoute() {
  const raw = location.hash.replace(/^#/, '');
  if (!raw || raw === '/') return { name: 'home' };
  if (raw === '/display') return { name: 'display' };
  if (raw === '/notice') return { name: 'notice' };
  if (raw === '/settings') return { name: 'settings' };
  if (raw === '/week') return { name: 'week' };
  if (raw === '/stats') return { name: 'stats' };
  if (raw.startsWith('/s/')) return { name: 'subject', id: raw.slice(3) };
  return { name: 'home' };
}

function render() {
  const route = parseRoute();

  if (current && current.destroy) current.destroy();
  // 半高模式的临时展开层只在编辑器页有效，切页就收掉
  document.querySelectorAll('.half-layer').forEach((el) => el.remove());
  delete document.documentElement.dataset.halfPeek;
  root.onclick = null;
  window.scrollTo(0, 0);

  switch (route.name) {
    case 'subject':
      subject.init(route.id);
      subject.render(root);
      current = subject;
      break;
    case 'display':
      display.render(root);
      current = display;
      break;
    case 'notice':
      notice.init();
      notice.render(root);
      current = notice;
      break;
    case 'settings':
      settings.render(root);
      current = settings;
      break;
    case 'week':
      week.render(root);
      current = week;
      break;
    case 'stats':
      stats.render(root);
      current = stats;
      break;
    default:
      home.render(root);
      current = home;
  }

  root.onclick = (e) => {
    if (current && current.onClick) current.onClick(e);
  };
  // 设置页大量输入框靠委托写回配置
  const onEdit = (e) => {
    if (current && current.onInput) current.onInput(e);
  };
  root.oninput = onEdit;
  root.onchange = onEdit;

  // 半高模式只作用于编辑器页
  root.classList.toggle('is-subject', route.name === 'subject');
  killAutofill(root);

  // 每次切页重放一次入场动效
  root.classList.remove('view-enter');
  void root.offsetWidth;
  root.classList.add('view-enter');
  // 动画只放一次：留在类上会让后续局部重绘（如点条目编辑）重新播一遍
  clearTimeout(viewEnterTimer);
  viewEnterTimer = setTimeout(() => root.classList.remove('view-enter'), 420);
}

document.addEventListener('click', (e) => {
  const go = e.target.closest('[data-go]');
  if (!go) return;
  const target = go.dataset.go;
  if (location.hash === target) render();
  else location.hash = target;
});

// Esc 也能收回半高模式的临时展开
document.addEventListener('keydown', (e) => {
  if (e.key !== 'Escape' || !document.documentElement.dataset.halfPeek) return;
  delete document.documentElement.dataset.halfPeek;
});

// 自动深浅色：由 applyTheme() 内部按下一个切换点定时，不再每分钟空跑

// 跨天：把「正在看的那天」收回今天，否则第二天早上首页还停在昨天
let dayStamp = todayStr();
setInterval(() => {
  const now = todayStr();
  if (now === dayStamp) return;
  dayStamp = now;
  if (viewDate() !== now) {
    setViewDate(null);
    render();
  }
}, 30000);

window.addEventListener('hashchange', () => {
  render();
  flush();
});

(async () => {
  await initStorage();
  load();
  applyTheme();
  render();
  const issue = getLoadIssue();
  if (issue) {
    // 数据文件还在，只是格式不对；先说明情况，再给一个打开数据目录的入口
    const what = issue.kind === 'schema' ? '数据格式不匹配' : '数据文件读取失败';
    setTimeout(() => {
      confirmDialog({
        title: what,
        message: '原文件已保留在数据目录，程序现在使用默认设置。可以先打开数据目录查看或备份。',
        okText: '打开数据目录',
        cancelText: '先看看',
      }).then((ok) => { if (ok) openDataDir(); });
    }, 500);
  } else {
    // 迎新说明放在首屏之后，避免和渲染抢时间
    maybeShowWelcome();
  }
  // 启动后延迟几秒查一次更新，别和首屏抢时间
  startAutoCheck();
})();
