# ---------------------------------------------------------------------------
# 班级作业板 · 构建脚本（Windows PowerShell 版，无绝对路径）
#
#   .\build.ps1                编译 release，产物在 target\release\
#   .\build.ps1 -Debug         编译 debug，产物在 target\debug\
#   .\build.ps1 -Installer     编译 release 后顺手打 NSIS 安装包
#
# 依赖：Rust 工具链（cargo）；打安装包还需要 NSIS 3（makensis）。
# 说明：target\ 的位置由仓库根目录的 .cargo\config.toml 决定。
# ---------------------------------------------------------------------------
param(
    [switch]$Debug,
    [switch]$Installer
)

$ErrorActionPreference = 'Stop'

$root = Split-Path -Parent $MyInvocation.MyCommand.Path
Set-Location -LiteralPath $root

$manifest = Join-Path $root 'src/Cargo.toml'
if (-not (Test-Path -LiteralPath $manifest)) {
    throw "找不到 src/Cargo.toml，请在仓库根目录运行本脚本。"
}

$lines = Get-Content -LiteralPath $manifest -Encoding utf8
$nameMatch = $lines | Select-String -Pattern '^name\s*=\s*"(.+)"' | Select-Object -First 1
$verMatch = $lines | Select-String -Pattern '^version\s*=\s*"(.+)"' | Select-Object -First 1
if (-not $nameMatch) { throw "没能从 src/Cargo.toml 读出包名。" }
$pkgName = $nameMatch.Matches[0].Groups[1].Value
$pkgVersion = $verMatch.Matches[0].Groups[1].Value

$profile = if ($Debug) { 'debug' } else { 'release' }
Write-Host "==> 编译 $pkgName $pkgVersion（$profile）"

# PowerShell 5.1 会把原生命令写到 stderr 的内容当成错误，这里临时放行
# （cargo 的编译进度就是走 stderr 的）
$prevEap = $ErrorActionPreference
$ErrorActionPreference = 'Continue'
if ($Debug) {
    & cargo build --manifest-path $manifest
} else {
    & cargo build --release --manifest-path $manifest
}
$code = $LASTEXITCODE
$ErrorActionPreference = $prevEap
if ($code -ne 0) { throw "cargo build 失败（退出码 $code）。" }

$exe = Join-Path $root "target/$profile/$pkgName.exe"
if (-not (Test-Path -LiteralPath $exe)) { $exe = Join-Path $root "target/$profile/$pkgName" }
if (-not (Test-Path -LiteralPath $exe)) { throw "编译完成但没找到 target/$profile/$pkgName(.exe)。" }
Write-Host "==> 产物：$exe"

if (-not $Installer) { return }

# --- 找 makensis ---------------------------------------------------------
$makensis = (Get-Command makensis -ErrorAction SilentlyContinue)
$mk = if ($makensis) { $makensis.Source } else { $null }
if (-not $mk) {
    foreach ($p in @(
        (Join-Path ${env:ProgramFiles} 'NSIS\makensis.exe'),
        (Join-Path ${env:ProgramFiles(x86)} 'NSIS\makensis.exe')
    )) {
        if ($p -and (Test-Path -LiteralPath $p)) { $mk = $p; break }
    }
}
if (-not $mk) { throw "没找到 makensis，请先安装 NSIS 3 或把它加进 PATH。" }

# --- 版本号拆成 4 段数字：1.6.0-alpha.1 -> 1.6.0.1 -----------------------
$core = $pkgVersion
$build = 0
if ($pkgVersion -match '^([^-]+)-([A-Za-z]+)\.?(\d+)?$') {
    $core = $Matches[1]
    if ($Matches[3]) { $build = [int]$Matches[3] }
}
$parts = $core.Split('.')
$fileVer = '{0}.{1}.{2}.{3}' -f [int]$parts[0], [int]$parts[1], [int]$parts[2], $build

$out = Join-Path $root "target/$pkgName-$pkgVersion-setup.exe"
Write-Host "==> 打安装包（$fileVer）"
$prevEap = $ErrorActionPreference
$ErrorActionPreference = 'Continue'
& $mk '-V2' "-DAPP_SRC=$exe" "-DAPP_VERSION=$pkgVersion" "-DAPP_FILEVERSION=$fileVer" "-DOUT_FILE=$out" (Join-Path $root 'installer/installer.nsi')
$code = $LASTEXITCODE
$ErrorActionPreference = $prevEap
if ($code -ne 0) { throw "makensis 失败（退出码 $code）。" }
Write-Host "==> 安装包：$out"
