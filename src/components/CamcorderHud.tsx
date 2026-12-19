import React from 'react';
import {
  BatteryCharging,
  Brain,
  CheckCircle2,
  FileText,
  Headphones,
  HeartPulse,
  Pause,
  ThermometerSnowflake,
  Wind,
  X,
  Zap,
} from 'lucide-react';
import { EngineSettings, HudSnapshot } from '../engine/types';

interface CamcorderHudProps {
  hud: HudSnapshot;
  settings: EngineSettings;
  onOpenPause: () => void;
  onOpenVisualizer: () => void;
  onInteract: () => void;
  onDismissLore: () => void;
}

function formatTimecode(totalSeconds: number): string {
  const hrs = Math.floor(totalSeconds / 3600);
  const mins = Math.floor((totalSeconds % 3600) / 60);
  const secs = Math.floor(totalSeconds % 60);
  return `${String(hrs).padStart(2, '0')}:${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

export const CamcorderHud: React.FC<CamcorderHudProps> = ({
  hud,
  settings,
  onOpenPause,
  onOpenVisualizer,
  onInteract,
  onDismissLore,
}) => {
  const showVhsOverlay = settings.vhsPreset !== 'cinematic';
  const highDread = hud.dreadLevel >= 65;
  const lowComposure = hud.composurePct <= 30;
  const lowBattery = hud.batteryPct <= 18;
  const lowStamina = hud.staminaPct <= 22;
  const lowOxygen = hud.oxygenPct <= 32;
  const freezingTemp = hud.temperatureC <= 6;

  // Map relative angle (-PI..PI) onto horizontal compass bar (-1..1, clamped at +/-90 deg)
  const clampedBearing = Math.max(-1, Math.min(1, hud.nearestTargetAngleRad / (Math.PI * 0.55)));
  const compassMarkerPct = 50 + clampedBearing * 44;
  const targetBehind = Math.abs(hud.nearestTargetAngleRad) > Math.PI * 0.62;

  return (
    <>
      {/* Lightweight optical VHS framing layer (pointer-events-none, zero backdrop-blur) */}
      {showVhsOverlay && (
        <div
          aria-hidden="true"
          className={`pointer-events-none fixed inset-0 z-10 vhs-scanlines vhs-vignette transition-opacity duration-200 ${
            settings.vhsPreset === 'degraded' ? 'opacity-60' : 'opacity-26'
          }`}
        />
      )}

      {/* Low-composure crimson peripheral vignette */}
      {lowComposure && (
        <div
          aria-hidden="true"
          className="pointer-events-none fixed inset-0 z-10 transition-opacity duration-300"
          style={{
            boxShadow: 'inset 0 0 120px rgba(180, 28, 28, 0.42)',
          }}
        />
      )}

      {/* Subtle camcorder corner framing ticks */}
      <div aria-hidden="true" className="pointer-events-none fixed inset-5 z-20">
        <div className="absolute top-0 left-0 h-4 w-4 border-t border-l border-white/25" />
        <div className="absolute top-0 right-0 h-4 w-4 border-t border-r border-white/25" />
        <div className="absolute bottom-0 left-0 h-4 w-4 border-b border-l border-white/25" />
        <div className="absolute bottom-0 right-0 h-4 w-4 border-b border-r border-white/25" />
      </div>

      {/* Minimalist center crosshair dot */}
      {!hud.activeLoreDoc && (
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
      )}

      {/* Top Survival HUD Header */}
      <header className="pointer-events-none fixed inset-x-0 top-0 z-20 grid grid-cols-3 items-start px-8 pt-6">
        {/* Top-Left: Mode / Chapter, Zone & Active Objective */}
        <div className="space-y-1.5">
          <div className="flex flex-wrap items-center gap-2">
            <span
              className={`font-vhs text-sm font-semibold tracking-wider ${
                hud.hudHijackText || hud.godMode ? 'text-[#ff4a3d]' : 'text-[#f3efe2]'
              }`}
            >
              {hud.hudHijackText ??
                (hud.campaignMode
                  ? hud.chapterNumberLabel.toUpperCase()
                  : hud.gameMode === 'infinite_descent'
                    ? `DESCENT · FLOOR B${hud.descentFloor}`
                    : hud.modeTitle.toUpperCase())}
            </span>
            <span className="font-vhs text-xs text-white/45" aria-hidden="true">
              ·
            </span>
            <span className="font-vhs text-xs text-[#e3dfd2]/90">
              {hud.campaignMode ? hud.chapterTitle : hud.biomeLabel}
            </span>
          </div>

          <div className="font-vhs flex flex-wrap items-center gap-2 text-xs text-white/65">
            <span>{hud.zoneName}</span>
            {(hud.biomeType === 'mall' || hud.biomeType === 'house' || hud.floorLevel > 1) && (
              <>
                <span aria-hidden="true">/</span>
                <span className="text-[#b8d4f0]">Floor {hud.floorLevel}</span>
              </>
            )}
            <span aria-hidden="true">/</span>
            <span className={highDread ? 'text-[#ff8f7a]' : undefined}>
              Dread {hud.dreadLevel}%
            </span>
            {hud.evidenceCollected > 0 && (
              <>
                <span aria-hidden="true">/</span>
                <span className="text-[#d9c38c] tabular-nums">
                  Evidence {hud.evidenceCollected}/{hud.evidenceTotal}
                </span>
              </>
            )}
          </div>

          {/* Primary Campaign / Mode Objective line */}
          {(hud.campaignMode || hud.gameMode === 'expedition' || hud.gameMode === 'containment' || hud.gameMode === 'infinite_descent') && (
            <div className="pt-1 space-y-1">
              <div
                className={`font-vhs flex items-center gap-1.5 text-xs font-medium ${
                  hud.exitUnlocked ? 'text-emerald-300' : 'text-[#f2d699]'
                }`}
              >
                {hud.exitUnlocked && <CheckCircle2 className="h-3.5 w-3.5 shrink-0" />}
                <span>{hud.objectiveLabel}</span>
              </div>

              {/* Objective progress segments */}
              {hud.campaignMode && (
                <div className="flex items-center gap-1.5" aria-label="Objective progress">
                  {Array.from({ length: hud.objectivesRequired }).map((_, idx) => {
                    const done = idx < hud.objectivesCompleted;
                    return (
                      <span
                        key={idx}
                        className={`h-1 w-7 transition-colors ${
                          done ? 'bg-emerald-400' : 'bg-white/20'
                        }`}
                      />
                    );
                  })}
                  <span className="font-vhs pl-1 text-[11px] text-white/55 tabular-nums">
                    {hud.objectivesCompleted}/{hud.objectivesRequired}
                  </span>
                </div>
              )}
            </div>
          )}

          {/* Subtle Predator AI & Mode status line */}
          <div
            className={`font-vhs text-[11px] tabular-nums ${
              hud.godMode
                ? 'text-[#ff8f7a]/90'
                : hud.aiPhase === 0
                  ? 'text-white/45'
                  : hud.aiPhase === 1
                    ? 'text-[#c6b5f5]/80'
                    : 'text-[#ff9478]/85'
            }`}
          >
            {hud.godMode
              ? `${hud.predatorFsmState} · ${hud.aiPersonalityLabel} · Chaos ${hud.chaosLevelPct}%`
              : `${hud.predatorFsmState} · ${hud.aiPersonalityLabel} · AI ${hud.aiIntelligencePct}%`}
          </div>
        </div>

        {/* Top-Center: Alien: Isolation–style Directional Objective Compass */}
        <div className="flex flex-col items-center space-y-1.5">
          {hud.campaignMode && hud.nearestTargetDistM !== null && (
            <div className="w-56 sm:w-64 space-y-1">
              <div className="relative h-4 w-full border-b border-white/20">
                <div className="absolute bottom-0 left-1/2 h-2 w-px -translate-x-1/2 bg-white/35" />
                <div className="absolute bottom-0 left-[20%] h-1 w-px bg-white/18" />
                <div className="absolute bottom-0 left-[80%] h-1 w-px bg-white/18" />
                <div
                  className={`absolute bottom-0 h-3 w-1.5 -translate-x-1/2 transition-all duration-100 ${
                    hud.exitUnlocked ? 'bg-emerald-400' : 'bg-[#f2d08a]'
                  }`}
                  style={{ left: `${compassMarkerPct}%` }}
                />
              </div>

              <div className="font-vhs flex items-center justify-between text-[11px] tabular-nums">
                <span
                  className={`truncate max-w-[175px] ${
                    hud.exitUnlocked ? 'text-emerald-300' : 'text-[#f2e2b6]/90'
                  }`}
                >
                  {targetBehind ? 'Behind · ' : ''}
                  {hud.nearestTargetLabel ?? 'Objective'}
                </span>
                <span className="text-white/75 shrink-0">{hud.nearestTargetDistM}m</span>
              </div>
            </div>
          )}

          {hud.gravityInverted && (
            <div className="font-vhs text-center text-xs font-semibold tracking-widest text-fuchsia-300">
              GRAVITY AXIS INVERTED
            </div>
          )}

          {hud.activeAnomalyLabel && (
            <div className="font-vhs text-center text-xs font-medium tracking-wider text-[#ff8a75]">
              {hud.activeAnomalyLabel}
            </div>
          )}
        </div>

        {/* Top-Right: VHS Timecode + Quick Menu / AI Console Buttons */}
        <div className="flex flex-col items-end space-y-1.5">
          <div className="text-right">
            <div
              className={`font-vhs text-sm font-medium tracking-wider tabular-nums ${
                hud.hudHijackText ? 'text-[#ff574a]' : 'text-[#f3efe2]'
              }`}
            >
              {hud.hudHijackText
                ? `REC · ${formatTimecode(hud.tapeSeconds)}`
                : `PLAY ${formatTimecode(hud.tapeSeconds)}`}
            </div>
            <div
              className={`font-vhs text-[11px] ${
                hud.hudHijackText ? 'text-[#ff8a80]' : 'text-white/55'
              }`}
            >
              {hud.hudHijackText
                ? hud.playerName
                  ? `SUBJECT · ${hud.playerName.toUpperCase()}`
                  : 'SUBJECT · LOCATED'
                : settings.autoWalk
                  ? 'AUTO-WALK ACTIVE'
                  : `SP · SEED ${hud.worldSeed}`}
            </div>
            {settings.showFpsCounter && (
              <div className="font-vhs text-[11px] text-emerald-300/85 tabular-nums pt-0.5">
                {hud.fps} FPS ·{' '}
                {settings.resolutionPreset === 'native'
                  ? `Native ${hud.renderScalePct}%`
                  : settings.resolutionPreset}
              </div>
            )}
          </div>

          <div className="pointer-events-auto flex items-center gap-1.5 pt-0.5">
            <button
              type="button"
              onClick={onOpenVisualizer}
              className="flex items-center gap-1.5 rounded border border-rose-400/35 bg-[#120b0e]/85 px-2.5 py-1 text-[11px] font-medium text-rose-200 hover:bg-rose-500/25 transition-colors cursor-pointer"
              title="Open Exclusive AI Operations Console (V)"
            >
              <Brain className="h-3 w-3" />
              <span>AI Console</span>
            </button>
            <button
              type="button"
              onClick={onOpenPause}
              className="flex items-center gap-1 rounded border border-white/15 bg-[#0c0e13]/85 px-2.5 py-1 text-[11px] font-medium text-white/80 hover:bg-white/[0.12] hover:text-white transition-colors cursor-pointer"
              title="Pause & Settings (Esc)"
            >
              <Pause className="h-3 w-3" />
              <span>Menu</span>
            </button>
          </div>
        </div>
      </header>

      {/* Archival Lore Document / Audio Tape Reader Overlay */}
      {hud.activeLoreDoc && (
        <div className="fixed inset-0 z-35 flex items-center justify-center bg-[#06080c]/75 p-6">
          <div className="w-full max-w-lg rounded-md border border-[#d9c38c]/45 bg-[#0c0e12]/98 p-6 shadow-2xl space-y-4">
            <div className="flex items-start justify-between gap-3 border-b border-white/10 pb-3">
              <div className="space-y-1">
                <div className="flex items-center gap-2 font-vhs text-[11px] uppercase tracking-[0.18em] text-[#d9c38c]">
                  {hud.activeLoreDoc.kind === 'audio_log' ? (
                    <Headphones className="h-3.5 w-3.5" />
                  ) : (
                    <FileText className="h-3.5 w-3.5" />
                  )}
                  <span>
                    {hud.activeLoreDoc.kind === 'audio_log'
                      ? 'Recovered Microcassette Transcript'
                      : 'Recovered Facility Document'}
                  </span>
                </div>
                <h3 className="font-vhs text-lg font-semibold text-[#f3efe2]">
                  {hud.activeLoreDoc.title}
                </h3>
                <p className="font-vhs text-[11px] text-white/50">
                  {hud.activeLoreDoc.author} · {hud.activeLoreDoc.timestamp}
                </p>
              </div>
              <button
                type="button"
                onClick={onDismissLore}
                className="rounded border border-white/15 bg-white/[0.05] p-1.5 text-white/70 hover:bg-white/[0.12] hover:text-white cursor-pointer"
                aria-label="Close document"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <p className="font-vhs text-sm leading-relaxed text-[#eae4d4] whitespace-pre-line">
              {hud.activeLoreDoc.body}
            </p>

            <div className="flex items-center justify-between border-t border-white/10 pt-3">
              <span className="font-vhs text-[11px] text-white/45 tabular-nums">
                Archive {hud.evidenceCollected} / {hud.evidenceTotal}
              </span>
              <button
                type="button"
                onClick={onDismissLore}
                className="rounded bg-[#d9c38c] px-4 py-1.5 font-vhs text-xs font-semibold text-[#0d0e11] hover:bg-[#ead8a8] cursor-pointer"
              >
                Close [Space / Esc]
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Center-Bottom Interaction Prompt */}
      {hud.interactionPrompt && !hud.activeLoreDoc && (
        <div className="fixed bottom-32 left-1/2 z-25 -translate-x-1/2">
          <button
            type="button"
            onClick={onInteract}
            className="font-vhs rounded-md border border-[#d9c38c]/55 bg-[#0b0d11]/92 px-4 py-1.5 text-xs tracking-wide text-[#f4e4b8] hover:bg-[#191d25] transition-colors whitespace-nowrap cursor-pointer"
          >
            {hud.interactionPrompt}
          </button>
        </div>
      )}

      {/* Diegetic Subtitle / Objective / Trauma Feedback */}
      {hud.inspectMessage && !hud.activeLoreDoc && (
        <div className="pointer-events-none fixed bottom-20 left-1/2 z-25 -translate-x-1/2 max-w-xl px-4 text-center">
          <p
            className={`font-vhs rounded-md border px-4 py-2 text-xs leading-relaxed ${
              hud.inspectIsTrauma
                ? 'border-red-500/45 bg-[#16090a]/92 text-[#ffb4a8]'
                : 'border-white/12 bg-[#0b0d11]/90 text-[#ece8dc]'
            }`}
          >
            {hud.inspectMessage}
          </p>
        </div>
      )}

      {/* Bottom-Left: Streamlined Survival Gauges (Composure, Battery, Stamina, + Contextual Oxygen & Temp) */}
      <div className="pointer-events-none fixed bottom-6 left-8 z-20 w-56 space-y-2">
        {/* Contextual Submerged Oxygen Gauge */}
        {hud.showOxygenHud && (
          <div className="space-y-0.5">
            <div className="font-vhs flex items-center justify-between text-[11px] tabular-nums">
              <span
                className={`flex items-center gap-1.5 ${
                  lowOxygen ? 'text-red-300' : 'text-cyan-200'
                }`}
              >
                <Wind className="h-3 w-3" />
                <span>Oxygen</span>
              </span>
              <span className={lowOxygen ? 'text-red-300' : 'text-cyan-200'}>
                {hud.oxygenPct}%
              </span>
            </div>
            <div className="h-1 w-full bg-white/14">
              <div
                className={`h-full transition-all duration-150 ${
                  lowOxygen ? 'bg-red-500' : 'bg-cyan-300'
                }`}
                style={{ width: `${hud.oxygenPct}%` }}
              />
            </div>
          </div>
        )}

        {/* Contextual Ambient Temperature Indicator */}
        {hud.showTemperatureHud && (
          <div className="font-vhs flex items-center justify-between text-[11px] tabular-nums">
            <span
              className={`flex items-center gap-1.5 ${
                freezingTemp ? 'text-sky-300' : 'text-white/75'
              }`}
            >
              <ThermometerSnowflake className="h-3 w-3" />
              <span>Exposure Temp</span>
            </span>
            <span className={freezingTemp ? 'text-sky-200' : 'text-white/75'}>
              {hud.temperatureC.toFixed(1)}°C
            </span>
          </div>
        )}

        {/* Composure / Sanity */}
        <div className="space-y-0.5">
          <div className="font-vhs flex items-center justify-between text-[11px] tabular-nums">
            <span
              className={`flex items-center gap-1.5 ${
                lowComposure ? 'text-red-300' : 'text-white/75'
              }`}
            >
              <HeartPulse className="h-3 w-3" />
              <span>Composure</span>
            </span>
            <span className={lowComposure ? 'text-red-300' : 'text-white/70'}>
              {hud.composurePct}%
            </span>
          </div>
          <div className="h-1 w-full bg-white/14">
            <div
              className={`h-full transition-all duration-150 ${
                lowComposure
                  ? 'bg-red-500'
                  : hud.composurePct <= 55
                    ? 'bg-amber-400'
                    : 'bg-emerald-400/85'
              }`}
              style={{ width: `${hud.composurePct}%` }}
            />
          </div>
        </div>

        {/* Flashlight Battery */}
        <div className="space-y-0.5">
          <div className="font-vhs flex items-center justify-between text-[11px] tabular-nums">
            <span
              className={`flex items-center gap-1.5 ${
                lowBattery ? 'text-amber-300' : 'text-white/75'
              }`}
            >
              <BatteryCharging className="h-3 w-3" />
              <span>{settings.flashlightOn ? 'Battery' : 'Battery (Recharging)'}</span>
            </span>
            <span className={lowBattery ? 'text-amber-300' : 'text-white/70'}>
              {hud.batteryPct}%
            </span>
          </div>
          <div className="h-1 w-full bg-white/14">
            <div
              className={`h-full transition-all duration-150 ${
                lowBattery ? 'bg-amber-400' : 'bg-[#e6d5a3]'
              }`}
              style={{ width: `${hud.batteryPct}%` }}
            />
          </div>
        </div>

        {/* Sprint Stamina */}
        <div className="space-y-0.5">
          <div className="font-vhs flex items-center justify-between text-[11px] tabular-nums">
            <span
              className={`flex items-center gap-1.5 ${
                lowStamina ? 'text-amber-300' : 'text-white/70'
              }`}
            >
              <Zap className="h-3 w-3" />
              <span>Stamina</span>
            </span>
            <span className="text-white/65">{hud.staminaPct}%</span>
          </div>
          <div className="h-1 w-full bg-white/14">
            <div
              className={`h-full transition-all duration-100 ${
                lowStamina ? 'bg-amber-400/90' : 'bg-sky-300/80'
              }`}
              style={{ width: `${hud.staminaPct}%` }}
            />
          </div>
        </div>
      </div>

      {/* Bottom-Right: Quiet Control Keybind Hint */}
      <div className="pointer-events-none fixed right-8 bottom-6 z-20 hidden md:block text-right">
        <p className="font-vhs text-[11px] text-white/50">
          {hud.pointerLocked
            ? 'WASD Move · Shift Sprint · Space Interact / Push · F Light · G AI Level · X Director · V AI Console · Esc Pause'
            : 'Click screen to look · WASD Move · Space Interact / Push · F Light · G New AI Level · V AI Console · Esc Menu'}
        </p>
      </div>
    </>
  );
};
