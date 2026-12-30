; Inno Setup Script for AuraStage (Windows 10 / 11 x64)
; Produces windows\dist\AuraStage-Setup-x64.exe (Electron + Rust daemon)
; Bundles VC++ 2015-2022 Redistributable (x64) when missing from target machine.

#ifndef MyAppVersion
  #define MyAppVersion "1.4.0"
#endif
#ifndef BundleDir
  #define BundleDir "dist\AuraStage"
#endif
#ifndef PrereqsDir
  #define PrereqsDir "prereqs"
#endif
#ifndef SetupIcon
  #define SetupIcon "verse.ico"
#endif

#define MyAppName "Verse"
#define MyAppPublisher "Verse"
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
SetupIconFile={#SetupIcon}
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
Name: "startup"; Description: "Launch Verse automatically when signing in to Windows"; GroupDescription: "Startup:"

[Files]
Source: "{#BundleDir}\*"; DestDir: "{app}"; Flags: ignoreversion recursesubdirs createallsubdirs
Source: "{#BundleDir}\resources\assets\sounds\*"; DestDir: "{localappdata}\aurastage\sounds"; Flags: ignoreversion recursesubdirs createallsubdirs skipifsourcedoesntexist
#ifexist "{#PrereqsDir}\vc_redist.x64.exe"
Source: "{#PrereqsDir}\vc_redist.x64.exe"; DestDir: "{tmp}"; Flags: deleteafterinstall ignoreversion; Check: NeedsVCRedist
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
Filename: "{app}\{#MyAppExeName}"; Description: "{cm:LaunchProgram,{#StringChange(MyAppName, '&', '&&')}}"; Flags: nowait postinstall skipifsilent
Filename: "{app}\{#MyAppExeName}"; Flags: nowait postinstall; Check: ShouldRelaunchAfterSilent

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

function ShouldRelaunchAfterSilent(): Boolean;
begin
  Result := WizardSilent and (ExpandConstant('{param:LAUNCHAFTER|0}') = '1');
end;

function PrepareToInstall(var NeedsRestart: Boolean): String;
var
  ResultCode: Integer;
begin
  Exec('taskkill.exe', '/F /IM {#MyAppExeName} /T', '', SW_HIDE, ewWaitUntilTerminated, ResultCode);
  Exec('taskkill.exe', '/F /IM {#MyDaemonExeName} /T', '', SW_HIDE, ewWaitUntilTerminated, ResultCode);
  Result := '';
end;
