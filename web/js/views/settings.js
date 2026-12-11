import {
  state, save, setSetting, subjects, editor, applyColors, applyUi, applyTheme,
  applyBackground, applyDisplayBackground, fontAvailable, noticeTemplates, saveNoticeTemplates,
  isBuiltinPreset, isBuiltinItem, isBuiltinCat, clone,
} from '../state.js';
import {
  RAMPS, RAMP_NAMES, RAMP_LABELS,
  DEFAULT_ACTIONS, DEFAULT_MATERIALS, DEFAULT_ADDITIONAL, DEFAULT_EXTRAS, DEFAULT_CATS,
  DEFAULT_PREFIXES, DEFAULT_TYPES, DEFAULT_MARKS, DEFAULT_COLORS, DEFAULT_MINUTES, LIMITS,
} from '../palette.js';
import { todayStr as today, dateLabel, esc, uid } from '../util.js';
import { toast, confirmDialog, openModal, setPinFlow } from '../ui.js';
import { icon } from '../icons.js';
import { settingsTpl } from './tpl/settings.tpl.js';
import {
  dataDir, openDataDir, appInfo, setAutostart, snapshots, backups, restoreBackupFile,
  dataStats, exportBackup, clearAll, dropPending, restoreSnapshotFile,
  exportDataZip, importDataZip, setHotkey, openUrl, markDay, saveExport, openExports,
} from '../storage.js';
import { openBgPicker } from './bgpicker.js';
import { enrollYear, quoteCats, catCount, catById, poolSize } from '../read.js';
import { checkUpdate, vercodeOf, vernameOf, currentSource, sourceInfo } from '../update.js';
import { openHelp } from '../help.js';

/** 作者的 GitHub 头像；每次打开设置页都重新取一次 */
const AVATAR_URL = 'https://avatars.githubusercontent.com/u/178002520?v=4';
const AVATAR_TIMEOUT = 10000;

/**
 * 关于页头像：先摆默认图标，10 秒内图片加载出来就换成真头像，
 * 加载失败或超时本次就一直是默认图标。
 */
function mountAvatar() {
  const box = rootEl?.querySelector('#about-avatar');
  if (!box) return;
  box.innerHTML = icon('avatar', '100%');

  const img = new Image();
  let settled = false;
  const timer = setTimeout(() => {
    if (settled) return;
    settled = true;
    img.src = '';
  }, AVATAR_TIMEOUT);

  img.onload = () => {
    if (settled) return;
    settled = true;
    clearTimeout(timer);
    img.className = 'about-avatar-img';
    box.innerHTML = '';
    box.appendChild(img);
  };
  img.onerror = () => {
    if (settled) return;
    settled = true;
    clearTimeout(timer);
  };
  img.src = AVATAR_URL;
}

let rootEl = null;
let section = 'personal';
let pinVisible = false;

/* ---------- 小组件 ---------- */

function group(title, hint, body) {
  return `<div class="egroup">
    <div class="egroup-title">${esc(title)}${hint ? `<span class="dim">${esc(hint)}</span>` : ''}</div>
    ${body}
  </div>`;
}

function chipListEditor(key, list) {
  const tags = list.map((v, i) => {
    const fixed = isBuiltinPreset(key, v);
    return `<span class="etag${fixed ? ' is-builtin' : ''}">
      <button class="etag-txt" ${fixed ? 'data-fixed="1" title="内置块，不能改"' : `data-edit-list="${key}" data-edit-idx="${i}" title="点一下改字"`}>${esc(v)}</button>
      ${fixed ? '' : `<button class="etag-x" data-del-list="${key}" data-idx="${i}" title="删掉">×</button>`}
    </span>`;
  }).join('');
  return `<div id="ed-${key}">
      <div class="etags">${tags}</div>
      <div class="erow add">
        <input class="einput eadd" id="add-${key}" placeholder="加一块">
        <button class="btn small" data-add-list="${key}">添加</button>
      </div>
    </div>`;
}

function prefixEditor() {
  const rows = editor().prefixes.map((p, i) => `<div class="erow pfx">
      <input class="einput w-name" data-pfx="${i}" data-field="label" value="${esc(p.label)}" placeholder="显示名"
        ${isBuiltinItem('prefixes', p.id) ? 'readonly' : ''}>
      <input class="einput w-sm" data-pfx="${i}" data-field="before" value="${esc(p.before)}" placeholder="前"
        ${isBuiltinItem('prefixes', p.id) ? 'readonly' : ''}>
      <input class="einput w-sm" data-pfx="${i}" data-field="after" value="${esc(p.after)}" placeholder="后"
        ${isBuiltinItem('prefixes', p.id) ? 'readonly' : ''}>
      ${isBuiltinItem('prefixes', p.id) ? '<span class="builtin-tag">内置</span>' : `<button class="icon-btn" data-del-list="prefixes" data-idx="${i}" title="删掉">×</button>`}
    </div>`);
  return `<div class="elist" id="ed-prefixes">${rows.join('')}
    <div class="erow add">
      <button class="btn small" data-add-list="prefixes">添加范围</button>
      <span class="dim">如「第」+ 45-60 +「张」</span>
    </div>
  </div>`;
}

function minuteEditor() {
  const m = editor().minutes;
  const on = state().settings.estimateOn !== false;
  const dis = on ? '' : ' disabled';
  const rows = editor().types.map((t) => `<div class="erow pfx">
      <span class="elabel">${esc(t.name)}</span>
      <input class="einput w-sm" type="number" data-min="base.${esc(t.id)}" value="${Number(m.base?.[t.id]) || 0}"${dis}>
      <span class="dim">分钟基础值</span>
    </div>`).join('');
  return `<div class="erow pfx">
      <span class="elabel">估计</span>
      <button class="switch ${on ? 'on' : ''}" id="est-on"></button>
      <span class="dim">关掉后编辑器、列表、展示页都不再显示时间</span>
    </div>
    ${rows}
    <div class="erow pfx">
      <span class="elabel">每字</span>
      <input class="einput w-sm" type="number" step="0.05" data-min="perChar" value="${m.perChar}"${dis}>
      <span class="dim">分钟／字</span>
    </div>
    <div class="erow pfx">
      <span class="elabel">取整</span>
      <input class="einput w-sm" type="number" data-min="step" value="${m.step}"${dis}>
      <span class="dim">分钟</span>
      <span class="elabel">上限</span>
      <input class="einput w-sm" type="number" data-min="max" value="${m.max}"${dis}>
      <span class="dim">分钟</span>
    </div>`;
}

function colorEditor() {
  const c = editor().colors;
  const items = [
    ['action', '行为'], ['material', '材料'], ['extra', '补充'], ['range', '范围'], ['custom', '自定义'],
  ];
  return items.map(([key, label]) => `<div class="erow pfx">
      <span class="elabel">${label}</span>
      <input type="color" class="ecolor" data-color="${key}" value="${esc(c[key])}">
      <span class="dim">${esc(c[key])}</span>
    </div>`).join('');
}

function subjectRows() {
  const rows = subjects().map((s) => `<div class="erow pfx">
      <input class="einput w-name" data-subj="${esc(s.id)}" data-field="name" value="${esc(s.name)}"
        ${s.builtin ? 'readonly title="内置科目，不能改名"' : ''}>
      <select class="esel" data-subj="${esc(s.id)}" data-field="ramp" title="预设色（选了会清掉自定义色）">
        ${RAMP_NAMES.map((r) => `<option value="${r}" ${s.ramp === r ? 'selected' : ''}>${RAMP_LABELS[r]}</option>`).join('')}
      </select>
      <input type="color" class="ecolor" data-subj-color="${esc(s.id)}"
        value="${esc(s.color || rampHex(RAMPS[s.ramp] || RAMPS.gray))}" title="自定义标记色">
      <button class="switch ${s.on ? 'on' : ''}" data-subj-toggle="${esc(s.id)}" title="在展示页和编辑台显示"></button>
      ${s.builtin
        ? '<span class="builtin-tag" title="内置项，只能停用不能删">内置</span>'
        : `<button class="icon-btn" data-subj-del="${esc(s.id)}" title="删掉">×</button>`}
    </div>`);
  return rows.join('');
}

/* ---------- 分区 ---------- */

const ACCENTS = [
  ['#185FA5', '深海蓝'],
  ['#2E7D53', '松林绿'],
  ['#B7791F', '暖阳黄'],
  ['#6C5CE7', '星夜紫'],
  ['#B03A5B', '胭脂红'],
  ['#3F4B57', '石墨灰'],
  ['#FB7299', '哔哩粉'],
];

/** 个性化：原来「外观」+「界面」里所有跟长相有关的项，按「主题 → 颜色 → 背景 → 字体 → 缩放」排 */
function personalSection() {
  const s = state().settings;
  const u = s.ui;
  const bg = s.background || {};
  return `
    ${group('主题', '', `
      <div class="setting">
        <div class="setting-main">
          <div class="setting-title">按时间段自动切换</div>
        </div>
        <button class="switch ${s.autoTheme?.on ? 'on' : ''}" id="auto-theme"></button>
      </div>
      <div class="erow pfx">
        <span class="elabel">浅色从</span>
        <input type="time" class="einput w-name" data-auto="lightFrom" value="${esc(s.autoTheme?.lightFrom || '07:00')}">
        <span class="elabel">深色从</span>
        <input type="time" class="einput w-name" data-auto="darkFrom" value="${esc(s.autoTheme?.darkFrom || '19:00')}">
        <span class="elabel" style="margin-left:auto">手动切换</span>
        <div class="seg" data-seg="theme">
          <button data-set-theme="light" class="${s.theme === 'dark' ? '' : 'on'}">浅色</button>
          <button data-set-theme="dark" class="${s.theme === 'dark' ? 'on' : ''}">深色</button>
        </div>
      </div>`)}
    ${group('主题色', '', `
      <div class="erow pfx">
        ${ACCENTS.map(([c, name]) => `<button class="swatch ${String(u.accent).toLowerCase() === c.toLowerCase() ? 'on' : ''}"
          data-accent="${c}" style="--sw:${c}" title="${name}"></button>`).join('')}
        <input type="color" class="ecolor" data-ui="accent" value="${esc(u.accent || '#185FA5')}">
      </div>`)}
    ${group('背景', '图片最多留 30 张', `
      <div class="erow pfx">
        <div class="seg" data-seg="bgkind">
          <button data-bg-kind="color" class="${bg.kind === 'image' ? '' : 'on'}">纯色</button>
          <button data-bg-kind="image" class="${bg.kind === 'image' ? 'on' : ''}">图片</button>
        </div>
        <span class="elabel">底色</span>
        <input type="color" class="ecolor" data-bg="color" value="${esc(bg.color || themeBg())}">
      </div>
      <div class="erow pfx">
        <span class="elabel">图片</span>
        <button class="btn small" data-act="bg-pick">管理背景图…</button>
        <span class="dim" style="flex:1">${bg.image ? '已选' : '未选'}</span>
        ${bg.image ? '<button class="icon-btn" data-act="bg-clear" title="清除图片">×</button>' : ''}
      </div>
      <div class="erow pfx">
        <span class="elabel">显示方式</span>
        <div class="seg" data-seg="bgfit">
          ${[['cover', '填充'], ['fill', '拉伸'], ['contain', '适应']].map(([v, n]) =>
    `<button data-bg-fit="${v}" class="${(bg.fit || 'cover') === v ? 'on' : ''}">${n}</button>`).join('')}
        </div>
      </div>`)}
    ${group('毛玻璃', '', `
      <div class="setting">
        <div class="setting-main">
          <div class="setting-title">启用毛玻璃</div>
        </div>
        <button class="switch ${u.glass?.on ? 'on' : ''}" id="glass-on"></button>
      </div>
      <div class="erow pfx">
        <span class="elabel">程度</span>
        <input type="range" min="0" max="30" step="1" value="${Number(u.glass?.blur) || 14}" data-glass="blur" class="erange">
        <b id="glass-val">${Math.round(Number(u.glass?.blur) || 14)}</b>
      </div>`)}
    ${group('字体', '', `
      <div class="erow pfx">
        <input class="einput" id="font-name" value="${esc(u.font || '')}" placeholder="字体名">
        <button class="btn small" data-act="font-apply">应用</button>
        <button class="btn small" data-act="font-reset">恢复默认</button>
      </div>
      <div class="dim" style="font-size:.8rem">当前：${u.font ? esc(u.font) : '默认字体'}</div>`)}
    ${group('缩放', '', `
      <div class="erow pfx">
        <span class="elabel">整体</span>
        <input type="range" min="0.8" max="1.3" step="0.05" value="${Number(u.scale) || 1}" data-ui="scale" class="erange">
        <b id="ui-scale-val">${Math.round((Number(u.scale) || 1) * 100)}%</b>
        <button class="btn small" data-ui-reset="scale">回到 100%</button>
      </div>
      <div class="erow pfx">
        <span class="elabel">文字</span>
        <input type="range" min="0.9" max="1.3" step="0.05" value="${Number(u.text) || 1}" data-ui="text" class="erange">
        <b id="ui-text-val">${Math.round((Number(u.text) || 1) * 100)}%</b>
        <button class="btn small" data-ui-reset="text">回到 100%</button>
      </div>
      <div class="erow pfx">
        <span class="elabel">字号自适应</span>
        <button class="switch ${u.optimize === false ? '' : 'on'}" id="opt-scale"></button>
      </div>`)}
    ${group('动效', '', `
      <div class="setting">
        <div class="setting-main">
          <div class="setting-title">界面过渡动画</div>
        </div>
        <button class="switch ${u.motion === false ? '' : 'on'}" id="motion-on"></button>
      </div>`)}
`;
}

function editorSection() {
  return `
    ${group('积木颜色', '', `<div class="erow-list">${colorEditor()}</div>`)}
    ${group('积木类别', '', `
      ${editor().cats.map((c) => `<div class="cat-block" id="cat-${c.id}">
        <div class="erow">
          <input class="einput w-name" data-cat-name="${c.id}" value="${esc(c.name)}"
            ${c.builtin ? 'readonly title="内置类别，不能改名"' : ''}>
          <span class="dim">${c.items.length} 块</span>
          <input type="color" class="ecolor" data-cat-color="${c.id}"
            value="${esc(catHex(c.color))}" title="类别颜色">
          ${c.builtin
            ? '<span class="builtin-tag" title="内置类别，不能删">内置</span>'
            : `<button class="icon-btn" data-cat-del="${c.id}" title="删掉这个类别">×</button>`}
        </div>
        ${chipListEditor(c.id, c.items)}
      </div>`).join('')}
      <div class="erow add">
        <input class="einput" id="new-cat" placeholder="新类别名">
        <button class="btn small" data-cat-add>添加类别</button>
      </div>`)}
    ${group('范围', '', prefixEditor())}
    ${group('用时估算', '', minuteEditor())}
    ${group('句子拼接', '', `
      <div class="setting">
        <div class="setting-main">
          <div class="setting-title">非中文字符自动加空格</div>
          <div class="setting-desc">字母或数字开头的块，前面留一个空格</div>
        </div>
        <button class="switch ${editor().spaceLatin === false ? '' : 'on'}" id="space-latin"></button>
      </div>
      <div class="erow pfx">
        <span class="elabel">应用范围</span>
        <div class="seg">
          <button data-space-scope="range" class="${editor().spaceScope === 'all' ? '' : 'on'}">仅范围块</button>
          <button data-space-scope="all" class="${editor().spaceScope === 'all' ? 'on' : ''}">所有块</button>
        </div>
      </div>`)}
    <div class="erow add">
      <button class="btn" data-act="editor-reset">恢复默认积木</button>
    </div>`;
}

function boardSection() {
  const d = state().settings.display;
  return `
    ${group('字号与背景', '', `
      <div class="erow pfx">
        <span class="elabel">字号</span>
        <input type="range" min="0.7" max="1.5" step="0.05" value="${Number(d.scale) || 1}" data-disp="scale" class="erange">
        <b id="scale-val">${Math.round((Number(d.scale) || 1) * 100)}%</b>
        <button class="btn small" data-disp-preset="0.9">小</button>
        <button class="btn small" data-disp-preset="1">标准</button>
        <button class="btn small" data-disp-preset="1.2">大</button>
        <button class="btn small" data-disp-preset="1.35">超大</button>
      </div>
      <div class="erow pfx">
        <span class="elabel">背景</span>
        <div class="seg" data-seg="dbg">
          ${[['follow', '跟随全局'], ['color', '纯色'], ['image', '独立图片']].map(([v, n]) =>
    `<button data-dbg-mode="${v}" class="${(d.bgMode || 'follow') === v ? 'on' : ''}">${n}</button>`).join('')}
        </div>
      </div>
      ${(d.bgMode || 'follow') === 'color' ? `<div class="erow pfx">
        <span class="elabel">颜色</span>
        <input type="color" class="ecolor" data-disp="bg" value="${esc(d.bg || '#14151A')}">
        <button class="btn small" data-act="bg-reset">用主题底色</button>
      </div>` : ''}
      ${(d.bgMode === 'image') ? `<div class="erow pfx">
        <span class="elabel">图片</span>
        <button class="btn small" data-act="dbg-pick">管理背景图…</button>
        <span class="dim" style="flex:1">${d.bgImage ? '已经选了一张' : '还没选'}</span>
        <div class="seg" data-seg="dbgfit">
          ${[['cover', '填充'], ['fill', '拉伸'], ['contain', '适应']].map(([v, n]) =>
    `<button data-dbg-fit="${v}" class="${(d.bgFit || 'cover') === v ? 'on' : ''}">${n}</button>`).join('')}
        </div>
      </div>` : ''}
      <div class="erow pfx">
        <span class="elabel">用时</span>
        <button class="switch ${d.showMinutes ? 'on' : ''}" data-disp-toggle="showMinutes"></button>
      </div>`)}
    ${group('显示', '', `
      <div class="erow pfx">
        <span class="elabel">全幅显示（实验性）</span>
        <button class="switch ${d.fullBleed ? 'on' : ''}" data-disp-toggle="fullBleed"></button>
        <span class="dim">所有科目并成一张大卡片</span>
      </div>
      <div class="erow pfx">
        <span class="elabel">今日必交</span>
        <button class="switch ${d.showToday === false ? '' : 'on'}" data-disp-toggle="showToday"></button>
      </div>
      <div class="erow pfx">
        <span class="elabel">跨天作业</span>
        <button class="switch ${d.showCrossDay === false ? '' : 'on'}" data-disp-toggle="showCrossDay"></button>
        <span class="dim">前几天布置、今天要交</span>
      </div>
      <div class="erow pfx">
        <span class="elabel">只看未交</span>
        <button class="switch ${d.onlyUndone ? 'on' : ''}" data-disp-toggle="onlyUndone"></button>
      </div>
      <div class="erow pfx">
        <span class="elabel">缩小标题</span>
        <button class="switch ${d.compactCards ? 'on' : ''}" data-disp-toggle="compactCards"></button>
      </div>
      <div class="erow pfx">
        <span class="elabel">自动分页</span>
        <button class="switch ${state().settings.display.showPager ? 'on' : ''}" id="pager-on"></button>
        <span class="dim">放不下时翻页</span>
      </div>
      <div class="erow pfx">
        <span class="elabel">间隔</span>
        <div class="seg" data-seg="pagersec">
          ${[[0, '关'], [10, '10s'], [15, '15s'], [20, '20s'], [30, '30s'], [60, '60s']].map(([v, n]) =>
    `<button data-pager-sec="${v}" class="${Number(d.pagerSeconds) === v ? 'on' : ''}">${n}</button>`).join('')}
        </div>
        <span class="dim">关＝手动</span>
      </div>
      <div class="erow pfx">
        <span class="elabel">时钟</span>
        <button class="switch ${state().settings.display.showClock === false ? '' : 'on'}" id="clock-on"></button>
      </div>`)}
    ${group('跨天过期', '只在指定时刻前显示', `
      ${[['', '未确定'], ['课前', '课前'], ['早晨', '早晨'], ['上午', '上午'], ['中午', '中午'], ['下午', '下午'], ['傍晚', '傍晚'], ['晚上', '晚上']].map(([key, label]) =>
    `<div class="erow pfx">
       <span class="elabel">${label}</span>
       <input type="time" class="einput w-name" data-cross-time="${key}" value="${esc((d.crossDayCutoff || {})[key] || '07:00')}">
     </div>`).join('')}`)}
    ${group('布局模式', d.fullBleed ? '全幅显示时不可用' : '', `
      <div class="erow pfx${d.fullBleed ? ' is-off' : ''}">
        <div class="seg" data-seg="layoutmode">
          ${[['auto', '自动'], ['duo', '双列'], ['left', '靠左'], ['right', '靠右'], ['trio', '三列']].map(([v, n]) =>
    `<button data-layout-mode="${v}" class="${(d.layoutMode || 'auto') === v ? 'on' : ''}">${n}</button>`).join('')}
        </div>
      </div>
      <div class="dim" style="font-size:.8rem">自动按科目数定列数；靠左＝左宽右窄。</div>`)}
    ${group('排布方式', d.fullBleed ? '全幅显示时不可用' : '手动排布可直接拖动卡片换位', `
      <div class="erow pfx${d.fullBleed ? ' is-off' : ''}">
        <div class="seg" data-seg="layout">
          <button data-layout="manual" class="${(state().settings.display.layout || 'manual') === 'manual' ? 'on' : ''}">手动排布</button>
          <button data-layout="smart" class="${state().settings.display.layout === 'smart' ? 'on' : ''}">智能排布</button>
        </div>
      </div>
      <div class="erow pfx${d.fullBleed ? ' is-off' : ''}">
        <span class="elabel">填充</span>
        <button class="switch ${state().settings.display.fill ? 'on' : ''}" id="fill-on"></button>
      </div>`)}
    ${group('退出密码', '不设则直接解锁', `
      <div class="erow pfx">
        <span class="elabel">密码</span>
        <span class="dim" id="pin-state">${state().settings.pin ? `已设置 ${pinVisible ? state().settings.pin : '●'.repeat(String(state().settings.pin).length)}` : '未设置'}</span>
        ${state().settings.pin ? `<button class="btn small" data-act="pin-show">${pinVisible ? '隐藏' : '显示'}</button>` : ''}
        <button class="btn small" data-act="pin-set">${state().settings.pin ? '修改' : '设置'}</button>
        ${state().settings.pin ? '<button class="btn small" data-act="pin-clear">清除</button>' : ''}
      </div>`)}`;
}

/** 早读：只在早读展示页上生效的几项，跟着早读模式一起用 */
function readSection() {
  const r = state().settings.read;
  const classic = (r.theme || 'follow') === 'classic';
  const gkYear = enrollYear() + 3;
  return `
    ${group('早读', '', `
      <div class="erow pfx">
        <span class="elabel">启用早读</span>
        <button class="switch ${r.on === false ? '' : 'on'}" data-read-toggle="on"></button>
        <span class="dim">关掉后不显示切换条</span>
      </div>`)}
    ${group('励志语', '每天一句，同一天不变', `
      <div class="erow pfx">
        <span class="elabel">显示励志语</span>
        <button class="switch ${r.quote ? 'on' : ''}" data-read-toggle="quote"></button>
      </div>
      <div class="erow pfx">
        <span class="elabel">增强显示</span>
        <button class="switch ${r.quoteBig ? 'on' : ''}" data-read-toggle="quoteBig"></button>
        <span class="dim">励志语字号更大</span>
      </div>`)}
    ${group('句库', `${quoteCats().reduce((n, c) => n + catCount(c), 0)} 句 · 启用 ${poolSize()}`, `
      <div class="erow-list" id="ed-quote-cats">${quoteCatRows()}</div>
      <div class="erow add">
        <input class="einput" id="new-qcat" placeholder="新类别名">
        <button class="btn small" data-act="qcat-add">添加类别</button>
      </div>`)}
    ${group('倒计时', '', `
      <div class="erow pfx">
        <span class="elabel">显示倒计时</span>
        <button class="switch ${r.countdown ? 'on' : ''}" data-read-toggle="countdown"></button>
        <span class="dim">放不下时先收它</span>
      </div>
      <div class="erow pfx">
        <span class="elabel">入学年份</span>
        <input class="einput w-sm" type="number" min="2000" max="2100" step="1"
          data-read="enrollYear" value="${Number(r.enrollYear) || ''}" placeholder="留空按当前学年">
        <span class="dim" id="read-gk">高考 ${gkYear} 年</span>
      </div>
      <div class="erow pfx">
        <span class="elabel">节日节气</span>
        <button class="switch ${r.holidays ? 'on' : ''}" data-read-toggle="holidays"></button>
      </div>
      <div class="erow pfx">
        <span class="elabel">样式</span>
        <div class="seg" data-seg="cdstyle">
          ${[['ring', '圆环'], ['bar', '进度条'], ['number', '纯数字']].map(([v, n]) =>
    `<button data-read-style="${v}" class="${(r.cdStyle || 'ring') === v ? 'on' : ''}">${n}</button>`).join('')}
        </div>
      </div>`)}
    ${group('今日检查', '', `
      <div class="erow pfx">
        <span class="elabel">顶部横幅</span>
        <button class="switch ${r.banner === false ? '' : 'on'}" data-read-toggle="banner"></button>
        <span class="dim">只数「检查」的条目</span>
      </div>`)}
    ${group('页面样式', '', `
      <div class="erow pfx">
        <span class="elabel">主题</span>
        <div class="seg" data-seg="readtheme">
          ${[['follow', '跟随全局'], ['classic', '经典样式']].map(([v, n]) =>
    `<button data-read-theme="${v}" class="${(r.theme || 'follow') === v ? 'on' : ''}">${n}</button>`).join('')}
        </div>
        <span class="dim">暖色深底 + 宋体</span>
      </div>
      <div class="erow pfx${classic ? ' is-off' : ''}">
        <span class="elabel">背景</span>
        <div class="seg" data-seg="readbg">
          ${[['follow', '跟随全局'], ['own', '独立图片']].map(([v, n]) =>
    `<button data-read-bg="${v}" class="${(r.bgMode || 'follow') === v ? 'on' : ''}"${classic ? ' disabled' : ''}>${n}</button>`).join('')}
        </div>
      </div>
      ${r.bgMode === 'own' ? `<div class="erow pfx${classic ? ' is-off' : ''}">
        <span class="elabel">图片</span>
        <button class="btn small" data-act="read-bg-pick"${classic ? ' disabled' : ''}>管理背景图…</button>
        <span class="dim" style="flex:1">${r.bgImage ? '已选' : '未选'}</span>
        <div class="seg" data-seg="readbgfit">
          ${[['cover', '填充'], ['fill', '拉伸'], ['contain', '适应']].map(([v, n]) =>
    `<button data-read-bg-fit="${v}" class="${(r.bgFit || 'cover') === v ? 'on' : ''}"${classic ? ' disabled' : ''}>${n}</button>`).join('')}
        </div>
      </div>` : ''}`)}`;
}


/** 句库分类：内置三类只能开关，自建的能改名、加句子、删掉 */
function quoteCatRows() {
  return quoteCats().map((c) => {
    const on = c.on !== false;
    const count = `<span class="dim">${catCount(c)} 句</span>`;
    const toggle = `<button class="switch ${on ? 'on' : ''}" data-qcat-toggle="${esc(c.id)}"></button>`;
    if (c.builtin) {
      return `<div class="erow" data-qcat="${esc(c.id)}">
        <span class="elabel w-name">${esc(c.name)}</span>
        ${count}
        <span style="flex:1"></span>
        ${toggle}
      </div>`;
    }
    return `<div class="erow" data-qcat="${esc(c.id)}">
      <input class="einput w-name" data-qcat-name="${esc(c.id)}" value="${esc(c.name)}">
      ${count}
      <span style="flex:1"></span>
      <button class="btn small" data-act="qcat-manage" data-qcat="${esc(c.id)}">管理</button>
      ${toggle}
      <button class="icon-btn" data-qcat-del="${esc(c.id)}" title="删掉这个类别">×</button>
    </div>`;
  }).join('');
}

/** 弹窗里的句子行 */
function quoteItemRows(cat) {
  return (cat.items || []).map((t, i) => `<div class="tpl-manage-row">
      <input class="einput" data-qitem="${i}" value="${esc(t)}">
      <button class="icon-btn" data-qitem-del="${i}" title="删掉这句">×</button>
    </div>`).join('');
}

/** 自建类别的句子管理：加、删、改，导入 / 导出 TXT */
function openQuoteCat(id) {
  const cat = catById(id);
  if (!cat || cat.builtin) return;

  const paint = (box) => {
    const host = box.querySelector('#qcat-items');
    if (host) host.innerHTML = quoteItemRows(cat);
    const tag = box.querySelector('#qcat-count');
    if (tag) tag.textContent = `${(cat.items || []).length} 句`;
  };

  const addLines = (box, raw) => {
    const have = new Set((cat.items || []).map((t) => t.trim()));
    const fresh = String(raw || '')
      .split(/\r?\n/)
      .map((t) => t.trim())
      .filter((t) => t && !have.has(t));
    if (!fresh.length) { toast('没有新句子'); return; }
    for (const t of fresh) { have.add(t); cat.items.push(t); }
    save();
    paint(box);
    toast(`加了 ${fresh.length} 句`);
  };

  openModal(
    `<h3>「${esc(cat.name)}」的句子<span class="dim" id="qcat-count" style="margin-left:.6em">${(cat.items || []).length} 句</span></h3>
     <div class="tpl-manage" id="qcat-items">${quoteItemRows(cat)}</div>
     <div class="erow add">
       <input class="einput" id="new-qitem" placeholder="加一句，回车即可">
       <button class="btn small" data-act="qitem-add">添加</button>
     </div>
     <div class="modal-actions">
       <button class="btn ghost" data-act="qitem-import">导入 TXT</button>
       <button class="btn ghost" data-act="qitem-export">导出 TXT</button>
       <button class="btn primary" data-k="ok">完成</button>
     </div>`,
    (box, close) => {
      const input = box.querySelector('#new-qitem');
      const submit = () => {
        addLines(box, input.value);
        input.value = '';
        input.focus();
      };

      box.querySelector('[data-act="qitem-add"]').onclick = submit;
      input.addEventListener('keydown', (e) => {
        if (e.key === 'Enter' && !e.isComposing) { e.preventDefault(); submit(); }
      });

      // 句子的增删改都在弹窗里就地处理
      box.addEventListener('click', (e) => {
        const del = e.target.closest('[data-qitem-del]');
        if (del) {
          cat.items.splice(Number(del.dataset.qitemDel), 1);
          save();
          paint(box);
          return;
        }
        if (e.target.closest('[data-act="qitem-import"]')) {
          const picker = document.createElement('input');
          picker.type = 'file';
          picker.accept = '.txt,text/plain';
          picker.style.display = 'none';
          picker.addEventListener('change', () => {
            const file = picker.files && picker.files[0];
            if (!file) return;
            const reader = new FileReader();
            reader.onload = () => {
              addLines(box, reader.result);
              const tag = box.querySelector('#qcat-count');
              if (tag) tag.textContent = `${(cat.items || []).length} 句`;
            };
            reader.readAsText(file, 'utf-8');
          });
          picker.click();
          return;
        }
        if (e.target.closest('[data-act="qitem-export"]')) {
          const text = (cat.items || []).join('\n');
          if (!text) { toast('这个类别还没有句子'); return; }
          saveExport(`quotes-${cat.id}.txt`, `${text}\n`).then((p) => {
            if (!p) { toast('导出失败'); return; }
            openExports();
            toast('已导出 TXT，正在打开文件夹');
          });
        }
      });

      box.addEventListener('input', (e) => {
        const el = e.target.closest('[data-qitem]');
        if (!el) return;
        const i = Number(el.dataset.qitem);
        if (!Number.isInteger(i) || i < 0 || i >= cat.items.length) return;
        cat.items[i] = el.value.trim();
        save();
      });

      // 「完成」＝关掉弹窗并刷新分区
      box.querySelector('[data-k="ok"]').onclick = () => {
        close();
        later(() => rerender(['read']));
      };

      setTimeout(() => input.focus(), 40);
    },
    // 关掉弹窗后刷新一次分区，句数和「启用 N」跟着更新
    () => later(() => rerender(['read']))
  );
}

/** 科目：首页九宫格、编辑台和展示页都用这份清单 */
function subjectsSection() {
  return `
    ${group('科目', '停用的科目不出现在编辑台和展示页', `
      <div class="erow-list" id="ed-subjects">${subjectRows()}</div>
      <div class="erow add">
        <input class="einput" id="new-subj" placeholder="新科目名">
        <button class="btn small" data-act="subj-add">添加科目</button>
      </div>`)}`;
}

/** 系统：跟窗口怎么起来、怎么叫出来有关，与界面长相无关 */
function systemSection() {
  const u = state().settings.ui;
  return `
    ${group('开机自启', '', `
      <div class="setting">
        <div class="setting-main">
          <div class="setting-title">随系统启动</div>
        </div>
        <button class="switch" id="autostart"></button>
      </div>
      <div class="erow pfx">
        <span class="elabel">启动后</span>
        <div class="seg" data-seg="startup">
          <button data-start="0" class="${u.startHidden ? '' : 'on'}">显示主页</button>
          <button data-start="1" class="${u.startHidden ? 'on' : ''}">缩到托盘</button>
        </div>
        <span class="dim">只对自启生效</span>
      </div>`)}
    ${group('快捷键', '', `
      <div class="setting">
        <div class="setting-main">
          <div class="setting-title">Ctrl + Alt + H</div>
          <div class="setting-desc">随时叫到最前面</div>
        </div>
        <button class="switch ${u.hotkey === false ? '' : 'on'}" id="hotkey-on"></button>
      </div>`)}`;
}

function noticeSection() {
  const n = state().settings.notice;
  const pos = [
    ['top', '顶部'], ['bottom', '底部'], ['none', '不显示'],
  ];
  return `
    ${group('显示位置', '', `
      <div class="erow pfx">
        <div class="seg" data-notice="pos">
          ${pos.map(([v, label]) => `<button data-notice-pos="${v}" class="${n.pos === v ? 'on' : ''}">${label}</button>`).join('')}
        </div>

      </div>`)}
    ${group('字号', '', `
      <div class="erow pfx">
        <input type="range" min="0.8" max="1.5" step="0.05" value="${Number(n.scale) || 1}" data-notice="scale" class="erange">
        <b id="notice-scale-val">${Math.round((Number(n.scale) || 1) * 100)}%</b>
        <button class="btn small" data-notice-preset="1">回到 100%</button>
      </div>`)}
    ${group('背景色', '', `
      <div class="erow pfx">
        <input type="color" class="ecolor" data-notice="bg" value="${esc(n.bg || '#E6F1FB')}">
        <button class="btn small" data-act="notice-bg-reset">用主题色</button>
      </div>`)}
    ${group('多条通知', '', `
      <div class="erow pfx">
        <span class="elabel">折叠</span>
        <button class="switch ${n.fold ? 'on' : ''}" id="notice-fold"></button>
        <span class="dim">点「还有 N 条」切换</span>
      </div>
      <div class="erow pfx">
        <span class="elabel">轮播</span>
        <button class="switch ${n.carousel ? 'on' : ''}" id="notice-carousel"></button>
      </div>
      <div class="erow pfx">
        <span class="elabel">间隔</span>
        <div class="seg" data-seg="noticecarousel">
          ${[5, 8, 12, 20].map((v) => `<button data-notice-carousel-sec="${v}" class="${Number(n.carouselSeconds) === v ? 'on' : ''}">${v}s</button>`).join('')}
        </div>
      </div>`)}
    ${group('预设管理', '与通知页共用', `
      <div class="tpl-manage" id="ntpl-manage">${noticeTplRows()}</div>`)}`;
}

function noticeTplRows() {
  const list = noticeTemplates();
  const rows = list.map((t, i) => `<div class="tpl-manage-row">
      <input class="einput" data-ntpl-idx="${i}" value="${esc(t)}">
      <button class="icon-btn" data-del-ntpl="${i}" title="删掉这条">×</button>
    </div>`);
  return `${rows.join('')}
    <div class="erow add">
      <input class="einput" id="new-ntpl" placeholder="加一条预设">
      <button class="btn small" data-add-ntpl>添加</button>
    </div>`;
}

function dataSection() {
  return `
    ${group('数据目录', '', `
      <div class="setting">
        <div class="setting-main">
          <div class="setting-title">数据概况</div>
          <div class="setting-desc" id="data-stats">统计中…</div>
        </div>
      </div>
      <div class="setting">
        <div class="setting-main">
          <div class="setting-title">本机数据</div>
          <div class="setting-desc" id="data-path">读取中…</div>
        </div>
        <button class="btn" data-act="open-dir">打开文件夹</button>
      </div>
      <div class="setting">
        <div class="setting-main">
          <div class="setting-title">历史快照</div>
          <div class="setting-desc" id="snap-info">每天首次改动前留一份。</div>
        </div>
        <button class="btn" data-act="open-snap">查看</button>
      </div>
      <div class="erow pfx">
        <span class="elabel">保留</span>
        <div class="seg" data-seg="snapkeep">
          ${[[7, '7 天'], [14, '14 天'], [30, '30 天']].map(([v, n]) =>
    `<button data-snap-keep="${v}" class="${Number(state().settings.snapshotKeep) === v ? 'on' : ''}">${n}</button>`).join('')}
        </div>

      </div>
      <div class="snap-list" id="snap-list"></div>`)}
    ${group('数据迁移', '', `
      <div class="setting">
        <div class="setting-main">
          <div class="setting-title">导出数据包</div>
        </div>
        <button class="btn" data-act="zip-export">导出 ZIP</button>
      </div>
      <div class="setting">
        <div class="setting-main">
          <div class="setting-title">从数据包恢复</div>
          <div class="setting-desc">覆盖当前数据，覆盖前自动备份</div>
        </div>
        <button class="btn" data-act="zip-import">导入 ZIP</button>
      </div>`)}
    ${group('导出与备份', '', `
      <div class="setting">
        <div class="setting-main">
          <div class="setting-title">导出备份</div>
          <div class="setting-desc">存到数据目录的 backups</div>
        </div>
        <button class="btn" data-act="export">导出</button>
      </div>
      <div class="setting">
        <div class="setting-main">
          <div class="setting-title">恢复备份</div>
          <div class="setting-desc">最近 5 份；覆盖前自动备份</div>
        </div>
        <button class="btn" data-act="refresh-backups">刷新</button>
      </div>
      <div class="snap-list" id="backup-list"><div class="dim" style="font-size:.8rem">读取中…</div></div>`)}
    ${group('危险操作', '', `
      <div class="setting">
        <div class="setting-main">
          <div class="setting-title" style="color:var(--danger)">清空今天的内容</div>
          <div class="setting-desc">作业、早读、通知一起删，只删 ${dateLabel(today())} 这一天</div>
        </div>
        <button class="btn danger" data-act="wipe">清空</button>
      </div>
      <div class="setting">
        <div class="setting-main">
          <div class="setting-title" style="color:var(--danger)">清除全部数据</div>
          <div class="setting-desc">会先自动备份</div>
        </div>
        <button class="btn danger" data-act="clear-all">清除</button>
      </div>`)}`;
}

function aboutSection() {
  return `
    ${group('版本', '', `
      <div class="setting">
        <div class="setting-main">
          <div class="setting-title" id="about-title">班级作业板</div>
          <div class="setting-desc" id="about-ver">读取中…</div>
        </div>
        <button class="btn with-ico" data-act="check-update">${icon('download', '1.1em')}<span>检测更新</span></button>
      </div>
      <div class="erow pfx">
        <span class="elabel">自动检测</span>
        <button class="switch ${state().settings.update?.auto === false ? '' : 'on'}" id="auto-update"></button>
        <span class="dim">启动后自动查一次</span>
      </div>
      <div class="erow pfx">
        <span class="elabel">更新源</span>
        <div class="seg" data-seg="updatesrc">
          <button data-update-src="github" class="${currentSource() === 'github' ? 'on' : ''}">GitHub</button>
          <button data-update-src="gitee" class="${currentSource() === 'gitee' ? 'on' : ''}">Gitee</button>
        </div>
        <span class="dim">国内建议 Gitee</span>
      </div>`)}
    ${group('帮助', '', `
      <div class="setting">
        <div class="setting-main">
          <div class="setting-title">使用说明书</div>
          <div class="setting-desc">布置作业、班级通知、展示页、数据备份的完整操作</div>
        </div>
        <button class="btn" data-act="help">打开</button>
      </div>`)}
    ${group('作者', '', `
      <div class="setting">
        <div class="about-avatar" id="about-avatar">${icon('avatar', '100%')}</div>
        <div class="setting-main">
          <div class="setting-title">ElofHew（Dan_Evan）</div>
          <div class="setting-desc">项目作者</div>
        </div>
        <div class="about-links">
          <button class="bar-ico" data-link="https://www.danevan.top/" title="个人网站">${icon('globe', '1.15em')}</button>
          <button class="bar-ico" data-link="https://blog.danevan.top/" title="个人博客">${icon('blog', '1.15em')}</button>
          <button class="bar-ico" data-link="https://github.com/ElofHew" title="GitHub 主页">${icon('github', '1.15em')}</button>
          <button class="bar-ico" data-link="https://space.bilibili.com/642688364" title="B站主页">${icon('bilibili', '1.15em')}</button>
        </div>
      </div>`)}
    ${group('项目', '', `
      <div class="setting">
        <div class="setting-main">
          <div class="setting-title">班级作业板</div>
          <div class="setting-desc about-desc">一个用于教室大屏电脑的作业展示前端项目，用于课代表布置作业并展示到大屏，也可用于班长发布班级通知。
基于 Tauri 框架，使用 Rust + 前端技术，运行时使用系统 Webview 渲染。
仅支持 Windows 10 及以上。（应该也没有教室电脑是 Mac 或 Linux 发行版吧……）</div>
        </div>
      </div>
      <div class="setting">
        <div class="setting-main">
          <div class="setting-title">开源协议</div>
          <div class="setting-desc">MIT LICENSE</div>
        </div>
      </div>
      <div class="setting">
        <div class="setting-main">
          <div class="setting-title">源码</div>
          <div class="setting-desc">${esc(sourceInfo().label)}</div>
        </div>
        <button class="btn with-ico" data-act="gh">${icon(currentSource() === 'gitee' ? 'globe' : 'github', '1.15em')}<span>${esc(sourceInfo().name)} 项目仓库</span></button>
      </div>`)}`;
}

const SECTIONS = [
  ['personal', '个性化', personalSection],
  ['editor', '编辑器', editorSection],
  ['board', '展示页', boardSection],
  ['read', '每日晨读', readSection],
  ['notice', '班级通知', noticeSection],
  ['subjects', '科目', subjectsSection],
  ['system', '系统', systemSection],
  ['data', '数据', dataSection],
  ['about', '关于', aboutSection],
];


/**
 * 搜索过滤：全分区一起搜，不只是当前分区。
 * 当前分区没有命中、别处有，就自动切过去；一个都没有就显示一句提示。
 */
function filterPane(pane, q) {
  let total = 0;
  pane.querySelectorAll('.egroup').forEach((g) => {
    const title = g.querySelector('.egroup-title')?.textContent || '';
    const groupHit = !!q && title.includes(q);
    let hit = 0;
    g.querySelectorAll('.setting, .erow').forEach((row) => {
      const ok = !q || groupHit || (row.textContent || '').includes(q);
      row.style.display = ok ? '' : 'none';
      if (ok) hit += 1;
    });
    g.style.display = (!q || hit) ? '' : 'none';
    total += hit;
  });
  return total;
}

function applySearch(q) {
  if (!rootEl) return;
  const panes = [...rootEl.querySelectorAll('[data-pane]')];
  const hits = panes.map((p) => filterPane(p, q));
  let target = section;
  if (q) {
    const firstHit = panes.find((p, i) => hits[i] > 0);
    if (firstHit) target = firstHit.dataset.pane;
    section = target;
  }
  panes.forEach((p) => { p.hidden = p.dataset.pane !== target; });
  rootEl.querySelectorAll('[data-sec]').forEach((b) => b.classList.toggle('on', b.dataset.sec === target));

  // 一个都没命中时给一句提示，别让人对着空白页发愣
  const body = rootEl.querySelector('#set-body');
  if (!body) return;
  let empty = body.querySelector('.set-empty');
  if (q && hits.every((n) => n === 0)) {
    if (!empty) {
      empty = document.createElement('div');
      empty.className = 'set-empty';
      body.prepend(empty);
    }
    empty.textContent = `没有匹配「${q}」的设置项`;
    empty.hidden = false;
  } else if (empty) {
    empty.hidden = true;
  }
}

/* ---------- 渲染 ---------- */

export function render(root) {
  rootEl = root;
  const body = SECTIONS.map(([id, , fn]) => (
    `<section class="set-pane" data-pane="${id}" ${id === section ? '' : 'hidden'}>${fn()}</section>`
  )).join('');

  const nav = SECTIONS
    .map(([id, name]) => `<button data-sec="${id}" class="${id === section ? 'on' : ''}">${name}</button>`)
    .join('');
  root.innerHTML = settingsTpl({ nav, panes: body, icon: (n, sz) => icon(n, sz) });

  const search = root.querySelector('#set-search');
  search?.addEventListener('input', () => applySearch((search.value || '').trim()));

  // 分区局部重绘会换掉输入框，类别名 / 自动主题时间统一走 onInput 委托

  const scaleSlider = root.querySelector('[data-ui="scale"]');
  if (scaleSlider) {
    scaleSlider.addEventListener('pointerdown', () => { scaleHeld = true; });
    bindScalePointer();
  }

  dataDir().then((p) => {
    const el = root.querySelector('#data-path');
    if (el && p) el.textContent = p;
  });
  appInfo().then((info) => {
    if (!info) return;
    const btn = root.querySelector('#autostart');
    if (btn) btn.classList.toggle('on', !!info.autostart);
    const title = root.querySelector('#about-title');
    if (title) title.textContent = `班级作业板 ${prettyVersion(info.version)}`;
    const ver = root.querySelector('#about-ver');
    if (ver) ver.textContent = `版本代码 ${vercodeOf(info.version)} · Tauri ${info.tauri} · Windows 桌面应用`;
  });
  dataStats().then((st) => {
    const el = root.querySelector('#data-stats');
    if (!el || !st) return;
    const mb = st.bytes >= 1024 * 1024
      ? `${(st.bytes / 1024 / 1024).toFixed(1)} MB`
      : `${Math.max(1, Math.round(st.bytes / 1024))} KB`;
    el.textContent = `${st.days} 天作业 · ${st.reads} 天早读 · ${mb} · ${st.snapshots} 份快照`;
  });

  refreshSnaps();
  refreshBackups();
  mountAvatar();
}

/** 快照列表与说明：设置里改保留天数后也要重画一遍 */
function refreshSnaps() {
  snapshots().then((list) => {
    const keep = Number(state().settings.snapshotKeep) || 30;
    const el = rootEl.querySelector('#snap-info');
    if (el) {
      el.textContent = list && list.length
        ? `已保留 ${list.length} 份（上限 ${keep} 天），最近一份 ${list[0].name.replace('board-', '').replace('.json', '')}`
        : `每天首次改动前自动留一份，最多保留 ${keep} 天。`;
    }
    const box = rootEl.querySelector('#snap-list');
    if (!box) return;
    const items = (list || []).slice(0, 7);
    box.innerHTML = items.map((s) => {
      const day = s.name.replace('board-', '').replace('.json', '');
      const kb = Math.max(1, Math.round(s.size / 1024));
      return `<div class="snap-row">
        <span class="snap-day">${esc(day)}</span>
        <span class="dim">${kb} KB</span>
        <button class="btn small" data-snap="${esc(s.name)}">恢复</button>
      </div>`;
    }).join('');
  });
}

function refreshBackups() {
  backups().then((list) => {
    const box = rootEl.querySelector('#backup-list');
    if (!box) return;
    const items = (list || []).slice(0, 5);
    if (!items.length) {
      box.innerHTML = '<div class="dim" style="font-size:.8rem">还没有备份 JSON</div>';
      return;
    }
    box.innerHTML = items.map((b) => {
      const label = String(b.name || '').replace(/^backup-/, '').replace(/\.json$/, '');
      const kb = Math.max(1, Math.round(Number(b.size || 0) / 1024));
      return `<div class="snap-row">
        <span class="snap-day">${esc(label)}</span>
        <span class="dim">${kb} KB</span>
        <button class="btn small" data-backup="${esc(b.name)}">恢复</button>
      </div>`;
    }).join('');
  });
}

/** 只替换某个小组件，不重画整页——整页重绘会闪一下，滚动也会顿 */
function refresh(selector, html) {
  const el = rootEl.querySelector(selector);
  if (el) el.outerHTML = html;
}

/** 增删词表条目后，只重画那一组 */
function defaultItems(kind) {
  if (kind === 'action') return DEFAULT_ACTIONS;
  if (kind === 'material') return DEFAULT_MATERIALS;
  if (kind === 'additional') return DEFAULT_ADDITIONAL;
  if (kind === 'extra') return DEFAULT_EXTRAS;
  return [];
}

/** 类别颜色统一成 hex：命名色从 CSS 变量里读当前主题的值 */
function catHex(color) {
  if (/^#[0-9a-fA-F]{6}$/.test(color || '')) return color;
  const v = getComputedStyle(document.documentElement).getPropertyValue(`--blk-${color || 'custom'}`).trim();
  return v || '#6B6B66';
}

function rampHex(ramp) {
  return ramp[document.documentElement.dataset.theme === 'dark' ? 'dark' : 'light'][2];
}

function catOf(key) {
  return editor().cats.find((c) => c.id === key);
}

/** 统一取列表：类别从 cats 里找，其余还是 prefixes/types/marks */
function listOf(key) {
  const cat = catOf(key);
  return cat ? cat.items : editor()[key];
}

/** 分段按钮：先把强调态挪过去，CSS 过渡才看得见 */
function segPick(btn, attr) {
  rootEl.querySelectorAll(attr).forEach((b) => b.classList.toggle('on', b === btn));
}

/** 等过渡差不多走完再重绘，避免刚点亮就被整块替换掉 */
function later(fn) {
  setTimeout(fn, 160);
}

/** 重新渲染某个分区（改了会影响布局的设置后调用） */
function rerender(secs) {
  for (const sec of secs) {
    const pane = rootEl.querySelector(`[data-pane="${sec}"]`);
    if (!pane) continue;
    const html = sec === 'personal' ? personalSection()
      : sec === 'board' ? boardSection()
        : sec === 'read' ? readSection()
          : sec === 'about' ? aboutSection() : null;
    if (html) pane.innerHTML = html;
  }
}

function refreshListEditor(key) {
  if (key === 'prefixes') refresh('#ed-prefixes', prefixEditor());
  else {
    refresh(`#ed-${key}`, chipListEditor(key, listOf(key)));
    const cat = catOf(key);
    if (cat) {
      const count = rootEl.querySelector(`#cat-${key} .dim`);
      if (count) count.textContent = `${cat.items.length} 块`;
    }
  }
}

/* ---------- 输入 ---------- */

const themeBg = () => (document.documentElement.dataset.theme === 'dark' ? '#14151A' : '#F4F3EF');

const num = (v, fallback = 0) => {
  const n = Number(v);
  return Number.isFinite(n) ? n : fallback;
};

export function onInput(e) {
  const el = e.target;
  const eds = editor();
  const st = state();
  const d = el.dataset;

  if (d.catName) {
    const cat = catOf(d.catName);
    const v = (el.value || '').trim();
    if (!cat || !v) { el.value = cat?.name || ''; return; }
    cat.name = v;
    save();
    return;
  }

  if (d.auto) {
    st.settings.autoTheme[d.auto] = el.value || '00:00';
    applyTheme();
    save();
    return;
  }

  if (d.color) {
    eds.colors[d.color] = el.value;
    applyColors();
    const tag = el.parentElement?.querySelector('.dim');
    if (tag) tag.textContent = el.value;
    save();
    return;
  }

  if (d.list) {
    if (Array.isArray(eds[d.list])) eds[d.list][Number(d.idx)] = el.value;
    save();
    return;
  }

  if (d.ntplIdx !== undefined) {
    const arr = [...noticeTemplates()];
    const i = Number(el.dataset.ntplIdx);
    if (Number.isInteger(i) && i >= 0 && i < arr.length) {
      arr[i] = el.value;
      saveNoticeTemplates(arr);
    }
    return;
  }

  if (d.crossTime !== undefined) {
    if (!st.settings.display.crossDayCutoff) st.settings.display.crossDayCutoff = {};
    st.settings.display.crossDayCutoff[d.crossTime] = el.value || '07:00';
    save();
    return;
  }

  if (d.qcatName) {
    const cat = catById(d.qcatName);
    if (cat && !cat.builtin) {
      const v = (el.value || '').trim().slice(0, 20);
      if (v) cat.name = v;
      save();
    }
    return;
  }

  if (d.read === 'enrollYear') {
    const v = Number(el.value);
    st.settings.read.enrollYear = Number.isFinite(v) && v > 2000 && v < 2100 ? v : 0;
    save();
    const tag = rootEl?.querySelector('#read-gk');
    if (tag) tag.textContent = `高考 ${enrollYear() + 3} 年`;
    return;
  }

  if (d.pfx !== undefined) {
    const p = eds.prefixes[Number(d.pfx)];
    if (p) p[d.field] = el.value;
    save();
    return;
  }

  if (d.typeIdx !== undefined) {
    const t = eds.types[Number(d.typeIdx)];
    if (t) t[d.field] = el.value;
    save();
    return;
  }

  if (d.markIdx !== undefined) {
    const m = eds.marks[Number(d.markIdx)];
    if (m) m[d.field] = el.value;
    save();
    return;
  }

  if (d.min) {
    const v = num(el.value);
    if (d.min.startsWith('base.')) eds.minutes.base[d.min.slice(5)] = v;
    else eds.minutes[d.min] = v;
    save();
    return;
  }

  if (d.ui === 'scale' || d.ui === 'text') {
    const v = num(el.value, 1);
    st.settings.ui[d.ui] = v;
    const tag = rootEl.querySelector(`#ui-${d.ui}-val`);
    if (tag) tag.textContent = `${Math.round(v * 100)}%`;
    save();
    // 页面缩放牵一发动全身：拖的时候只更新数字，松手或停手 0.5s 后再应用
    if (d.ui === 'text') applyUi();
    else scheduleScaleApply();
    return;
  }

  if (d.ui === 'accent') {
    st.settings.ui.accent = el.value;
    applyUi();
    save();
    return;
  }

  if (d.subjColor) {
    const s = subjects().find((x) => x.id === d.subjColor);
    if (s) s.color = el.value;
    save();
    return;
  }

  if (d.catColor) {
    const c = catOf(d.catColor);
    if (c) c.color = el.value;
    save();
    return;
  }

  if (d.subj) {
    const s = subjects().find((x) => x.id === d.subj);
    if (s) {
      s[d.field] = el.value;
      // 选了预设色就清掉自定义色，否则自定义色会一直盖着
      if (d.field === 'ramp') delete s.color;
    }
    save();
    return;
  }

  if (d.bg === 'color') {
    st.settings.background.color = el.value;
    save();
    applyBackground();
    return;
  }

  if (d.glass === 'blur') {
    st.settings.ui.glass.blur = num(el.value, 14);
    const tag = rootEl.querySelector('#glass-val');
    if (tag) tag.textContent = String(Math.round(num(el.value, 14)));
    applyUi();
    save();
    return;
  }

  if (d.disp === 'scale') {
    st.settings.display.scale = num(el.value, 1);
    const tag = rootEl.querySelector('#scale-val');
    if (tag) tag.textContent = `${Math.round(num(el.value, 1) * 100)}%`;
    save();
    return;
  }

  if (d.disp === 'bg') {
    st.settings.display.bg = el.value;
    save();
    return;
  }

  if (d.notice === 'scale') {
    st.settings.notice.scale = num(el.value, 1);
    const tag = rootEl.querySelector('#notice-scale-val');
    if (tag) tag.textContent = `${Math.round(num(el.value, 1) * 100)}%`;
    save();
    return;
  }

  if (d.notice === 'bg') {
    st.settings.notice.bg = el.value;
    save();
  }
}

/* ---------- 缩放滑动 ---------- */

let scaleHeld = false;
let scaleTimer = 0;
let pointerBound = false;

function scheduleScaleApply() {
  if (scaleHeld) return;
  clearTimeout(scaleTimer);
  scaleTimer = setTimeout(() => applyUi(), 500);
}

function bindScalePointer() {
  if (pointerBound) return;
  pointerBound = true;
  const release = () => {
    if (!scaleHeld) return;
    scaleHeld = false;
    clearTimeout(scaleTimer);
    applyUi();
  };
  window.addEventListener('pointerup', release);
  window.addEventListener('pointercancel', release);
}

/* ---------- 点击 ---------- */

export function onClick(e) {
  const sec = e.target.closest('[data-sec]');
  if (sec) {
    section = sec.dataset.sec;
    rootEl.querySelectorAll('[data-sec]').forEach((b) => b.classList.toggle('on', b === sec));
    rootEl.querySelectorAll('[data-pane]').forEach((p) => {
      p.hidden = p.dataset.pane !== section;
    });
    rootEl.querySelector('#set-body').scrollTop = 0;
    const pane = rootEl.querySelector(`[data-pane="${section}"]`);
    const q = (rootEl.querySelector('#set-search')?.value || '').trim();
    if (q) applySearch(q);
    if (pane) {
      pane.classList.remove('pane-in');
      void pane.offsetWidth;
      pane.classList.add('pane-in');
    }
    return;
  }

  const scopeBtn = e.target.closest('[data-space-scope]');
  if (scopeBtn) {
    const v = scopeBtn.dataset.spaceScope === 'all' ? 'all' : 'range';
    editor().spaceScope = v;
    save();
    rootEl.querySelectorAll('[data-space-scope]').forEach((b) => b.classList.toggle('on', b === scopeBtn));
    return;
  }

  const sp = e.target.closest('#space-latin');
  if (sp) {
    const next = !sp.classList.contains('on');
    sp.classList.toggle('on', next);
    editor().spaceLatin = next;
    save();
    return;
  }

  const hk = e.target.closest('#hotkey-on');
  if (hk) {
    const next = !hk.classList.contains('on');
    hk.classList.toggle('on', next);
    setSetting('ui', { ...state().settings.ui, hotkey: next });
    setHotkey(next);
    return;
  }

  // 注意：不能用 [data-theme]，<html> 上就挂着 data-theme，任何点击都会先命中它
  const themeBtn = e.target.closest('[data-set-theme]');
  if (themeBtn) {
    setSetting('theme', themeBtn.dataset.setTheme);
    rootEl.querySelectorAll('[data-set-theme]').forEach((b) => b.classList.toggle('on', b === themeBtn));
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

  const fixedTag = e.target.closest('[data-fixed]');
  if (fixedTag) { toast('内置块不能改'); return; }

  const editTag = e.target.closest('[data-edit-list]');
  if (editTag) {
    const list = listOf(editTag.dataset.editList);
    const i = Number(editTag.dataset.editIdx);
    const cur = list?.[i];
    if (cur === undefined) return;
    openModal(
      `<h3>改这块积木</h3>
       <input class="einput" id="tag-input" value="${esc(cur)}">
       <div class="modal-actions">
         <button class="btn ghost" data-k="cancel">取消</button>
         <button class="btn primary" data-k="ok">保存</button>
       </div>`,
      (box, close) => {
        const inp = box.querySelector('#tag-input');
        setTimeout(() => { inp.focus(); inp.select(); }, 30);
        const commit = () => {
          const v = inp.value.trim();
          close();
          if (!v || v === cur) return;
          list[i] = v;
          save();
          refreshListEditor(editTag.dataset.editList);
        };
        box.querySelector('[data-k="ok"]').onclick = commit;
        box.querySelector('[data-k="cancel"]').onclick = () => close();
        inp.addEventListener('keydown', (ev) => { if (ev.key === 'Enter') commit(); });
      }
    );
    return;
  }

  const accentBtn = e.target.closest('[data-accent]');
  if (accentBtn) {
    state().settings.ui.accent = accentBtn.dataset.accent;
    applyUi();
    rootEl.querySelectorAll('[data-accent]').forEach((b) => b.classList.toggle('on', b === accentBtn));
    const picker = rootEl.querySelector('[data-ui="accent"]');
    if (picker) picker.value = accentBtn.dataset.accent;
    save();
    return;
  }

  const uiReset = e.target.closest('[data-ui-reset]');
  if (uiReset) {
    const key = uiReset.dataset.uiReset;
    state().settings.ui[key] = 1;
    applyUi();
    const slider = rootEl.querySelector(`[data-ui="${key}"]`);
    if (slider) slider.value = '1';
    const tag = rootEl.querySelector(`#ui-${key}-val`);
    if (tag) tag.textContent = '100%';
    save();
    return;
  }

  const dispPreset = e.target.closest('[data-disp-preset]');
  if (dispPreset) {
    const v = num(dispPreset.dataset.dispPreset, 1);
    state().settings.display.scale = v;
    const slider = rootEl.querySelector('[data-disp="scale"]');
    if (slider) slider.value = String(v);
    const tag = rootEl.querySelector('#scale-val');
    if (tag) tag.textContent = `${Math.round(v * 100)}%`;
    save();
    return;
  }

  const layoutModeBtn = e.target.closest('[data-layout-mode]');
  if (layoutModeBtn) {
    state().settings.display.layoutMode = layoutModeBtn.dataset.layoutMode;
    rootEl.querySelectorAll('[data-layout-mode]').forEach((b) => b.classList.toggle('on', b === layoutModeBtn));
    save();
    return;
  }

  const layoutBtn = e.target.closest('[data-layout]');
  if (layoutBtn) {
    state().settings.display.layout = layoutBtn.dataset.layout;
    save();
    rootEl.querySelectorAll('[data-layout]').forEach((b) => b.classList.toggle('on', b === layoutBtn));
    return;
  }

  const pinSet = e.target.closest('[data-act="pin-set"]');
  if (pinSet) {
    setPinFlow().then((v) => {
      if (v === null) return;
      setSetting('pin', v);
      const pane = rootEl.querySelector('[data-pane="board"]');
      if (pane) pane.innerHTML = boardSection();
      toast('密码已更新');
    });
    return;
  }

  const snapBtn = e.target.closest('[data-snap]');
  if (snapBtn) {
    const name = snapBtn.dataset.snap;
    const day = name.replace('board-', '').replace('.json', '');
    confirmDialog({
      title: `恢复到 ${day} 的快照？`,
      message: '当前的作业和设置会被这份快照替换，恢复前会自动导出一份备份。',
      okText: '恢复',
      danger: true,
    }).then((ok) => {
      if (!ok) return;
      restoreSnapshotFile(name).then((backup) => {
        if (!backup) { toast('恢复失败'); return; }
        toast('已恢复，正在重新加载');
        setTimeout(() => location.reload(), 700);
      });
    });
    return;
  }

  const pinShow = e.target.closest('[data-act="pin-show"]');
  if (pinShow) {
    pinVisible = !pinVisible;
    const pane = rootEl.querySelector('[data-pane="board"]');
    if (pane) pane.innerHTML = boardSection();
    return;
  }

  const pinClear = e.target.closest('[data-act="pin-clear"]');
  if (pinClear) {
    confirmDialog({ title: '清除密码？', message: '清除后退出展示和解除锁定都不再需要密码。', okText: '清除' })
      .then((ok) => {
        if (!ok) return;
        setSetting('pin', '');
        const pane = rootEl.querySelector('[data-pane="board"]');
        if (pane) pane.innerHTML = boardSection();
        toast('已清除密码');
      });
    return;
  }

  const bgKind = e.target.closest('[data-bg-kind]');
  if (bgKind) {
    state().settings.background.kind = bgKind.dataset.bgKind;
    segPick(bgKind, '[data-bg-kind]');
    save();
    applyBackground();
    later(() => rerender(['personal']));
    return;
  }

  const bgFit = e.target.closest('[data-bg-fit]');
  if (bgFit) {
    state().settings.background.fit = bgFit.dataset.bgFit;
    segPick(bgFit, '[data-bg-fit]');
    save();
    applyBackground();
    later(() => rerender(['personal']));
    return;
  }

  const fontApply = e.target.closest('[data-act="font-apply"]');
  if (fontApply) {
    const inp = rootEl.querySelector('#font-name');
    const name = (inp?.value || '').replace(/["\\]/g, '').trim();
    if (!name) { toast('先填一个字体名'); inp?.focus(); return; }
    if (!fontAvailable(name)) {
      state().settings.ui.font = '';
      applyUi();
      save();
      const pane = rootEl.querySelector('[data-pane="personal"]');
      if (pane) pane.innerHTML = personalSection();
      toast(`本机没有「${name}」这个字体，已恢复默认`);
      return;
    }
    state().settings.ui.font = name;
    applyUi();
    save();
    const pane = rootEl.querySelector('[data-pane="personal"]');
    if (pane) pane.innerHTML = personalSection();
    toast(`字体已换成「${name}」`);
    return;
  }

  const fontReset = e.target.closest('[data-act="font-reset"]');
  if (fontReset) {
    state().settings.ui.font = '';
    applyUi();
    save();
    const pane = rootEl.querySelector('[data-pane="personal"]');
    if (pane) pane.innerHTML = personalSection();
    toast('已恢复默认字体');
    return;
  }

  const link = e.target.closest('[data-link]');
  if (link) {
    openUrl(link.dataset.link).then((ok) => {
      if (!ok) toast('打不开浏览器');
    });
    return;
  }

  const gh = e.target.closest('[data-act="gh"]');
  if (gh) {
    openUrl(sourceInfo().repo).then((ok) => {
      if (!ok) toast('打不开浏览器');
    });
    return;
  }

  const bgPick = e.target.closest('[data-act="bg-pick"]');
  if (bgPick) {
    openBgPicker({
      title: '背景图',
      current: state().settings.background.image || '',
      onApply: (name) => {
        Object.assign(state().settings.background, { kind: 'image', image: name });
        save();
        applyBackground();
        rerender(['personal']);
        toast('背景图已换上');
      },
    });
    return;
  }

  const bgClear = e.target.closest('[data-act="bg-clear"]');
  if (bgClear) {
    Object.assign(state().settings.background, { image: '', kind: 'color' });
    save();
    applyBackground();
    rerender(['personal']);
    return;
  }

  /* ---------- 早读 ---------- */

  const readToggle = e.target.closest('[data-read-toggle]');
  if (readToggle) {
    const key = readToggle.dataset.readToggle;
    const r = state().settings.read;
    r[key] = !r[key];
    readToggle.classList.toggle('on', !!r[key]);
    save();
    return;
  }

  const qcatToggle = e.target.closest('[data-qcat-toggle]');
  if (qcatToggle) {
    const cat = catById(qcatToggle.dataset.qcatToggle);
    if (cat) {
      cat.on = cat.on === false;
      save();
      // 分组标题里的「启用 N 句」要跟着变
      rerender(['read']);
    }
    return;
  }

  const qcatDel = e.target.closest('[data-qcat-del]');
  if (qcatDel) {
    const id = qcatDel.dataset.qcatDel;
    const cat = catById(id);
    if (!cat || cat.builtin) return;
    confirmDialog({
      title: `删掉「${cat.name}」？`,
      message: `这一类里的 ${(cat.items || []).length} 句会一起删掉。`,
      okText: '删掉',
      danger: true,
    }).then((ok) => {
      if (!ok) return;
      const r = state().settings.read;
      r.cats = quoteCats().filter((c) => c.id !== id);
      save();
      rerender(['read']);
      toast('已删掉这一类');
    });
    return;
  }

  const qcatAdd = e.target.closest('[data-act="qcat-add"]');
  if (qcatAdd) {
    const input = rootEl.querySelector('#new-qcat');
    const name = (input?.value || '').trim().slice(0, 20);
    if (!name) { input?.focus(); return; }
    const r = state().settings.read;
    r.cats = [...quoteCats(), { id: `u-${uid()}`, name, on: true, builtin: false, items: [] }];
    save();
    rerender(['read']);
    toast(`已添加「${name}」`);
    return;
  }

  const qcatManage = e.target.closest('[data-act="qcat-manage"]');
  if (qcatManage) {
    openQuoteCat(qcatManage.dataset.qcat);
    return;
  }

  const readStyle = e.target.closest('[data-read-style]');
  if (readStyle) {
    state().settings.read.cdStyle = readStyle.dataset.readStyle;
    segPick(readStyle, '[data-read-style]');
    save();
    return;
  }

  const readTheme = e.target.closest('[data-read-theme]');
  if (readTheme) {
    state().settings.read.theme = readTheme.dataset.readTheme;
    segPick(readTheme, '[data-read-theme]');
    save();
    later(() => rerender(['read']));
    return;
  }

  const readBg = e.target.closest('[data-read-bg]');
  if (readBg) {
    state().settings.read.bgMode = readBg.dataset.readBg;
    segPick(readBg, '[data-read-bg]');
    save();
    later(() => rerender(['read']));
    return;
  }

  const readBgFit = e.target.closest('[data-read-bg-fit]');
  if (readBgFit) {
    state().settings.read.bgFit = readBgFit.dataset.readBgFit;
    segPick(readBgFit, '[data-read-bg-fit]');
    save();
    applyDisplayBackground();
    return;
  }

  const readBgPick = e.target.closest('[data-act="read-bg-pick"]');
  if (readBgPick) {
    openBgPicker({
      title: '早读页背景图',
      current: state().settings.read.bgImage || '',
      onApply: (name) => {
        state().settings.read.bgImage = name;
        state().settings.read.bgMode = 'own';
        save();
        applyDisplayBackground();
        rerender(['read']);
        toast('早读页背景已换上');
      },
    });
    return;
  }

  const dbgMode = e.target.closest('[data-dbg-mode]');
  if (dbgMode) {
    state().settings.display.bgMode = dbgMode.dataset.dbgMode;
    segPick(dbgMode, '[data-dbg-mode]');
    save();
    applyDisplayBackground();
    later(() => rerender(['board']));
    return;
  }

  const dbgFit = e.target.closest('[data-dbg-fit]');
  if (dbgFit) {
    state().settings.display.bgFit = dbgFit.dataset.bgFit;
    segPick(dbgFit, '[data-dbg-fit]');
    save();
    applyDisplayBackground();
    later(() => rerender(['board']));
    return;
  }

  const dbgPick = e.target.closest('[data-act="dbg-pick"]');
  if (dbgPick) {
    openBgPicker({
      title: '展示页背景图',
      current: state().settings.display.bgImage || '',
      onApply: (name) => {
        state().settings.display.bgImage = name;
        state().settings.display.bgMode = 'image';
        save();
        applyDisplayBackground();
        rerender(['board']);
        toast('展示页背景已换上');
      },
    });
    return;
  }

  const glassBtn = e.target.closest('#glass-on');
  if (glassBtn) {
    const on = !glassBtn.classList.contains('on');
    state().settings.ui.glass.on = on;
    glassBtn.classList.toggle('on', on);
    applyUi();
    save();
    return;
  }

  const motionBtn = e.target.closest('#motion-on');
  if (motionBtn) {
    const on = !motionBtn.classList.contains('on');
    state().settings.ui.motion = on;
    motionBtn.classList.toggle('on', on);
    applyUi();
    save();
    return;
  }

  const pagerBtn = e.target.closest('#pager-on');
  if (pagerBtn) {
    const on = !pagerBtn.classList.contains('on');
    state().settings.display.showPager = on;
    pagerBtn.classList.toggle('on', on);
    save();
    return;
  }

  const pagerSec = e.target.closest('[data-pager-sec]');
  if (pagerSec) {
    state().settings.display.pagerSeconds = Number(pagerSec.dataset.pagerSec);
    rootEl.querySelectorAll('[data-pager-sec]').forEach((b) => b.classList.toggle('on', b === pagerSec));
    save();
    return;
  }

  const snapKeep = e.target.closest('[data-snap-keep]');
  if (snapKeep) {
    state().settings.snapshotKeep = Number(snapKeep.dataset.snapKeep);
    rootEl.querySelectorAll('[data-snap-keep]').forEach((b) => b.classList.toggle('on', b === snapKeep));
    save();
    // 落盘时 Rust 会按新天数清一遍，清完再刷新列表
    setTimeout(refreshSnaps, 700);
    return;
  }

  const autoUpd = e.target.closest('#auto-update');
  if (autoUpd) {
    const on = !autoUpd.classList.contains('on');
    state().settings.update = { ...(state().settings.update || {}), auto: on };
    autoUpd.classList.toggle('on', on);
    save();
    return;
  }

  const updSrc = e.target.closest('[data-update-src]');
  if (updSrc) {
    state().settings.update = { ...(state().settings.update || {}), source: updSrc.dataset.updateSrc };
    segPick(updSrc, '[data-update-src]');
    save();
    // 源码那一行跟着换
    later(() => rerender(['about']));
    toast(`更新源已切到 ${updSrc.dataset.updateSrc === 'gitee' ? 'Gitee' : 'GitHub'}`);
    return;
  }

  const chkUpd = e.target.closest('[data-act="check-update"]');
  if (chkUpd) {
    chkUpd.disabled = true;
    checkUpdate({ manual: true }).finally(() => { chkUpd.disabled = false; });
    return;
  }

  const help = e.target.closest('[data-act="help"]');
  if (help) {
    openHelp();
    return;
  }

  const clockBtn = e.target.closest('#clock-on');
  if (clockBtn) {
    const on = !clockBtn.classList.contains('on');
    state().settings.display.showClock = on;
    clockBtn.classList.toggle('on', on);
    save();
    return;
  }

  const catDel = e.target.closest('[data-cat-del]');
  if (catDel) {
    const id = catDel.dataset.catDel;
    const cat = catOf(id);
    if (!cat) return;
    if (cat.builtin) { toast('内置类别不能删'); return; }
    if (editor().cats.length <= 1) { toast('至少留一个类别'); return; }
    confirmDialog({ title: `删掉「${cat.name}」？`, message: '这一类的预设块会一起删掉，已经布置过的作业不受影响。', okText: '删除', danger: true })
      .then((ok) => {
        if (!ok) return;
        const eds = editor();
        eds.cats = eds.cats.filter((c) => c.id !== id);
        save();
        const pane = rootEl.querySelector('[data-pane="editor"]');
        if (pane) pane.innerHTML = editorSection();
        toast('已删除类别');
      });
    return;
  }

  const catAdd = e.target.closest('[data-cat-add]');
  if (catAdd) {
    const inp = rootEl.querySelector('#new-cat');
    const name = (inp?.value || '').trim();
    if (!name) { inp?.focus(); return; }
    if (editor().cats.filter((c) => !c.builtin).length >= LIMITS.userCats) {
      toast(`自己加的类别最多 ${LIMITS.userCats} 个`);
      return;
    }
    editor().cats.push({ id: `cat-${uid()}`, name, items: [] });
    save();
    const pane = rootEl.querySelector('[data-pane="editor"]');
    if (pane) pane.innerHTML = editorSection();
    toast('已添加类别');
    return;
  }

  const autoTheme = e.target.closest('#auto-theme');
  if (autoTheme) {
    const on = !autoTheme.classList.contains('on');
    state().settings.autoTheme.on = on;
    autoTheme.classList.toggle('on', on);
    applyTheme();
    save();
    return;
  }

  const startBtn = e.target.closest('[data-start]');
  if (startBtn) {
    state().settings.ui.startHidden = startBtn.dataset.start === '1';
    rootEl.querySelectorAll('[data-start]').forEach((b) => b.classList.toggle('on', b === startBtn));
    save();
    return;
  }

  const ntplDel = e.target.closest('[data-del-ntpl]');
  if (ntplDel) {
    const i = Number(ntplDel.dataset.delNtpl);
    const arr = [...noticeTemplates()];
    if (arr.length <= 1) { toast('至少留一条预设'); return; }
    arr.splice(i, 1);
    saveNoticeTemplates(arr);
    refresh('#ntpl-manage', `<div class="tpl-manage" id="ntpl-manage">${noticeTplRows()}</div>`);
    return;
  }

  const ntplAdd = e.target.closest('[data-add-ntpl]');
  if (ntplAdd) {
    const inp = rootEl.querySelector('#new-ntpl');
    const v = (inp?.value || '').trim();
    if (!v) { inp?.focus(); return; }
    saveNoticeTemplates([...noticeTemplates(), v]);
    refresh('#ntpl-manage', `<div class="tpl-manage" id="ntpl-manage">${noticeTplRows()}</div>`);
    toast('已添加预设');
    return;
  }

  const optScale = e.target.closest('#opt-scale');
  if (optScale) {
    const on = !optScale.classList.contains('on');
    state().settings.ui.optimize = on;
    optScale.classList.toggle('on', on);
    applyUi();
    save();
    return;
  }

  const fillBtn = e.target.closest('#fill-on');
  if (fillBtn) {
    const on = !fillBtn.classList.contains('on');
    state().settings.display.fill = on;
    fillBtn.classList.toggle('on', on);
    save();
    return;
  }

  const estBtn = e.target.closest('#est-on');
  if (estBtn) {
    state().settings.estimateOn = !(state().settings.estimateOn !== false);
    save();
    const pane = rootEl.querySelector('[data-pane="editor"]');
    if (pane) pane.innerHTML = editorSection();
    return;
  }

  const noticeCarousel = e.target.closest('#notice-carousel');
  if (noticeCarousel) {
    const on = !noticeCarousel.classList.contains('on');
    state().settings.notice.carousel = on;
    noticeCarousel.classList.toggle('on', on);
    save();
    return;
  }
  const noticeCarouselSec = e.target.closest('[data-notice-carousel-sec]');
  if (noticeCarouselSec) {
    state().settings.notice.carouselSeconds = Number(noticeCarouselSec.dataset.noticeCarouselSec) || 8;
    rootEl.querySelectorAll('[data-notice-carousel-sec]').forEach((b) => b.classList.toggle('on', b === noticeCarouselSec));
    save();
    return;
  }
  const noticeFold = e.target.closest('#notice-fold');
  if (noticeFold) {
    const on = !noticeFold.classList.contains('on');
    state().settings.notice.fold = on;
    noticeFold.classList.toggle('on', on);
    save();
    return;
  }

  const noticePos = e.target.closest('[data-notice-pos]');
  if (noticePos) {
    state().settings.notice.pos = noticePos.dataset.noticePos;
    rootEl.querySelectorAll('[data-notice-pos]').forEach((b) => b.classList.toggle('on', b === noticePos));
    save();
    return;
  }

  const noticePreset = e.target.closest('[data-notice-preset]');
  if (noticePreset) {
    const v = num(noticePreset.dataset.noticePreset, 1);
    state().settings.notice.scale = v;
    const slider = rootEl.querySelector('[data-notice="scale"]');
    if (slider) slider.value = String(v);
    const tag = rootEl.querySelector('#notice-scale-val');
    if (tag) tag.textContent = `${Math.round(v * 100)}%`;
    save();
    return;
  }

  const del = e.target.closest('[data-del-list]');
  if (del) {
    const key = del.dataset.delList;
    const idx = Number(del.dataset.idx);
    const arr = listOf(key) || [];
    if (key === 'types' || key === 'marks') { toast('类型和处置只能用预设'); return; }
    if (key === 'prefixes') {
      if (isBuiltinItem(key, arr[idx]?.id)) { toast('内置项不能删'); return; }
    } else if (isBuiltinPreset(key, arr[idx])) {
      toast('内置块不能删');
      return;
    }
    const list = arr;
    if (Array.isArray(list) && list.length > 1) {
      list.splice(Number(del.dataset.idx), 1);
      save();
      refreshListEditor(del.dataset.delList);
    } else {
      toast('至少留一块');
    }
    return;
  }

  const add = e.target.closest('[data-add-list]');
  if (add) {
    const key = add.dataset.addList;
    const eds = editor();
    if (key === 'types' || key === 'marks') { toast('类型和处置只能用预设'); return; }
    if (key === 'prefixes') {
      if (eds.prefixes.length >= LIMITS.presetRange) { toast(`范围最多 ${LIMITS.presetRange} 个`); return; }
      eds.prefixes.push({ id: uid(), label: '新范围', before: '第', after: '页' });
    } else {
      const input = rootEl.querySelector(`#add-${key}`);
      const v = (input?.value || '').trim();
      if (!v) { input?.focus(); return; }
      const list = listOf(key);
      if (!Array.isArray(list)) return;
      if (list.length >= LIMITS.presetPerCat) { toast(`一类最多 ${LIMITS.presetPerCat} 块`); return; }
      if (list.includes(v)) { toast('已经有了'); return; }
      list.push(v);
    }
    save();
    refreshListEditor(key);
    return;
  }

  const subjToggle = e.target.closest('[data-subj-toggle]');
  if (subjToggle) {
    const s = subjects().find((x) => x.id === subjToggle.dataset.subjToggle);
    if (!s) return;
    if (s.on && subjects().filter((x) => x.on).length <= 1) { toast('至少留一个科目'); return; }
    s.on = !s.on;
    subjToggle.classList.toggle('on', s.on);
    save();
    return;
  }

  const subjDel = e.target.closest('[data-subj-del]');
  if (subjDel) {
    const id = subjDel.dataset.subjDel;
    const s = subjects().find((x) => x.id === id);
    if (!s) return;
    if (s.builtin) { toast('内置科目不能删，可以停用'); return; }
    if (subjects().length <= 1) { toast('至少要留一个科目'); return; }
    confirmDialog({
      title: `删掉「${s.name}」？`,
      message: '这一科的历史作业还在数据文件里，只是界面上看不到了。',
      okText: '删掉',
      danger: true,
    }).then((ok) => {
      if (!ok) return;
      const list = state().settings.subjects;
      list.splice(list.findIndex((x) => x.id === id), 1);
      save();
      refresh('#ed-subjects', subjectRows());
    });
    return;
  }

  const toggle = e.target.closest('[data-disp-toggle]');
  if (toggle) {
    const key = toggle.dataset.dispToggle;
    const d = state().settings.display;
    d[key] = !d[key];
    toggle.classList.toggle('on', !!d[key]);
    save();
    // 全幅显示会连带影响下面「布局模式 / 排布方式」可不可用
    if (key === 'fullBleed') later(() => rerender(['board']));
    return;
  }

  const act = e.target.closest('[data-act]')?.dataset.act;
  if (!act) return;

  if (act === 'editor-reset') {
    confirmDialog({
      title: '恢复默认积木？',
      message: '行为、材料、附加、补充、范围、类型、处置、颜色与估算规则都会回到初始状态。',
      okText: '恢复',
      danger: true,
    }).then((ok) => {
      if (!ok) return;
      const eds = editor();
      eds.cats = DEFAULT_CATS.map((c) => ({ ...c, items: clone(defaultItems(c.id)) }));
      eds.prefixes = clone(DEFAULT_PREFIXES);
      eds.types = clone(DEFAULT_TYPES);
      eds.marks = clone(DEFAULT_MARKS);
      eds.colors = { ...DEFAULT_COLORS };
      eds.minutes = clone(DEFAULT_MINUTES);
      applyColors();
      save();
      const pane = rootEl.querySelector('[data-pane="editor"]');
      if (pane) pane.innerHTML = editorSection();
      toast('已恢复默认');
    });
    return;
  }

  if (act === 'subj-add') {
    const input = rootEl.querySelector('#new-subj');
    const name = (input?.value || '').trim();
    if (!name) { input?.focus(); return; }
    if (state().settings.subjects.filter((s) => !s.builtin).length >= LIMITS.userSubjects) {
      toast(`自己加的科目最多 ${LIMITS.userSubjects} 个`);
      return;
    }
    const list = state().settings.subjects;
    list.push({
      id: `custom-${uid()}`,
      name,
      ramp: RAMP_NAMES[list.length % RAMP_NAMES.length],
      on: true,
    });
    save();
    refresh('#ed-subjects', subjectRows());
    toast(`已添加「${name}」`);
    return;
  }

  if (act === 'bg-reset') {
    state().settings.display.bg = '';
    const picker = rootEl.querySelector('[data-disp="bg"]');
    if (picker) picker.value = themeBg();
    save();
    return;
  }

  if (act === 'notice-bg-reset') {
    state().settings.notice.bg = '';
    const picker = rootEl.querySelector('[data-notice="bg"]');
    if (picker) picker.value = themeBg();
    save();
    return;
  }

  if (act === 'open-dir' || act === 'open-snap') {
    openDataDir().then((p) => toast(p ? '已打开数据目录' : '打开失败'));
    return;
  }

  if (act === 'zip-export') {
    exportDataZip().then((p) => toast(p ? `已导出到 ${p.split('\\').pop()}` : '已取消'));
    return;
  }

  if (act === 'zip-import') {
    confirmDialog({
      title: '导入数据包？',
      message: '当前数据会被压缩包里的内容整份替换。导入前会自动备份到 backups。',
      okText: '选择文件',
      danger: true,
    }).then((ok) => {
      if (!ok) return;
      importDataZip().then((p) => {
        if (!p) { toast('已取消或文件不对'); return; }
        dropPending();
        toast('已导入，正在重新加载');
        setTimeout(() => location.reload(), 700);
      });
    });
    return;
  }

  if (act === 'export') {
    exportBackup().then((p) => toast(p ? '已导出到数据目录 / backups' : '导出失败'));
    return;
  }

  if (act === 'clear-all') {
    confirmDialog({
      title: '清除全部数据？',
      message: '作业、通知和设置会一起清掉。清之前会自动导出一份备份到 backups。',
      okText: '全部清除',
      danger: true,
    }).then((ok) => {
      if (!ok) return;
      clearAll().then(() => {
        dropPending();
        toast('已清除，正在重新加载');
        setTimeout(() => location.reload(), 700);
      });
    });
    return;
  }

  if (act === 'refresh-backups') {
    refreshBackups();
    toast('已刷新备份列表');
    return;
  }

  const backupBtn = e.target.closest('[data-backup]');
  if (backupBtn) {
    const name = backupBtn.dataset.backup;
    confirmDialog({
      title: '恢复这份备份？',
      message: '当前数据会先自动备份，然后再用这份 JSON 覆盖。',
      okText: '恢复',
      danger: true,
    }).then((ok) => {
      if (!ok) return;
      restoreBackupFile(name).then((p) => {
        if (!p) { toast('恢复失败，备份可能不完整'); return; }
        toast('已恢复，正在重新加载');
        setTimeout(() => location.reload(), 700);
      });
    });
    return;
  }

  if (act === 'wipe') {
    confirmDialog({
      title: '清空今天的内容？',
      message: '这一天的作业、早读和通知都会被删除，历史记录不受影响。',
      okText: '清空',
      danger: true,
    }).then((ok) => {
      if (!ok) return;
      const d = today();
      const dayBak = state().days[d];
      const readBak = state().reads[d];
      if (!dayBak && !readBak) { toast('今天没有可清空的内容'); return; }
      delete state().days[d];
      delete state().reads[d];
      markDay(d);
      markDay(d, 'reads');
      save();
      toast('已清空今天的内容', {
        label: '撤销',
        onClick: () => {
          if (dayBak) state().days[d] = dayBak;
          if (readBak) state().reads[d] = readBak;
          markDay(d);
          markDay(d, 'reads');
          save();
          toast('已恢复');
        },
      });
    });
  }
}

/* ---------- 其它 ---------- */

/** 1.0.0-alpha.1 → 「Alpha 1.0」；正式版则显示 vX.Y.Z */
function prettyVersion(v) {
  return vernameOf(v) || `v${v}`;
}

