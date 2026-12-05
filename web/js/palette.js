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

export const RAMP_NAMES = Object.keys(RAMPS);
export const RAMP_LABELS = {
  red: '红', blue: '蓝', purple: '紫', teal: '青', amber: '琥珀',
  green: '绿', coral: '珊瑚', gray: '灰', pink: '粉',
};

/** 默认九科；用户可在设置里改名、换色、停用或增删（如浙江的「技术」） */
export const DEFAULT_SUBJECTS = [
  { id: 'chinese',   name: '语文', ramp: 'red',    on: true },
  { id: 'math',      name: '数学', ramp: 'blue',   on: true },
  { id: 'english',   name: '英语', ramp: 'purple', on: true },
  { id: 'physics',   name: '物理', ramp: 'teal',   on: true },
  { id: 'chemistry', name: '化学', ramp: 'amber',  on: true },
  { id: 'biology',   name: '生物', ramp: 'green',  on: true },
  { id: 'politics',  name: '政治', ramp: 'coral',  on: true },
  { id: 'history',   name: '历史', ramp: 'gray',   on: true },
  { id: 'geography', name: '地理', ramp: 'pink',   on: true },
];

/** 作业类型：short 是展示页和列表前面的小方块字 */
export const DEFAULT_TYPES = [
  { id: 'written',  name: '书面', short: '书' },
  { id: 'recite',   name: '读背', short: '读' },
  { id: 'preview',  name: '自学', short: '自' },
  { id: 'organize', name: '整理', short: '整' },
];

/** 处置：可并列多个，都不勾就是「无」 */
export const DEFAULT_MARKS = [
  { id: 'submit',    name: '上交' },
  { id: 'selfcheck', name: '自纠' },
  { id: 'check',     name: '检查' },
];

/* ---------- 自带的积木类别与预设块 ---------- */

/** 行为（10 块） */
export const DEFAULT_ACTIONS = [
  '完成', '订正', '默写', '抄写', '预习', '复习', '整理', '查阅', '熟读', '背诵',
];

/** 材料（10 块） */
export const DEFAULT_MATERIALS = [
  '课本', '试卷', '习题', '词汇', '课文', '导学案', '练习册', '笔记本', '作业本', '错题本',
];

/** 附加（5 块） */
export const DEFAULT_ADDITIONAL = [
  '翻译课文', '整理注释', '预习新课', '写到积累本', '放学收起来',
];

/** 补充：把前后内容连起来的虚词与标点（15 块） */
export const DEFAULT_EXTRAS = [
  '和', '或', '上', '并且', '写到', '补齐', '其一',
  '，', '；', '、', '/', '“', '”', '（', '）',
];

/** 积木类别：顺序是 行为 → 材料 → 补充 → 附加；「范围」单独一行、不在这里 */
export const DEFAULT_CATS = [
  { id: 'action', name: '行为', items: [] },
  { id: 'material', name: '材料', items: [] },
  { id: 'extra', name: '补充', items: [] },
  { id: 'additional', name: '附加', items: [] },
];

/** 范围：before/after 夹住数字，例：P + 45-60 → P45-60 */
export const DEFAULT_PREFIXES = [
  { id: 'p',      label: 'P…',      before: 'P',     after: '' },
  { id: 't',      label: 'T…',      before: 'T',     after: '' },
  { id: 'unit',   label: 'Unit …',  before: 'Unit ', after: '' },
  { id: 'sec',    label: '§ …',     before: '§ ',    after: '' },
  { id: 'pagecn', label: '第…页',   before: '第',    after: '页' },
  { id: 'qcn',    label: '第…题',   before: '第',    after: '题' },
  { id: 'unitcn', label: '第…单元', before: '第',    after: '单元' },
  { id: 'lesson', label: '第…课',   before: '第',    after: '课' },
  { id: 'copy',   label: '第…份',   before: '第',    after: '份' },
  { id: 'sheet',  label: '第…张',   before: '第',    after: '张' },
];

/**
 * 上一版的默认值，只给迁移用：
 * 迁移时把「老默认块」丢掉、换成新表，只保留用户自己加的块。
 */
export const LEGACY_ACTIONS = [
  '完成', '订正', '背诵', '默写', '抄写', '预习', '复习', '整理', '熟读', '积累', '搜集',
];
export const LEGACY_MATERIALS = [
  '练习册', '导学案', '试卷', '周测卷', '错题本', '课本',
  '单词', '课后题', '笔记本', '作业本', '限时练',
];
export const LEGACY_ADDITIONAL = [
  '写到作业纸上', '翻译文章', '整理笔记', '写在积累本上',
];
export const LEGACY_EXTRAS = [
  '和', '或', '并', '其一', '部分', '跟上', '写到', '补齐',
  '，', '；', '、', '“', '”', '（', '）',
];
/** 老的范围前缀里去掉「第…套」，新增「§ …」 */
export const LEGACY_PREFIX_IDS = ['p', 't', 'sheet', 'copy', 'lesson', 'set', 'unit', 'pagecn', 'qcn', 'unitcn'];

/** 造句积木的代表色（预览里也用它） */
export const DEFAULT_COLORS = {
  action: '#2C7BC9',
  material: '#2E7D53',
  extra: '#B7791F',
  range: '#6C5CE7',
  custom: '#6B6B66',
};

/** 用时估算：类型基础分钟 + 每字分钟，按 step 取整，上限 max */
export const DEFAULT_MINUTES = {
  base: { written: 8, recite: 12, preview: 8, organize: 5 },
  perChar: 0.45,
  step: 5,
  max: 90,
};

/** 班长通知模板 */
export const DEFAULT_NOTICE_TEMPLATES = [
  '明早体检，记得空腹',
  '下周一升旗仪式，7:20 操场集合',
  '周五下午大扫除，自带抹布',
  '本周五家长会，请转告家长',
  '回执单明早交，记得签名',
  '图书角借的书本周内归还',
  '运动会报名截止到周三',
  '周三下午第三节改上自习',
  '值日生放学后擦黑板、倒垃圾',
  '雨天路滑，上下楼梯慢一点',
];

/** 兼容旧名 */
export const NOTICE_TEMPLATES = DEFAULT_NOTICE_TEMPLATES;

/* ---------- 数量上限：防极端用法，正常使用远远够 ---------- */

export const LIMITS = {
  presetPerCat: 100,   // 单个积木类别最多 100 块（内置 + 自定义）
  presetRange: 50,     // 范围前缀最多 50 个
  tokensPerItem: 50,   // 拼句子模式一条最多 50 块
  manualChars: 500,    // 直接写模式一条最多 500 字
  userCats: 20,        // 自己最多加 20 个类别（加上自带 4 个 + 范围共 25 行）
  userSubjects: 15,    // 自己最多加 15 个科目（加上自带九科共 24 个）
  types: 10,
  marks: 10,
};
