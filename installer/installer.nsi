; ---------------------------------------------------------------------------
; 班级作业板 · NSIS 安装包脚本
;
; 直接双击本文件不会工作，请用构建脚本调用（版本号等由它传进来）：
;   ./build.sh --installer          或   .\build.ps1 -Installer
;
; 也可以手动传参编译：
;   makensis /DAPP_SRC=..\target\release\homework-board.exe ^
;            /DAPP_VERSION=1.6.0-alpha.1 /DAPP_FILEVERSION=1.6.0.1 installer.nsi
;
; 下面每个 !ifndef 都能用 /D 覆盖，默认值只为本机调试方便。
; 本文件必须存成 UTF-8 带 BOM，否则 makensis 会把中文当 ANSI 读。
; ---------------------------------------------------------------------------

Unicode true

!include "MUI2.nsh"
!include "FileFunc.nsh"
!include "LogicLib.nsh"

; ---------------------------------------------------------------- 可覆盖定义
!ifndef APP_NAME
  !define APP_NAME "班级作业板"
!endif
!ifndef APP_ID
  !define APP_ID "HomeworkBoard"
!endif
!ifndef APP_DIR
  !define APP_DIR "HomeworkBoard"
!endif
!ifndef APP_EXE
  !define APP_EXE "HomeworkBoard.exe"
!endif
; 老版本可能还在用这个文件名，升级时一起结束掉
!ifndef APP_EXE_OLD
  !define APP_EXE_OLD "homework-board.exe"
!endif
!ifndef APP_VERSION
  !define APP_VERSION "0.0.0"
!endif
!ifndef APP_FILEVERSION
  !define APP_FILEVERSION "0.0.0.0"
!endif
!ifndef APP_PUBLISHER
  !define APP_PUBLISHER "ElofHew"
!endif
!ifndef APP_URL
  !define APP_URL "https://github.com/ElofHew/HomeworkBoard"
!endif
!ifndef APP_SRC
  !define APP_SRC "..\target\release\homework-board.exe"
!endif
!ifndef OUT_FILE
  !define OUT_FILE "..\target\HomeworkBoard-setup.exe"
!endif
; 用户数据目录（%APPDATA% 下的文件夹名），卸载时会问要不要一起删
!ifndef DATA_DIR
  !define DATA_DIR "top.danevan.homeworkboard"
!endif

!define REG_UNINST "Software\Microsoft\Windows\CurrentVersion\Uninstall\${APP_ID}"

; ---------------------------------------------------------------------- 基本项
Name "${APP_NAME}"
OutFile "${OUT_FILE}"
InstallDir "$PROGRAMFILES64\${APP_DIR}"
InstallDirRegKey HKLM "Software\${APP_ID}" "InstallDir"
RequestExecutionLevel admin
SetCompressor /SOLID lzma
BrandingText "${APP_NAME} ${APP_VERSION}"

VIProductVersion "${APP_FILEVERSION}"
VIAddVersionKey "ProductName" "${APP_NAME}"
VIAddVersionKey "FileDescription" "${APP_NAME} 安装程序"
VIAddVersionKey "FileVersion" "${APP_VERSION}"
VIAddVersionKey "ProductVersion" "${APP_VERSION}"
VIAddVersionKey "CompanyName" "${APP_PUBLISHER}"
VIAddVersionKey "LegalCopyright" "MIT License"

; ------------------------------------------------------------------- 界面设置
!define MUI_ABORTWARNING
!define MUI_ICON "..\src\icons\icon.ico"
!define MUI_UNICON "..\src\icons\icon.ico"
!define MUI_WELCOMEPAGE_TITLE "${APP_NAME} ${APP_VERSION}"
!define MUI_WELCOMEPAGE_TEXT "这个向导会把${APP_NAME}装到你的电脑上。$\r$\n$\r$\n装好之后，课代表可以直接拼句子布置作业，班长可以写班级通知，切到展示页就能全屏给全班看。$\r$\n$\r$\n点「下一步」继续。"
!define MUI_COMPONENTSPAGE_SMALLDESC
!define MUI_FINISHPAGE_RUN "$INSTDIR\${APP_EXE}"
!define MUI_FINISHPAGE_RUN_TEXT "现在运行${APP_NAME}"
!define MUI_FINISHPAGE_SHOWREADME "${APP_URL}"
!define MUI_FINISHPAGE_SHOWREADME_TEXT "打开项目仓库看看"
!define MUI_FINISHPAGE_SHOWREADME_NOTCHECKED

!insertmacro MUI_PAGE_WELCOME
!insertmacro MUI_PAGE_COMPONENTS
!insertmacro MUI_PAGE_DIRECTORY
!insertmacro MUI_PAGE_INSTFILES
!insertmacro MUI_PAGE_FINISH

!insertmacro MUI_UNPAGE_CONFIRM
!insertmacro MUI_UNPAGE_INSTFILES

!insertmacro MUI_LANGUAGE "SimpChinese"
!insertmacro MUI_LANGUAGE "English"

; ---------------------------------------------------------------------- 提示
; 检测到旧版本就说是「更新」，顺便把安装目录沿用过来
Function .onInit
  ReadRegStr $0 HKLM "Software\${APP_ID}" "Version"
  ReadRegStr $1 HKLM "Software\${APP_ID}" "InstallDir"
  ${If} $0 == ""
    Goto done
  ${EndIf}
  ${If} $1 != ""
    StrCpy $INSTDIR $1
  ${EndIf}
  IfSilent done
  ${If} $0 == "${APP_VERSION}"
    MessageBox MB_YESNO|MB_ICONQUESTION "这台电脑已经装了${APP_NAME} ${APP_VERSION}（同一版本）。$\r$\n要重新安装一遍吗？" IDYES done
  ${Else}
    MessageBox MB_YESNO|MB_ICONINFORMATION "检测到已安装${APP_NAME} $0。$\r$\n将更新到 ${APP_VERSION}，安装位置和作业数据都会保留。" IDYES done
  ${EndIf}
  Abort
  done:
FunctionEnd

; 安装前把正在跑的旧实例关掉；关不掉就等，最多试 5 次
Function KillRunning
  ${IfNot} ${FileExists} "$INSTDIR\${APP_EXE}"
    Return
  ${EndIf}
  StrCpy $2 0
  loop:
    nsExec::Exec 'taskkill /IM "${APP_EXE}" /F'
    nsExec::Exec 'taskkill /IM "${APP_EXE_OLD}" /F'
    Sleep 500
    ; 程序还在跑时，以追加方式打开 exe 会失败；打不开就说明没退干净
    ClearErrors
    FileOpen $3 "$INSTDIR\${APP_EXE}" a
    ${IfNot} ${Errors}
      FileClose $3
      Return
    ${EndIf}
    IntOp $2 $2 + 1
    ${If} $2 < 5
      Goto loop
    ${EndIf}
  IfSilent +2
  MessageBox MB_OK|MB_ICONSTOP "${APP_NAME}还在运行，先退出它（托盘图标右键 → 退出）再点确定。" IDOK
  nsExec::Exec 'taskkill /IM "${APP_EXE}" /F'
FunctionEnd

; ---------------------------------------------------------------------- 安装
Section "!${APP_NAME}" SecCore

  SectionIn RO
  SetShellVarContext all

  Call KillRunning

  SetOutPath "$INSTDIR"
  File /oname=${APP_EXE} "${APP_SRC}"
  WriteUninstaller "$INSTDIR\uninstall.exe"

  WriteRegStr HKLM "Software\${APP_ID}" "InstallDir" "$INSTDIR"
  WriteRegStr HKLM "Software\${APP_ID}" "Version" "${APP_VERSION}"

  WriteRegStr HKLM "${REG_UNINST}" "DisplayName" "${APP_NAME}"
  WriteRegStr HKLM "${REG_UNINST}" "DisplayVersion" "${APP_VERSION}"
  WriteRegStr HKLM "${REG_UNINST}" "Publisher" "${APP_PUBLISHER}"
  WriteRegStr HKLM "${REG_UNINST}" "DisplayIcon" "$INSTDIR\${APP_EXE}"
  WriteRegStr HKLM "${REG_UNINST}" "InstallLocation" "$INSTDIR"
  WriteRegStr HKLM "${REG_UNINST}" "URLInfoAbout" "${APP_URL}"
  WriteRegStr HKLM "${REG_UNINST}" "UninstallString" '"$INSTDIR\uninstall.exe"'
  WriteRegStr HKLM "${REG_UNINST}" "QuietUninstallString" '"$INSTDIR\uninstall.exe" /S'
  WriteRegDWORD HKLM "${REG_UNINST}" "NoModify" 1
  WriteRegDWORD HKLM "${REG_UNINST}" "NoRepair" 1

  ${GetSize} "$INSTDIR" "/S=0K" $0 $1 $2
  IntFmt $0 "0x%08X" $0
  WriteRegDWORD HKLM "${REG_UNINST}" "EstimatedSize" "$0"

SectionEnd

Section "桌面快捷方式" SecDesktop
  SetShellVarContext all
  CreateShortcut "$DESKTOP\${APP_NAME}.lnk" "$INSTDIR\${APP_EXE}"
SectionEnd

Section "开始菜单快捷方式" SecStartMenu
  SetShellVarContext all
  CreateDirectory "$SMPROGRAMS\${APP_NAME}"
  CreateShortcut "$SMPROGRAMS\${APP_NAME}\${APP_NAME}.lnk" "$INSTDIR\${APP_EXE}"
  CreateShortcut "$SMPROGRAMS\${APP_NAME}\卸载${APP_NAME}.lnk" "$INSTDIR\uninstall.exe"
SectionEnd

!insertmacro MUI_FUNCTION_DESCRIPTION_BEGIN
  !insertmacro MUI_DESCRIPTION_TEXT ${SecCore} "程序本体（必装）。"
  !insertmacro MUI_DESCRIPTION_TEXT ${SecDesktop} "在桌面放一个快捷方式。"
  !insertmacro MUI_DESCRIPTION_TEXT ${SecStartMenu} "在开始菜单里放一个文件夹，里面有程序和卸载入口。"
!insertmacro MUI_FUNCTION_DESCRIPTION_END

; ---------------------------------------------------------------------- 卸载
Section "Uninstall"

  nsExec::Exec 'taskkill /IM "${APP_EXE}" /F'
  nsExec::Exec 'taskkill /IM "${APP_EXE_OLD}" /F'
  Sleep 400

  SetShellVarContext all
  Delete "$INSTDIR\${APP_EXE}"
  Delete "$INSTDIR\${APP_EXE_OLD}"
  Delete "$INSTDIR\uninstall.exe"
  RMDir "$INSTDIR"

  Delete "$SMPROGRAMS\${APP_NAME}\${APP_NAME}.lnk"
  Delete "$SMPROGRAMS\${APP_NAME}\卸载${APP_NAME}.lnk"
  RMDir "$SMPROGRAMS\${APP_NAME}"
  Delete "$DESKTOP\${APP_NAME}.lnk"

  DeleteRegKey HKLM "${REG_UNINST}"
  DeleteRegKey HKLM "Software\${APP_ID}"

  ; 作业数据在用户目录里，删不删问一句（静默卸载时保留）
  SetShellVarContext current
  IfSilent doneData
  MessageBox MB_YESNO|MB_ICONQUESTION "是否一并删除这台电脑上保存的作业数据？$\r$\n$\r$\n位置：$APPDATA\${DATA_DIR}$\r$\n删掉就找不回来了，选「否」则保留。" IDNO doneData
  RMDir /r "$APPDATA\${DATA_DIR}"
  doneData:

SectionEnd
