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
  gear: '<circle cx="12" cy="12" r="3.1"/><path d="M19.4 14.4a1.6 1.6 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.6 1.6 0 0 0-1.8-.3 1.6 1.6 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.6 1.6 0 0 0-1-1.5 1.6 1.6 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.6 1.6 0 0 0 .3-1.8 1.6 1.6 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.6 1.6 0 0 0 1.5-1 1.6 1.6 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.6 1.6 0 0 0 1.8.3H9a1.6 1.6 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.6 1.6 0 0 0 1 1.5 1.6 1.6 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.6 1.6 0 0 0-.3 1.8V9a1.6 1.6 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.6 1.6 0 0 0-1.5 1z"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  minus: '<path d="M5 12h14"/>',
  check: '<path d="M5 12.5 9.5 17 19 7"/>',
  back: '<path d="M14.5 5.5 8 12l6.5 6.5"/><path d="M8 12h11"/>',
  save: '<path d="M5 4.8h10.2L19 8.6V19a.8.8 0 0 1-.8.8H5.8A.8.8 0 0 1 5 19z"/><path d="M8.5 4.8v4.4h6.2V4.8"/><path d="M8.5 19v-4.6h7V19"/>',
  moon: '<path d="M20 14.5A8.2 8.2 0 0 1 9.5 4a8.4 8.4 0 1 0 10.5 10.5z"/>',
  calendar: '<rect x="4.2" y="5.5" width="15.6" height="14.5" rx="2"/><path d="M4.2 10h15.6M8.5 3.5v3.5M15.5 3.5v3.5"/>',
  chart: '<path d="M4.5 19.5h15"/><path d="M7.5 19.5v-6M12 19.5V7.5M16.5 19.5v-9"/>',
  export: '<path d="M12 15V4.5"/><path d="M8.5 8 12 4.5 15.5 8"/><path d="M5 14v4.5a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1V14"/>',
  image: '<rect x="4" y="5" width="16" height="14" rx="2"/><circle cx="9" cy="10" r="1.4"/><path d="m4.8 17.5 4.4-4.2 3.3 3.1 3.2-2.9 3.5 3.2"/>',
  code: '<path d="M9.5 7.5 4.5 12l5 4.5"/><path d="M14.5 7.5 19.5 12l-5 4.5"/>',
  text: '<path d="M5 6.5h14"/><path d="M5 11h14"/><path d="M5 15.5h9"/>',
  download: '<path d="M12 4.5V15"/><path d="M8.5 11.5 12 15l3.5-3.5"/><path d="M5 14v4.5a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1V14"/>',
  upload: '<path d="M12 15V4.5"/><path d="M8.5 8 12 4.5 15.5 8"/><path d="M5 14v4.5a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1V14"/>',
  backspace: '<path d="M9 6.5h9.5a1.5 1.5 0 0 1 1.5 1.5v8a1.5 1.5 0 0 1-1.5 1.5H9L3.5 12z"/><path d="m11.5 9.5 5 5M16.5 9.5l-5 5"/>',
  grip: '<circle cx="9" cy="7" r="1"/><circle cx="15" cy="7" r="1"/><circle cx="9" cy="12" r="1"/><circle cx="15" cy="12" r="1"/><circle cx="9" cy="17" r="1"/><circle cx="15" cy="17" r="1"/>',
  pen: '<path d="M4.5 19.5l4.4-.9L19 8.5a2.12 2.12 0 0 0-3-3L5.4 15.1z"/><path d="M14.5 7 17 9.5"/>',
};

/** 生成图标：统一描边，个别实心细节在自身标 fill */
export function icon(name, size = '62%') {
  const body = ICONS[name] || '';
  return `<svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" `
    + `stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" `
    + `aria-hidden="true">${body}</svg>`;
}
