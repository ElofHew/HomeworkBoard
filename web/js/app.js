import { load, applyTheme } from './state.js';
import { goFullscreen } from './ui.js';
import { init as initStorage, flush } from './storage.js';
import * as home from './views/home.js';
import * as subject from './views/subject.js';
import * as display from './views/display.js';
import * as notice from './views/notice.js';
import * as settings from './views/settings.js';

const root = document.getElementById('app');
let current = null;
function parseRoute() {
  const raw = location.hash.replace(/^#/, '');
  if (!raw || raw === '/') return { name: 'home' };
  if (raw === '/display') return { name: 'display' };
  if (raw === '/notice') return { name: 'notice' };
  if (raw === '/settings') return { name: 'settings' };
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

  // 每次切页重放一次入场动效
  root.classList.remove('view-enter');
  void root.offsetWidth;
  root.classList.add('view-enter');
}

document.addEventListener('click', (e) => {
  const go = e.target.closest('[data-go]');
  if (!go) return;
  const target = go.dataset.go;
  if (target === '#/display') goFullscreen();
  if (location.hash === target) render();
  else location.hash = target;
});

// Esc 也能收回半高模式的临时展开
document.addEventListener('keydown', (e) => {
  if (e.key !== 'Escape' || !document.documentElement.dataset.halfPeek) return;
  delete document.documentElement.dataset.halfPeek;
});

window.addEventListener('hashchange', () => {
  render();
  flush();
});

(async () => {
  await initStorage();
  load();
  applyTheme();
  render();
})();
