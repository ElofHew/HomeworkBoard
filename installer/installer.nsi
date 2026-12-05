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
!define MUI_FINISHPAGE_RUN "$INSTDIR\${APP_EXE}"
!define MUI_FINISHPAGE_RUN_TEXT "现在运行${APP_NAME}"
!define MUI_FINISHPAGE_SHOWREADME "${APP_URL}"
!define MUI_FINISHPAGE_SHOWREADME_TEXT "打开项目仓库看看"
!define MUI_FINISHPAGE_SHOWREADME_NOTCHECKED

!insertmacro MUI_PAGE_WELCOME
!insertmacro MUI_PAGE_DIRECTORY
!insertmacro MUI_PAGE_INSTFILES
!insertmacro MUI_PAGE_FINISH

!insertmacro MUI_UNPAGE_CONFIRM
!insertmacro MUI_UNPAGE_INSTFILES

!insertmacro MUI_LANGUAGE "SimpChinese"
!insertmacro MUI_LANGUAGE "English"

; ---------------------------------------------------------------------- 安装
Section "安装${APP_NAME}" SecInstall

  ; 升级覆盖前先关掉还在跑的旧版本，不然后面的 File 会失败
  nsExec::Exec 'taskkill /IM "${APP_EXE}" /F'
  nsExec::Exec 'taskkill /IM "homework-board.exe" /F'

  SetShellVarContext all
  SetOutPath "$INSTDIR"
  File /oname=${APP_EXE} "${APP_SRC}"
  WriteUninstaller "$INSTDIR\uninstall.exe"

  CreateDirectory "$SMPROGRAMS\${APP_NAME}"
  CreateShortcut "$SMPROGRAMS\${APP_NAME}\${APP_NAME}.lnk" "$INSTDIR\${APP_EXE}"
  CreateShortcut "$SMPROGRAMS\${APP_NAME}\卸载${APP_NAME}.lnk" "$INSTDIR\uninstall.exe"
  CreateShortcut "$DESKTOP\${APP_NAME}.lnk" "$INSTDIR\${APP_EXE}"

  WriteRegStr HKLM "Software\${APP_ID}" "InstallDir" "$INSTDIR"
  WriteRegStr HKLM "Software\${APP_ID}" "Version" "${APP_VERSION}"

  WriteRegStr HKLM "Software\Microsoft\Windows\CurrentVersion\Uninstall\${APP_ID}" "DisplayName" "${APP_NAME}"
  WriteRegStr HKLM "Software\Microsoft\Windows\CurrentVersion\Uninstall\${APP_ID}" "DisplayVersion" "${APP_VERSION}"
  WriteRegStr HKLM "Software\Microsoft\Windows\CurrentVersion\Uninstall\${APP_ID}" "Publisher" "${APP_PUBLISHER}"
  WriteRegStr HKLM "Software\Microsoft\Windows\CurrentVersion\Uninstall\${APP_ID}" "DisplayIcon" "$INSTDIR\${APP_EXE}"
  WriteRegStr HKLM "Software\Microsoft\Windows\CurrentVersion\Uninstall\${APP_ID}" "InstallLocation" "$INSTDIR"
  WriteRegStr HKLM "Software\Microsoft\Windows\CurrentVersion\Uninstall\${APP_ID}" "URLInfoAbout" "${APP_URL}"
  WriteRegStr HKLM "Software\Microsoft\Windows\CurrentVersion\Uninstall\${APP_ID}" "UninstallString" '"$INSTDIR\uninstall.exe"'
  WriteRegStr HKLM "Software\Microsoft\Windows\CurrentVersion\Uninstall\${APP_ID}" "QuietUninstallString" '"$INSTDIR\uninstall.exe" /S'
  WriteRegDWORD HKLM "Software\Microsoft\Windows\CurrentVersion\Uninstall\${APP_ID}" "NoModify" 1
  WriteRegDWORD HKLM "Software\Microsoft\Windows\CurrentVersion\Uninstall\${APP_ID}" "NoRepair" 1

  ${GetSize} "$INSTDIR" "/S=0K" $0 $1 $2
  IntFmt $0 "0x%08X" $0
  WriteRegDWORD HKLM "Software\Microsoft\Windows\CurrentVersion\Uninstall\${APP_ID}" "EstimatedSize" "$0"

SectionEnd

; ---------------------------------------------------------------------- 卸载
Section "Uninstall"

  nsExec::Exec 'taskkill /IM "${APP_EXE}" /F'
  nsExec::Exec 'taskkill /IM "homework-board.exe" /F'

  SetShellVarContext all
  Delete "$INSTDIR\${APP_EXE}"
  Delete "$INSTDIR\uninstall.exe"
  RMDir "$INSTDIR"

  Delete "$SMPROGRAMS\${APP_NAME}\${APP_NAME}.lnk"
  Delete "$SMPROGRAMS\${APP_NAME}\卸载${APP_NAME}.lnk"
  RMDir "$SMPROGRAMS\${APP_NAME}"
  Delete "$DESKTOP\${APP_NAME}.lnk"

  DeleteRegKey HKLM "Software\Microsoft\Windows\CurrentVersion\Uninstall\${APP_ID}"
  DeleteRegKey HKLM "Software\${APP_ID}"

  ; 作业数据在用户目录里，删不删问一句（静默卸载时保留）
  SetShellVarContext current
  IfSilent doneData
  MessageBox MB_YESNO|MB_ICONQUESTION "是否一并删除这台电脑上保存的作业数据？$\r$\n$\r$\n位置：$APPDATA\${DATA_DIR}$\r$\n删掉就找不回来了，选「否」则保留。" IDNO doneData
  RMDir /r "$APPDATA\${DATA_DIR}"
  doneData:

SectionEnd
