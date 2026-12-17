import React from 'react';
import {
  Brain,
  ChevronDown,
  ChevronUp,
  Compass,
  Cpu,
  Eye,
  EyeOff,
  Flashlight,
  FlashlightOff,
  Footprints,
  RefreshCw,
  Volume2,
  VolumeX,
  Zap,
} from 'lucide-react';
import {
  BiomePreference,
  EngineSettings,
  HudSnapshot,
  MonsterMode,
  VhsPreset,
} from '../engine/types';

interface CamcorderHudProps {
  hud: HudSnapshot;
  settings: EngineSettings;
  dockOpen: boolean;
  visualizerOpen: boolean;
  onToggleDock: () => void;
  onToggleVisualizer: () => void;
  onUpdateSettings: (partial: Partial<EngineSettings>) => void;
  onTriggerAnomaly: () => void;
  onShiftLayout: () => void;
  onSynthesizeLevel: () => void;
  onInteract: () => void;
  onEnterFirstPerson: () => void;
}

const LEVEL_OPTIONS: Array<[BiomePreference, string]> = [
  ['seamless', 'Seamless'],
  ['backrooms', 'Backrooms'],
  ['poolrooms', 'Pools'],
  ['school', 'School'],
  ['arcade', 'Arcade'],
  ['library', 'The End'],
  ['playrooms', 'Playrooms'],
  ['supermarket', 'Store'],
  ['mall', 'Mall'],
  ['emerald', 'Corridor'],
  ['house', 'House'],
];

const NEXT_MONSTER_MODE: Record<MonsterMode, MonsterMode> = {
  stalking: 'distant',
  distant: 'off',
  off: 'stalking',
};

const MONSTER_MODE_LABEL: Record<MonsterMode, string> = {
  stalking: 'Entity: Predator',
  distant: 'Entity: Far Only',
  off: 'Entity: Off',
};

function formatTimecode(totalSeconds: number): string {
  const hrs = Math.floor(totalSeconds / 3600);
  const mins = Math.floor((totalSeconds % 3600) / 60);
  const secs = totalSeconds % 60;
  return `${String(hrs).padStart(2, '0')}:${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

export const CamcorderHud: React.FC<CamcorderHudProps> = ({
  hud,
  settings,
  dockOpen,
  visualizerOpen,
  onToggleDock,
  onToggleVisualizer,
  onUpdateSettings,
  onTriggerAnomaly,
  onShiftLayout,
  onSynthesizeLevel,
  onInteract,
  onEnterFirstPerson,
}) => {
  const showVhsOverlay = settings.vhsPreset !== 'cinematic';
  const highDread = hud.dreadLevel >= 65;

  return (
    <>
      {/* Lightweight optical VHS framing layer (pointer-events-none, zero backdrop-blur) */}
      {showVhsOverlay && (
        <div
          aria-hidden="true"
          className={`pointer-events-none fixed inset-0 z-10 vhs-scanlines vhs-vignette transition-opacity duration-200 ${
            settings.vhsPreset === 'degraded' ? 'opacity-65' : 'opacity-28'
          }`}
        />
      )}

      {/* Subtle camcorder corner framing ticks */}
      <div aria-hidden="true" className="pointer-events-none fixed inset-5 z-20">
        <div className="absolute top-0 left-0 h-5 w-5 border-t border-l border-white/30" />
        <div className="absolute top-0 right-0 h-5 w-5 border-t border-r border-white/30" />
        <div className="absolute bottom-0 left-0 h-5 w-5 border-b border-l border-white/30" />
        <div className="absolute bottom-0 right-0 h-5 w-5 border-b border-r border-white/30" />
      </div>

      {/* Minimalist center crosshair dot for aiming at portal doors & props */}
      <div
        aria-hidden="true"
        className="pointer-events-none fixed top-1/2 left-1/2 z-20 -translate-x-1/2 -translate-y-1/2"
      >
        <div
          className={`h-1.5 w-1.5 transition-transform duration-150 ${
            hud.interactionPrompt
              ? 'scale-150 bg-[#f2d08a]'
              : 'scale-100 bg-white/45'
          }`}
        />
      </div>

      {/* Top Diegetic Camcorder OSD (clean unboxed typography, zero pills, zero pulsing dots) */}
      <header className="pointer-events-none fixed inset-x-0 top-0 z-20 flex items-start justify-between px-8 pt-7">
        <div className="space-y-1">
          <div className="flex items-center gap-2.5">
            <h1
              className={`font-vhs text-sm font-semibold tracking-wider ${
                hud.hudHijackText ? 'text-[#ff4a3d]' : 'text-[#f0ede2]'
              }`}
            >
              {hud.hudHijackText ?? 'THRESHOLD'}
            </h1>
            <span className="font-vhs text-xs text-white/55" aria-hidden="true">
              ·
            </span>
            <span className="font-vhs text-xs text-[#e3dfd2]/92">
              {hud.biomeLabel}
            </span>
            {(hud.biomeType === 'mall' || hud.biomeType === 'house') && (
              <>
                <span className="font-vhs text-xs text-white/50" aria-hidden="true">
                  ·
                </span>
                <span className="font-vhs text-xs text-[#b8d4f0]">
                  FL {hud.floorLevel}
                </span>
              </>
            )}
          </div>
          <div className="font-vhs flex flex-wrap items-center gap-2 text-xs text-white/65">
            <span>Cell {hud.cellX}, {hud.cellZ}</span>
            <span aria-hidden="true">/</span>
            <span>Room #{String(hud.roomSerial).padStart(4, '0')}</span>
            <span aria-hidden="true">/</span>
            <span className={hud.visitCount >= 2 ? 'text-[#f28b78]' : undefined}>
              Visit ×{hud.visitCount}
            </span>
            <span aria-hidden="true">/</span>
            <span className={highDread ? 'text-[#f28b78]' : undefined}>
              Dread {hud.dreadLevel}%
            </span>
          </div>
          <div
            className={`font-vhs text-xs ${
              hud.aiPhase === 0
                ? 'text-[#d9c38c]/80'
                : hud.aiPhase === 1
                  ? 'text-[#c6b5f5]/90'
                  : 'text-[#ff9478]/92'
            }`}
          >
            {hud.aiPhaseLabel} · {hud.aiIntelligencePct}%
          </div>
          {hud.adaptedBiomeLabel && hud.aiPhase >= 1 && (
            <div className="font-vhs text-xs text-[#f29f6d]/90">
              Hostile Adaptation · {hud.adaptedBiomeLabel}
            </div>
          )}
          {hud.neuralSteps > 0 && hud.aiPhase >= 1 && (
            <div className="font-vhs text-xs text-[#c6b5f5]/85">
              Neural Predict {hud.neuralAccuracyPct}% · Next: {hud.neuralPredictedMove}
            </div>
          )}
        </div>

        {/* Active Anomaly Readout (top center, appears only during real-time 3D horror events) */}
        {hud.activeAnomalyLabel && (
          <div className="font-vhs text-center text-xs font-medium tracking-wider text-[#ff9478]">
            {hud.activeAnomalyLabel}
          </div>
        )}

        {/* Right VHS Camcorder Tape Timecode & Date Stamp (hijacked crimson when AI targets player!) */}
        <div className="text-right space-y-1">
          <div
            className={`font-vhs text-sm font-medium tracking-wider ${
              hud.hudHijackText ? 'text-[#ff574a]' : 'text-[#f0ede2]'
            }`}
          >
            {hud.hudHijackText
              ? `REC · ${formatTimecode(hud.tapeSeconds)}`
              : `PLAY ${formatTimecode(hud.tapeSeconds)}`}
          </div>
          <div
            className={`font-vhs text-xs ${
              hud.hudHijackText ? 'text-[#ff8a80]' : 'text-white/65'
            }`}
          >
            {hud.hudHijackText
              ? hud.playerName
                ? `SUBJECT · ${hud.playerName.toUpperCase()}`
                : 'SUBJECT · LOCATED'
              : 'SP · OCT 14 1996'}
          </div>
        </div>
      </header>

      {/* Interactive Prop / Cross-World Portal Door Prompt */}
      {hud.interactionPrompt && (
        <div className="fixed bottom-32 left-1/2 z-25 -translate-x-1/2">
          <button
            type="button"
            onClick={onInteract}
            className="font-vhs rounded-md border border-[#d9c38c]/45 bg-[#0d0e11]/90 px-4 py-1.5 text-xs tracking-wide text-[#f2e2b6] hover:bg-[#1a1c22] transition-colors whitespace-nowrap cursor-pointer"
          >
            {hud.interactionPrompt}
          </button>
        </div>
      )}

      {/* Unsettling Diegetic Subtitle / Prop Inspection Message (shifts crimson on trauma slip!) */}
      {hud.inspectMessage && (
        <div className="pointer-events-none fixed bottom-22 left-1/2 z-25 -translate-x-1/2 max-w-xl px-4 text-center">
          <p
            className={`font-vhs rounded-md border px-4 py-2 text-xs leading-relaxed ${
              hud.inspectIsTrauma
                ? 'border-red-500/45 bg-[#16090a]/92 text-[#ffb4a8]'
                : 'border-white/12 bg-[#0c0d10]/88 text-[#ece8dc]'
            }`}
          >
            {hud.inspectMessage}
          </p>
        </div>
      )}

      {/* Subtle manual-control hint when not pointer-locked */}
      {!hud.pointerLocked && (
        <div className="pointer-events-none fixed left-8 bottom-7 z-20 hidden lg:block">
          <p className="font-vhs text-xs text-white/55">
            WASD move · Space portal · V AI mind · G new AI level · E event · R distort · F light
          </p>
        </div>
      )}

      {/* Collapsible Unified Bottom Control Dock (Zero Viewport Occlusion, solid dark surface without backdrop-blur) */}
      <div
        className={`fixed bottom-5 left-1/2 z-30 -translate-x-1/2 flex flex-col items-center transition-transform duration-200 ease-out ${
          dockOpen ? 'translate-y-0' : 'translate-y-[calc(100%-34px)]'
        }`}
        style={{ maxWidth: 'min(1120px, 95vw)' }}
      >
        {/* Collapse / Expand Tab */}
        <button
          type="button"
          onClick={onToggleDock}
          className="mb-1.5 flex items-center gap-1.5 rounded-md border border-white/15 bg-[#0e0f12]/92 px-3 py-1 text-xs font-medium text-[#e4e1d8] hover:bg-[#1a1c22] hover:text-white transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-2 focus-visible:outline-amber-400"
        >
          {dockOpen ? (
            <>
              <ChevronDown className="h-3.5 w-3.5" />
              <span>Hide Controls</span>
            </>
          ) : (
            <>
              <ChevronUp className="h-3.5 w-3.5" />
              <span>Show Controls</span>
            </>
          )}
        </button>

        {/* Main Horizontal Control Bar */}
        <div className="flex flex-wrap items-center justify-center gap-2 rounded-xl border border-white/12 bg-[#0e0f12]/94 px-3 py-2 shadow-2xl">
          {/* 6-Level + Seamless Sector Selector */}
          <div className="flex flex-wrap items-center gap-1 rounded-lg bg-white/[0.05] p-1">
            {LEVEL_OPTIONS.map(([value, label]) => (
              <button
                key={value}
                type="button"
                onClick={() => onUpdateSettings({ biomePreference: value })}
                className={`rounded-md px-2 py-1 text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  settings.biomePreference === value
                    ? 'bg-[#d9c38c] text-[#111214]'
                    : 'text-white/75 hover:bg-white/[0.08] hover:text-white'
                }`}
              >
                {label}
              </button>
            ))}
          </div>

          <div className="h-5 w-px bg-white/12 hidden sm:block" aria-hidden="true" />

          {/* Optics / VHS Filter Preset Selector */}
          <div className="flex items-center gap-1 rounded-lg bg-white/[0.05] p-1">
            {(
              [
                ['cinematic', 'Cinematic'],
                ['1996', '1996 VHS'],
                ['degraded', 'Degraded'],
              ] as Array<[VhsPreset, string]>
            ).map(([value, label]) => (
              <button
                key={value}
                type="button"
                onClick={() => onUpdateSettings({ vhsPreset: value })}
                className={`rounded-md px-2 py-1 text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  settings.vhsPreset === value
                    ? 'bg-[#e6e4dc] text-[#111214]'
                    : 'text-white/75 hover:bg-white/[0.08] hover:text-white'
                }`}
              >
                {label}
              </button>
            ))}
          </div>

          <div className="h-5 w-px bg-white/12 hidden sm:block" aria-hidden="true" />

          {/* Interactive Tool Toggles */}
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => {
                if (settings.autoWalk) {
                  onUpdateSettings({ autoWalk: false });
                  onEnterFirstPerson();
                } else {
                  onUpdateSettings({ autoWalk: true });
                }
              }}
              className={`flex items-center gap-1.5 rounded-lg border px-2.5 py-1 text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                settings.autoWalk
                  ? 'border-[#d9c38c]/60 bg-[#d9c38c]/18 text-[#f2e2b6]'
                  : 'border-white/12 bg-white/[0.04] text-white/80 hover:bg-white/[0.1]'
              }`}
              title="Toggle autonomous camera walkthrough or manual first-person exploration"
            >
              {settings.autoWalk ? (
                <>
                  <Footprints className="h-3.5 w-3.5" />
                  <span>Auto-Walk</span>
                </>
              ) : (
                <>
                  <Compass className="h-3.5 w-3.5" />
                  <span>Explore</span>
                </>
              )}
            </button>

            <button
              type="button"
              onClick={() => onUpdateSettings({ flashlightOn: !settings.flashlightOn })}
              className={`flex items-center gap-1.5 rounded-lg border px-2.5 py-1 text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                settings.flashlightOn
                  ? 'border-white/25 bg-white/12 text-white'
                  : 'border-white/10 bg-white/[0.03] text-white/60 hover:bg-white/[0.08]'
              }`}
              title="Toggle camcorder light (F)"
            >
              {settings.flashlightOn ? (
                <Flashlight className="h-3.5 w-3.5" />
              ) : (
                <FlashlightOff className="h-3.5 w-3.5" />
              )}
              <span>Light</span>
            </button>

            <button
              type="button"
              onClick={() =>
                onUpdateSettings({ monsterMode: NEXT_MONSTER_MODE[settings.monsterMode] })
              }
              className={`flex items-center gap-1.5 rounded-lg border px-2.5 py-1 text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                settings.monsterMode === 'stalking'
                  ? 'border-amber-400/45 bg-amber-500/15 text-amber-200 hover:bg-amber-500/25'
                  : settings.monsterMode === 'distant'
                    ? 'border-sky-400/45 bg-sky-500/15 text-sky-200 hover:bg-sky-500/25'
                    : 'border-white/10 bg-white/[0.03] text-white/60 hover:bg-white/[0.08]'
              }`}
              title="Cycle Entity mode: Stalk (comes closer each sighting), Far Only (visible in distance, never comes near), or Off"
            >
              {settings.monsterMode === 'off' ? (
                <EyeOff className="h-3.5 w-3.5" />
              ) : (
                <Eye className="h-3.5 w-3.5" />
              )}
              <span>{MONSTER_MODE_LABEL[settings.monsterMode]}</span>
            </button>

            <button
              type="button"
              onClick={() => onUpdateSettings({ audioEnabled: !settings.audioEnabled })}
              className={`flex items-center gap-1.5 rounded-lg border px-2.5 py-1 text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                settings.audioEnabled
                  ? 'border-white/25 bg-white/12 text-white'
                  : 'border-white/10 bg-white/[0.03] text-white/60 hover:bg-white/[0.08]'
              }`}
              title="Toggle 3D spatial audio (M)"
            >
              {settings.audioEnabled ? (
                <Volume2 className="h-3.5 w-3.5" />
              ) : (
                <VolumeX className="h-3.5 w-3.5" />
              )}
              <span>Audio</span>
            </button>
          </div>

          <div className="h-5 w-px bg-white/12 hidden sm:block" aria-hidden="true" />

          {/* Real-Time Horror Event & Spatial Crush Triggers */}
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={onTriggerAnomaly}
              className="flex items-center gap-1.5 rounded-lg border border-red-400/35 bg-red-500/15 px-2.5 py-1 text-xs font-medium text-red-200 hover:bg-red-500/25 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              title="Trigger a terrifying 3D horror event (E)"
            >
              <Zap className="h-3.5 w-3.5" />
              <span>Horror Event</span>
            </button>

            <button
              type="button"
              onClick={onShiftLayout}
              className="flex items-center gap-1.5 rounded-lg border border-white/15 bg-white/[0.05] px-2.5 py-1 text-xs font-medium text-white/85 hover:bg-white/[0.12] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              title="Compress walls and shift nearby rooms (R)"
            >
              <RefreshCw className="h-3.5 w-3.5" />
              <span>Distort</span>
            </button>

            <button
              type="button"
              onClick={onSynthesizeLevel}
              className="flex items-center gap-1.5 rounded-lg border border-violet-400/40 bg-violet-500/16 px-2.5 py-1 text-xs font-medium text-violet-200 hover:bg-violet-500/26 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              title="Synthesize a brand-new counter-engineered level from the neural AI (G)"
            >
              <Cpu className="h-3.5 w-3.5" />
              <span>AI Level</span>
            </button>

            <button
              type="button"
              onClick={onToggleVisualizer}
              className={`flex items-center gap-1.5 rounded-lg border px-2.5 py-1 text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                visualizerOpen
                  ? 'border-rose-400 bg-rose-500/30 text-white'
                  : 'border-rose-400/45 bg-rose-500/16 text-rose-200 hover:bg-rose-500/28'
              }`}
              title="Open Enemy AI Mind Visualizer & Troubleshooter (auto-walks player) (V)"
            >
              <Brain className="h-3.5 w-3.5" />
              <span>AI Mind</span>
            </button>
          </div>
        </div>
      </div>
    </>
  );
};
