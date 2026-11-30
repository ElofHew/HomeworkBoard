/** 科目配色：[浅底, 深字, 强调] */
export const RAMPS = {
  red:    { light: ['#FCEBEB', '#7A1D1D', '#D33F3F'], dark: ['#3B1515', '#F7C1C1', '#E05656'] },
  blue:   { light: ['#E6F1FB', '#0C447C', '#2C7BC9'], dark: ['#0E2439', '#B5D4F4', '#4E9BE8'] },
  purple: { light: ['#EEEDFE', '#3C3489', '#6C63D4'], dark: ['#1E1B3A', '#CECBF6', '#8B82E8'] },
  teal:   { light: ['#E1F5EE', '#0A5342', '#16926D'], dark: ['#0A2A22', '#9FE1CB', '#25A87F'] },
  amber:  { light: ['#FAEEDA', '#633806', '#C98212'], dark: ['#2E2413', '#FAC775', '#E0A23C'] },
  green:  { light: ['#EAF3DE', '#27500A', '#639922'], dark: ['#182A0C', '#C0DD97', '#7CB33A'] },
  coral:  { light: ['#FAECE7', '#712B13', '#CE5330'], dark: ['#311911', '#F5C4B3', '#E0704C'] },
  gray:   { light: ['#F1EFE8', '#2C2C2A', '#888780'], dark: ['#24241F', '#D3D1C7', '#9A9891'] },
  pink:   { light: ['#FBEAF0', '#72243E', '#C64A76'], dark: ['#2E1220', '#F4C0D1', '#E06A95'] },
};

/** 九科固定顺序，全校铺开时可用性最好 */
export const SUBJECTS = [
  { id: 'chinese',  name: '语文', ramp: 'red' },
  { id: 'math',     name: '数学', ramp: 'blue' },
  { id: 'english',  name: '英语', ramp: 'purple' },
  { id: 'physics',  name: '物理', ramp: 'teal' },
  { id: 'chemistry',name: '化学', ramp: 'amber' },
  { id: 'biology',  name: '生物', ramp: 'green' },
  { id: 'politics', name: '政治', ramp: 'coral' },
  { id: 'history',  name: '历史', ramp: 'gray' },
  { id: 'geography',name: '地理', ramp: 'pink' },
];

export const SUBJECT_MAP = Object.fromEntries(SUBJECTS.map((s) => [s.id, s]));

export const TYPES = [
  { id: 'written',  name: '书面', short: '书' },
  { id: 'recite',   name: '读背', short: '读' },
  { id: 'preview',  name: '自学', short: '自' },
  { id: 'organize', name: '整理', short: '整' },
];

export const TYPE_MAP = Object.fromEntries(TYPES.map((t) => [t.id, t]));

/** 处置：一条作业最终怎么处理，四选一 */
export const MARKS = [
  { id: 'submit',    name: '上交' },
  { id: 'selfcheck', name: '自纠' },
  { id: 'check',     name: '检查' },
  { id: 'none',      name: '无' },
];

export const MARK_MAP = Object.fromEntries(MARKS.map((m) => [m.id, m]));

/** 造句积木 */
export const ACTIONS = [
  '完成', '订正', '背诵', '默写', '抄写', '预习', '复习',
  '整理', '熟读', '积累', '搜集',
];

export const MATERIALS = [
  '练习册', '导学案', '试卷', '周测卷', '错题本', '课本',
  '听力', '单词', '课后题', '笔记本', '作业本', '限时练',
];

/** 补充：用来把前后内容连起来的虚词与标点 */
export const EXTRAS = [
  '和', '或', '并', '其一', '部分', '跟上', '写到', '补齐',
  '，', '；', '、', '“', '”', '（', '）',
];

/** 范围前缀：把数字包装成 token */
export const PREFIXES = [
  { id: 'p',      label: '页码 P',  wrap: (n) => `P${n}` },
  { id: 't',      label: '题号 T',  wrap: (n) => `T${n}` },
  { id: 'sheet',  label: '第…张',   wrap: (n) => `第${n}张` },
  { id: 'copy',   label: '第…份',   wrap: (n) => `第${n}份` },
  { id: 'lesson', label: '第…课',   wrap: (n) => `第${n}课` },
  { id: 'set',    label: '第…套',   wrap: (n) => `第${n}套` },
  { id: 'unit',   label: 'Unit',    wrap: (n) => `Unit ${n}` },
];

export const PREFIX_MAP = Object.fromEntries(PREFIXES.map((p) => [p.id, p]));

/** 交作业的时点：在「今天/明天/后天」之外再细化到一天里的某个时段 */
export const SLOTS = ['课前', '早饭后', '午休后', '晚饭后'];

/** 班长通知模板 */
export const NOTICE_TEMPLATES = [
  '周五下午大扫除，请自带抹布',
  '明天第三节课与第{ }节对调',
  '请于明早交回执单，勿忘签名',
  '下周一升旗仪式，7:20 操场集合',
  '明早体检，需空腹',
  '本周五家长会，请通知家长',
  '今晚放学后教室不留人，请带走贵重物品',
];
