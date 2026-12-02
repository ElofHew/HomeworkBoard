/** 统一的图标：一律 24×24 的线性矢量，用 currentColor 跟着文字色走 */
export const ICONS = {
  home: '<path d="M4 11.2 12 4l8 7.2V20a1 1 0 0 1-1 1h-4.5v-6h-5v6H5a1 1 0 0 1-1-1z"/>',
  undo: '<path d="M9 7 4.5 11.5 9 16"/><path d="M4.5 11.5H14a5.5 5.5 0 0 1 0 11h-3"/>',
  trash: '<path d="M5 7h14"/><path d="M9.5 7V5.2A1.2 1.2 0 0 1 10.7 4h2.6A1.2 1.2 0 0 1 14.5 5.2V7"/><path d="M6.5 7l.9 12.1A1.2 1.2 0 0 0 8.6 20h6.8a1.2 1.2 0 0 0 1.2-1.1L17.5 7"/>',
  close: '<path d="M6 6l12 12M18 6 6 18"/>',
  zoom: '<circle cx="11" cy="11" r="6.2"/><path d="M15.6 15.6 20 20"/><path d="M8.4 11h5.2M11 8.4v5.2"/>',
  sun: '<path d="M12 3.5v2M12 18.5v2M3.5 12h2M18.5 12h2M5.9 5.9l1.4 1.4M16.7 16.7l1.4 1.4M18.1 5.9l-1.4 1.4M7.3 16.7l-1.4 1.4"/><circle cx="12" cy="12" r="3.4"/>',
  expand: '<path d="M9.5 4.5H4.5v5M14.5 4.5h5v5M14.5 19.5h5v-5M9.5 19.5h-5v-5"/>',
  lock: '<rect x="5" y="10.5" width="14" height="9.5" rx="2.2" fill="currentColor"/><path d="M8 10.5V8a4 4 0 0 1 8 0v2.5"/>',
  unlock: '<rect x="5" y="10.5" width="14" height="9.5" rx="2.2" stroke="currentColor" stroke-width="2" fill="none"/><path d="M8 10.5V8a4 4 0 0 1 7.4-2.1"/>',
  pen: '<path d="M4 20l4.2-1 9.3-9.3a2 2 0 0 0-2.8-2.8L5.4 16.2z"/>',
};

/** 生成一个图标按钮的内容（24 网格，描边风格） */
export function icon(name, size = '62%') {
  const body = ICONS[name] || '';
  if (name === 'lock') return `<svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" aria-hidden="true">${body}</svg>`;
  return `<svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${body}</svg>`;
}
