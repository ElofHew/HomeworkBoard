/**
 * 把某一天的作业画成一张 PNG，方便直接发到群里。
 * 纯 canvas，不引第三方库；文字按宽度自动折行。
 */
import { assignmentOf, getDay, enabledSubjects, itemMarks, marks as markList, types as typeList, estimateOn, isReadMode } from './state.js';
import { dateLabel, weekday, dueText } from './util.js';
import { estimateMinutes } from './compose.js';

const W = 1200;
const PAD = 64;

function cssVar(name) {
  return getComputedStyle(document.documentElement).getPropertyValue(name).trim() || '#000';
}

export function drawDay(date) {
  const read = isReadMode();
  const day = getDay(date);
  const subs = enabledSubjects()
    .map((s) => ({ s, a: assignmentOf(date, s.id) }))
    .filter((x) => x.a && x.a.items.length);

  const canvas = document.createElement('canvas');
  const ctx = canvas.getContext('2d');
  const font = (size, weight = 400) => `${weight} ${size}px "Microsoft YaHei", system-ui, sans-serif`;
  const maxText = W - PAD * 2 - 40;

  // 先量高度：标题 + 每科的科目行与条目行（含折行）
  let h = PAD + 70;
  const rows = [];
  for (const { s, a } of subs) {
    rows.push({ kind: 'subject', text: `${s.name}　${a.items.length} 项` });
    h += 52;
    for (const it of a.items) {
      const text = `· ${it.text}`;
      ctx.font = font(26);
      const lines = wrap(ctx, text, maxText);
      rows.push({ kind: 'item', text, lines });
      h += lines.length * 38 + 34;
    }
    h += 30;
  }
  h += PAD + (subs.length ? 0 : 80);

  canvas.width = W * 2;
  canvas.height = Math.max(400, h) * 2;
  ctx.scale(2, 2);

  ctx.fillStyle = cssVar('--bg');
  ctx.fillRect(0, 0, W, canvas.height / 2);

  let y = PAD;
  ctx.fillStyle = cssVar('--text');
  ctx.font = font(44, 600);
  ctx.textBaseline = 'top';
  ctx.fillText(read ? '今日早读' : '今日作业', PAD, y);
  ctx.fillStyle = cssVar('--text-3');
  ctx.font = font(24);
  ctx.fillText(`${dateLabel(date)} ${weekday(date)}`, PAD, y + 56);
  y += 110;

  ctx.fillStyle = cssVar('--line');
  ctx.fillRect(PAD, y, W - PAD * 2, 2);
  y += 26;

  if (!subs.length) {
    ctx.fillStyle = cssVar('--text-3');
    ctx.font = font(28);
    ctx.fillText(read ? '这一天还没有早读任务' : '这一天还没有布置作业', PAD, y + 20);
  }

  for (const { s, a } of subs) {
    ctx.fillStyle = cssVar('--text');
    ctx.font = font(32, 600);
    ctx.fillText(`${s.name}`, PAD, y);
    ctx.fillStyle = cssVar('--text-3');
    ctx.font = font(22);
    const total = a.items.reduce((n, it) => n + (it.minutes ?? estimateMinutes(it.text, it.type)), 0);
    ctx.fillText(`${a.items.length} 项${estimateOn() && total ? ` · 约 ${total} 分` : ''}`, PAD + 110, y + 6);
    y += 48;

    for (const it of a.items) {
      ctx.fillStyle = cssVar('--text');
      ctx.font = font(26);
      const lines = wrap(ctx, `· ${it.text}`, maxText);
      for (const line of lines) { ctx.fillText(line, PAD + 8, y); y += 38; }
      const tags = [
        dueText(it.due, it.slot, date),
        ...itemMarks(it).map((id) => markList().find((m) => m.id === id)?.name || ''),
        typeList().find((t) => t.id === it.type)?.name || '',
      ].filter(Boolean);
      ctx.fillStyle = cssVar('--text-3');
      ctx.font = font(20);
      ctx.fillText(tags.join(' · '), PAD + 30, y + 2);
      y += 30;
    }
    y += 26;
  }

  const name = `${read ? 'read' : 'homework'}-${date}.png`;
  return { name, blob: dataURLToBytes(canvas.toDataURL('image/png')) };
}

function wrap(ctx, text, max) {
  if (ctx.measureText(text).width <= max) return [text];
  const out = [];
  let line = '';
  for (const ch of text) {
    if (ctx.measureText(line + ch).width > max) { out.push(line); line = ch; }
    else line += ch;
  }
  if (line) out.push(line);
  return out;
}

function dataURLToBytes(url) {
  const bin = atob(url.split(',')[1]);
  const arr = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i += 1) arr[i] = bin.charCodeAt(i);
  return arr;
}

/** 同一天的 HTML 版本，直接能发到群里打开 */
export function buildDayHTML(date) {
  const read = isReadMode();
  const day = getDay(date);
  const subs = enabledSubjects()
    .map((s) => ({ s, a: assignmentOf(date, s.id) }))
    .filter((x) => x.a && x.a.items.length);

  const blocks = subs.map(({ s, a }) => `
    <section>
      <h2>${escHtml(s.name)}<span>${a.items.length} 项</span></h2>
      <ul>
        ${a.items.map((it) => `<li>${escHtml(it.text)}<em>${escHtml(dueText(it.due, it.slot, date))}</em></li>`).join('')}
      </ul>
    </section>`).join('');

  return `<!doctype html>
<html lang="zh-CN"><head><meta charset="utf-8">
<title>${escHtml(dateLabel(date))} ${read ? '早读' : '作业'}</title>
<style>
  body { margin: 0; padding: 40px 32px; background: #F4F3EF; color: #23252B;
         font-family: "Microsoft YaHei", system-ui, sans-serif; }
  h1 { font-size: 30px; margin: 0 0 4px; }
  .sub { color: #7A7F8A; margin-bottom: 24px; }
  section { background: #fff; border-radius: 12px; padding: 16px 20px; margin-bottom: 12px;
            box-shadow: 0 1px 2px rgba(0,0,0,.06); }
  h2 { font-size: 20px; margin: 0 0 8px; display: flex; gap: 8px; align-items: baseline; }
  h2 span { font-size: 13px; color: #7A7F8A; font-weight: 400; }
  ul { margin: 0; padding-left: 20px; line-height: 1.7; }
  em { font-style: normal; color: #7A7F8A; font-size: 13px; margin-left: 8px; }
</style></head>
<body>
  <h1>${read ? '今日早读' : '今日作业'}</h1>
  <div class="sub">${escHtml(dateLabel(date))} ${escHtml(weekday(date))}</div>
  ${blocks || `<p class="sub">这一天还没有${read ? '早读任务' : '布置作业'}</p>`}
</body></html>`;
}

function escHtml(v) {
  return String(v == null ? '' : v)
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

/** 统计页导出：概览卡 + 各科累计条形图，发家长群用 */
export function drawStats({ title = '作业统计', subtitle = '', cards = [], rows = [] }) {
  const canvas = document.createElement('canvas');
  const ctx = canvas.getContext('2d');
  const font = (size, weight = 400) => `${weight} ${size}px "Microsoft YaHei", system-ui, sans-serif`;
  const top = PAD;
  const rowH = 44;
  const h = top + 96 + 92 + rows.length * rowH + PAD + 24;

  canvas.width = W * 2;
  canvas.height = Math.max(420, h) * 2;
  ctx.scale(2, 2);
  ctx.fillStyle = cssVar('--bg');
  ctx.fillRect(0, 0, W, canvas.height / 2);
  ctx.textBaseline = 'top';

  let y = top;
  ctx.fillStyle = cssVar('--text');
  ctx.font = font(44, 600);
  ctx.fillText(title, PAD, y);
  ctx.fillStyle = cssVar('--text-3');
  ctx.font = font(24);
  ctx.fillText(subtitle, PAD, y + 56);
  y += 112;

  const gap = 16;
  const cw = (W - PAD * 2 - gap * 3) / 4;
  cards.slice(0, 4).forEach((c, i) => {
    const x = PAD + i * (cw + gap);
    ctx.fillStyle = cssVar('--surface');
    ctx.beginPath();
    ctx.roundRect(x, y, cw, 78, 14);
    ctx.fill();
    ctx.fillStyle = cssVar('--text');
    ctx.font = font(34, 600);
    ctx.fillText(String(c.value), x + 18, y + 12);
    ctx.fillStyle = cssVar('--text-3');
    ctx.font = font(20);
    ctx.fillText(String(c.label), x + 18, y + 50);
  });
  y += 108;

  const max = Math.max(1, ...rows.map((r) => Number(r.value) || 0));
  rows.forEach((r) => {
    ctx.fillStyle = cssVar('--text');
    ctx.font = font(25);
    ctx.fillText(String(r.name), PAD, y + 2);
    const barX = PAD + 150;
    const barW = W - PAD * 2 - 150 - 120;
    ctx.fillStyle = cssVar('--surface-3');
    ctx.beginPath();
    ctx.roundRect(barX, y + 7, barW, 18, 9);
    ctx.fill();
    ctx.fillStyle = cssVar('--accent');
    ctx.beginPath();
    ctx.roundRect(barX, y + 7, Math.max(2, (barW * (Number(r.value) || 0)) / max), 18, 9);
    ctx.fill();
    ctx.fillStyle = cssVar('--text-3');
    ctx.font = font(21);
    ctx.fillText(String(r.text || r.value), barX + barW + 16, y + 4);
    y += rowH;
  });

  const name = `stats-${subtitle.replace(/[^\d-]/g, '') || 'export'}.png`;
  return { name, blob: dataURLToBytes(canvas.toDataURL('image/png')) };
}
