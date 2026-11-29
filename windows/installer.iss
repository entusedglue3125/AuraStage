; Inno Setup Script for AuraStage (Windows 10 / 11 x64)
; Produces windows\dist\AuraStage-Setup-x64.exe

#ifndef MyAppVersion
  #define MyAppVersion "1.1.1"
#endif
#ifndef BundleDir
  #define BundleDir "dist\AuraStage"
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

[Icons]
Name: "{autoprograms}\{#MyAppName}"; Filename: "{app}\{#MyAppExeName}"; IconFilename: "{app}\{#MyAppExeName}"
Name: "{autodesktop}\{#MyAppName}"; Filename: "{app}\{#MyAppExeName}"; IconFilename: "{app}\{#MyAppExeName}"; Tasks: desktopicon

[Registry]
Root: HKA; Subkey: "Software\Microsoft\Windows\CurrentVersion\Run"; ValueType: string; ValueName: "AuraStage"; ValueData: """{app}\{#MyAppExeName}"""; Flags: uninsdeletevalue; Tasks: startup

[UninstallRun]
Filename: "taskkill.exe"; Parameters: "/F /IM {#MyAppExeName} /T"; Flags: runhidden; RunOnceId: "KillAuraStage"
Filename: "taskkill.exe"; Parameters: "/F /IM {#MyDaemonExeName} /T"; Flags: runhidden; RunOnceId: "KillAuraStaged"

[Run]
Filename: "{app}\{#MyAppExeName}"; Description: "{cm:LaunchProgram,{#StringChange(MyAppName, '&', '&&')}}"; Flags: nowait postinstall skipifsilent

[Code]
function PrepareToInstall(var NeedsRestart: Boolean): String;
var
  ResultCode: Integer;
begin
  Exec('taskkill.exe', '/F /IM {#MyAppExeName} /T', '', SW_HIDE, ewWaitUntilTerminated, ResultCode);
  Exec('taskkill.exe', '/F /IM {#MyDaemonExeName} /T', '', SW_HIDE, ewWaitUntilTerminated, ResultCode);
  Result := '';
end;
