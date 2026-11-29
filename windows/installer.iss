; Inno Setup Script for AuraStage (Windows 10 / 11 x64)
; Produces windows\dist\AuraStage-Setup-x64.exe
; Bundles Microsoft Edge WebView2 Runtime & VC++ 2015-2022 Redistributable (x64)
; and installs them automatically only when missing from the target machine.

#ifndef MyAppVersion
  #define MyAppVersion "1.1.1"
#endif
#ifndef BundleDir
  #define BundleDir "dist\AuraStage"
#endif
#ifndef PrereqsDir
  #define PrereqsDir "prereqs"
#endif

#define MyAppName "AuraStage"
#define MyAppPublisher "AuraStage"
#define MyAppURL "https://github.com/entusedglue3125/AuraStage"
#define MyAppExeName "AuraStage.exe"
#define MyDaemonExeName "aurastaged.exe"

[Setup]
AppId={{8E74A2E5-4B1C-4B2C-9E3A-6D8D1C2B4F10}
AppName={#MyAppName}
AppVersion={#MyAppVersion}
AppPublisher={#MyAppPublisher}
AppPublisherURL={#MyAppURL}
AppSupportURL={#MyAppURL}/issues
AppUpdatesURL={#MyAppURL}/releases
DefaultDirName={autopf}\{#MyAppName}
PrivilegesRequired=lowest
PrivilegesRequiredOverridesAllowed=dialog
DisableProgramGroupPage=yes
OutputDir=dist
OutputBaseFilename=AuraStage-Setup-x64
SetupIconFile=aurastage.ico
UninstallDisplayIcon={app}\{#MyAppExeName}
Compression=lzma2/ultra64
SolidCompression=yes
WizardStyle=modern
ArchitecturesAllowed=x64compatible
ArchitecturesInstallIn64BitMode=x64compatible
CloseApplications=yes
CloseApplicationsFilter={#MyAppExeName},{#MyDaemonExeName}

[Languages]
Name: "english"; MessagesFile: "compiler:Default.isl"

[Tasks]
Name: "desktopicon"; Description: "{cm:CreateDesktopIcon}"; GroupDescription: "{cm:AdditionalIcons}"; Flags: unchecked
Name: "startup"; Description: "Launch AuraStage automatically when signing in to Windows"; GroupDescription: "Startup:"

[Files]
Source: "{#BundleDir}\*"; DestDir: "{app}"; Flags: ignoreversion recursesubdirs createallsubdirs
Source: "{#BundleDir}\_internal\assets\sounds\*"; DestDir: "{localappdata}\aurastage\sounds"; Flags: ignoreversion recursesubdirs createallsubdirs skipifsourcedoesntexist
#ifexist "{#PrereqsDir}\vc_redist.x64.exe"
Source: "{#PrereqsDir}\vc_redist.x64.exe"; DestDir: "{tmp}"; Flags: deleteafterinstall ignoreversion; Check: NeedsVCRedist
#endif
#ifexist "{#PrereqsDir}\MicrosoftEdgeWebView2Setup.exe"
Source: "{#PrereqsDir}\MicrosoftEdgeWebView2Setup.exe"; DestDir: "{tmp}"; Flags: deleteafterinstall ignoreversion; Check: NeedsWebView2
#endif

[Icons]
Name: "{autoprograms}\{#MyAppName}"; Filename: "{app}\{#MyAppExeName}"; IconFilename: "{app}\{#MyAppExeName}"
Name: "{autodesktop}\{#MyAppName}"; Filename: "{app}\{#MyAppExeName}"; IconFilename: "{app}\{#MyAppExeName}"; Tasks: desktopicon

[Registry]
Root: HKA; Subkey: "Software\Microsoft\Windows\CurrentVersion\Run"; ValueType: string; ValueName: "AuraStage"; ValueData: """{app}\{#MyAppExeName}"" --background"; Flags: uninsdeletevalue; Tasks: startup

[UninstallRun]
Filename: "taskkill.exe"; Parameters: "/F /IM {#MyAppExeName} /T"; Flags: runhidden; RunOnceId: "KillAuraStage"
Filename: "taskkill.exe"; Parameters: "/F /IM {#MyDaemonExeName} /T"; Flags: runhidden; RunOnceId: "KillAuraStaged"

[Run]
#ifexist "{#PrereqsDir}\vc_redist.x64.exe"
Filename: "{tmp}\vc_redist.x64.exe"; Parameters: "/install /passive /norestart"; StatusMsg: "Installing Microsoft Visual C++ 2015-2022 Redistributable (x64)..."; Flags: shellexec waituntilterminated; Check: NeedsVCRedist
#endif
#ifexist "{#PrereqsDir}\MicrosoftEdgeWebView2Setup.exe"
Filename: "{tmp}\MicrosoftEdgeWebView2Setup.exe"; Parameters: "/silent /install"; StatusMsg: "Installing Microsoft Edge WebView2 Runtime..."; Flags: waituntilterminated; Check: NeedsWebView2
#endif
Filename: "{app}\{#MyAppExeName}"; Description: "{cm:LaunchProgram,{#StringChange(MyAppName, '&', '&&')}}"; Flags: nowait postinstall skipifsilent

[Code]
function NeedsVCRedist(): Boolean;
var
  InstalledVal: Cardinal;
begin
  if RegQueryDWordValue(HKLM64, 'SOFTWARE\Microsoft\VisualStudio\14.0\VC\Runtimes\x64', 'Installed', InstalledVal) then
  begin
    if InstalledVal = 1 then
    begin
      Result := False;
      Exit;
    end;
  end;
  Result := True;
end;

function HasValidWebView2Key(RootKey: Integer; SubKey: String): Boolean;
var
  Pv: String;
begin
  Result := False;
  if RegQueryStringValue(RootKey, SubKey, 'pv', Pv) then
  begin
    if (Trim(Pv) <> '') and (Trim(Pv) <> '0.0.0.0') then
      Result := True;
  end;
end;

function NeedsWebView2(): Boolean;
var
  ClientGuid: String;
begin
  ClientGuid := '{F3017226-FE2A-4295-8BDF-00C3A9A7E4C5}';
  if HasValidWebView2Key(HKLM64, 'SOFTWARE\WOW6432Node\Microsoft\EdgeUpdate\Clients\' + ClientGuid) or
     HasValidWebView2Key(HKLM32, 'SOFTWARE\Microsoft\EdgeUpdate\Clients\' + ClientGuid) or
     HasValidWebView2Key(HKCU, 'Software\Microsoft\EdgeUpdate\Clients\' + ClientGuid) then
  begin
    Result := False;
    Exit;
  end;
  Result := True;
end;

function PrepareToInstall(var NeedsRestart: Boolean): String;
var
  ResultCode: Integer;
begin
  Exec('taskkill.exe', '/F /IM {#MyAppExeName} /T', '', SW_HIDE, ewWaitUntilTerminated, ResultCode);
  Exec('taskkill.exe', '/F /IM {#MyDaemonExeName} /T', '', SW_HIDE, ewWaitUntilTerminated, ResultCode);
  Result := '';
end;
