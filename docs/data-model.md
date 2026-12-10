# 数据模型

数据全部是本地 JSON，位置 `%APPDATA%\top.danevan.hwb\`。**`schema` 固定为 2，版本对不上就当没有数据，不做任何转换。**

---

## 数据模型

位置：`%APPDATA%\top.danevan.hwb\`（就是 `tauri.conf.json` 里 identifier 的最后一段）

| 文件 | 内容 |
|---|---|
| `app.json` | `{ schema, settings, recent }`：设置、词表、科目、最近用过的句子 |
| `days/YYYY-MM-DD.json` | `{ date, notices, subjects, checks }`，一天一个文件：作业与班级通知 |
| `reads/YYYY-MM-DD.json` | 结构和 `days` 完全一样，存这一天的**早读任务** |
| `snapshots/board-YYYY-MM-DD.json` | 每天首次改动前把完整状态存一份；保留天数读 `settings.snapshotKeep`（7 / 14 / 30） |
| `backgrounds/<时间戳>.<ext>` | 导入的壁纸，最多 30 张 |
| `backups/` | 备份 JSON、导入前的保险 ZIP（打包数据包时跳过） |
| `exports/` | PNG / HTML / CSV / 数据包 ZIP |

**`schema` 固定为 2。** 读到的 `schema` 不等于 2 就当没有数据，**不做任何转换或迁移**——本项目不保证跨大版本兼容，换新版就是全新开始。

写入都是 `.tmp` + rename；`storage.js` 维护 `lastSettings` / `lastDays` / `lastReads` 快照，落盘时只写变化的文件（`save_settings` / `save_day` / `delete_day`，后两个带 `kind` 参数：省略或 `days` 写 `days/`，`reads` 写 `reads/`）。

```jsonc
// app.json
{
  "schema": 2,
  "settings": {
    "theme": "light", "pin": "0000",
    "mode": "homework",
    "subjects": [{ "id": "chinese", "name": "语文", "ramp": "red", "color": "", "on": true, "builtin": true }],
    "editor": { "cats": [], "prefixes": [], "types": [], "marks": [], "colors": {},
                "minutes": { "base": {}, "perChar": 0.45, "step": 5, "max": 90 } },
    "ui": { "scale": 1, "text": 1, "accent": "#185FA5" },
    "display": { "scale": 1, "layout": "manual", "layoutMode": "auto", "order": [], "fill": false },
    "read": { "on": true, "quote": false, "countdown": false, "enrollYear": 0, "holidays": false,
              "cdStyle": "ring", "banner": true, "theme": "follow",
              "bgMode": "follow", "bgImage": "", "bgFit": "cover",
              "cats": [{ "id": "classic", "name": "古文名句", "on": true, "builtin": true },
                       { "id": "u-1a2b", "name": "班级自创", "on": true, "builtin": false, "items": ["…"] }],
              "pick": { "date": "2026-12-10", "t": "不积跬步，无以至千里", "seen": ["…"] } },
    "notice": { "pos": "top", "scale": 1, "bg": "", "fold": false, "carousel": false },
    "update": { "auto": true, "lastCheck": 0 }
  },
  "recent": ["背默《赤壁赋》第二段"]
}

// days/2026-12-05.json
{
  "date": "2026-12-05",
  "notices": [{ "id": "n1", "text": "明早体检，记得空腹", "author": "", "at": "2026-12-05T08:00:00Z" }],
  "subjects": {
    "math": {
      "updatedAt": "2026-12-05T09:12:00Z",
      "items": [{
        "id": "i1", "text": "完成练习册 P45-60", "type": "written",
        "marks": ["submit"], "due": "2026-12-05", "slot": "下午",
        "minutes": null, "order": 0, "manual": false,
        "tokens": [{ "kind": "action", "text": "完成" }]
      }]
    }
  },
  "checks": ["i1"]
}
```

- `settings.mode` 是当前看的是哪一套：`homework` 作业 / `read` 早读。两套按天数据各存一个目录（`days/`、`reads/`），结构一模一样；`dayMap()` 按模式取对应的那一份，`getDay()` / `assignmentsOf()` / `putAssignment()` 都走它。
- 班级通知**永远**在 `days/` 里：切到早读也不影响通知条。
- `settings.read` 是早读页的开关与样式：`on` 总开关（关掉后整套早读隐藏，数据仍在）、`quote` 励志语、`countdown` 倒计时、`enrollYear` 入学年份（0＝按当前学年推算，高考年份 = +3）、`holidays` 节日节气、`cdStyle` 圆环/进度条/纯数字、`banner` 今日检查横幅、`theme` 跟随全局/经典样式、`bgMode` + `bgImage` + `bgFit` 早读页独立背景。
- `settings.read.cats` 是句库分类：内置三类 `classic / quote / modern` 只存开关（不能删改名），自建类别存 `name` 和 `items`（一行一句）。池子 = 启用的内置类 + 启用的自建类。
- `settings.read.pick` 记今天的励志语：`date` + `t`（正文，同一天固定），`seen` 是已读的正文列表（读完一轮清空重来）；按正文记，改分类或改句子都不会打乱「不重复」。
- 作业按**科目 id 作键**存在 `subjects` 里：科目改名不影响数据，`items` 里也不用再重复写 `subjectId`。读的时候用 `assignmentOf(date, subjectId)` / `assignmentsOf(date)`。
- `due` 挂在**单条作业**上，这是「分天交」的基础；`slot` 取值 课前 / 早读 / 午后 / 饭后 / 晚上。
- 科目可带 `color`（任意 hex），有它时优先于 `ramp`；`color.js` 负责从 hex 派生浅底/字色/强调色。
- `editor.cats[].color` 可以是 hex 或命名色（action/material/extra/range/custom），渲染时统一转成 `--blk` 变量。
- `checks` 是当天的勾选列表，只存 item id，重启后仍在。
- 内置项带 `builtin` 标记（科目、类别）或按默认 id/文本判定（类型、处置、范围、预设块），前端据此隐藏删除/改名入口，处理器里也做了兜底。
- `settings.noticeTemplates` 存通知预设，默认取 `DEFAULT_NOTICE_TEMPLATES`，这一项允许全量编辑。
- `editor.cats` 是可配置的积木类别；`normalizeEditor()` 只做「校验 + 补默认」，不碰任何旧结构。
- `tokens` 是积木快照，编辑条目时用它还原积木；`manual: true` 的条目没有 tokens，编辑时回到「直接写」。

## 数量上限（`palette.LIMITS`）

| 项 | 上限 | 落点 |
|---|---|---|
| 单类预设块 | 100 | 设置里加块、编辑器「添加」 |
| 范围前缀 | 50 | 设置 → 编辑器 → 范围 |
| 单条积木 | 50 | `compose.pushToken` / `pushRange`（超了返回 false，编辑器 toast） |
| 直接写字数 | 500 | 输入框 `maxlength` |
| 自己加的类别 | 20 | 设置 → 加类别 |
| 自己加的科目 | 15 | 设置 → 加科目 |
| 类型 / 处置 | 10 / 10 | 设置 → 编辑器 |

`load()` 里还会按这些上限截一遍，手改 JSON 也不会把界面撑坏。

---

> 构建、调试、目录结构与发版流程见 [开发文档](development.md)。
