; Sakha Windows installer.
;
; Compiled cross-platform from macOS/Linux via the NSIS `makensis` compiler
; (brew install makensis) - see build-installer.sh. Produces a real,
; standalone Sakha-Setup.exe: no Windows machine is needed to build it, but
; it has NOT been run on real Windows hardware. Report the exact error text
; if any step fails.
;
; What it does:
;   1. Extracts the bundled Sakha source into the chosen install folder.
;   2. On finish, offers to run the bundled windows-quickstart.ps1, which
;      installs Node.js/pnpm/Ollama/Docker Desktop via winget, builds Sakha,
;      creates a Start-Sakha.cmd launcher, and runs first-time setup.
;   3. Registers an uninstaller in Add/Remove Programs.

!include "MUI2.nsh"

!ifndef PAYLOAD_DIR
  !define PAYLOAD_DIR "payload"
!endif
!ifndef OUT_FILE
  !define OUT_FILE "Sakha-Setup.exe"
!endif
!ifndef APP_VERSION
  !define APP_VERSION "0.1.0"
!endif

Name "Sakha"
OutFile "${OUT_FILE}"
InstallDir "$PROFILE\Sakha"
InstallDirRegKey HKCU "Software\Sakha" "InstallDir"
RequestExecutionLevel admin
SetCompressor /SOLID lzma

Var StartMenuFolder

; --- UI pages ---------------------------------------------------------------

!define MUI_ABORTWARNING

!insertmacro MUI_PAGE_WELCOME
!insertmacro MUI_PAGE_LICENSE "${PAYLOAD_DIR}\LICENSE"
!insertmacro MUI_PAGE_DIRECTORY

!define MUI_STARTMENUPAGE_REGISTRY_ROOT "HKCU"
!define MUI_STARTMENUPAGE_REGISTRY_KEY "Software\Sakha"
!define MUI_STARTMENUPAGE_REGISTRY_VALUENAME "StartMenuFolder"
!insertmacro MUI_PAGE_STARTMENU Application $StartMenuFolder

!insertmacro MUI_PAGE_INSTFILES

!define MUI_FINISHPAGE_RUN "$INSTDIR\Run-Setup.cmd"
!define MUI_FINISHPAGE_RUN_TEXT "Run first-time setup now (installs Node.js, Ollama, Docker - can take a while, needs internet)"
!define MUI_FINISHPAGE_RUN_NOTCHECKED
!define MUI_FINISHPAGE_LINK "Sakha is a personal, offline-first AI assistant"
!define MUI_FINISHPAGE_LINK_LOCATION "$INSTDIR\README.md"
!insertmacro MUI_PAGE_FINISH

!insertmacro MUI_UNPAGE_CONFIRM
!insertmacro MUI_UNPAGE_INSTFILES

!insertmacro MUI_LANGUAGE "English"

; --- Install ------------------------------------------------------------

Section "Sakha" SecMain
  SetOutPath "$INSTDIR"
  File /r "${PAYLOAD_DIR}\*.*"

  WriteUninstaller "$INSTDIR\Uninstall.exe"
  WriteRegStr HKCU "Software\Sakha" "InstallDir" "$INSTDIR"

  WriteRegStr HKLM "Software\Microsoft\Windows\CurrentVersion\Uninstall\Sakha" "DisplayName" "Sakha"
  WriteRegStr HKLM "Software\Microsoft\Windows\CurrentVersion\Uninstall\Sakha" "DisplayVersion" "${APP_VERSION}"
  WriteRegStr HKLM "Software\Microsoft\Windows\CurrentVersion\Uninstall\Sakha" "Publisher" "Sakha"
  WriteRegStr HKLM "Software\Microsoft\Windows\CurrentVersion\Uninstall\Sakha" "UninstallString" "$INSTDIR\Uninstall.exe"
  WriteRegStr HKLM "Software\Microsoft\Windows\CurrentVersion\Uninstall\Sakha" "InstallLocation" "$INSTDIR"
  WriteRegDWORD HKLM "Software\Microsoft\Windows\CurrentVersion\Uninstall\Sakha" "NoModify" 1
  WriteRegDWORD HKLM "Software\Microsoft\Windows\CurrentVersion\Uninstall\Sakha" "NoRepair" 1

  !insertmacro MUI_STARTMENU_WRITE_BEGIN Application
    CreateDirectory "$SMPROGRAMS\$StartMenuFolder"
    CreateShortcut "$SMPROGRAMS\$StartMenuFolder\Run Sakha Setup.lnk" "$INSTDIR\Run-Setup.cmd"
    CreateShortcut "$SMPROGRAMS\$StartMenuFolder\Uninstall Sakha.lnk" "$INSTDIR\Uninstall.exe"
  !insertmacro MUI_STARTMENU_WRITE_END
SectionEnd

; --- Uninstall ------------------------------------------------------------

Section "Uninstall"
  RMDir /r "$INSTDIR"
  DeleteRegKey HKLM "Software\Microsoft\Windows\CurrentVersion\Uninstall\Sakha"
  DeleteRegKey HKCU "Software\Sakha"

  !insertmacro MUI_STARTMENU_GETFOLDER Application $StartMenuFolder
  RMDir /r "$SMPROGRAMS\$StartMenuFolder"
SectionEnd
