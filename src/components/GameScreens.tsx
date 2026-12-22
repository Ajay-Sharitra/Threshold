import React, { useMemo, useState } from 'react';
import { CAMPAIGN_CHAPTERS, CampaignSaveData } from '../engine/gameCampaign';
import { STORY_CAMPAIGN_OVERVIEW } from '../engine/storyCampaign';
import {
  AI_PERSONALITY_META,
  DEFAULT_CUSTOM_NIGHTMARE,
  GAME_MODE_DEFINITIONS,
  LORE_DOCUMENTS,
} from '../engine/gameModes';
import { FEATURE_SYSTEM_CATALOGUE, FeatureDomainId } from '../engine/featureCatalogue';
import { getDailyNightmareSeed, PersistentSaveData } from '../engine/saveManager';
import {
  AiDifficulty,
  AiPersonalityId,
  BiomePreference,
  BiomeType,
  CustomNightmareConfig,
  EngineSettings,
  ExpeditionSectorOption,
  GameModeId,
  GameScreenState,
  HudSnapshot,
  MemoryVaultSnapshot,
  MenuBackdropId,
} from '../engine/types';
import type { DesktopZipStatus } from '../App';
import { SettingsPanel } from './SettingsPanel';

interface GameScreensProps {
  gameState: GameScreenState;
  hud: HudSnapshot;
  settings: EngineSettings;
  campaignSave: CampaignSaveData;
  saveData: PersistentSaveData;
  memoryVault: MemoryVaultSnapshot;
  desktopZip: DesktopZipStatus;
  onStartChapter: (chapterIndex: number, resetClock: boolean) => void;
  onStartExpedition: (option?: ExpeditionSectorOption) => void;
  onStartGodModeEndless: () => void;
  onStartSandbox: (biome: BiomePreference) => void;
  onStartGameMode: (mode: GameModeId, custom?: CustomNightmareConfig) => void;
  onStartCartArena: () => void;
  onOpenIntake: () => void;
  onGrantMemoryFolder: () => void;
  onClearMemoryVault: () => void;
  onProjectMemoryArtifact: () => void;
  onResetAiMemory: () => void;
  onExportAiMemory: () => void;
  onExportSaveJson: () => void;
  onResetSaveData: () => void;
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
  onPlayUiCue: (kind: 'hover' | 'click' | 'confirm' | 'alert' | 'error') => void;
}

type MainMenuPanel =
  | 'none'
  | 'expedition'
  | 'campaign'
  | 'free_roam'
  | 'custom_nightmare'
  | 'discoveries'
  | 'settings'
  | 'exit_confirm';

const MENU_BACKDROP_BUTTONS: Array<{ id: MenuBackdropId; code: string; label: string }> = [
  { id: 'security_room', code: 'CAM-01', label: 'SECURITY' },
  { id: 'empty_mall', code: 'CAM-02', label: 'MALL' },
  { id: 'research_corridor', code: 'CAM-03', label: 'RESEARCH' },
  { id: 'hotel_reception', code: 'CAM-04', label: 'HOTEL' },
  { id: 'institutional_hallway', code: 'CAM-05', label: 'HALLWAY' },
];

const FREE_ROAM_BIOMES: Array<{ id: BiomePreference; label: string; tag: string }> = [
  { id: 'seamless', label: 'Seamless Procedural Drift', tag: 'DYNAMIC' },
  { id: 'backrooms', label: 'Level 0 — Sub-Office Halls', tag: 'INSTITUTIONAL' },
  { id: 'hospital', label: 'St. Jude Abandoned Ward', tag: 'MEDICAL' },
  { id: 'research', label: 'Containment Research Wing', tag: 'FACILITY' },
  { id: 'bunker', label: 'Subterranean Cold Bunker', tag: 'MILITARY' },
  { id: 'mall', label: 'Hollow Concourse Mall', tag: 'COMMERCIAL' },
  { id: 'supermarket', label: 'After-Hours Supermarket', tag: 'COMMERCIAL' },
  { id: 'hotel', label: 'Nocturne Hotel Corridor', tag: 'HOSPITALITY' },
  { id: 'industrial', label: 'Foundry Service Tunnels', tag: 'INDUSTRIAL' },
  { id: 'metro', label: 'Condemned Transit Line', tag: 'INFRASTRUCTURE' },
  { id: 'office', label: 'Vacant Corporate Floor', tag: 'CORPORATE' },
  { id: 'school', label: 'Silent Academic Wing', tag: 'INSTITUTIONAL' },
  { id: 'poolrooms', label: 'Submerged Tile Galleries', tag: 'AQUATIC' },
  { id: 'airport', label: 'Closed Concourse Terminal', tag: 'TRANSIT' },
  { id: 'warehouse', label: 'Cold Logistics Warehouse', tag: 'INDUSTRIAL' },
  { id: 'parking', label: 'Concrete Parking Deck', tag: 'INFRASTRUCTURE' },
  { id: 'water_treatment', label: 'Water Treatment Basin', tag: 'UTILITY' },
  { id: 'apartments', label: 'Empty Residential Block', tag: 'RESIDENTIAL' },
  { id: 'library', label: 'Silent Archive Stacks', tag: 'ARCHIVAL' },
  { id: 'house', label: 'Unoccupied Dwelling', tag: 'DOMESTIC' },
];

const EXPEDITION_MODES: GameModeId[] = [
  'expedition',
  'daily_nightmare',
  'investigation',
  'nightmare_contracts',
  'nightmare_survival',
  'containment',
  'infinite_descent',
  'observer',
];

function formatDuration(sec: number): string {
  const m = Math.floor(sec / 60);
  const s = Math.floor(sec % 60);
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

export const GameScreens: React.FC<GameScreensProps> = ({
  gameState,
  hud,
  settings,
  campaignSave,
  saveData,
  desktopZip,
  onStartChapter,
  onStartExpedition,
  onStartGodModeEndless,
  onStartSandbox,
  onStartGameMode,
  onStartCartArena,
  onOpenIntake,
  onResetAiMemory,
  onExportAiMemory,
  onExportSaveJson,
  onResetSaveData,
  onResume,
  onReturnToTitle,
  onOpenAiConsole,
  onUpdateSettings,
  onResetSettings,
  onPlayUiCue,
}) => {
  const [activePanel, setActivePanel] = useState<MainMenuPanel>('none');
  const [pauseTab, setPauseTab] = useState<'main' | 'settings'>('main');
  const [discoveryDomain, setDiscoveryDomain] = useState<FeatureDomainId | 'ARCHIVE'>('ARCHIVE');
  const [customCfg, setCustomCfg] = useState<CustomNightmareConfig>(() => ({
    ...DEFAULT_CUSTOM_NIGHTMARE,
  }));
  const [standbyMode, setStandbyMode] = useState(false);

  const dailySeed = useMemo(() => getDailyNightmareSeed(), []);

  if (gameState === 'playing') return null;

  const isElectron =
    typeof navigator !== 'undefined' && /Electron/i.test(navigator.userAgent);

  // =========================================================================
  // 1. MAIN MENU (TITLE SCREEN) — Industrial Surveillance Rail Over Live 3D
  // =========================================================================
  if (gameState === 'title') {
    const canContinue =
      saveData.progression.completedMissionCount > 0 ||
      campaignSave.currentChapter > 0 ||
      campaignSave.highestUnlockedChapter > 0;

    const handleContinue = () => {
      onPlayUiCue('confirm');
      if (
        saveData.lastSession?.mode === 'expedition' ||
        saveData.progression.completedMissionCount > 0
      ) {
        onStartExpedition();
      } else {
        onStartChapter(campaignSave.currentChapter, false);
      }
    };

    const handleExitAction = () => {
      onPlayUiCue('click');
      const w = window as unknown as { thresholdDesktop?: { quitApp?: () => void } };
      if (w.thresholdDesktop?.quitApp) {
        w.thresholdDesktop.quitApp();
        return;
      }
      setStandbyMode(true);
      setActivePanel('none');
    };

    if (standbyMode) {
      return (
        <div className="fixed inset-0 z-40 flex flex-col items-center justify-center bg-[#07080a] text-[#e5e2d9] p-8">
          <div className="max-w-md w-full border border-[#22262f] bg-[#0d0f13] p-8 text-center space-y-5">
            <div className="font-mono-tech text-[10px] uppercase tracking-[0.26em] text-[#646972]">
              TERMINAL STANDBY · SIGNAL TERMINATED
            </div>
            <h1 className="font-display text-3xl font-semibold tracking-[0.18em] uppercase text-[#e5e2d9]">
              THRESHOLD
            </h1>
            <p className="text-xs text-[#989b9f] leading-relaxed">
              Session state has been committed to local archive (Schema v{saveData.version}). Close this window or reactivate the surveillance terminal below.
            </p>
            <button
              type="button"
              onClick={() => {
                onPlayUiCue('confirm');
                setStandbyMode(false);
              }}
              className="px-6 py-2.5 bg-[#d6b87a] text-[#07080a] font-mono-tech text-xs font-semibold uppercase tracking-[0.18em] hover:bg-[#e5ca92] cursor-pointer"
            >
              REACTIVATE TERMINAL
            </button>
          </div>
        </div>
      );
    }

    const navItems: Array<{
      id: string;
      label: string;
      meta?: string;
      active?: boolean;
      disabled?: boolean;
      onClick: () => void;
    }> = [
      {
        id: 'continue',
        label: 'Continue',
        meta: canContinue
          ? `CH.${String(campaignSave.currentChapter + 1).padStart(2, '0')} / ${saveData.progression.completedMissionCount} SECTORS`
          : 'NO ACTIVE RUN',
        disabled: !canContinue,
        onClick: handleContinue,
      },
      {
        id: 'expedition',
        label: 'New Expedition',
        meta: 'PROCEDURAL · DAILY · CONTRACTS',
        active: activePanel === 'expedition',
        onClick: () => {
          onPlayUiCue('click');
          setActivePanel((p) => (p === 'expedition' ? 'none' : 'expedition'));
        },
      },
      {
        id: 'campaign',
        label: 'Campaign',
        meta: `6 CHAPTERS · ${campaignSave.highestUnlockedChapter + 1}/6`,
        active: activePanel === 'campaign',
        onClick: () => {
          onPlayUiCue('click');
          setActivePanel((p) => (p === 'campaign' ? 'none' : 'campaign'));
        },
      },
      {
        id: 'god_mode',
        label: 'God Mode',
        meta: 'AUTONOMOUS PREDATOR DIRECTOR',
        onClick: () => {
          onPlayUiCue('confirm');
          onStartGodModeEndless();
        },
      },
      {
        id: 'free_roam',
        label: 'Free Roam',
        meta: `${FREE_ROAM_BIOMES.length} ENVIRONMENTS`,
        active: activePanel === 'free_roam',
        onClick: () => {
          onPlayUiCue('click');
          setActivePanel((p) => (p === 'free_roam' ? 'none' : 'free_roam'));
        },
      },
      {
        id: 'custom_nightmare',
        label: 'Custom Nightmare',
        meta: 'SEED · AI PERSONALITY',
        active: activePanel === 'custom_nightmare',
        onClick: () => {
          onPlayUiCue('click');
          setActivePanel((p) => (p === 'custom_nightmare' ? 'none' : 'custom_nightmare'));
        },
      },
      {
        id: 'discoveries',
        label: 'Discoveries',
        meta: `${saveData.progression.discoveredLoreIds.length}/${LORE_DOCUMENTS.length} ARCHIVES`,
        active: activePanel === 'discoveries',
        onClick: () => {
          onPlayUiCue('click');
          setActivePanel((p) => (p === 'discoveries' ? 'none' : 'discoveries'));
        },
      },
      {
        id: 'settings',
        label: 'Settings',
        meta: 'DISPLAY · 8-BUS AUDIO · KEYS',
        active: activePanel === 'settings',
        onClick: () => {
          onPlayUiCue('click');
          setActivePanel((p) => (p === 'settings' ? 'none' : 'settings'));
        },
      },
      {
        id: 'exit',
        label: 'Exit',
        meta: isElectron ? 'QUIT TO DESKTOP' : 'STANDBY',
        active: activePanel === 'exit_confirm',
        onClick: () => {
          onPlayUiCue('click');
          setActivePanel((p) => (p === 'exit_confirm' ? 'none' : 'exit_confirm'));
        },
      },
    ];

    return (
      <div className="fixed inset-0 z-30 flex flex-col justify-between pointer-events-none">
        {/* Restrained Dark Left Gradient Scrim so 3D corridor breathes on the right */}
        <div
          aria-hidden="true"
          className="fixed inset-0 -z-10"
          style={{
            background:
              'linear-gradient(90deg, rgba(7,8,10,0.92) 0%, rgba(7,8,10,0.74) 36%, rgba(7,8,10,0.22) 72%, rgba(7,8,10,0.48) 100%)',
          }}
        />

        {/* Top Surveillance Status Strip */}
        <div className="flex items-center justify-between px-8 pt-6 font-mono-tech text-[10px] uppercase tracking-[0.2em] text-[#989b9f]">
          <div className="flex items-center gap-3">
            <span className="text-[#d6b87a]">THRESHOLD // FACILITY OS 4.3</span>
            <span className="text-[#22262f]">|</span>
            <span>OFFLINE AUTONOMOUS BUILD</span>
          </div>
          <div className="hidden sm:flex items-center gap-3 tabular-nums">
            <span>DAILY SEED #{dailySeed.seed}</span>
            <span className="text-[#22262f]">|</span>
            <span>ARCHIVE V{saveData.version}</span>
          </div>
        </div>

        {/* Middle Row: Left Architectural Navigation Rail + Optional Right Drawer */}
        <div className="flex-1 flex items-center justify-between px-8 sm:px-14 py-6 min-h-0 gap-8">
          {/* Left Navigation Rail */}
          <div className="pointer-events-auto w-full max-w-[330px] flex flex-col justify-center">
            <div className="mb-8">
              <div className="font-mono-tech text-[10px] uppercase tracking-[0.26em] text-[#989b9f]">
                PSYCHOLOGICAL SURVIVAL HORROR
              </div>
              <h1 className="font-display text-4xl sm:text-5xl font-bold tracking-[0.14em] uppercase text-[#e5e2d9] mt-1.5 leading-none">
                THRESHOLD
              </h1>
              <div className="h-px w-20 bg-[#d6b87a] mt-4" />
            </div>

            <nav aria-label="Main Menu" className="divide-y divide-[#1a1e26] border-t border-b border-[#22262f]">
              {navItems.map((item, idx) => (
                <button
                  key={item.id}
                  type="button"
                  disabled={item.disabled}
                  onMouseEnter={() => !item.disabled && onPlayUiCue('hover')}
                  onClick={item.onClick}
                  className={`group w-full flex items-center justify-between py-2.5 text-left transition-colors ${
                    item.disabled
                      ? 'opacity-35 cursor-not-allowed'
                      : 'cursor-pointer'
                  }`}
                >
                  <span className="flex items-center gap-3">
                    <span className="font-mono-tech text-[10px] tabular-nums text-[#646972] group-hover:text-[#d6b87a]">
                      0{idx + 1}
                    </span>
                    <span
                      className={`font-display text-sm uppercase tracking-[0.14em] transition-colors ${
                        item.active
                          ? 'text-[#d6b87a]'
                          : 'text-[#e5e2d9] group-hover:text-[#d6b87a]'
                      }`}
                    >
                      {item.label}
                    </span>
                  </span>
                  {item.meta && (
                    <span className="font-mono-tech text-[9px] tracking-[0.12em] text-[#646972] group-hover:text-[#989b9f] hidden sm:inline">
                      {item.meta}
                    </span>
                  )}
                </button>
              ))}
            </nav>
          </div>

          {/* Right Contextual Industrial Drawer (only shown when a menu item is selected) */}
          {activePanel !== 'none' && (
            <div className="pointer-events-auto flex-1 max-w-3xl max-h-[76vh] flex flex-col border border-[#22262f] bg-[#0d0f13]/96 animate-panel-in overflow-hidden">
              <div className="flex items-center justify-between px-6 py-4 border-b border-[#22262f]">
                <div className="font-mono-tech text-[11px] uppercase tracking-[0.2em] text-[#d6b87a]">
                  {activePanel === 'expedition' && 'NEW EXPEDITION & SPECIALIZED MODES'}
                  {activePanel === 'campaign' && 'THE LAST SIGNAL · SIX-CHAPTER STORY CAMPAIGN'}
                  {activePanel === 'free_roam' && 'FREE ROAM ENVIRONMENT DIRECTORY'}
                  {activePanel === 'custom_nightmare' && 'CUSTOM NIGHTMARE PARAMETERS'}
                  {activePanel === 'discoveries' && 'DISCOVERIES, ARCHIVES & SYSTEM CATALOGUE'}
                  {activePanel === 'settings' && 'SYSTEM CONFIGURATION'}
                  {activePanel === 'exit_confirm' && 'TERMINATE SESSION'}
                </div>
                <button
                  type="button"
                  onClick={() => {
                    onPlayUiCue('click');
                    setActivePanel('none');
                  }}
                  className="font-mono-tech text-[10px] uppercase tracking-[0.16em] text-[#989b9f] hover:text-[#e5e2d9] px-2 py-1 border border-[#22262f] hover:border-[#3c4352] cursor-pointer"
                >
                  CLOSE
                </button>
              </div>

              <div className="flex-1 overflow-y-auto p-6">
                {/* NEW EXPEDITION & ALL MODES */}
                {activePanel === 'expedition' && (
                  <div className="space-y-4">
                    <div className="flex flex-wrap items-center justify-between gap-3 border border-[#22262f] bg-[#07080a] p-4">
                      <div>
                        <div className="font-mono-tech text-[10px] uppercase tracking-[0.18em] text-[#d6b87a]">
                          PRIMARY DEPLOYMENT
                        </div>
                        <div className="font-display text-lg uppercase tracking-[0.06em] text-[#e5e2d9] mt-0.5">
                          Procedural Sector Expedition
                        </div>
                        <p className="text-xs text-[#989b9f] mt-1">
                          20 mission templates, multi-floor NavMesh, autonomous Predator AI, interconnected power/water/security systems, and verified solvability.
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => {
                          onPlayUiCue('confirm');
                          onStartExpedition();
                        }}
                        className="px-5 py-2.5 bg-[#d6b87a] hover:bg-[#e5ca92] text-[#07080a] font-mono-tech text-xs font-semibold uppercase tracking-[0.16em] cursor-pointer"
                      >
                        DEPLOY SECTOR
                      </button>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                      {EXPEDITION_MODES.map((modeId) => {
                        const def = GAME_MODE_DEFINITIONS[modeId];
                        return (
                          <button
                            key={modeId}
                            type="button"
                            onClick={() => {
                              onPlayUiCue('confirm');
                              onStartGameMode(modeId);
                            }}
                            className="p-3.5 border border-[#22262f] bg-[#07080a] hover:border-[#d6b87a] text-left transition-colors cursor-pointer"
                          >
                            <div className="flex items-center justify-between font-mono-tech text-[10px] uppercase tracking-[0.14em] text-[#d6b87a]">
                              <span>{def.shortTitle}</span>
                              <span className="text-[#646972]">
                                {def.hazardScale >= 1.5
                                  ? 'EXTREME'
                                  : def.hazardScale >= 1.2
                                    ? 'HIGH'
                                    : def.lethalEntity
                                      ? 'STANDARD'
                                      : 'SAFE'}
                              </span>
                            </div>
                            <div className="font-display text-sm uppercase tracking-[0.06em] text-[#e5e2d9] mt-1">
                              {def.title}
                            </div>
                            <p className="text-[11px] text-[#989b9f] mt-1 leading-relaxed">
                              {def.description}
                            </p>
                          </button>
                        );
                      })}

                      <button
                        type="button"
                        onClick={() => {
                          onPlayUiCue('confirm');
                          onStartCartArena();
                        }}
                        className="p-3.5 border border-[#22262f] bg-[#07080a] hover:border-[#d6b87a] text-left transition-colors cursor-pointer"
                      >
                        <div className="flex items-center justify-between font-mono-tech text-[10px] uppercase tracking-[0.14em] text-[#d6b87a]">
                          <span>PHYSICS ARENA</span>
                          <span className="text-[#646972]">SANDBOX</span>
                        </div>
                        <div className="font-display text-sm uppercase tracking-[0.06em] text-[#e5e2d9] mt-1">
                          Shopping Cart Physics Test Room
                        </div>
                        <p className="text-[11px] text-[#989b9f] mt-1 leading-relaxed">
                          Dedicated 60 Hz rigid-body supermarket arena with articulated 4-caster shopping carts and loadable cargo props.
                        </p>
                      </button>
                    </div>
                  </div>
                )}

                {/* CAMPAIGN */}
                {activePanel === 'campaign' && (
                  <div className="space-y-3">
                    <div className="relative overflow-hidden border border-[#4b463a] bg-[radial-gradient(ellipse_at_80%_20%,rgba(104,90,63,0.2),transparent_55%),linear-gradient(135deg,#111318,#08090b_68%)] p-4">
                      <div className="font-mono-tech text-[9px] tracking-[0.24em] text-[#d6b87a]">
                        ORIGINAL STORYLINE · SIX CHAPTERS · SEVEN CINEMATIC SEQUENCES
                      </div>
                      <div className="mt-2 font-display text-xl tracking-[0.12em] text-[#e5e2d9]">
                        {STORY_CAMPAIGN_OVERVIEW.title}
                      </div>
                      <p className="mt-2 max-w-3xl text-xs leading-[1.85] text-[#a8a8a2]">
                        {STORY_CAMPAIGN_OVERVIEW.synopsis}
                      </p>
                      <div className="mt-3 border-t border-[#36332b] pt-2 font-mono-tech text-[9px] tracking-[0.1em] text-[#8c8b83]">
                        EACH CHAPTER OPENS WITH AN IN-ENGINE CINEMATIC. THE FINAL CHAPTER UNLOCKS THE EPILOGUE.
                      </div>
                    </div>
                    {CAMPAIGN_CHAPTERS.map((ch, idx) => {
                      const unlocked = idx <= campaignSave.highestUnlockedChapter;
                      return (
                        <div
                          key={ch.index}
                          className="flex items-center justify-between gap-4 border border-[#22262f] bg-[#07080a] px-4 py-3"
                        >
                          <div className="min-w-0">
                            <div className="font-mono-tech text-[10px] uppercase tracking-[0.16em] text-[#d6b87a]">
                              {ch.numberLabel} · {unlocked ? 'UNLOCKED' : 'SEALED'}
                            </div>
                            <div className="font-display text-sm uppercase tracking-[0.06em] text-[#e5e2d9] mt-0.5">
                              {ch.title}
                            </div>
                            <div className="text-xs text-[#989b9f] truncate mt-0.5">
                              {ch.subtitle}
                            </div>
                            <div className="mt-1 max-w-2xl text-[10px] leading-relaxed text-[#767c86]">
                              {STORY_CAMPAIGN_OVERVIEW.chapters[idx]?.hook}
                            </div>
                          </div>
                          <button
                            type="button"
                            onClick={() => {
                              onPlayUiCue('confirm');
                              onStartChapter(idx, idx === 0);
                            }}
                            className="shrink-0 px-4 py-2 border border-[#22262f] hover:border-[#d6b87a] font-mono-tech text-[10px] uppercase tracking-[0.14em] text-[#e5e2d9] hover:text-[#d6b87a] cursor-pointer"
                          >
                            ENTER
                          </button>
                        </div>
                      );
                    })}
                  </div>
                )}

                {/* FREE ROAM */}
                {activePanel === 'free_roam' && (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    {FREE_ROAM_BIOMES.map((b) => (
                      <button
                        key={b.id}
                        type="button"
                        onClick={() => {
                          onPlayUiCue('confirm');
                          onStartSandbox(b.id);
                        }}
                        className="flex items-center justify-between px-3.5 py-2.5 border border-[#22262f] bg-[#07080a] hover:border-[#d6b87a] text-left transition-colors cursor-pointer"
                      >
                        <span className="text-xs text-[#e5e2d9]">{b.label}</span>
                        <span className="font-mono-tech text-[9px] text-[#646972] tracking-[0.14em]">
                          {b.tag}
                        </span>
                      </button>
                    ))}
                  </div>
                )}

                {/* CUSTOM NIGHTMARE */}
                {activePanel === 'custom_nightmare' && (
                  <div className="space-y-4">
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                      <div className="border border-[#22262f] bg-[#07080a] p-3.5 space-y-2">
                        <label className="font-mono-tech text-[10px] uppercase tracking-[0.16em] text-[#989b9f] block">
                          WORLD SEED
                        </label>
                        <input
                          type="number"
                          value={customCfg.seed}
                          onChange={(e) =>
                            setCustomCfg((c) => ({ ...c, seed: Number(e.target.value) || 19961014 }))
                          }
                          className="w-full bg-[#0d0f13] border border-[#22262f] px-3 py-1.5 font-mono-tech text-xs text-[#e5e2d9]"
                        />
                      </div>

                      <div className="border border-[#22262f] bg-[#07080a] p-3.5 space-y-2">
                        <label className="font-mono-tech text-[10px] uppercase tracking-[0.16em] text-[#989b9f] block">
                          ENVIRONMENT BIOME
                        </label>
                        <select
                          value={customCfg.biome}
                          onChange={(e) =>
                            setCustomCfg((c) => ({ ...c, biome: e.target.value as BiomeType }))
                          }
                          className="w-full bg-[#0d0f13] border border-[#22262f] px-3 py-1.5 font-mono-tech text-xs text-[#e5e2d9]"
                        >
                          {FREE_ROAM_BIOMES.filter((b) => b.id !== 'seamless').map((b) => (
                            <option key={b.id} value={b.id}>
                              {b.label}
                            </option>
                          ))}
                        </select>
                      </div>

                      <div className="border border-[#22262f] bg-[#07080a] p-3.5 space-y-2">
                        <label className="font-mono-tech text-[10px] uppercase tracking-[0.16em] text-[#989b9f] block">
                          PREDATOR PERSONALITY (12 ARCHETYPES)
                        </label>
                        <select
                          value={customCfg.aiPersonality}
                          onChange={(e) =>
                            setCustomCfg((c) => ({
                              ...c,
                              aiPersonality: e.target.value as AiPersonalityId,
                            }))
                          }
                          className="w-full bg-[#0d0f13] border border-[#22262f] px-3 py-1.5 font-mono-tech text-xs text-[#e5e2d9]"
                        >
                          {(Object.keys(AI_PERSONALITY_META) as AiPersonalityId[]).map((pid) => (
                            <option key={pid} value={pid}>
                              {AI_PERSONALITY_META[pid].label} — {AI_PERSONALITY_META[pid].tagline}
                            </option>
                          ))}
                        </select>
                      </div>

                      <div className="border border-[#22262f] bg-[#07080a] p-3.5 space-y-2">
                        <label className="font-mono-tech text-[10px] uppercase tracking-[0.16em] text-[#989b9f] block">
                          AI INTELLIGENCE TIER
                        </label>
                        <div className="grid grid-cols-2 gap-1.5">
                          {(['forgiving', 'adaptive', 'relentless', 'nightmare'] as AiDifficulty[]).map(
                            (d) => (
                              <button
                                key={d}
                                type="button"
                                onClick={() => setCustomCfg((c) => ({ ...c, aiDifficulty: d }))}
                                className={`py-1.5 border font-mono-tech text-[10px] uppercase cursor-pointer ${
                                  customCfg.aiDifficulty === d
                                    ? 'border-[#d6b87a] text-[#d6b87a]'
                                    : 'border-[#22262f] text-[#989b9f]'
                                }`}
                              >
                                {d}
                              </button>
                            ),
                          )}
                        </div>
                      </div>
                    </div>

                    <div className="flex justify-end">
                      <button
                        type="button"
                        onClick={() => {
                          onPlayUiCue('confirm');
                          onStartGameMode('custom_nightmare', customCfg);
                        }}
                        className="px-6 py-2.5 bg-[#d6b87a] hover:bg-[#e5ca92] text-[#07080a] font-mono-tech text-xs font-semibold uppercase tracking-[0.18em] cursor-pointer"
                      >
                        INITIATE CUSTOM NIGHTMARE
                      </button>
                    </div>
                  </div>
                )}

                {/* DISCOVERIES & SYSTEM CATALOGUE */}
                {activePanel === 'discoveries' && (
                  <div className="space-y-4">
                    <div className="grid grid-cols-4 gap-2 font-mono-tech tabular-nums">
                      <div className="border border-[#22262f] bg-[#07080a] p-3">
                        <div className="text-[9px] text-[#646972]">MISSIONS</div>
                        <div className="text-lg text-[#e5e2d9]">
                          {saveData.progression.completedMissionCount}
                        </div>
                      </div>
                      <div className="border border-[#22262f] bg-[#07080a] p-3">
                        <div className="text-[9px] text-[#646972]">LORE FOUND</div>
                        <div className="text-lg text-[#d6b87a]">
                          {saveData.progression.discoveredLoreIds.length}/{LORE_DOCUMENTS.length}
                        </div>
                      </div>
                      <div className="border border-[#22262f] bg-[#07080a] p-3">
                        <div className="text-[9px] text-[#646972]">ENCOUNTERS</div>
                        <div className="text-lg text-[#e5e2d9]">
                          {saveData.progression.predatorEncountersLogged}
                        </div>
                      </div>
                      <div className="border border-[#22262f] bg-[#07080a] p-3">
                        <div className="text-[9px] text-[#646972]">SECTORS SEEN</div>
                        <div className="text-lg text-[#e5e2d9]">
                          {saveData.progression.unlockedEnvironments.length}
                        </div>
                      </div>
                    </div>

                    <div className="flex flex-wrap gap-1 border-b border-[#22262f] pb-2">
                      {(
                        [
                          'ARCHIVE',
                          'WORLD',
                          'PLAYER',
                          'PREDATOR',
                          'MISSIONS',
                          'ENVIRONMENT',
                          'GAME_MODES',
                          'PRESENTATION',
                          'PROGRESSION',
                        ] as const
                      ).map((d) => (
                        <button
                          key={d}
                          type="button"
                          onClick={() => setDiscoveryDomain(d)}
                          className={`px-2.5 py-1 border font-mono-tech text-[9px] uppercase tracking-[0.12em] cursor-pointer ${
                            discoveryDomain === d
                              ? 'border-[#d6b87a] text-[#d6b87a]'
                              : 'border-[#22262f] text-[#989b9f]'
                          }`}
                        >
                          {d.replace(/_/g, ' ')}
                        </button>
                      ))}
                    </div>

                    {discoveryDomain === 'ARCHIVE' ? (
                      <div className="space-y-2">
                        {LORE_DOCUMENTS.map((doc) => {
                          const found = saveData.progression.discoveredLoreIds.includes(doc.id);
                          return (
                            <div
                              key={doc.id}
                              className="border border-[#22262f] bg-[#07080a] p-3"
                            >
                              <div className="flex items-center justify-between font-mono-tech text-[10px]">
                                <span className={found ? 'text-[#d6b87a]' : 'text-[#646972]'}>
                                  {found ? doc.title.toUpperCase() : 'UNRECOVERED ARCHIVE RECORD'}
                                </span>
                                <span className="text-[#646972] uppercase">{doc.biome}</span>
                              </div>
                              {found && (
                                <p className="text-xs text-[#989b9f] mt-1.5 leading-relaxed">
                                  {doc.body}
                                </p>
                              )}
                            </div>
                          );
                        })}
                      </div>
                    ) : (
                      <div className="space-y-2">
                        {FEATURE_SYSTEM_CATALOGUE.filter(
                          (f) => f.domain === discoveryDomain,
                        ).map((entry) => (
                          <div
                            key={entry.id}
                            className="border border-[#22262f] bg-[#07080a] p-3"
                          >
                            <div className="flex items-center justify-between font-mono-tech text-[10px]">
                              <span className="text-[#e5e2d9] uppercase">{entry.title}</span>
                              <span className="text-[#d6b87a] uppercase">{entry.status}</span>
                            </div>
                            <p className="text-xs text-[#989b9f] mt-1">{entry.summary}</p>
                            <div className="font-mono-tech text-[9px] text-[#646972] mt-1">
                              MODULES: {entry.dependencies.join(' · ')}
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                )}

                {/* SETTINGS */}
                {activePanel === 'settings' && (
                  <SettingsPanel
                    settings={settings}
                    saveData={saveData}
                    desktopZipReady={desktopZip.ready}
                    desktopZipSizeMb={desktopZip.sizeMb}
                    desktopZipUrl={desktopZip.downloadUrl}
                    onUpdateSettings={onUpdateSettings}
                    onResetSettings={onResetSettings}
                    onResetAiMemory={onResetAiMemory}
                    onExportAiMemory={onExportAiMemory}
                    onExportSaveJson={onExportSaveJson}
                    onResetSaveData={onResetSaveData}
                    onOpenReconDossier={onOpenIntake}
                    onPlayUiCue={onPlayUiCue}
                  />
                )}

                {/* EXIT CONFIRM */}
                {activePanel === 'exit_confirm' && (
                  <div className="space-y-4">
                    <p className="text-sm text-[#989b9f]">
                      Confirm terminal shutdown. Your persistent progress, Predator memory weights, and custom settings are already saved locally.
                    </p>
                    <div className="flex gap-3">
                      <button
                        type="button"
                        onClick={handleExitAction}
                        className="px-5 py-2 bg-[#b93838] hover:bg-[#cc4444] text-[#e5e2d9] font-mono-tech text-xs uppercase tracking-[0.16em] cursor-pointer"
                      >
                        CONFIRM EXIT
                      </button>
                      <button
                        type="button"
                        onClick={() => setActivePanel('none')}
                        className="px-5 py-2 border border-[#22262f] font-mono-tech text-xs uppercase tracking-[0.16em] text-[#989b9f] cursor-pointer"
                      >
                        CANCEL
                      </button>
                    </div>
                  </div>
                )}
              </div>
            </div>
          )}
        </div>

        {/* Bottom Surveillance Footer: 5 Animated 3D Scene Switcher + Quiet Windows Build Link */}
        <div className="pointer-events-auto flex flex-wrap items-center justify-between gap-4 px-8 pb-6">
          <div className="flex flex-wrap items-center gap-1">
            {MENU_BACKDROP_BUTTONS.map((b) => {
              const active = (settings.menuBackdrop ?? 'security_room') === b.id;
              return (
                <button
                  key={b.id}
                  type="button"
                  onClick={() => {
                    onPlayUiCue('click');
                    onUpdateSettings({ menuBackdrop: b.id });
                  }}
                  className={`px-2.5 py-1 border font-mono-tech text-[10px] tracking-[0.12em] transition-colors cursor-pointer ${
                    active
                      ? 'border-[#d6b87a] bg-[#0d0f13]/90 text-[#d6b87a]'
                      : 'border-[#22262f] bg-[#07080a]/75 text-[#646972] hover:text-[#989b9f]'
                  }`}
                >
                  {b.code} {b.label}
                </button>
              );
            })}
          </div>

          <div className="flex items-center gap-3 font-mono-tech text-[10px] tracking-[0.14em]">
            <button
              type="button"
              onClick={() => {
                onPlayUiCue('click');
                onOpenIntake();
              }}
              className="text-[#989b9f] hover:text-[#d6b87a] uppercase cursor-pointer"
            >
              SUBJECT DOSSIER
            </button>
            {desktopZip.ready && !isElectron && (
              <>
                <span className="text-[#22262f]">|</span>
                <a
                  href={desktopZip.downloadUrl}
                  download
                  className="text-[#d6b87a] hover:underline uppercase"
                >
                  WINDOWS x64 .EXE {desktopZip.sizeMb ? `(${desktopZip.sizeMb} MB)` : ''}
                </a>
              </>
            )}
          </div>
        </div>
      </div>
    );
  }

  // =========================================================================
  // 2. PAUSE MENU
  // =========================================================================
  if (gameState === 'paused') {
    return (
      <div className="fixed inset-0 z-40 flex items-center justify-center bg-[#07080a]/88 p-6 animate-panel-in">
        <div className="w-full max-w-3xl max-h-[88vh] flex flex-col border border-[#22262f] bg-[#0d0f13] text-[#e5e2d9]">
          <div className="flex items-center justify-between px-6 py-4 border-b border-[#22262f]">
            <div>
              <div className="font-mono-tech text-[10px] uppercase tracking-[0.22em] text-[#d6b87a]">
                SESSION PAUSED · {hud.chapterNumberLabel}
              </div>
              <h2 className="font-display text-xl uppercase tracking-[0.08em] mt-0.5">
                {hud.chapterTitle}
              </h2>
            </div>
            <div className="flex gap-1.5">
              <button
                type="button"
                onClick={() => setPauseTab('main')}
                className={`px-3 py-1 border font-mono-tech text-[10px] uppercase cursor-pointer ${
                  pauseTab === 'main'
                    ? 'border-[#d6b87a] text-[#d6b87a]'
                    : 'border-[#22262f] text-[#989b9f]'
                }`}
              >
                COMMANDS
              </button>
              <button
                type="button"
                onClick={() => setPauseTab('settings')}
                className={`px-3 py-1 border font-mono-tech text-[10px] uppercase cursor-pointer ${
                  pauseTab === 'settings'
                    ? 'border-[#d6b87a] text-[#d6b87a]'
                    : 'border-[#22262f] text-[#989b9f]'
                }`}
              >
                SETTINGS
              </button>
            </div>
          </div>

          <div className="flex-1 overflow-y-auto p-6">
            {pauseTab === 'main' ? (
              <div className="space-y-3 max-w-md">
                <button
                  type="button"
                  onClick={() => {
                    onPlayUiCue('confirm');
                    onResume();
                  }}
                  className="w-full py-3 px-4 bg-[#d6b87a] hover:bg-[#e5ca92] text-[#07080a] font-mono-tech text-xs font-semibold uppercase tracking-[0.18em] text-left cursor-pointer"
                >
                  01 — RESUME SECTOR [ESC]
                </button>
                <button
                  type="button"
                  onClick={() => {
                    onPlayUiCue('click');
                    onOpenAiConsole();
                  }}
                  className="w-full py-2.5 px-4 border border-[#22262f] hover:border-[#d6b87a] font-mono-tech text-xs uppercase tracking-[0.14em] text-left text-[#e5e2d9] cursor-pointer"
                >
                  02 — AI OPERATIONS CONSOLE [V]
                </button>
                <button
                  type="button"
                  onClick={() => {
                    onPlayUiCue('click');
                    setPauseTab('settings');
                  }}
                  className="w-full py-2.5 px-4 border border-[#22262f] hover:border-[#d6b87a] font-mono-tech text-xs uppercase tracking-[0.14em] text-left text-[#e5e2d9] cursor-pointer"
                >
                  03 — DISPLAY, GRAPHICS &amp; 8-BUS AUDIO
                </button>
                <button
                  type="button"
                  onClick={() => {
                    onPlayUiCue('click');
                    onReturnToTitle();
                  }}
                  className="w-full py-2.5 px-4 border border-[#22262f] hover:border-[#b93838] font-mono-tech text-xs uppercase tracking-[0.14em] text-left text-[#989b9f] hover:text-[#e5e2d9] cursor-pointer"
                >
                  04 — ABORT TO MAIN MENU
                </button>
              </div>
            ) : (
              <SettingsPanel
                settings={settings}
                saveData={saveData}
                desktopZipReady={desktopZip.ready}
                desktopZipSizeMb={desktopZip.sizeMb}
                desktopZipUrl={desktopZip.downloadUrl}
                onUpdateSettings={onUpdateSettings}
                onResetSettings={onResetSettings}
                onResetAiMemory={onResetAiMemory}
                onExportAiMemory={onExportAiMemory}
                onExportSaveJson={onExportSaveJson}
                onResetSaveData={onResetSaveData}
                onPlayUiCue={onPlayUiCue}
              />
            )}
          </div>
        </div>
      </div>
    );
  }

  // =========================================================================
  // 3. CHAPTER CLEAR / SECTOR EXTRACTED / YIELDED (GAME OVER) / ESCAPED
  // =========================================================================
  const isYielded = gameState === 'yielded';
  const isEscaped = gameState === 'escaped';
  const nextSectorOptions = hud.expedition?.nextSectorOptions ?? [];

  return (
    <div className="fixed inset-0 z-40 flex items-center justify-center bg-[#07080a]/94 p-6 animate-panel-in">
      <div className="w-full max-w-2xl border border-[#22262f] bg-[#0d0f13] p-8 space-y-6 text-[#e5e2d9]">
        <div className="border-b border-[#22262f] pb-4">
          <div
            className={`font-mono-tech text-[10px] uppercase tracking-[0.24em] ${
              isYielded ? 'text-[#d96b6b]' : 'text-[#d6b87a]'
            }`}
          >
            {isYielded
              ? 'SIGNAL LOST · SUBJECT YIELDED'
              : isEscaped
                ? 'EXTRACTION VERIFIED · FACILITY CLEARED'
                : 'SECTOR TRANSIT COMPLETE'}
          </div>
          <h2 className="font-display text-3xl font-semibold uppercase tracking-[0.08em] mt-1">
            {isYielded
              ? 'Containment Failure'
              : isEscaped
                ? 'Threshold Escaped'
                : `${hud.chapterTitle} Cleared`}
          </h2>
          <p className="text-xs text-[#989b9f] mt-2 leading-relaxed">
            {isYielded
              ? `Predator (${hud.aiPersonalityLabel}) adapted to your navigation patterns after ${formatDuration(hud.tapeSeconds)}. Its behavioral memory has been updated.`
              : `Elapsed Time ${formatDuration(hud.tapeSeconds)} · Evidence Logged ${hud.evidenceCollected}/${hud.evidenceTotal} · Predator AI ${hud.aiIntelligencePct}%.`}
          </p>
        </div>

        {/* Expedition Branch Selection if available */}
        {!isYielded && nextSectorOptions.length > 0 && (
          <div className="space-y-2">
            <div className="font-mono-tech text-[10px] uppercase tracking-[0.18em] text-[#989b9f]">
              SELECT NEXT EXPEDITION ROUTE
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              {nextSectorOptions.map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => {
                    onPlayUiCue('confirm');
                    onStartExpedition(opt);
                  }}
                  className="p-3.5 border border-[#22262f] bg-[#07080a] hover:border-[#d6b87a] text-left cursor-pointer"
                >
                  <div className="font-mono-tech text-[10px] uppercase text-[#d6b87a]">
                    {opt.biome} · {opt.threatRating}
                  </div>
                  <div className="font-display text-sm uppercase text-[#e5e2d9] mt-0.5">
                    {opt.missionTitle}
                  </div>
                  <div className="text-[11px] text-[#989b9f] mt-1">
                    {opt.complications.join(' · ') || opt.rewardTag}
                  </div>
                </button>
              ))}
            </div>
          </div>
        )}

        <div className="flex flex-wrap items-center gap-3 pt-2">
          {isYielded ? (
            <button
              type="button"
              onClick={() => {
                onPlayUiCue('confirm');
                if (hud.activeMission) {
                  onStartExpedition();
                } else {
                  onStartChapter(hud.chapterIndex, false);
                }
              }}
              className="px-6 py-2.5 bg-[#d6b87a] hover:bg-[#e5ca92] text-[#07080a] font-mono-tech text-xs font-semibold uppercase tracking-[0.18em] cursor-pointer"
            >
              REDEPLOY SECTOR
            </button>
          ) : !isEscaped && nextSectorOptions.length === 0 ? (
            <button
              type="button"
              onClick={() => {
                onPlayUiCue('confirm');
                onStartChapter(Math.min(CAMPAIGN_CHAPTERS.length - 1, hud.chapterIndex + 1), false);
              }}
              className="px-6 py-2.5 bg-[#d6b87a] hover:bg-[#e5ca92] text-[#07080a] font-mono-tech text-xs font-semibold uppercase tracking-[0.18em] cursor-pointer"
            >
              NEXT CHAPTER
            </button>
          ) : null}

          <button
            type="button"
            onClick={() => {
              onPlayUiCue('click');
              onReturnToTitle();
            }}
            className="px-5 py-2.5 border border-[#22262f] hover:border-[#d6b87a] font-mono-tech text-xs uppercase tracking-[0.16em] text-[#e5e2d9] cursor-pointer"
          >
            MAIN MENU
          </button>
        </div>
      </div>
    </div>
  );
};
