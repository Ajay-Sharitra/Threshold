import React, { useState } from 'react';
import {
  Brain,
  ChevronDown,
  ChevronRight,
  Compass,
  Cpu,
  Download,
  Flame,
  FolderOpen,
  Footprints,
  Image as ImageIcon,
  Lock,
  Play,
  RefreshCw,
  RotateCcw,
  Settings,
  X,
  Zap,
} from 'lucide-react';
import {
  BiomePreference,
  EngineSettings,
  GameScreenState,
  HudSnapshot,
  MemoryVaultSnapshot,
} from '../engine/types';
import { CAMPAIGN_CHAPTERS, CampaignSaveData } from '../engine/gameCampaign';
import type { DesktopZipStatus } from '../App';
import { SettingsPanel } from './SettingsPanel';

interface GameScreensProps {
  gameState: GameScreenState;
  hud: HudSnapshot;
  settings: EngineSettings;
  campaignSave: CampaignSaveData;
  memoryVault: MemoryVaultSnapshot;
  desktopZip: DesktopZipStatus;
  onStartChapter: (chapterIndex: number, resetClock: boolean) => void;
  onStartGodModeEndless: () => void;
  onStartSandbox: (biome: BiomePreference) => void;
  onOpenIntake: () => void;
  onGrantMemoryFolder: () => void;
  onProjectMemoryArtifact: () => void;
  onResume: () => void;
  onReturnToTitle: () => void;
  onOpenAiConsole: () => void;
  onUpdateSettings: (partial: Partial<EngineSettings>) => void;
  onResetSettings: () => void;
  onTriggerAnomaly: () => void;
  onTriggerDirectorPulse: () => void;
  onShiftLayout: () => void;
  onSynthesizeLevel: () => void;
  onSubmitSubjectName: (name: string) => void;
}

const SANDBOX_BIOMES: Array<[BiomePreference, string]> = [
  ['seamless', 'Seamless Loop'],
  ['backrooms', 'Backrooms'],
  ['poolrooms', 'Poolrooms'],
  ['school', 'Night School'],
  ['house', 'Endless House'],
  ['mall', 'Ruined Mall'],
  ['arcade', 'Arcade'],
  ['library', 'The End'],
  ['playrooms', 'Playrooms'],
  ['supermarket', 'Store'],
  ['emerald', 'Corridor'],
];

function formatDuration(totalSec: number): string {
  const mins = Math.floor(totalSec / 60);
  const secs = Math.floor(totalSec % 60);
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

export const GameScreens: React.FC<GameScreensProps> = ({
  gameState,
  hud,
  settings,
  campaignSave,
  memoryVault,
  desktopZip,
  onStartChapter,
  onStartGodModeEndless,
  onStartSandbox,
  onOpenIntake,
  onGrantMemoryFolder,
  onProjectMemoryArtifact,
  onResume,
  onReturnToTitle,
  onOpenAiConsole,
  onUpdateSettings,
  onResetSettings,
  onTriggerAnomaly,
  onTriggerDirectorPulse,
  onShiftLayout,
  onSynthesizeLevel,
  onSubmitSubjectName,
}) => {
  const [chapterSelectOpen, setChapterSelectOpen] = useState(false);
  const [titleSettingsOpen, setTitleSettingsOpen] = useState(false);
  const [sandboxToolsOpen, setSandboxToolsOpen] = useState(false);
  const [subjectInput, setSubjectInput] = useState(hud.playerName ?? '');

  if (gameState === 'playing' || gameState === 'intake') return null;

  const isDesktopRuntime =
    typeof window !== 'undefined' &&
    Boolean((window as unknown as { thresholdDesktop?: { isDesktop?: boolean } }).thresholdDesktop?.isDesktop);

  const handleLaunchChapter = (index: number, resetClock: boolean) => {
    const trimmed = subjectInput.trim();
    if (trimmed.length >= 2) {
      onSubmitSubjectName(trimmed);
    }
    onStartChapter(index, resetClock);
  };

  /* ─────────────────────────── TITLE SCREEN ─────────────────────────── */
  if (gameState === 'title') {
    const canContinue = campaignSave.highestUnlockedChapter > 0;
    const continueChapter = CAMPAIGN_CHAPTERS[campaignSave.currentChapter] ?? CAMPAIGN_CHAPTERS[0];

    return (
      <section
        aria-label="Title screen"
        className="fixed inset-0 z-30 flex items-center bg-gradient-to-r from-[#06070a]/96 via-[#06070a]/78 to-[#06070a]/20 px-8 sm:px-14 lg:px-20"
      >
        <div className="w-full max-w-xl space-y-7">
          {/* Editorial title block */}
          <div className="space-y-2.5">
            <p className="font-vhs text-xs uppercase tracking-[0.26em] text-[#d9c38c]/90">
              Six-Chapter Survival Horror · Adaptive Neural Entity
            </p>
            <h1 className="font-vhs text-5xl sm:text-6xl font-semibold tracking-[0.14em] text-[#f3efe2]">
              THRESHOLD
            </h1>
            <p className="max-w-md text-sm leading-relaxed text-white/75">
              Six interconnected liminal sectors. Restore each wing&apos;s security relays to unseal
              the chapter exit while a learning predator studies your footsteps and rewrites the
              halls around you.
            </p>
          </div>

          {/* Primary actions */}
          <div className="space-y-2.5 max-w-md">
            <button
              type="button"
              onClick={onStartGodModeEndless}
              className="flex w-full items-center justify-between rounded-md bg-red-500 px-4 py-3 text-left text-sm font-semibold text-white transition-colors hover:bg-red-400 cursor-pointer"
            >
              <span className="flex items-center gap-2.5">
                <Flame className="h-4 w-4" />
                <span>GOD MODE · Endless Autonomous Nightmare</span>
              </span>
              <span className="font-vhs text-xs text-white/85">AI Builds Levels</span>
            </button>

            {canContinue && (
              <button
                type="button"
                onClick={() => handleLaunchChapter(campaignSave.currentChapter, false)}
                className="flex w-full items-center justify-between rounded-md bg-[#d9c38c] px-4 py-3 text-left text-sm font-semibold text-[#0d0e11] transition-colors hover:bg-[#ead8a8] cursor-pointer"
              >
                <span className="flex items-center gap-2.5">
                  <Play className="h-4 w-4 fill-current" />
                  <span>Continue · {continueChapter.numberLabel}</span>
                </span>
                <span className="font-vhs text-xs text-[#0d0e11]/75">
                  {continueChapter.title.split('·')[1]?.trim() ?? continueChapter.title}
                </span>
              </button>
            )}

            <button
              type="button"
              onClick={() => handleLaunchChapter(0, true)}
              className={`flex w-full items-center justify-between rounded-md px-4 py-3 text-left text-sm font-semibold transition-colors cursor-pointer ${
                canContinue
                  ? 'border border-white/18 bg-[#12151c]/90 text-[#f3efe2] hover:bg-[#1a1f29]'
                  : 'bg-[#d9c38c] text-[#0d0e11] hover:bg-[#ead8a8]'
              }`}
            >
              <span className="flex items-center gap-2.5">
                <Play className="h-4 w-4 fill-current" />
                <span>{canContinue ? 'New 6-Chapter Campaign' : 'Start 6-Chapter Campaign'}</span>
              </span>
              <span
                className={`font-vhs text-xs ${
                  canContinue ? 'text-white/55' : 'text-[#0d0e11]/75'
                }`}
              >
                Chapter 1 · Backrooms
              </span>
            </button>

            <div className="grid grid-cols-2 gap-2.5 pt-0.5">
              <button
                type="button"
                onClick={() => setChapterSelectOpen((prev) => !prev)}
                className="flex items-center justify-between rounded-md border border-white/14 bg-[#0f1218]/88 px-3.5 py-2.5 text-xs font-medium text-white/85 transition-colors hover:bg-white/[0.09] hover:text-white cursor-pointer"
              >
                <span>Chapter Select</span>
                {chapterSelectOpen ? (
                  <ChevronDown className="h-3.5 w-3.5 text-white/60" />
                ) : (
                  <ChevronRight className="h-3.5 w-3.5 text-white/60" />
                )}
              </button>

              <button
                type="button"
                onClick={() => onStartSandbox('seamless')}
                className="flex items-center justify-between rounded-md border border-white/14 bg-[#0f1218]/88 px-3.5 py-2.5 text-xs font-medium text-white/85 transition-colors hover:bg-white/[0.09] hover:text-white cursor-pointer"
              >
                <span>Free-Roam Sandbox</span>
                <Compass className="h-3.5 w-3.5 text-white/60" />
              </button>
            </div>

            <div className="grid grid-cols-2 gap-2.5">
              <button
                type="button"
                onClick={() => setTitleSettingsOpen(true)}
                className="flex items-center justify-between rounded-md border border-white/14 bg-[#0f1218]/88 px-3.5 py-2.5 text-xs font-medium text-white/85 transition-colors hover:bg-white/[0.09] hover:text-white cursor-pointer"
              >
                <span>Settings &amp; Resolution</span>
                <Settings className="h-3.5 w-3.5 text-[#d9c38c]" />
              </button>

              {!isDesktopRuntime ? (
                <a
                  href={desktopZip.downloadUrl}
                  download={desktopZip.fileName}
                  className={`flex items-center justify-between rounded-md border px-3.5 py-2.5 text-xs font-semibold transition-colors ${
                    desktopZip.ready
                      ? 'border-sky-400/55 bg-sky-500/18 text-sky-100 hover:bg-sky-500/28'
                      : 'border-white/12 bg-white/[0.04] text-white/50 pointer-events-none'
                  }`}
                >
                  <span className="truncate">
                    {desktopZip.ready
                      ? `Windows .EXE (.ZIP${desktopZip.sizeMb ? ` · ${desktopZip.sizeMb}MB` : ''})`
                      : 'Building .EXE .ZIP...'}
                  </span>
                  <Download className="h-3.5 w-3.5 shrink-0" />
                </a>
              ) : (
                <div className="flex items-center justify-between rounded-md border border-emerald-400/35 bg-emerald-500/12 px-3.5 py-2.5 font-vhs text-xs text-emerald-200">
                  <span>Desktop Native 60 FPS</span>
                </div>
              )}
            </div>
          </div>

          {/* Expandable Chapter Select list */}
          {chapterSelectOpen && (
            <div className="max-w-lg rounded-md border border-white/12 bg-[#0a0c10]/94 p-3 space-y-1.5">
              <div className="flex items-center justify-between pb-1 border-b border-white/10">
                <span className="font-vhs text-xs text-white/70">Select Chapter</span>
                <span className="font-vhs text-xs text-white/45 tabular-nums">
                  {campaignSave.highestUnlockedChapter + 1} / {CAMPAIGN_CHAPTERS.length} Unlocked
                </span>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5 max-h-52 overflow-y-auto pr-0.5">
                {CAMPAIGN_CHAPTERS.map((ch) => {
                  const unlocked = ch.index <= campaignSave.highestUnlockedChapter;
                  return (
                    <button
                      key={ch.index}
                      type="button"
                      onClick={() => handleLaunchChapter(ch.index, ch.index === 0)}
                      className={`flex flex-col items-start rounded border px-3 py-2 text-left transition-colors cursor-pointer ${
                        unlocked
                          ? 'border-white/12 bg-white/[0.04] hover:border-[#d9c38c]/55 hover:bg-white/[0.08]'
                          : 'border-white/8 bg-white/[0.015] opacity-70 hover:opacity-100 hover:border-white/20'
                      }`}
                    >
                      <div className="flex w-full items-center justify-between gap-2">
                        <span className="font-vhs text-xs text-[#d9c38c]">
                          {ch.numberLabel}
                        </span>
                        {!unlocked && <Lock className="h-3 w-3 text-white/40" />}
                      </div>
                      <span className="text-xs font-medium text-[#f0ede2] truncate w-full">
                        {ch.title}
                      </span>
                      <span className="text-[11px] text-white/55 truncate w-full">
                        {ch.subtitle}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {/* Optional Subject Name & Secondary AI Console link */}
          <div className="flex flex-wrap items-center gap-4 pt-1 border-t border-white/10 max-w-lg">
            <label className="flex items-center gap-2 text-xs text-white/60">
              <span className="whitespace-nowrap">Subject Name</span>
              <input
                type="text"
                value={subjectInput}
                onChange={(e) => setSubjectInput(e.target.value)}
                placeholder="Optional (leave blank)"
                maxLength={18}
                className="w-40 rounded border border-white/14 bg-[#0d1016] px-2.5 py-1 font-vhs text-xs text-[#f0ede2] placeholder:text-white/30 focus:border-[#d9c38c]/65 focus:outline-none"
              />
            </label>

            <button
              type="button"
              onClick={onOpenIntake}
              className="text-xs text-[#d9c38c]/85 hover:text-[#f2e2b6] transition-colors cursor-pointer"
            >
              Subject Recon Dossier ({hud.playerCity})
            </button>

            <button
              type="button"
              onClick={onGrantMemoryFolder}
              className="flex items-center gap-1.5 text-xs text-amber-200/85 hover:text-amber-100 transition-colors cursor-pointer"
            >
              <FolderOpen className="h-3.5 w-3.5" />
              <span>
                {memoryVault.granted
                  ? `Vault: ${memoryVault.unearthedCount}/${memoryVault.totalIndexed}`
                  : 'Grant Memory Folder'}
              </span>
            </button>

            <button
              type="button"
              onClick={() => {
                handleLaunchChapter(campaignSave.currentChapter, false);
                onOpenAiConsole();
              }}
              className="flex items-center gap-1.5 text-xs text-rose-300/85 hover:text-rose-200 transition-colors cursor-pointer"
            >
              <Brain className="h-3.5 w-3.5" />
              <span>AI Operations Console</span>
            </button>
          </div>

          {/* Save summary footer */}
          {(campaignSave.bestClearTimeSec !== null || campaignSave.totalClears > 0) && (
            <div className="font-vhs flex items-center gap-3 text-xs text-white/50 tabular-nums">
              <span>Escapes: {campaignSave.totalClears}</span>
              {campaignSave.bestClearTimeSec !== null && (
                <>
                  <span aria-hidden="true">·</span>
                  <span>Best Clear: {formatDuration(campaignSave.bestClearTimeSec)}</span>
                </>
              )}
            </div>
          )}
        </div>

        {/* Title Screen Settings Modal */}
        {titleSettingsOpen && (
          <div className="fixed inset-0 z-45 flex items-center justify-center bg-[#040508]/85 p-4">
            <div className="w-full max-w-xl rounded-lg border border-white/15 bg-[#0c0e13]/98 p-6 shadow-2xl space-y-4 max-h-[90vh] overflow-y-auto">
              <div className="flex items-center justify-between border-b border-white/10 pb-3">
                <div>
                  <p className="font-vhs text-[11px] uppercase tracking-[0.2em] text-[#d9c38c]">
                    THRESHOLD · Configuration
                  </p>
                  <h2 className="font-vhs text-xl font-semibold text-[#f3efe2]">
                    Display, Resolution &amp; Controls
                  </h2>
                </div>
                <button
                  type="button"
                  onClick={() => setTitleSettingsOpen(false)}
                  className="rounded border border-white/15 bg-white/[0.05] p-1.5 text-white/70 hover:bg-white/[0.12] hover:text-white cursor-pointer"
                  aria-label="Close settings"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
              <SettingsPanel
                settings={settings}
                desktopZip={desktopZip}
                onUpdateSettings={onUpdateSettings}
                onResetSettings={onResetSettings}
              />
            </div>
          </div>
        )}
      </section>
    );
  }

  /* ─────────────────────────── PAUSE MENU ─────────────────────────── */
  if (gameState === 'paused') {
    const activeChapter = CAMPAIGN_CHAPTERS[hud.chapterIndex] ?? CAMPAIGN_CHAPTERS[0];

    return (
      <section
        aria-label="Pause menu"
        className="fixed inset-0 z-35 flex items-center justify-center bg-[#06070a]/82 p-6"
      >
        <div className="w-full max-w-xl rounded-lg border border-white/14 bg-[#0c0e13]/96 p-6 shadow-2xl space-y-5 max-h-[90vh] overflow-y-auto">
          {/* Header */}
          <div className="flex items-start justify-between gap-4 border-b border-white/10 pb-4">
            <div className="space-y-1">
              <p className="font-vhs text-xs uppercase tracking-[0.2em] text-[#d9c38c]">
                Paused · {hud.campaignMode ? hud.chapterNumberLabel : 'Free-Roam Sandbox'}
              </p>
              <h2 className="font-vhs text-2xl font-semibold text-[#f3efe2]">
                {hud.campaignMode ? hud.chapterTitle : hud.biomeLabel}
              </h2>
              <p className="text-xs text-white/60">
                {hud.campaignMode
                  ? activeChapter.briefing
                  : 'Open exploration across interconnected liminal sectors.'}
              </p>
            </div>
            <button
              type="button"
              onClick={onResume}
              className="rounded-md bg-[#d9c38c] px-4 py-2 text-xs font-semibold text-[#0d0e11] hover:bg-[#ead8a8] transition-colors shrink-0 cursor-pointer"
            >
              Resume
            </button>
          </div>

          {/* Primary pause actions */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
            <button
              type="button"
              onClick={onResume}
              className="flex items-center justify-center gap-2 rounded-md border border-white/15 bg-white/[0.06] px-3 py-2.5 text-xs font-medium text-[#f0ede2] hover:bg-white/[0.12] transition-colors cursor-pointer"
            >
              <Play className="h-3.5 w-3.5" />
              <span>Resume Game</span>
            </button>

            <button
              type="button"
              onClick={() => onStartChapter(hud.chapterIndex, false)}
              className="flex items-center justify-center gap-2 rounded-md border border-white/15 bg-white/[0.06] px-3 py-2.5 text-xs font-medium text-[#f0ede2] hover:bg-white/[0.12] transition-colors cursor-pointer"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              <span>Restart Chapter</span>
            </button>

            <button
              type="button"
              onClick={() => {
                onResume();
                onOpenAiConsole();
              }}
              className="flex items-center justify-center gap-2 rounded-md border border-rose-400/40 bg-rose-500/14 px-3 py-2.5 text-xs font-medium text-rose-200 hover:bg-rose-500/24 transition-colors cursor-pointer"
            >
              <Brain className="h-3.5 w-3.5" />
              <span>AI Console (V)</span>
            </button>
          </div>

          {/* Tabbed Resolution, Display, Graphics, Audio & Controls Settings */}
          <div className="space-y-3 border-t border-white/10 pt-4">
            <div className="flex items-center justify-between">
              <h3 className="font-vhs text-xs uppercase tracking-[0.16em] text-white/60">
                Settings &amp; Resolution
              </h3>
              <span className="font-vhs text-[11px] text-white/45 tabular-nums">
                {hud.fps} FPS · {settings.resolutionPreset === 'native' ? 'Native' : settings.resolutionPreset}
              </span>
            </div>

            <SettingsPanel
              settings={settings}
              desktopZip={desktopZip}
              onUpdateSettings={onUpdateSettings}
              onResetSettings={onResetSettings}
              compact
            />
          </div>

          {/* Chapter Jump */}
          <div className="space-y-2 border-t border-white/10 pt-4">
            <h3 className="font-vhs text-xs uppercase tracking-[0.16em] text-white/60">
              Jump to Chapter
            </h3>
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-1.5">
              {CAMPAIGN_CHAPTERS.map((ch) => (
                <button
                  key={ch.index}
                  type="button"
                  onClick={() => onStartChapter(ch.index, ch.index === 0)}
                  className={`rounded border px-2.5 py-1.5 text-left transition-colors cursor-pointer ${
                    hud.campaignMode && hud.chapterIndex === ch.index
                      ? 'border-[#d9c38c]/70 bg-[#d9c38c]/15 text-[#f3efe2]'
                      : 'border-white/10 bg-white/[0.03] text-white/75 hover:bg-white/[0.08] hover:text-white'
                  }`}
                >
                  <div className="font-vhs text-[11px] text-[#d9c38c]">{ch.numberLabel}</div>
                  <div className="text-xs truncate">
                    {ch.title.split('·')[1]?.trim() ?? ch.title}
                  </div>
                </button>
              ))}
            </div>
          </div>

          {/* Collapsible Sandbox & Testing Tools */}
          <div className="border-t border-white/10 pt-3">
            <button
              type="button"
              onClick={() => setSandboxToolsOpen((prev) => !prev)}
              className="flex w-full items-center justify-between text-xs font-medium text-white/70 hover:text-white transition-colors cursor-pointer"
            >
              <span>Sandbox &amp; Testing Tools</span>
              {sandboxToolsOpen ? (
                <ChevronDown className="h-4 w-4" />
              ) : (
                <ChevronRight className="h-4 w-4" />
              )}
            </button>

            {sandboxToolsOpen && (
              <div className="mt-3 space-y-3 rounded-md border border-white/10 bg-[#080a0e] p-3">
                <div className="flex flex-wrap gap-1.5">
                  <button
                    type="button"
                    onClick={() => onUpdateSettings({ godMode: !settings.godMode })}
                    className={`flex items-center gap-1.5 rounded border px-2.5 py-1.5 text-xs font-semibold cursor-pointer ${
                      settings.godMode
                        ? 'border-red-400/70 bg-red-500/25 text-red-100'
                        : 'border-white/14 bg-white/[0.05] text-white/75'
                    }`}
                  >
                    <Flame className="h-3.5 w-3.5" />
                    <span>{settings.godMode ? 'GOD MODE: ON' : 'GOD MODE: OFF'}</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      onResume();
                      onTriggerDirectorPulse();
                    }}
                    className="flex items-center gap-1.5 rounded border border-red-400/50 bg-red-500/18 px-2.5 py-1.5 text-xs text-red-100 hover:bg-red-500/30 cursor-pointer"
                  >
                    <Brain className="h-3.5 w-3.5" />
                    <span>AI Director Pulse (X)</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      onUpdateSettings({ autoWalk: !settings.autoWalk });
                      onResume();
                    }}
                    className="flex items-center gap-1.5 rounded border border-white/14 bg-white/[0.05] px-2.5 py-1.5 text-xs text-white/85 hover:bg-white/[0.12] cursor-pointer"
                  >
                    <Footprints className="h-3.5 w-3.5" />
                    <span>{settings.autoWalk ? 'Stop Auto-Walk' : 'Enable Auto-Walk'}</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      onResume();
                      onTriggerAnomaly();
                    }}
                    className="flex items-center gap-1.5 rounded border border-red-400/35 bg-red-500/15 px-2.5 py-1.5 text-xs text-red-200 hover:bg-red-500/25 cursor-pointer"
                  >
                    <Zap className="h-3.5 w-3.5" />
                    <span>Trigger Horror Event</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      onResume();
                      onShiftLayout();
                    }}
                    className="flex items-center gap-1.5 rounded border border-white/14 bg-white/[0.05] px-2.5 py-1.5 text-xs text-white/85 hover:bg-white/[0.12] cursor-pointer"
                  >
                    <RefreshCw className="h-3.5 w-3.5" />
                    <span>Distort Rooms</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      onResume();
                      onSynthesizeLevel();
                    }}
                    className="flex items-center gap-1.5 rounded border border-violet-400/35 bg-violet-500/15 px-2.5 py-1.5 text-xs text-violet-200 hover:bg-violet-500/25 cursor-pointer"
                  >
                    <Cpu className="h-3.5 w-3.5" />
                    <span>Synthesize AI Level (G)</span>
                  </button>

                  <button
                    type="button"
                    onClick={onGrantMemoryFolder}
                    className="flex items-center gap-1.5 rounded border border-[#d9c38c]/40 bg-[#d9c38c]/14 px-2.5 py-1.5 text-xs text-[#f2e2b6] hover:bg-[#d9c38c]/24 cursor-pointer"
                  >
                    <FolderOpen className="h-3.5 w-3.5" />
                    <span>
                      {memoryVault.granted
                        ? `Vault (${memoryVault.unearthedCount}/${memoryVault.totalIndexed})`
                        : 'Grant Memory Folder'}
                    </span>
                  </button>

                  {memoryVault.granted && (
                    <button
                      type="button"
                      onClick={() => {
                        onResume();
                        onProjectMemoryArtifact();
                      }}
                      className="flex items-center gap-1.5 rounded border border-emerald-400/40 bg-emerald-500/15 px-2.5 py-1.5 text-xs text-emerald-200 hover:bg-emerald-500/25 cursor-pointer"
                    >
                      <ImageIcon className="h-3.5 w-3.5" />
                      <span>Project File in 3D</span>
                    </button>
                  )}
                </div>

                {!isDesktopRuntime && (
                  <div className="rounded border border-sky-400/25 bg-[#0d121a] px-3 py-2 flex flex-wrap items-center justify-between gap-2 text-[11px] text-white/75">
                    <span>
                      Standalone Windows x64 Desktop Build (<code className="font-vhs text-sky-200">THRESHOLD.exe</code>)
                    </span>
                    <a
                      href={desktopZip.downloadUrl}
                      download={desktopZip.fileName}
                      className={`inline-flex items-center gap-1.5 rounded border px-2.5 py-1 font-semibold transition-colors ${
                        desktopZip.ready
                          ? 'border-sky-400/55 bg-sky-500/20 text-sky-100 hover:bg-sky-500/30'
                          : 'border-white/12 bg-white/[0.04] text-white/50 pointer-events-none'
                      }`}
                    >
                      <Download className="h-3 w-3" />
                      <span>
                        {desktopZip.ready
                          ? `Download .ZIP${desktopZip.sizeMb ? ` (${desktopZip.sizeMb} MB)` : ''}`
                          : 'Packaging...'}
                      </span>
                    </a>
                  </div>
                )}

                <div className="space-y-1.5">
                  <p className="text-[11px] text-white/50">Free-Roam Sector Jump</p>
                  <div className="flex flex-wrap gap-1">
                    {SANDBOX_BIOMES.map(([biome, label]) => (
                      <button
                        key={biome}
                        type="button"
                        onClick={() => onStartSandbox(biome)}
                        className="rounded border border-white/10 bg-white/[0.04] px-2 py-1 text-[11px] text-white/75 hover:bg-white/[0.12] hover:text-white cursor-pointer"
                      >
                        {label}
                      </button>
                    ))}
                  </div>
                </div>
              </div>
            )}
          </div>

          {/* Footer Return to Title */}
          <div className="flex items-center justify-between border-t border-white/10 pt-3">
            <span className="font-vhs text-xs text-white/45">Press Esc to resume</span>
            <button
              type="button"
              onClick={onReturnToTitle}
              className="text-xs font-medium text-white/70 hover:text-white transition-colors cursor-pointer"
            >
              Return to Title
            </button>
          </div>
        </div>
      </section>
    );
  }

  /* ─────────────────────────── CHAPTER CLEAR ─────────────────────────── */
  if (gameState === 'chapter_clear') {
    const nextChapter = CAMPAIGN_CHAPTERS[hud.chapterIndex + 1];

    return (
      <section
        aria-label="Chapter cleared"
        className="fixed inset-0 z-35 flex items-center justify-center bg-[#06080b]/86 p-6"
      >
        <div className="w-full max-w-md rounded-lg border border-emerald-400/30 bg-[#0b0f13]/96 p-7 shadow-2xl space-y-6">
          <div className="space-y-1.5">
            <p className="font-vhs text-xs uppercase tracking-[0.22em] text-emerald-300">
              {hud.chapterNumberLabel} Cleared
            </p>
            <h2 className="font-vhs text-2xl font-semibold text-[#f3efe2]">
              {hud.chapterTitle}
            </h2>
            <p className="text-xs text-white/65 leading-relaxed">
              Exit bulkhead unsealed and crossed. The entity has archived your movement patterns
              for the next sector.
            </p>
          </div>

          <div className="grid grid-cols-3 gap-3 border-y border-white/10 py-4 font-vhs tabular-nums">
            <div>
              <div className="text-[11px] text-white/50">Relays</div>
              <div className="text-lg text-emerald-300">
                {hud.objectivesCompleted}/{hud.objectivesRequired}
              </div>
            </div>
            <div>
              <div className="text-[11px] text-white/50">Run Time</div>
              <div className="text-lg text-[#f3efe2]">{formatDuration(hud.tapeSeconds)}</div>
            </div>
            <div>
              <div className="text-[11px] text-white/50">AI Predict</div>
              <div className="text-lg text-amber-200">{hud.neuralAccuracyPct}%</div>
            </div>
          </div>

          {nextChapter && (
            <div className="rounded border border-white/10 bg-white/[0.03] p-3 space-y-1">
              <div className="font-vhs text-[11px] text-[#d9c38c]">
                Up Next · {nextChapter.numberLabel}
              </div>
              <div className="text-sm font-medium text-[#f3efe2]">{nextChapter.title}</div>
              <p className="text-xs text-white/60 leading-relaxed">{nextChapter.briefing}</p>
            </div>
          )}

          <div className="space-y-2">
            {nextChapter && (
              <button
                type="button"
                onClick={() => onStartChapter(nextChapter.index, false)}
                className="flex w-full items-center justify-center gap-2 rounded-md bg-emerald-400 px-4 py-2.5 text-sm font-semibold text-[#08100c] hover:bg-emerald-300 transition-colors cursor-pointer"
              >
                <Play className="h-4 w-4 fill-current" />
                <span>Continue to {nextChapter.numberLabel}</span>
              </button>
            )}

            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => onStartChapter(hud.chapterIndex, false)}
                className="rounded-md border border-white/14 bg-white/[0.04] px-3 py-2 text-xs font-medium text-white/80 hover:bg-white/[0.1] cursor-pointer"
              >
                Replay Chapter
              </button>
              <button
                type="button"
                onClick={onReturnToTitle}
                className="rounded-md border border-white/14 bg-white/[0.04] px-3 py-2 text-xs font-medium text-white/80 hover:bg-white/[0.1] cursor-pointer"
              >
                Title Screen
              </button>
            </div>
          </div>
        </div>
      </section>
    );
  }

  /* ─────────────────────────── YIELDED (GAME OVER) ─────────────────────────── */
  if (gameState === 'yielded') {
    return (
      <section
        aria-label="Game over"
        className="fixed inset-0 z-35 flex items-center justify-center bg-[#0d0607]/88 p-6"
      >
        <div className="w-full max-w-md rounded-lg border border-red-500/35 bg-[#12090a]/96 p-7 shadow-2xl space-y-6">
          <div className="space-y-2">
            <p className="font-vhs text-xs uppercase tracking-[0.22em] text-red-400">
              Composure Depleted
            </p>
            <h2 className="font-vhs text-3xl font-semibold text-[#f7e7e4]">
              YOU YIELDED
            </h2>
            <p className="text-xs text-red-100/75 leading-relaxed">
              {hud.playerName
                ? `The labyrinth broke ${hud.playerName}'s composure inside ${hud.zoneName}. Use calming kits and keep your flashlight charged during blackouts.`
                : `The labyrinth broke your composure inside ${hud.zoneName}. Use calming kits and conserve flashlight battery during blackouts.`}
            </p>
          </div>

          <div className="grid grid-cols-3 gap-3 border-y border-red-500/20 py-4 font-vhs tabular-nums">
            <div>
              <div className="text-[11px] text-red-200/55">Sector</div>
              <div className="text-sm text-[#f7e7e4]">{hud.chapterNumberLabel}</div>
            </div>
            <div>
              <div className="text-[11px] text-red-200/55">Objectives</div>
              <div className="text-sm text-[#f7e7e4]">
                {hud.objectivesCompleted}/{hud.objectivesRequired}
              </div>
            </div>
            <div>
              <div className="text-[11px] text-red-200/55">AI Intel</div>
              <div className="text-sm text-red-300">{hud.aiIntelligencePct}%</div>
            </div>
          </div>

          <div className="space-y-2">
            <button
              type="button"
              onClick={() => onStartChapter(hud.chapterIndex, false)}
              className="flex w-full items-center justify-center gap-2 rounded-md bg-red-500 px-4 py-2.5 text-sm font-semibold text-white hover:bg-red-400 transition-colors cursor-pointer"
            >
              <RotateCcw className="h-4 w-4" />
              <span>Retry {hud.chapterNumberLabel}</span>
            </button>

            <button
              type="button"
              onClick={onReturnToTitle}
              className="w-full rounded-md border border-white/14 bg-white/[0.04] px-3 py-2 text-xs font-medium text-white/80 hover:bg-white/[0.1] cursor-pointer"
            >
              Return to Title
            </button>
          </div>
        </div>
      </section>
    );
  }

  /* ─────────────────────────── ESCAPED (VICTORY) ─────────────────────────── */
  return (
    <section
      aria-label="Campaign victory"
      className="fixed inset-0 z-35 flex items-center justify-center bg-[#06090b]/88 p-6"
    >
      <div className="w-full max-w-md rounded-lg border border-[#d9c38c]/40 bg-[#0b0e12]/96 p-7 shadow-2xl space-y-6">
        <div className="space-y-2">
          <p className="font-vhs text-xs uppercase tracking-[0.22em] text-emerald-300">
            All 6 Chapters Cleared
          </p>
          <h2 className="font-vhs text-3xl font-semibold text-[#f3efe2]">
            THRESHOLD BREACHED
          </h2>
          <p className="text-xs text-white/70 leading-relaxed">
            {hud.playerName
              ? `${hud.playerName} severed the Predator Core anchors and escaped the architecture.`
              : 'You severed the Predator Core anchors and escaped the architecture.'}
          </p>
        </div>

        <div className="grid grid-cols-3 gap-3 border-y border-white/10 py-4 font-vhs tabular-nums">
          <div>
            <div className="text-[11px] text-white/50">Final Time</div>
            <div className="text-lg text-[#f3efe2]">{formatDuration(hud.tapeSeconds)}</div>
          </div>
          <div>
            <div className="text-[11px] text-white/50">Best Time</div>
            <div className="text-lg text-emerald-300">
              {campaignSave.bestClearTimeSec !== null
                ? formatDuration(campaignSave.bestClearTimeSec)
                : formatDuration(hud.tapeSeconds)}
            </div>
          </div>
          <div>
            <div className="text-[11px] text-white/50">Chapters</div>
            <div className="text-lg text-[#d9c38c]">6 / 6</div>
          </div>
        </div>

        <div className="space-y-2">
          <button
            type="button"
            onClick={() => onStartChapter(0, true)}
            className="flex w-full items-center justify-center gap-2 rounded-md bg-[#d9c38c] px-4 py-2.5 text-sm font-semibold text-[#0d0e11] hover:bg-[#ead8a8] transition-colors cursor-pointer"
          >
            <Play className="h-4 w-4 fill-current" />
            <span>Play Campaign Again</span>
          </button>

          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={() => onStartSandbox('seamless')}
              className="rounded-md border border-white/14 bg-white/[0.04] px-3 py-2 text-xs font-medium text-white/80 hover:bg-white/[0.1] cursor-pointer"
            >
              Free-Roam Sandbox
            </button>
            <button
              type="button"
              onClick={onReturnToTitle}
              className="rounded-md border border-white/14 bg-white/[0.04] px-3 py-2 text-xs font-medium text-white/80 hover:bg-white/[0.1] cursor-pointer"
            >
              Title Screen
            </button>
          </div>
        </div>
      </div>
    </section>
  );
};
