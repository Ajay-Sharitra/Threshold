import React from 'react';
import { LoadingStageSnapshot } from '../engine/types';

interface SectorLoadingOverlayProps {
  loading: LoadingStageSnapshot | null;
}

export const SectorLoadingOverlay: React.FC<SectorLoadingOverlayProps> = ({ loading }) => {
  if (!loading || !loading.active) return null;

  return (
    <div className="fixed inset-0 z-[70] flex items-center justify-center bg-[#07080a] p-6">
      <div className="w-full max-w-xl border border-[#22262f] bg-[#0d0f13] p-6 sm:p-8">
        <div className="flex items-center justify-between font-mono-tech text-[10px] uppercase tracking-[0.22em] text-[#989b9f]">
          <span>SECTOR INITIALIZATION</span>
          {loading.seed !== undefined && (
            <span className="tabular-nums text-[#d6b87a]">SEED #{loading.seed}</span>
          )}
        </div>

        <h2 className="font-display text-2xl font-semibold uppercase tracking-[0.06em] text-[#e5e2d9] mt-2">
          {loading.title}
        </h2>
        <div className="font-mono-tech text-xs text-[#989b9f] mt-1">
          {loading.subtitle ?? loading.biomeLabel}
        </div>

        {/* Crisp Linear Progress Bar */}
        <div className="mt-6">
          <div className="flex items-center justify-between font-mono-tech text-[10px] text-[#646972] mb-1.5 tabular-nums">
            <span>PIPELINE PROGRESS</span>
            <span className="text-[#e5e2d9]">{Math.round(loading.progressPct)}%</span>
          </div>
          <div className="h-[3px] w-full bg-[#1a1e26]">
            <div
              className="h-full bg-[#d6b87a] transition-all duration-150"
              style={{ width: `${Math.max(4, Math.min(100, loading.progressPct))}%` }}
            />
          </div>
        </div>

        {/* Real Sequential Stages */}
        <div className="mt-6 divide-y divide-[#1a1e26] border-t border-b border-[#22262f]">
          {loading.stages.map((stage) => (
            <div
              key={stage.id}
              className="flex items-center justify-between py-2.5 font-mono-tech text-xs"
            >
              <span
                className={
                  stage.status === 'pending' ? 'text-[#646972]' : 'text-[#e5e2d9]'
                }
              >
                {stage.label}
              </span>
              <span
                className={`text-[10px] uppercase tracking-[0.16em] ${
                  stage.status === 'done'
                    ? 'text-[#d6b87a]'
                    : stage.status === 'active'
                      ? 'text-[#e5e2d9]'
                      : 'text-[#646972]'
                }`}
              >
                {stage.status === 'done'
                  ? 'READY'
                  : stage.status === 'active'
                    ? 'BUILDING'
                    : 'QUEUED'}
              </span>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
};
