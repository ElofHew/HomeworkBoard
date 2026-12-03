/**
 * 把某一天的作业画成一张 PNG，方便直接发到群里。
 * 纯 canvas，不引第三方库；文字按宽度自动折行。
 */
import { getDay, enabledSubjects, itemMarks, marks as markList, types as typeList, estimateOn } from './state.js';
import { dateLabel, weekday, dueText } from './util.js';
import { estimateMinutes } from './compose.js';

const W = 1200;
const PAD = 64;

function cssVar(name) {
  return getComputedStyle(document.documentElement).getPropertyValue(name).trim() || '#000';
}

export function drawDay(date) {
  const day = getDay(date);
  const subs = enabledSubjects()
    .map((s) => ({ s, a: day.assignments.find((x) => x.subjectId === s.id) }))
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
      h += lines.length * 38 + 6;
    }
    h += 18;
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
  ctx.fillText('今日作业', PAD, y);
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
    ctx.fillText('这一天还没有布置作业', PAD, y + 20);
  }

  for (const { s, a } of subs) {
    ctx.fillStyle = cssVar('--text');
    ctx.font = font(32, 600);
    ctx.fillText(`${s.name}`, PAD, y);
    ctx.fillStyle = cssVar('--text-3');
    ctx.font = font(22);
    const total = a.items.reduce((n, it) => n + (it.minutes || estimateMinutes(it.text, it.type)), 0);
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
      ctx.fillText(tags.join(' · '), PAD + 30, y - 4);
      y += 14;
    }
    y += 10;
  }

  const name = `homework-${date}.png`;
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
