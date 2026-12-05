#!/usr/bin/env bash
# ---------------------------------------------------------------------------
# 班级作业板 · 构建脚本（通用版，无绝对路径）
#
#   ./build.sh                 编译 release，产物在 target/release/
#   ./build.sh --debug         编译 debug，产物在 target/debug/
#   ./build.sh --installer     编译 release 后顺手打 NSIS 安装包
#   ./build.sh --debug --installer
#
# 依赖：Rust 工具链（cargo）；打安装包还需要 NSIS 3（makensis）。
# 说明：target/ 的位置由仓库根目录的 .cargo/config.toml 决定，
#       所以从这里或从 src/ 里跑 cargo，产物都落在同一个 target/。
# ---------------------------------------------------------------------------
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
cd "$ROOT"

# 只打印开头那段注释当帮助
usage() {
  awk 'NR == 1 { next } /^#/ { sub(/^# ?/, ""); print; next } { exit }' "${BASH_SOURCE[0]}"
}

PROFILE="release"
WANT_INSTALLER=0
for arg in "$@"; do
  case "$arg" in
    --debug|-d) PROFILE="debug" ;;
    --release|-r) PROFILE="release" ;;
    --installer|-i) WANT_INSTALLER=1 ;;
    -h|--help) usage; exit 0 ;;
    *) echo "未知参数：$arg（--debug / --release / --installer）" >&2; exit 2 ;;
  esac
done

MANIFEST="src/Cargo.toml"
if [ ! -f "$MANIFEST" ]; then
  echo "找不到 $MANIFEST，请在仓库根目录运行本脚本。" >&2
  exit 1
fi

# 从 Cargo.toml 读包名与版本（只取 [package] 段）
read -r PKG_NAME PKG_VERSION <<<"$(awk '
  /^\[/ { in_pkg = ($0 ~ /^\[package\]/) ; next }
  in_pkg && /^name[ \t]*=/ { sub(/^[^=]*=[ \t]*/, ""); gsub(/"/, ""); name = $0 }
  in_pkg && /^version[ \t]*=/ { sub(/^[^=]*=[ \t]*/, ""); gsub(/"/, ""); ver = $0 }
  END { print name, ver }
' "$MANIFEST")"

if [ -z "${PKG_NAME:-}" ]; then
  echo "没能从 $MANIFEST 读出包名。" >&2
  exit 1
fi

echo "==> 编译 ${PKG_NAME} ${PKG_VERSION}（${PROFILE}）"
if [ "$PROFILE" = "release" ]; then
  cargo build --release --manifest-path "$MANIFEST"
else
  cargo build --manifest-path "$MANIFEST"
fi

EXE="$ROOT/target/$PROFILE/$PKG_NAME.exe"
[ -f "$EXE" ] || EXE="$ROOT/target/$PROFILE/$PKG_NAME"
if [ ! -f "$EXE" ]; then
  echo "编译完成但没找到产物：$ROOT/target/$PROFILE/$PKG_NAME(.exe)" >&2
  exit 1
fi
echo "==> 产物：$EXE"

# ---------------------------------------------------------------------------
# 安装包（可选）
# ---------------------------------------------------------------------------
if [ "$WANT_INSTALLER" = "1" ]; then
  MAKENSIS="$(command -v makensis || true)"
  if [ -z "$MAKENSIS" ]; then
    for p in "/c/Program Files (x86)/NSIS/makensis.exe" "/c/Program Files/NSIS/makensis.exe"; do
      [ -x "$p" ] && MAKENSIS="$p" && break
    done
  fi
  if [ -z "$MAKENSIS" ]; then
    echo "没找到 makensis，请先安装 NSIS 3 或把它加进 PATH。" >&2
    exit 1
  fi

  # 版本号拆成 NSIS 要的 4 段数字：1.6.0-alpha.1 -> 1.6.0.1
  FILEVER="$(PKG_VERSION="$PKG_VERSION" awk 'BEGIN {
    v = ENVIRON["PKG_VERSION"]
    n = split(v, a, "-")
    split(a[1], m, ".")
    major = m[1] + 0; minor = m[2] + 0; patch = m[3] + 0
    build = 0
    if (n > 1) {
      pre = a[2]
      sub(/^[A-Za-z]+\.?/, "", pre)
      if (pre != "") build = pre + 0
    }
    printf "%d.%d.%d.%d", major, minor, patch, build
  }')"

  OUT="$ROOT/target/${PKG_NAME}-${PKG_VERSION}-setup.exe"

  # Git Bash 里给 Windows 程序的路径要转成盘符形式，makensis 才认得
  winpath() {
    if command -v cygpath >/dev/null 2>&1; then cygpath -w "$1"; else printf '%s' "$1"; fi
  }

  echo "==> 打安装包（$FILEVER）"
  MSYS2_ARG_CONV_EXCL='*' "$MAKENSIS" -V2 \
    -DAPP_SRC="$(winpath "$EXE")" \
    -DAPP_VERSION="$PKG_VERSION" \
    -DAPP_FILEVERSION="$FILEVER" \
    -DOUT_FILE="$(winpath "$OUT")" \
    "$(winpath "$ROOT/installer/installer.nsi")"
  echo "==> 安装包：$OUT"
fi
