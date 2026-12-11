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
- 卸载时问一句要不要一并删掉用户数据（`%APPDATA%\top.danevan.hwb`），`/S` 静默卸载则保留；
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
├── images/                   README / docs 用界面截图（WebP）
├── web/                      前端（编译期嵌入 exe）
│   ├── index.html
│   ├── help/                  应用内使用说明（独立窗口，图片外联）
│   ├── css/                   样式按用途拆开，加载顺序即层叠顺序
│   │   ├── base.css           变量、基础样式、通用顶栏
│   │   ├── editor.css         作业编辑器
│   │   ├── display.css        展示页
│   │   ├── pages.css          通知页与设置页
│   │   ├── components.css     Toast / 弹窗 / 背景图库
│   │   ├── motion.css         进场与微动效
│   │   ├── theme.css          通用工具类、全局背景、毛玻璃
│   │   ├── read.css           早读页：励志语、倒计时、经典样式
│   │   └── responsive.css     窄窗适配（必须最后加载）
│   └── js/
│       ├── app.js            路由、全局点击/输入委托、进场动画
│       ├── help.js           打开帮助窗口、首次启动迎新
│       ├── storage.js        唯一存储入口：invoke 读写 JSON
│       ├── state.js          状态层入口（只做汇总导出）
│       ├── state/            实现拆成四块
│       │   ├── schema.js     数据形状、默认值、schema 号
│       │   ├── store.js      内存状态与读写
│       │   ├── records.js    词表/科目/内置项、作业/早读模式、按天的数据与通知、汇总
│       │   └── appearance.js 主题、配色、缩放、背景、字体
│       ├── compose.js        造句机：积木序列、数字键、范围、估时
│       ├── quotes.js         励志语库：古文名句 / 名人名言 / 现代心语（917 句）+ 分类 id
│       ├── read.js           早读页数据：句库分类与句子池、今日选句、倒计时
│       ├── palette.js        色板与全部默认值（可被设置覆盖）
│       ├── icons.js          SVG 图标
│       ├── update.js         检测更新：双源（GitHub/Gitee）、地区定源、比对 vercode
│       ├── export-image.js   把一天作业画成 PNG（canvas）
│       ├── util.js           日期、转义、中文连写规则
│       ├── ui.js             toast / 右上角通知卡 / 弹窗 / PIN / 全屏 / 防息屏 / 重放进场动画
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

> 数据结构、字段与各项上限见 [数据模型](data-model.md)。

---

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

## 桌面侧（`src/src/main.rs`）

命令：`load_state`（组装成完整状态）/ `save_settings` / `save_day` / `delete_day` /
`data_stats` / `pick_background` / `list_backgrounds` / `delete_background` / `load_background` / `export_data_zip` / `import_data_zip` / `restore_snapshot` / `export_backup` / `clear_all` / `save_png` /
`list_snapshots` / `read_snapshot` / `data_path` / `open_data_dir` / `open_url`（只接受 https，用 explorer 交给默认浏览器） / `open_help`（帮助窗口按需加载说明页，关闭后回到空白页） /
`set_fullscreen` / `set_awake` / `set_autostart` / `autostart_enabled` / `app_info`。

托盘、全局热键 `Ctrl+Alt+H`、单实例、开机自启（注册表）、关窗只隐藏、展示时阻止息屏。主窗隐藏到托盘后，Windows 侧通过 WebView2 `TrySuspend` 挂起渲染；托盘/热键/第二实例唤起的路径先 `Resume` 再显示。

开机自启：`set_autostart` 写 `HKCU\...\Run`，值为 `<exe> --autostart`；启动时读命令行里的 `--autostart`，再读 `settings.ui.startHidden` 决定 `w.hide()` 还是 `w.show()`（窗口在 conf 里 `visible:false`，由 setup 统一决定）。没有 `app.json` 时按默认关闭处理，先 `disable()` 清掉旧安装或异常退出留下的自启项。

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
- **改默认词表不写迁移**：本项目只认当前 `schema`，版本对不上就当没有数据；改 `DEFAULT_*` 时同步 `isBuiltin*` 判定（否则内置项会被当成用户项），不需要留 `LEGACY_*`。
- **canvas 缩略图会因跨源被污染**：只有 data URL 源才不会污染画布；换成协议地址就必须加 `crossOrigin` 且服务端回 CORS 头。

1. **`closest('[data-theme]')` 一定命中 `<html>`**：主题写在 `documentElement` 上，任何点击都会先匹配到它，导致分支提前 return、按钮像坏了一样。设置在 `<html>`/`<body>` 上的 data 属性不能当按钮选择器。
2. **媒体查询覆盖要放文件末尾**：`@media (max-width:1100px)` 里的 `#build-area { flex:none }` 会被后面同特异性的 `flex:1` 盖掉。
3. **`.chip.slot` 会盖掉 `.chip.on`**：同类特异性时后写的赢，选中态要写 `.chip.slot.on`。
4. **重绘后重复绑事件**：展示页拖动每次 render 都绑一遍 pointer 监听，交换一次后会触发两次。现在统一用 `AbortController`，重绑前 abort。
5. **`animation: both` 会覆盖内联 transform**：卡片入场动画带 fill 模式，拖动时卡片不跟手，加 `animation: none` 才正常。
6. **Python 写文件会带 CRLF**：仓库 `.gitattributes` 要求 LF，改完记得 `open(...,'wb')` + 替换 `\r\n`。
7. **首次 `cargo build` 会超时**：用增量续跑，或临时关 LTO。
8. **不要用 `file://` 打开 `web/index.html`**：会提示「请从桌面应用启动」，这是故意的。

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

### 文件属性（exe / 安装包）

Windows 里右键 →「属性 → 详细信息」看到的字段来自两处：

| 字段 | 来源 |
|---|---|
| 公司 / 版权 | `tauri.conf.json` 的 `bundle.publisher` / `bundle.copyright` |
| 产品名 / 文件说明 | `productName`（exe 内部名，保持 `HomeworkBoard`） |
| 安装包的说明与产品名 | `installer.nsi` 里的 `APP_NAME` / `VIAddVersionKey` |

`Cargo.toml` 里的 `authors` / `license` 只是元数据，不写进 exe 资源。

程序启动 3 秒后（或设置页点「检测更新」时）拉一次 `meta.json`，**只比 `vercode`**：远程比本地大就在右上角弹通知，点击打开 `releases/tag/<tag>`。不做下载与静默安装。

两个更新源（`settings.update.source`）：

| 源 | meta.json | Release 页 |
|---|---|---|
| GitHub | `https://raw.githubusercontent.com/ElofHew/HomeworkBoard/refs/heads/master/meta.json` | `https://github.com/ElofHew/HomeworkBoard/releases` |
| Gitee | `https://raw.giteeusercontent.com/ElofHew/HomeworkBoard/raw/master/meta.json` | `https://gitee.com/ElofHew/HomeworkBoard/releases` |

首次启动由 `ensureSource()` 定一次并落盘：时区是中国大陆那套（Asia/Shanghai 等）或 `zh-CN` 走 Gitee，其余走 GitHub；之后只认设置里的值（设置 → 关于 → 更新源可切）。「源码」按钮打开的仓库也跟随这个设置。

仓库有**两个远程**：`origin`（GitHub）与 `gitee`（https://gitee.com/ElofHew/HomeworkBoard.git）。发版推送时两边都要推，`master` 与标签都不能漏，否则 Gitee 那边的 `meta.json` 会停在旧版本。

## 测试

- Rust 侧有单元测试（数据包的导入/校验/打包）：`cargo test --manifest-path src/Cargo.toml`。
- `.workbuddy/` 整个不进仓库，本地脚本在 `.workbuddy/scripts/`：
  - `check-run-tests.mjs`：用 WebView2 远程调试端口（CDP）驱动界面，覆盖七条路由、设置九个分区、跨分区搜索、编辑器（拼句子/直接写/未保存拦截）、展示页、通知、统计、背景图库、更新检测（替身 fetch 跑「有新版/已最新/断网」三条路，以及双源切换与 meta 地址）、数量上限、落盘与早读（切换、默认类型、`reads/` 落盘、展示页切换与重放动画、今日检查、励志语、三种倒计时、经典样式、总开关、句库分类与自建类别）、主题色与入场动画范围。默认会备份 `app.json`/`days`/`reads`/`snapshots` 并在测后还原；**推荐用 `HW_DATA_DIR` 指定独立目录**，这样应用与脚本读写都在该目录，彻底不碰真实数据。
    ```bash
    HW_DATA_DIR=/tmp/hwb-test-data node .workbuddy/scripts/check-run-tests.mjs --exe target/release/homework-board.exe
    ```
  - `manual-test.md`：安装包、原生对话框、托盘、热键、自启、全屏、防息屏这些**自动化测不到**的，按那份清单手工过。
  - `check-modules.mjs` / `check-imports.mjs`：拆模块后的两道保险——前者把模块在 Node 里 stub 掉 `window`/`document` 后全部 import 一遍并跑几个纯函数（查漏导出、循环依赖），后者静态扫出「用了某个名字却没导入」的地方。**拆完模块先跑这两个，再开浏览器。**

新增功能时，优先往 `check-run-tests.mjs` 里补一条断言，别只靠肉眼点。

## 发版

1. 改 `src/Cargo.toml`、`src/tauri.conf.json`、`src/Cargo.lock`（`homework-board` 那一条）与 README 的版本；
2. 更新根目录 `meta.json` 的 `release` 块（version / vername / vercode / date / tag），旧的那份挪到 `last-release`；
3. `./build.sh --installer`（或 `build.ps1 -Installer`），拿到 `target/release/homework-board.exe` 与安装包；
4. 冒烟：带 `--remote-debugging-port` 跑七条路由，确认 `app_info().version` 与新版本号一致；
5. 提交 `chore(release): ...` + 打标签（附注标签，不能带空格，用 `Alpha-1.1` 这种写法）；
6. `master` 快进合并，切回 `tauri`；**推送只在用户明确要求时做**。
