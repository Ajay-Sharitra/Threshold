#define MyAppName "THRESHOLD"
#define MyAppVersion "1.2.0"
#define MyAppPublisher "THRESHOLD"
#define MyAppExeName "THRESHOLD.exe"

[Setup]
AppId={{7CA92098-9B47-4B8C-8FA4-3A1F0C2B1200}
AppName={#MyAppName}
AppVersion={#MyAppVersion}
AppPublisher={#MyAppPublisher}
DefaultDirName={autopf}\THRESHOLD
DefaultGroupName={#MyAppName}
DisableProgramGroupPage=yes
OutputDir=..\build
OutputBaseFilename=THRESHOLD-Setup-{#MyAppVersion}
SetupIconFile=
Compression=lzma2
SolidCompression=yes
WizardStyle=modern
ArchitecturesAllowed=x64
ArchitecturesInstallIn64BitMode=x64
PrivilegesRequired=lowest
UninstallDisplayIcon={app}\{#MyAppExeName}
CloseApplications=yes
RestartApplications=no
VersionInfoVersion=1.2.0.0
VersionInfoProductVersion={#MyAppVersion}
VersionInfoDescription=THRESHOLD Backrooms Survival Horror
VersionInfoProductName=THRESHOLD

[Languages]
Name: "english"; MessagesFile: "compiler:Default.isl"

[Tasks]
Name: "desktopicon"; Description: "Create a desktop shortcut"; GroupDescription: "Additional icons:"; Flags: unchecked

[Files]
Source: "..\build\{#MyAppExeName}"; DestDir: "{app}"; Flags: ignoreversion

[Icons]
Name: "{autoprograms}\THRESHOLD"; Filename: "{app}\{#MyAppExeName}"
Name: "{autodesktop}\THRESHOLD"; Filename: "{app}\{#MyAppExeName}"; Tasks: desktopicon

[Run]
Filename: "{app}\{#MyAppExeName}"; Description: "Launch THRESHOLD"; Flags: postinstall nowait skipifsilent
