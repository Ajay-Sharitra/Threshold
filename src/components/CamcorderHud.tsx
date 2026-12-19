import React, { useState } from 'react';
import {
  ChevronDown,
  ChevronRight,
  FileText,
  Headphones,
  X,
} from 'lucide-react';
import { ARCHITECTURAL_STYLES } from '../engine/sectorBlueprint';
import { DEFAULT_ACCESSIBILITY, DEFAULT_KEYBINDS, formatKeyCode } from '../engine/saveManager';
import { EngineSettings, HudSnapshot } from '../engine/types';

interface CamcorderHudProps {
  hud: HudSnapshot;
  settings: EngineSettings;
  onOpenPause: () => void;
  onOpenVisualizer: () => void;
  onOpenMissionDebugger: () => void;
  onOpenFieldMap: () => void;
  onOpenFieldRecorder: () => void;
  onOpenInventory: () => void;
  onOpenBriefing: () => void;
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
  onOpenMissionDebugger,
  onOpenFieldMap,
  onOpenFieldRecorder,
  onOpenInventory,
  onOpenBriefing,
  onInteract,
  onDismissLore,
}) => {
  const [objectivesCollapsed, setObjectivesCollapsed] = useState(false);

  const acc = settings.accessibility ?? DEFAULT_ACCESSIBILITY;
  const kb = settings.keybinds ?? DEFAULT_KEYBINDS;

  const showVhsOverlay = settings.vhsPreset !== 'cinematic';
  const highDread = hud.dreadLevel >= 62;
  const lowComposure = hud.composurePct <= 32;
  const lowBattery = hud.batteryPct <= 20;
  const lowStamina = hud.staminaPct <= 24;
  const lowOxygen = hud.oxygenPct <= 32;
  const freezingTemp = hud.temperatureC <= 6;

  // Contextual prominence: quiet when calm/full, sharp contrast when depleting or under threat
  const vitalsUrgent =
    lowComposure || lowBattery || lowStamina || highDread || hud.showOxygenHud || hud.showTemperatureHud;

  const clampedBearing = Math.max(-1, Math.min(1, hud.nearestTargetAngleRad / (Math.PI * 0.55)));
  const compassMarkerPct = 50 + clampedBearing * 44;
  const targetBehind = Math.abs(hud.nearestTargetAngleRad) > Math.PI * 0.62;

  const subtitleSizeClass =
    acc.subtitleSize === 'extra_large'
      ? 'text-base'
      : acc.subtitleSize === 'large'
        ? 'text-sm'
        : 'text-xs';

  const activeSubNodes = hud.activeMission
    ? hud.activeMission.nodes.filter((n) => n.active && !n.completed).slice(0, 3)
    : [];

  return (
    <>
      {/* Subtle optical framing scanlines (pointer-events-none, zero backdrop-blur) */}
      {showVhsOverlay && (
        <div
          aria-hidden="true"
          className={`pointer-events-none fixed inset-0 z-10 vhs-scanlines vhs-vignette transition-opacity duration-200 ${
            settings.vhsPreset === 'degraded' ? 'opacity-45' : 'opacity-20'
          }`}
        />
      )}

      {/* Low composure / damage peripheral pressure vignette */}
      {(lowComposure || hud.hudFeedbackPulse?.kind === 'damage') && (
        <div
          aria-hidden="true"
          className="pointer-events-none fixed inset-0 z-10 transition-opacity duration-300"
          style={{
            boxShadow: `inset 0 0 110px rgba(155, 28, 28, ${lowComposure ? 0.36 : 0.28})`,
          }}
        />
      )}

      {/* Minimalist corner optical viewfinder ticks */}
      <div aria-hidden="true" className="pointer-events-none fixed inset-5 z-20">
        <div className="absolute top-0 left-0 h-3 w-3 border-t border-l border-[#e5e2d9]/22" />
        <div className="absolute top-0 right-0 h-3 w-3 border-t border-r border-[#e5e2d9]/22" />
        <div className="absolute bottom-0 left-0 h-3 w-3 border-b border-l border-[#e5e2d9]/22" />
        <div className="absolute bottom-0 right-0 h-3 w-3 border-b border-r border-[#e5e2d9]/22" />
      </div>

      {/* Unobstructed center reticle dot */}
      {!hud.activeLoreDoc && (
        <div
          aria-hidden="true"
          className="pointer-events-none fixed top-1/2 left-1/2 z-20 -translate-x-1/2 -translate-y-1/2"
        >
          <div
            className={`h-1 w-1 transition-transform duration-150 ${
              hud.interactionPrompt
                ? 'scale-[1.75] bg-[#d6b87a]'
                : 'scale-100 bg-[#e5e2d9]/40'
            }`}
          />
        </div>
      )}

      {/* Top Surveillance Header */}
      <header className="pointer-events-none fixed inset-x-0 top-0 z-20 grid grid-cols-3 items-start px-7 pt-5">
        {/* Top-Left: Sector Identity & Collapsible Active Objective */}
        <div className="space-y-1">
          <div className="flex items-center gap-2 font-mono-tech text-xs tracking-[0.14em] uppercase">
            <span className={hud.hudHijackText || hud.godMode ? 'text-[#d96b6b]' : 'text-[#e5e2d9]'}>
              {hud.hudHijackText ??
                (hud.campaignMode
                  ? hud.chapterNumberLabel
                  : hud.gameMode === 'infinite_descent'
                    ? `DESCENT B${hud.descentFloor}`
                    : hud.modeTitle)}
            </span>
            <span className="text-[#646972]">/</span>
            <span className="text-[#989b9f] truncate max-w-[200px]">
              {hud.zoneName}
            </span>
            {hud.floorLevel > 1 && (
              <span className="text-[#d6b87a] tabular-nums">F{hud.floorLevel}</span>
            )}
          </div>

          {/* Collapsible Objective Block */}
          {(hud.campaignMode || hud.activeMission || hud.gameMode === 'containment' || hud.gameMode === 'infinite_descent') && (
            <div className="pointer-events-auto pt-1 max-w-sm">
              <button
                type="button"
                onClick={() => setObjectivesCollapsed((prev) => !prev)}
                className="flex items-center gap-1.5 text-left font-mono-tech text-[11px] text-[#d6b87a] hover:text-[#e5e2d9] transition-colors cursor-pointer"
              >
                {objectivesCollapsed ? (
                  <ChevronRight className="h-3 w-3 shrink-0" />
                ) : (
                  <ChevronDown className="h-3 w-3 shrink-0" />
                )}
                <span className="truncate">
                  {hud.exitUnlocked ? 'EXTRACTION READY — ' : ''}
                  {hud.objectiveLabel}
                </span>
              </button>

              {!objectivesCollapsed && (
                <div className="pl-4 pt-1 space-y-1">
                  {hud.campaignMode && (
                    <div className="flex items-center gap-1">
                      {Array.from({ length: Math.min(8, hud.objectivesRequired) }).map((_, idx) => (
                        <span
                          key={idx}
                          className={`h-[2px] w-5 ${
                            idx < hud.objectivesCompleted ? 'bg-[#d6b87a]' : 'bg-[#e5e2d9]/18'
                          }`}
                        />
                      ))}
                      <span className="font-mono-tech text-[10px] text-[#989b9f] tabular-nums pl-1">
                        {hud.objectivesCompleted}/{hud.objectivesRequired}
                      </span>
                    </div>
                  )}

                  {activeSubNodes.map((n) => (
                    <div
                      key={n.id}
                      className="font-mono-tech text-[10px] text-[#989b9f] truncate"
                    >
                      {n.optional ? '[OPT] ' : '— '}
                      {n.title}
                      {n.timedRemainingSec !== undefined && n.timedRemainingSec > 0
                        ? ` (${Math.ceil(n.timedRemainingSec)}s)`
                        : ''}
                    </div>
                  ))}

                  {hud.activeMission && (
                    <div className="font-mono-tech flex flex-wrap items-center gap-2.5 text-[10px] text-[#646972] tabular-nums pt-0.5">
                      <span className={hud.envSystems.powerOnline ? 'text-[#989b9f]' : 'text-[#d96b6b]'}>
                        PWR {hud.envSystems.powerOnline ? 'ON' : 'OUT'}
                      </span>
                      {hud.envSystems.waterLevelM > 0.15 && (
                        <span className="text-[#9ec5d8]">H2O {hud.envSystems.waterLevelM.toFixed(1)}M</span>
                      )}
                      {hud.envSystems.airQualityPct < 70 && (
                        <span className="text-[#d6b87a]">AIR {hud.envSystems.airQualityPct}%</span>
                      )}
                      {hud.envSystems.securityActive && (
                        <span className="text-[#d6b87a]">SEC ARMED</span>
                      )}
                      <span>{ARCHITECTURAL_STYLES[hud.architecturalStyle]?.label ?? hud.architecturalStyle}</span>
                    </div>
                  )}
                </div>
              )}
            </div>
          )}
        </div>

        {/* Top-Center: Restrained Directional Bearing & Diegetic Feedback Pulse */}
        <div className="flex flex-col items-center space-y-1.5">
          {hud.campaignMode && hud.nearestTargetDistM !== null && (
            <div className="w-52 space-y-1">
              <div className="relative h-3 w-full border-b border-[#e5e2d9]/18">
                <div className="absolute bottom-0 left-1/2 h-1.5 w-px -translate-x-1/2 bg-[#e5e2d9]/30" />
                <div
                  className="absolute bottom-0 h-2.5 w-1 -translate-x-1/2 bg-[#d6b87a] transition-all duration-100"
                  style={{ left: `${compassMarkerPct}%` }}
                />
              </div>
              <div className="font-mono-tech flex items-center justify-between text-[10px] text-[#989b9f] tabular-nums">
                <span className="truncate max-w-[155px]">
                  {targetBehind ? 'BEHIND · ' : ''}
                  {hud.nearestTargetLabel ?? 'OBJECTIVE'}
                </span>
                <span className="text-[#e5e2d9]">{hud.nearestTargetDistM}M</span>
              </div>
            </div>
          )}

          {hud.hudFeedbackPulse && (
            <div
              className={`animate-toast-in px-3 py-1 border font-mono-tech text-[10px] uppercase tracking-[0.18em] ${
                hud.hudFeedbackPulse.kind === 'damage' || hud.hudFeedbackPulse.kind === 'hazard'
                  ? 'border-[#b93838] bg-[#160a0a]/92 text-[#e6a1a1]'
                  : 'border-[#22262f] bg-[#0d0f13]/92 text-[#d6b87a]'
              }`}
            >
              {acc.colorblindIndicators ? `[${hud.hudFeedbackPulse.kind.toUpperCase()}] ` : ''}
              {hud.hudFeedbackPulse.label}
            </div>
          )}

          {hud.gravityInverted && (
            <div className="font-mono-tech text-[10px] tracking-[0.22em] text-[#d6b87a]">
              GRAVITY AXIS INVERTED
            </div>
          )}
        </div>

        {/* Top-Right: Analog Timecode & Restrained Hairline Quick-Access Strip */}
        <div className="flex flex-col items-end space-y-1.5">
          <div className="text-right font-mono-tech tabular-nums">
            <div className="text-xs tracking-[0.16em] text-[#e5e2d9]">
              {hud.hudHijackText ? 'REC' : 'CAM-01'} · {formatTimecode(hud.tapeSeconds)}
            </div>
            <div className="text-[10px] text-[#646972] tracking-[0.12em]">
              SEED {hud.worldSeed}
              {settings.showFpsCounter ? ` · ${hud.fps} FPS` : ''}
            </div>
          </div>

          <div className="pointer-events-auto flex flex-wrap items-center justify-end gap-1">
            {[
              { label: `GEAR [${formatKeyCode(kb.inventory)}]`, onClick: onOpenInventory },
              { label: `MAP [${formatKeyCode(kb.map)}]`, onClick: onOpenFieldMap },
              { label: `TAPE [${formatKeyCode(kb.recorder)}]`, onClick: onOpenFieldRecorder },
              ...(hud.activeMission
                ? [{ label: 'BRIEF', onClick: onOpenBriefing }]
                : []),
              { label: `GRAPH [${formatKeyCode(kb.mission)}]`, onClick: onOpenMissionDebugger },
              { label: `AI [${formatKeyCode(kb.aiConsole)}]`, onClick: onOpenVisualizer },
              { label: 'MENU [ESC]', onClick: onOpenPause },
            ].map((btn) => (
              <button
                key={btn.label}
                type="button"
                onClick={btn.onClick}
                className="px-2 py-1 border border-[#22262f] bg-[#07080a]/85 hover:border-[#d6b87a] font-mono-tech text-[10px] tracking-[0.1em] text-[#989b9f] hover:text-[#e5e2d9] transition-colors whitespace-nowrap cursor-pointer"
              >
                {btn.label}
              </button>
            ))}
          </div>
        </div>
      </header>

      {/* Recovered Facility Document / Audio Transcript Overlay */}
      {hud.activeLoreDoc && (
        <div className="fixed inset-0 z-40 flex items-center justify-center bg-[#07080a]/88 p-6 animate-panel-in">
          <div className="w-full max-w-lg border border-[#22262f] bg-[#0d0f13] p-6 space-y-4">
            <div className="flex items-start justify-between gap-3 border-b border-[#22262f] pb-3">
              <div className="space-y-1">
                <div className="flex items-center gap-2 font-mono-tech text-[10px] uppercase tracking-[0.2em] text-[#d6b87a]">
                  {hud.activeLoreDoc.kind === 'audio_log' ? (
                    <Headphones className="h-3.5 w-3.5" />
                  ) : (
                    <FileText className="h-3.5 w-3.5" />
                  )}
                  <span>
                    {hud.activeLoreDoc.kind === 'audio_log'
                      ? 'MICROCASSETTE TRANSCRIPT'
                      : 'RECOVERED ARCHIVE RECORD'}
                  </span>
                </div>
                <h3 className="font-display text-lg font-semibold text-[#e5e2d9] uppercase">
                  {hud.activeLoreDoc.title}
                </h3>
                <p className="font-mono-tech text-[11px] text-[#646972]">
                  {hud.activeLoreDoc.author} · {hud.activeLoreDoc.timestamp}
                </p>
              </div>
              <button
                type="button"
                onClick={onDismissLore}
                className="border border-[#22262f] hover:border-[#d6b87a] p-1.5 text-[#989b9f] hover:text-[#e5e2d9] cursor-pointer"
                aria-label="Close document"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <p className="text-sm leading-relaxed text-[#e5e2d9]/90 whitespace-pre-line">
              {hud.activeLoreDoc.body}
            </p>

            <div className="flex items-center justify-between border-t border-[#22262f] pt-3">
              <span className="font-mono-tech text-[11px] text-[#646972] tabular-nums">
                RECORD {hud.evidenceCollected} / {hud.evidenceTotal}
              </span>
              <button
                type="button"
                onClick={onDismissLore}
                className="bg-[#d6b87a] px-4 py-1.5 font-mono-tech text-[11px] font-semibold uppercase tracking-[0.14em] text-[#07080a] hover:bg-[#e5ca92] cursor-pointer"
              >
                CLOSE [ESC]
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Center-Bottom Diegetic Interaction Prompt */}
      {hud.interactionPrompt && !hud.activeLoreDoc && (
        <div className="fixed bottom-32 left-1/2 z-25 -translate-x-1/2">
          <button
            type="button"
            onClick={onInteract}
            className="border border-[#d6b87a]/70 bg-[#07080a]/92 px-4 py-1.5 font-mono-tech text-[11px] tracking-[0.12em] text-[#e5e2d9] hover:border-[#d6b87a] transition-colors whitespace-nowrap cursor-pointer"
          >
            {hud.interactionPrompt}
          </button>
        </div>
      )}

      {/* Contextual Cart / Held Object / Placement Debug Telemetry */}
      {(hud.activeCartTelemetry || hud.heldPropLabel || hud.placementDebugEnabled) && (
        <div className="pointer-events-none fixed bottom-24 left-1/2 z-25 -translate-x-1/2 flex flex-col items-center gap-1">
          {hud.activeCartTelemetry && (
            <div className="border border-[#22262f] bg-[#07080a]/92 px-3 py-1 font-mono-tech text-[10px] tracking-[0.12em] text-[#e5e2d9] tabular-nums whitespace-nowrap">
              CART {hud.activeCartTelemetry.state.toUpperCase().replace(/_/g, ' ')} ·{' '}
              {hud.activeCartTelemetry.speedMps.toFixed(1)} M/S · CARGO{' '}
              {hud.activeCartTelemetry.cargoCount}/6 ({hud.activeCartTelemetry.totalMassKg.toFixed(1)} KG) · [E] RELEASE
            </div>
          )}
          {hud.heldPropLabel && (
            <div className="border border-[#22262f] bg-[#07080a]/92 px-3 py-1 font-mono-tech text-[10px] tracking-[0.12em] text-[#d6b87a] whitespace-nowrap">
              CARRYING {hud.heldPropLabel.toUpperCase()} · [E] DROP / LOAD · [{formatKeyCode(kb.flare)}] THROW
            </div>
          )}
          {hud.placementDebugEnabled && (
            <div className="border border-[#22262f] bg-[#07080a]/92 px-3 py-1 font-mono-tech text-[10px] tracking-[0.12em] text-[#989b9f] tabular-nums whitespace-nowrap">
              [F9] PLACEMENT AUDIT ACTIVE
              {hud.roomQualityScore !== null && hud.roomQualityScore !== undefined
                ? ` · ROOM SCORE ${hud.roomQualityScore}/100`
                : ''}
            </div>
          )}
        </div>
      )}

      {/* Subtitles / Diegetic Inspect & Trauma Feedback */}
      {acc.subtitlesEnabled && hud.inspectMessage && !hud.activeLoreDoc && (
        <div className="pointer-events-none fixed bottom-16 left-1/2 z-25 -translate-x-1/2 max-w-xl px-4 text-center">
          <p
            className={`border px-4 py-1.5 font-mono-tech leading-relaxed ${subtitleSizeClass} ${
              hud.inspectIsTrauma
                ? 'border-[#b93838]/70 bg-[#14090a]/92 text-[#eab0b0]'
                : 'border-[#22262f] bg-[#07080a]/90 text-[#e5e2d9]'
            }`}
          >
            {hud.inspectMessage}
          </p>
        </div>
      )}

      {/* Bottom-Left: Contextual Survival Vitals (quiet when healthy, crisp when needed) */}
      <div
        className={`pointer-events-none fixed bottom-5 left-7 z-20 w-48 space-y-2 transition-opacity duration-300 ${
          vitalsUrgent ? 'opacity-95' : 'opacity-60'
        }`}
      >
        {hud.showOxygenHud && (
          <div className="space-y-0.5">
            <div className="font-mono-tech flex justify-between text-[10px] tabular-nums">
              <span className={lowOxygen ? 'text-[#d96b6b]' : 'text-[#9ec5d8]'}>OXYGEN</span>
              <span className={lowOxygen ? 'text-[#d96b6b]' : 'text-[#e5e2d9]'}>{hud.oxygenPct}%</span>
            </div>
            <div className="h-[2px] w-full bg-[#e5e2d9]/14">
              <div
                className={`h-full transition-all duration-150 ${lowOxygen ? 'bg-[#b93838]' : 'bg-[#8db9cf]'}`}
                style={{ width: `${hud.oxygenPct}%` }}
              />
            </div>
          </div>
        )}

        {hud.showTemperatureHud && (
          <div className="font-mono-tech flex justify-between text-[10px] tabular-nums">
            <span className={freezingTemp ? 'text-[#9ec5d8]' : 'text-[#989b9f]'}>EXPOSURE</span>
            <span className="text-[#e5e2d9]">{hud.temperatureC.toFixed(1)}°C</span>
          </div>
        )}

        <div className="space-y-0.5">
          <div className="font-mono-tech flex justify-between text-[10px] tabular-nums">
            <span className={lowComposure ? 'text-[#d96b6b]' : 'text-[#989b9f]'}>
              COMPOSURE{acc.colorblindIndicators && lowComposure ? ' (!)' : ''}
            </span>
            <span className={lowComposure ? 'text-[#d96b6b]' : 'text-[#e5e2d9]'}>
              {hud.composurePct}%
            </span>
          </div>
          <div className="h-[2px] w-full bg-[#e5e2d9]/14">
            <div
              className={`h-full transition-all duration-150 ${
                lowComposure ? 'bg-[#b93838]' : 'bg-[#e5e2d9]/80'
              }`}
              style={{ width: `${hud.composurePct}%` }}
            />
          </div>
        </div>

        <div className="space-y-0.5">
          <div className="font-mono-tech flex justify-between text-[10px] tabular-nums">
            <span className={lowBattery ? 'text-[#d6b87a]' : 'text-[#989b9f]'}>
              TORCH {!settings.flashlightOn ? '(OFF)' : ''}
            </span>
            <span className={lowBattery ? 'text-[#d6b87a]' : 'text-[#e5e2d9]'}>
              {hud.batteryPct}%
            </span>
          </div>
          <div className="h-[2px] w-full bg-[#e5e2d9]/14">
            <div
              className="h-full bg-[#d6b87a] transition-all duration-150"
              style={{ width: `${hud.batteryPct}%` }}
            />
          </div>
        </div>

        <div className="space-y-0.5">
          <div className="font-mono-tech flex justify-between text-[10px] tabular-nums">
            <span className={lowStamina ? 'text-[#d6b87a]' : 'text-[#989b9f]'}>STAMINA</span>
            <span className="text-[#989b9f]">{hud.staminaPct}%</span>
          </div>
          <div className="h-[2px] w-full bg-[#e5e2d9]/14">
            <div
              className={`h-full transition-all duration-100 ${
                lowStamina ? 'bg-[#d6b87a]' : 'bg-[#989b9f]'
              }`}
              style={{ width: `${hud.staminaPct}%` }}
            />
          </div>
        </div>

        <div className="font-mono-tech flex items-center justify-between pt-0.5 text-[10px] text-[#646972] tabular-nums">
          <span className={hud.isHiding ? 'text-[#d6b87a]' : undefined}>
            {hud.isHiding ? 'HIDDEN' : hud.isCrouching ? 'CROUCH' : 'STAND'}
          </span>
          <span>
            NOISE {hud.noiseLevelPct}% · VIS {hud.visibilityPct}%
          </span>
        </div>
      </div>

      {/* Bottom-Right: Compact Tactical Gear Strip */}
      <div className="pointer-events-none fixed right-7 bottom-5 z-20 hidden md:flex flex-col items-end space-y-1 text-right">
        <div className="font-mono-tech flex items-center gap-3 text-[10px] tracking-[0.1em] text-[#989b9f] tabular-nums">
          <span>
            [{formatKeyCode(kb.decoy)}] DECOY x{hud.inventory.noiseDecoys}
          </span>
          <span>
            [{formatKeyCode(kb.flare)}] FLARE x{hud.inventory.chemFlares}
          </span>
          <span>
            [{formatKeyCode(kb.medkit)}] MED x{hud.inventory.medKits}
          </span>
          {(hud.inventory.flashLures ?? 0) > 0 && (
            <span className="text-[#d6b87a]">FLASH-LURE x{hud.inventory.flashLures}</span>
          )}
          {hud.inventory.keyItems.length > 0 && (
            <span className="text-[#d6b87a]">
              KEYS x{hud.inventory.keyItems.length}
            </span>
          )}
        </div>
        <div className="font-mono-tech text-[10px] text-[#646972] tracking-[0.06em]">
          {hud.pointerLocked
            ? `[${formatKeyCode(kb.interact)}] INTERACT · [${formatKeyCode(kb.flashlight)}] TORCH · [${formatKeyCode(kb.inventory)}] INVENTORY · [${formatKeyCode(kb.map)}] MAP`
            : 'CLICK VIEWPORT TO LOCK CAMERA · [ESC] PAUSE'}
        </div>
      </div>
    </>
  );
};
