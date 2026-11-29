import { load, applyTheme } from './state.js';
import { goFullscreen } from './ui.js';
import * as home from './views/home.js';
import * as subject from './views/subject.js';
import * as display from './views/display.js';
import * as notice from './views/notice.js';
import * as settings from './views/settings.js';

const root = document.getElementById('app');
let current = null;

load();
applyTheme();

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
}

document.addEventListener('click', (e) => {
  const go = e.target.closest('[data-go]');
  if (!go) return;
  const target = go.dataset.go;
  if (target === '#/display') goFullscreen();
  if (location.hash === target) render();
  else location.hash = target;
});

window.addEventListener('hashchange', render);

window.addEventListener('storage', (e) => {
  if (e.key !== 'homework-board') return;
  const a = document.activeElement;
  if (a && (a.tagName === 'INPUT' || a.tagName === 'TEXTAREA')) return;
  load();
  applyTheme();
  render();
});

render();
