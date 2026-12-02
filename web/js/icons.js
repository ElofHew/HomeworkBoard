/** 统一的图标：24 网格线稿，统一用 currentColor */
export const ICONS = {
  home: '<path d="M3.5 11.2 12 4l8.5 7.2"/><path d="M5.5 9.8V19a1 1 0 0 0 1 1H10v-5.5h4V20h3.5a1 1 0 0 0 1-1V9.8"/>',
  undo: '<path d="M9.5 6.5 4 11l5.5 4.5"/><path d="M4 11h9.5a5.5 5.5 0 0 1 0 11H10"/>',
  trash: '<path d="M4.5 7h15"/><path d="M9.5 7V5.3c0-.7.6-1.3 1.3-1.3h2.4c.7 0 1.3.6 1.3 1.3V7"/><path d="M6.5 7 7.4 19.2c0 .6.6 1.1 1.2 1.1h6.8c.6 0 1.2-.5 1.2-1.1L17.5 7"/><path d="M10.5 10.5v6M13.5 10.5v6"/>',
  close: '<path d="M6.5 6.5l11 11M17.5 6.5l-11 11"/>',
  zoom: '<circle cx="10.8" cy="10.8" r="6.3"/><path d="M15.4 15.4 20 20"/><path d="M8.2 10.8h5.2M10.8 8.2v5.2"/>',
  sun: '<circle cx="12" cy="12" r="4"/><path d="M12 2.8v2.2M12 19v2.2M2.8 12H5M19 12h2.2M5.5 5.5 7 7M17 17l1.5 1.5M18.5 5.5 17 7M7 17l-1.5 1.5"/>',
  expand: '<path d="M9.5 4.5H4.5v5M14.5 4.5h5v5M14.5 19.5h5v-5M9.5 19.5h-4.5v-5"/>',
  lock: '<rect x="4.8" y="10.5" width="14.4" height="9.2" rx="2.2"/><path d="M8.2 10.5V7.8a3.8 3.8 0 0 1 7.6 0v2.7"/><path d="M12 14v2.2"/>',
  unlock: '<rect x="4.8" y="10.5" width="14.4" height="9.2" rx="2.2"/><path d="M8.2 10.5V7.8a3.8 3.8 0 0 1 7.2-1.5"/><path d="M12 14v2.2"/>',
  bell: '<path d="M6.5 9.5a5.5 5.5 0 0 1 11 0c0 3.2.7 4.6 1.6 5.6H4.9c.9-1 1.6-2.4 1.6-5.6z"/><path d="M10 18.5a2 2 0 0 0 4 0"/>',
  pen: '<path d="M4.5 19.5l4.4-.9L19 8.5a2.12 2.12 0 0 0-3-3L5.4 15.1z"/><path d="M14.5 7 17 9.5"/>',
};

/** 生成图标：统一描边，个别实心细节在自身标 fill */
export function icon(name, size = '62%') {
  const body = ICONS[name] || '';
  return `<svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" `
    + `stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" `
    + `aria-hidden="true">${body}</svg>`;
}
