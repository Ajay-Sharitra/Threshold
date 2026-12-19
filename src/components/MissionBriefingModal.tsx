import React from 'react';
import { MissionGraph } from '../engine/types';

interface MissionBriefingModalProps {
  open: boolean;
  mission: MissionGraph | null;
  biomeDisplayName: string;
  onDeploy: () => void;
  onCancel?: () => void;
  actionLabel?: string;
}

export const MissionBriefingModal: React.FC<MissionBriefingModalProps> = ({
  open,
  mission,
  biomeDisplayName,
  onDeploy,
  onCancel,
  actionLabel = 'DEPLOY TO SECTOR',
}) => {
  if (!open || !mission) return null;

  const primaryNodes = mission.nodes.filter((n) => !n.optional && n.interactionKind !== 'extraction_gate');
  const optionalNodes = mission.nodes.filter((n) => n.optional);
  const extractionNodes = mission.nodes.filter((n) => n.interactionKind === 'extraction_gate');
  const requiredEquipment = Array.from(
    new Set(mission.nodes.map((n) => n.requiresItem).filter(Boolean) as string[]),
  );

  const knownHazards: string[] = [];
  if (!mission.initialSystems.powerOnline) knownHazards.push('Main Grid Blackout');
  if (mission.initialSystems.waterFlooded) knownHazards.push('Submerged Lower Corridors');
  if (!mission.initialSystems.ventilationOnline) knownHazards.push('Degraded Air Circulation');
  if (mission.initialSystems.securityActive) knownHazards.push('Active Automated Security Sensors');
  if (!mission.initialSystems.elevatorPowered) knownHazards.push('Offline Vertical Lift Systems');
  if (knownHazards.length === 0) knownHazards.push('Low-Light Structural Degradation');

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#07080a]/94 p-4 sm:p-8 animate-panel-in">
      <div className="w-full max-w-4xl max-h-[90vh] flex flex-col bg-[#0d0f13] border border-[#22262f] text-[#e5e2d9]">
        {/* Header */}
        <div className="flex items-start justify-between gap-4 px-6 py-5 border-b border-[#22262f]">
          <div>
            <div className="font-mono-tech text-[11px] uppercase tracking-[0.22em] text-[#d6b87a]">
              SECTOR BRIEFING · {mission.sectorCode} · SEED #{mission.seed}
            </div>
            <h2 className="font-display text-2xl font-semibold uppercase tracking-[0.04em] text-[#e5e2d9] mt-1">
              {mission.title}
            </h2>
            <div className="font-mono-tech text-xs text-[#989b9f] mt-1 uppercase tracking-[0.12em]">
              ENVIRONMENT: {biomeDisplayName} · CLASS: {mission.category.replace(/_/g, ' ')}
            </div>
          </div>
          <div className="text-right font-mono-tech text-[11px] text-[#989b9f] tabular-nums">
            <div>EST. DURATION</div>
            <div className="text-[#e5e2d9] text-sm mt-0.5">{mission.estimatedMinutes} MIN</div>
          </div>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-6 space-y-6">
          {/* Context */}
          <div className="border border-[#22262f] bg-[#07080a] p-4">
            <div className="font-mono-tech text-[10px] uppercase tracking-[0.18em] text-[#646972] mb-1.5">
              OPERATIONAL CONTEXT
            </div>
            <p className="text-sm leading-relaxed text-[#e5e2d9]">
              {mission.narrativeContext}
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            {/* Primary & Optional Objectives */}
            <div className="space-y-4">
              <div>
                <div className="font-mono-tech text-[10px] uppercase tracking-[0.18em] text-[#646972] mb-2">
                  PRIMARY OBJECTIVES ({primaryNodes.length})
                </div>
                <div className="space-y-1.5">
                  {primaryNodes.map((node, idx) => (
                    <div
                      key={node.id}
                      className="flex items-start gap-3 px-3 py-2 border border-[#22262f] bg-[#07080a]"
                    >
                      <span className="font-mono-tech text-[11px] text-[#d6b87a] tabular-nums mt-0.5">
                        0{idx + 1}
                      </span>
                      <div className="min-w-0">
                        <div className="text-xs font-medium text-[#e5e2d9]">{node.title}</div>
                        <div className="text-[11px] text-[#989b9f] mt-0.5">{node.description}</div>
                      </div>
                    </div>
                  ))}
                </div>
              </div>

              {optionalNodes.length > 0 && (
                <div>
                  <div className="font-mono-tech text-[10px] uppercase tracking-[0.18em] text-[#646972] mb-2">
                    SECONDARY / OPTIONAL INTEL ({optionalNodes.length})
                  </div>
                  <div className="space-y-1.5">
                    {optionalNodes.map((node) => (
                      <div
                        key={node.id}
                        className="px-3 py-2 border border-[#1a1e26] bg-[#07080a] text-xs text-[#989b9f]"
                      >
                        <span className="text-[#e5e2d9]">{node.title}</span> — {node.description}
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>

            {/* Hazards, Unknown Intel, Equipment & Extraction */}
            <div className="space-y-4">
              <div>
                <div className="font-mono-tech text-[10px] uppercase tracking-[0.18em] text-[#646972] mb-2">
                  KNOWN ENVIRONMENTAL HAZARDS
                </div>
                <div className="space-y-1">
                  {knownHazards.map((h) => (
                    <div
                      key={h}
                      className="px-3 py-1.5 border border-[#22262f] bg-[#07080a] font-mono-tech text-[11px] text-[#e5e2d9]"
                    >
                      {h}
                    </div>
                  ))}
                  {mission.modifiers &&
                    mission.modifiers.map((mod) => (
                      <div
                        key={mod.id}
                        className="px-3 py-1.5 border border-[#3d2323] bg-[#120b0c] font-mono-tech text-[11px] uppercase tracking-[0.1em] text-[#d98a8a]"
                      >
                        MODIFIER: {mod.label}
                      </div>
                    ))}
                </div>
              </div>

              <div className="border border-[#22262f] bg-[#07080a] p-3">
                <div className="font-mono-tech text-[10px] uppercase tracking-[0.18em] text-[#646972] mb-1">
                  UNKNOWN / UNVERIFIED INTEL
                </div>
                <p className="text-xs text-[#989b9f] leading-relaxed">
                  Autonomous Predator behavioral signature, active flanking routes, and localized spatial drift cannot be mapped prior to entry.
                </p>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div className="border border-[#22262f] bg-[#07080a] p-3">
                  <div className="font-mono-tech text-[10px] uppercase tracking-[0.16em] text-[#646972] mb-1">
                    REQUIRED GEAR
                  </div>
                  <div className="font-mono-tech text-[11px] text-[#e5e2d9] space-y-0.5">
                    <div>Field Torch &amp; Recorder</div>
                    {requiredEquipment.map((eq) => (
                      <div key={eq} className="text-[#d6b87a] uppercase">
                        {eq.replace(/_/g, ' ')}
                      </div>
                    ))}
                  </div>
                </div>
                <div className="border border-[#22262f] bg-[#07080a] p-3">
                  <div className="font-mono-tech text-[10px] uppercase tracking-[0.16em] text-[#646972] mb-1">
                    EXTRACTION
                  </div>
                  <div className="font-mono-tech text-[11px] text-[#e5e2d9]">
                    {extractionNodes.length > 0
                      ? extractionNodes.map((e) => e.title).join(' / ')
                      : 'Primary Sector Exit Bulkhead'}
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>

        {/* Footer */}
        <div className="flex items-center justify-end gap-3 px-6 py-4 border-t border-[#22262f] bg-[#0a0c10]">
          {onCancel && (
            <button
              type="button"
              onClick={onCancel}
              className="px-4 py-2.5 border border-[#22262f] hover:border-[#3c4352] font-mono-tech text-xs uppercase tracking-[0.16em] text-[#989b9f] hover:text-[#e5e2d9] transition-colors cursor-pointer"
            >
              CLOSE
            </button>
          )}
          <button
            type="button"
            onClick={onDeploy}
            className="px-6 py-2.5 bg-[#d6b87a] hover:bg-[#e5ca92] text-[#07080a] font-mono-tech text-xs font-semibold uppercase tracking-[0.18em] transition-colors cursor-pointer"
          >
            {actionLabel}
          </button>
        </div>
      </div>
    </div>
  );
};
