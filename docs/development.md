# 开发文档

## 技术栈

| 层 | 选型 |
|---|---|
| 外壳 | Tauri 2（Rust） |
| 渲染 | WebView2（Chromium） |
| 前端 | 原生 HTML/CSS/JS，**零构建**、无 npm、无打包器 |
| 存储 | 本机 JSON（Rust 侧原子写） |
| 打包 | 单个 exe（约 3.4 MB） |

前端就是普通静态文件，Tauri 编译时嵌入 exe，不需要 Node。

---

## 环境

1. **Rust**（rustup，MSVC 工具链）
2. **VS Build Tools** 的「使用 C++ 的桌面开发」工作负载
3. **WebView2 运行时**（Win11 自带）

## 构建

用仓库根目录的构建脚本，不用记路径：

```bash
./build.sh                  # release，产物 target/release/
./build.sh --debug          # debug，产物 target/debug/
./build.sh --installer      # 编完顺手打 NSIS 安装包
```

同一套逻辑还有 Windows PowerShell 版 `build.ps1`，参数是 `-Debug` / `-Installer`。

脚本只做三件事：定位仓库根目录、从 `src/Cargo.toml` 读包名与版本、调 `cargo build --release --manifest-path src/Cargo.toml`。**没有任何绝对路径**，谁 clone 下来都能直接用。

产物目录固定在**仓库根目录的 `target/`**，由根目录的 `.cargo/config.toml` 决定：

```toml
[build]
target-dir = "target"
```

所以无论在根目录还是 `src/` 里跑 `cargo`，产物都落在同一个地方（`target/release/homework-board.exe`），不会出现两份增量缓存。

- 首次编译 ~350 个 crate，**6–10 分钟**；
- 之后只改前端约 **40–50 秒**；
- release profile 用 `lto = false` + `codegen-units = 16` + `incremental = true`，重编才不会动辄几分钟。

### 安装包（NSIS）

`installer/installer.nsi` 是 NSIS 3 脚本，向导式（MUI2、简体中文）：

- **组件页**可选「桌面快捷方式」「开始菜单快捷方式」，程序本体必装；
- 默认装到 `%ProgramFiles%\HomeworkBoard`，写入卸载项（含显示图标、版本、大小估算）；
- **已安装检测**：读 `HKLM\Software\HomeworkBoard\Version`，有旧版本就提示「将更新到 x.y.z，数据保留」并沿用原安装目录；同版本则问要不要重装；
- **结束旧实例**：覆盖前 `taskkill` 掉正在跑的进程，然后用「追加方式打开 exe 失败」判断是否退干净，最多等 5 轮；
- 卸载时问一句要不要一并删掉用户数据（`%APPDATA%\top.danevan.homeworkboard`），`/S` 静默卸载则保留；
- 支持 `setup.exe /S` 静默安装与 `uninstall.exe /S` 静默卸载。

版本号由构建脚本从 `Cargo.toml` 读出来，用 `/D` 传给 NSIS（`1.6.0-alpha.1` → 显示版本 `1.6.0-alpha.1`、文件版本 `1.6.0.1`）。也可以手动调 `makensis`：

```bash
makensis /DAPP_SRC=target/release/homework-board.exe /DAPP_VERSION=1.6.0-alpha.1 /DAPP_FILEVERSION=1.6.0.1 installer/installer.nsi
```

输出：`target/<包名>-<版本>-setup.exe`。

## 调试

```bash
set WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS=--remote-debugging-port=9444
homework-board.exe
```

浏览器打开 `http://127.0.0.1:9444`，可当普通网页调（改完前端要重新编译，因为文件是嵌入的）。
批量验证时可配合 CDP 的 `Emulation.setDeviceMetricsOverride` 模拟不同分辨率。

---

## 目录

```
HomeworkBoard/
├── build.sh / build.ps1      构建脚本（无绝对路径）
├── installer/installer.nsi   NSIS 安装包脚本
├── meta.json                 版本元数据（远程更新检测读它）
├── docs/                     使用与开发文档
├── web/                      前端（编译期嵌入 exe）
│   ├── index.html
│   ├── css/style.css         全部样式，主题变量在 :root
│   └── js/
│       ├── app.js            路由、全局点击/输入委托、进场动画
│       ├── storage.js        唯一存储入口：invoke 读写 JSON
│       ├── state.js          配置合并与迁移、按天分桶、汇总、导出文本
│       ├── compose.js        造句机：积木序列、数字键、范围、估时
│       ├── palette.js        色板与全部默认值（可被设置覆盖）
│       ├── icons.js          SVG 图标
│       ├── update.js         检测更新：比对远程 meta.json 的 vercode
│       ├── export-image.js   把一天作业画成 PNG（canvas）
│       ├── util.js           日期、转义、中文连写规则
│       ├── ui.js             toast / 右上角通知卡 / 弹窗 / PIN / 全屏 / 防息屏
│       └── views/            home · subject · display · notice · settings · week · stats
│           ├── foot.js       主页/本周/统计共用的底栏
│           ├── bgpicker.js   背景图库弹窗
│           └── tpl/          每个页面一份骨架模板，只负责排版
├── src/                     桌面侧（原 src-tauri）
│   ├── Cargo.toml
│   ├── tauri.conf.json
│   ├── icons/icon.ico
│   └── src/main.rs           托盘、热键、单实例、自启、原子写、快照、防息屏
└── target/                   构建产物（不进仓库）
```

## 路由

`#/` 首页 · `#/s/<subjectId>` 布置页 · `#/display` 展示页 · `#/notice` 通知 · `#/settings` 设置

`app.js` 统一 `render()`，切换路由时重放一次 `view-enter` 进场动画，动画结束就移除该类——否则后续局部重绘会重复播放。

---

## 数据模型

位置：`%APPDATA%\top.danevan.homeworkboard\`

| 文件 | 内容 |
|---|---|
| `config/settings.json` | `{ settings, recent }` |
| `days/YYYY-MM-DD.json` | `{ notices, assignments }`，一天一个文件 |
| `snapshots/board-YYYY-MM-DD.json` | 每天首次改动前把「组装后的完整状态」存一份；保留天数读 `settings.snapshotKeep`（7 / 14 / 30，默认 30），`save_settings` / `save_day` 写完都会 `prune_snapshots` 清一遍 |
| `board.json.migrated` | 老版本单文件，迁移后留底 |

写入都是 `.tmp` + rename；前端 `storage.js` 维护 `lastSettings` / `lastDays` 快照，落盘时只写变化的文件（`save_settings` / `save_day` / `delete_day`）。

```jsonc
{
  "schemaVersion": 1,
  "settings": {
    "theme": "light", "pin": "0000", "rotateSeconds": 15,
    "subjects": [{ "id": "chinese", "name": "语文", "ramp": "red", "on": true }],
    "editor": { "actions": [], "materials": [], "extras": [], "prefixes": [], "types": [], "marks": [],
                "colors": {}, "minutes": { "base": {}, "perChar": 0.45, "step": 5, "max": 90 } },
    "ui":     { "scale": 1, "text": 1, "accent": "#185FA5", "half": 0 },
    "display":{ "scale": 1, "showMinutes": false, "bg": "", "layout": "manual", "order": [],
                "drag": true, "fill": false },
    "notice": { "pos": "top", "scale": 1, "bg": "" },
    "estimateOn": true
  },
  "days": {
    "2026-12-01": {
      "notices": [{ "id": "x", "text": "…", "author": "", "at": "…" }],
      "assignments": [{
        "subjectId": "math", "updatedAt": "…",
        "items": [{
          "id": "x", "text": "完成练习册 P45-60", "type": "written",
          "marks": ["submit"], "needSubmit": true, "needCheck": false,
          "due": "2026-12-01", "slot": "晚饭后", "minutes": 15,
          "manual": false,
          "tokens": [{ "kind": "action", "text": "完成" }]
        }]
      }]
    }
  },
  "recent": []
}
```

- `due` 挂在**单条作业**上，这是「分天交」的基础；`slot` 取值 课前 / 早读 / 午后 / 饭后 / 晚上。
- 科目可带 `color`（任意 hex），有它时优先于 `ramp`；`color.js` 负责从 hex 派生浅底/字色/强调色。
- `editor.cats[].color` 可以是 hex 或命名色（action/material/extra/range/custom），渲染时统一转成 `--blk` 变量。
- `checks` 是当天的勾选列表，只存 item id，重启后仍在。
- 内置项带 `builtin` 标记（科目、类别）或按默认 id/文本判定（类型、处置、范围、预设块），前端据此隐藏删除/改名入口，处理器里也做了兜底。
- `settings.noticeTemplates` 存通知预设，默认取 `DEFAULT_NOTICE_TEMPLATES`，这一项允许全量编辑。
- `editor.cats` 是可配置的积木类别；老数据的 `actions/materials/additional/extras` 在 `mergeEditor` 里自动折进 cats。
- `tokens` 是积木快照，编辑条目时用它还原积木；`manual: true` 的条目没有 tokens，编辑时回到「直接写」。
- 老数据只有 `settings.enabled` 数组、`day.notice` 单条通知，加载时自动迁移（`state.js`）。
- 编辑词表有一次性的 `editor.migrate` 标记，用来同步默认值调整。

## 展示页布局

- 瀑布流：`.board { column-count: 1|2|3 }` + `.card { break-inside: avoid }`，卡片按内容高度自理。
- 填充模式：`.board.fill` 换成 grid，`grid-auto-rows: 1fr` 让卡片铺满。
- 拖动：`position: fixed` 跟随指针，DOM 里换 `.card-ph` 占位块，松手后原地还原、不重绘。
- 背景图存在 `backgrounds/`，文件名是导入时的时间戳（`1796457789.jpg`），最多留 30 张，超出由 `prune_backgrounds` 删最旧的；`list_backgrounds` 按时间戳从新到旧返回，`load_background` 返回 data URL。
- **背景图的 data URL 必须直接写到元素的 `background-image` 上**（全局背景是 `#bg-layer` 这个真实元素，展示页独立背景写在 `.view-display` 上）：不能塞进 CSS 自定义属性，Chromium 会把超长的变量值截断（实测约 1.9MB），2MB 以上的图会渲染不出来、看起来像回退成了纯色。
- 设置里的图库弹窗（`web/js/views/bgpicker.js`）把原图用 canvas 缩到 360px 宽再进 DOM，避免几十张原图占内存；编辑态整张图盖红色遮罩 + 红叉，点整张图即删除，同时禁用「应用」。
- 毛玻璃由 `ui.glass` 控制，`data-glass="1"` + `--glass-blur/--glass-alpha` 让面板走 `backdrop-filter`。
- 展示页轮播由 `display.showPager` 控制（默认关），开启后每页 6 张、12 秒一翻。
- 字号：`--dsp = clamp(26px, 3.6vh, 80px)` × `--dsp-scale`（设置三档）× `--fit`（只在溢出时向下缩，最低 0.7）。
  用 vh 而不是 vw：窗口化时宽度不大，vw 会让字显得特别小；也不再「内容少就放大」，
  否则窗口/全屏切换时字体会突然跳一大截。

## 数量上限（`palette.LIMITS`）

| 项 | 上限 | 落点 |
|---|---|---|
| 单类预设块 | 100 | 设置里加块、编辑器「加预设块」 |
| 范围前缀 | 50 | 设置 → 编辑器 → 范围 |
| 单条积木 | 50 | `compose.pushToken` / `pushRange`（超了返回 false，编辑器 toast） |
| 直接写字数 | 500 | 输入框 `maxlength` |
| 自己加的类别 | 20 | 设置 → 加类别 |
| 自己加的科目 | 15 | 设置 → 加科目 |
| 类型 / 处置 | 10 / 10 | 设置 → 编辑器 |

`load()` 里还会按这些上限截一遍老数据，手改 JSON 也不会把界面撑坏。

## 桌面侧（`src/src/main.rs`）

命令：`load_state`（组装成完整状态）/ `save_settings` / `save_day` / `delete_day` /
`data_stats` / `pick_background` / `list_backgrounds` / `delete_background` / `load_background` / `export_data_zip` / `import_data_zip` / `restore_snapshot` / `export_backup` / `clear_all` / `save_png` /
`list_snapshots` / `read_snapshot` / `data_path` / `open_data_dir` / `open_url`（只接受 https，用 explorer 交给默认浏览器） /
`set_fullscreen` / `set_awake` / `set_autostart` / `autostart_enabled` / `app_info`。

托盘、全局热键 `Ctrl+Alt+H`、单实例、开机自启（注册表）、关窗只隐藏、展示时阻止息屏。

开机自启：`set_autostart` 写 `HKCU\...\Run`，值为 `<exe> --autostart`；启动时读命令行里的 `--autostart`，再读 `settings.ui.startHidden` 决定 `w.hide()` 还是 `w.show()`（窗口在 conf 里 `visible:false`，由 setup 统一决定）。

## 前端全局行为

- 右键菜单：非输入框一律 `preventDefault`；输入框（INPUT/TEXTAREA/contentEditable）保留。
- `Ctrl+P` 打印被拦截；`Ctrl+R`、`Ctrl +/-/0` 不动。
- 毛玻璃下给次要文字提色、给积木加细描边、给工具按钮换次一级底色——只改颜色，不动布局。

---

## 踩过的坑

- **大背景图渲染不出来、回退成纯色**：data URL 塞进 CSS 自定义属性（`--app-bg-image`）会被 Chromium 截断到约 1.9MB，2MB 以上的图就废了；直接写到元素的 `background-image` 上则完整保留，所以全局背景改用 `#bg-layer` 元素。
- **WebView2 自定义协议（`register_uri_scheme_protocol`）在本项目里没生效**：`hwbg://localhost/<name>` 取不到图（试过 CORS 头也不行），最后放弃这条路，回到 data URL + 元素级样式。
- **字体是否存在不能靠 `document.fonts.check`**：它对系统字体不可靠；改用 canvas 量「指定字体 + 兜底」与「纯兜底」的宽度差（`state.fontAvailable`）。
- **窗口 `visible: false` 不保险**：开机自启要缩托盘时，只靠 conf 里 `visible:false` 不够（窗口仍可能被显示），setup 里必须显式 `w.hide()`；判断窗口是否真的隐藏看 `app_info().windowVisible`（`WebviewWindow::is_visible()`）。
- **`refresh(selector, html)` 是整体替换 `outerHTML`**：传进去的 HTML 必须自带容器（如 `<div class="tpl-manage" id="ntpl-manage">…</div>`），只传内部片段会把容器连同 id 一起换掉。
- **预设块大改要走迁移**：`palette.js` 里保留了 `LEGACY_*`，`migrateEditor`（`editor.migrate = 'alpha-1.6'`）把老的默认块换成新表、只保留用户自己加的块，并重排类别与范围前缀；改默认词表时务必同步这段和 `isBuiltin*`。
- **canvas 缩略图会因跨源被污染**：只有 data URL 源才不会污染画布；换成协议地址就必须加 `crossOrigin` 且服务端回 CORS 头。

1. **`closest('[data-theme]')` 一定命中 `<html>`**：主题写在 `documentElement` 上，任何点击都会先匹配到它，导致分支提前 return、按钮像坏了一样。设置在 `<html>`/`<body>` 上的 data 属性不能当按钮选择器。
2. **媒体查询覆盖要放文件末尾**：`@media (max-width:1100px)` 里的 `#build-area { flex:none }` 会被后面同特异性的 `flex:1` 盖掉。
3. **`.chip.slot` 会盖掉 `.chip.on`**：同类特异性时后写的赢，选中态要写 `.chip.slot.on`。
4. **重绘后重复绑事件**：展示页拖动每次 render 都绑一遍 pointer 监听，交换一次后会触发两次。现在统一用 `AbortController`，重绑前 abort。
5. **`animation: both` 会覆盖内联 transform**：卡片入场动画带 fill 模式，拖动时卡片不跟手，加 `animation: none` 才正常。
6. **半高模式的点击层必须挂在 `body`**：挂在 `#app` 里会被祖先的 `transform: scale()` 一起缩放。
7. **Python 写文件会带 CRLF**：仓库 `.gitattributes` 要求 LF，改完记得 `open(...,'wb')` + 替换 `\r\n`。
8. **首次 `cargo build` 会超时**：用增量续跑，或临时关 LTO。
9. **不要用 `file://` 打开 `web/index.html`**：会提示「请从桌面应用启动」，这是故意的。

## 版本号与 meta.json

版本字符串是 `1.6.0-alpha.1` 这种 semver，界面显示成「Alpha 1.6」。另有一套**五位版本代码**用来比大小：

| 位 | 含义 | 例（1.6.0-alpha.1） |
|---|---|---|
| 第 1–3 位 | 主.次.修 | `160` |
| 第 4 位 | 0 正式 / 1 Alpha / 2 Beta | `1` |
| 第 5 位 | 测试版序号最后一位 | `1` |

合起来 `16011`。`web/js/update.js` 的 `vercodeOf()` 负责换算，`vernameOf()` / `tagOf()` 一起给出「Alpha 1.6」「Alpha-1.6」。

`meta.json` 在仓库根目录，是给更新检测用的元数据：

```json
{
  "name": "班级作业板",
  "repo": "https://github.com/ElofHew/HomeworkBoard",
  "release":     { "version": "1.7.0-beta.1", "vername": "Beta 1.7", "vercode": 17021, "date": "...", "tag": "Beta-1.7" },
  "pre-release": { ... 或全 null ... },
  "last-release": { ... 或全 null ... }
}
```

程序启动 3 秒后（或设置页点「检测更新」时）拉
`https://raw.githubusercontent.com/ElofHew/HomeworkBoard/refs/heads/master/meta.json`，
**只比 `vercode`**：远程比本地大就在右上角弹通知，点击打开 `releases/tag/<tag>`。不做下载与静默安装。

## 测试

仓库里没有提交测试代码（`.workbuddy/` 整个不进仓库），本地这套脚本在 `.workbuddy/test/`：

- `run-tests.mjs`：用 WebView2 远程调试端口（CDP）驱动界面，覆盖七条路由、设置七个分区、跨分区搜索、编辑器（拼句子/直接写/未保存拦截）、展示页、通知、统计、背景图库（含编辑态遮罩）、更新检测（替身 fetch 跑「有新版/已最新/断网」三条路）、数量上限与落盘。跑之前会自动备份 `config/days/snapshots`，跑完还原。
  ```bash
  node .workbuddy/test/run-tests.mjs --exe target/release/homework-board.exe
  ```
- `manual-test.md`：安装包、原生对话框、托盘、热键、自启、全屏、防息屏这些**自动化测不到**的，按那份清单手工过。

新增功能时，优先往 `run-tests.mjs` 里补一条断言，别只靠肉眼点。

## 发版

1. 改 `src/Cargo.toml`、`src/tauri.conf.json`、`src/Cargo.lock`（`homework-board` 那一条）与 README 的版本；
2. 更新根目录 `meta.json` 的 `release` 块（version / vername / vercode / date / tag），旧的那份挪到 `last-release`；
3. `./build.sh --installer`（或 `build.ps1 -Installer`），拿到 `target/release/homework-board.exe` 与安装包；
4. 冒烟：带 `--remote-debugging-port` 跑七条路由，确认 `app_info().version` 与新版本号一致；
5. 提交 `chore(release): ...` + 打标签（附注标签，不能带空格，用 `Alpha-1.1` 这种写法）；
6. `master` 快进合并，切回 `tauri`；**推送只在用户明确要求时做**。
