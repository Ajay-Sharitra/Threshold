import React, { useEffect, useRef, useState } from 'react';
import {
  Compass,
  Disc,
  Map as MapIcon,
  MapPin,
  Play,
  ShieldAlert,
  Volume2,
  X,
} from 'lucide-react';
import { HudSnapshot } from '../engine/types';

export type FieldToolsTab = 'map' | 'recorder';

interface FieldToolsOverlayProps {
  open: boolean;
  initialTab: FieldToolsTab;
  hud: HudSnapshot;
  onClose: () => void;
  onTogglePin: (cx: number, cz: number) => void;
  onPlayTape: () => void;
}

function formatTapeTime(sec: number): string {
  const m = Math.floor(sec / 60);
  const s = Math.floor(sec % 60);
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

export const FieldToolsOverlay: React.FC<FieldToolsOverlayProps> = ({
  open,
  initialTab,
  hud,
  onClose,
  onTogglePin,
  onPlayTape,
}) => {
  const [tab, setTab] = useState<FieldToolsTab>(initialTab);
  const [selectedTapeId, setSelectedTapeId] = useState<string | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    setTab(initialTab);
  }, [initialTab, open]);

  const explored = hud.exploredRooms ?? [];
  const tapes = hud.recorderEntries ?? [];
  const encounters = hud.encounterRecords ?? [];
  const modifiers = hud.activeModifiers ?? [];

  const activeTape =
    tapes.find((t) => t.id === selectedTapeId) ?? (tapes.length > 0 ? tapes[0] : null);

  // Draw fog-of-war explored Portable Map (strictly NO Predator wallhack!)
  useEffect(() => {
    if (!open || tab !== 'map') return;
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const w = canvas.width;
    const h = canvas.height;
    ctx.fillStyle = '#07080a';
    ctx.fillRect(0, 0, w, h);

    // Subtle grid lines
    ctx.strokeStyle = 'rgba(255,255,255,0.035)';
    ctx.lineWidth = 1;
    const step = 38;
    for (let x = 0; x < w; x += step) {
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x, h);
      ctx.stroke();
    }
    for (let y = 0; y < h; y += step) {
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(w, y);
      ctx.stroke();
    }

    const cellPx = 44;
    const centerX = w / 2;
    const centerY = h / 2;

    const toScreen = (cx: number, cz: number) => ({
      sx: centerX + (cx - hud.cellX) * cellPx,
      sy: centerY + (cz - hud.cellZ) * cellPx,
    });

    // Draw explored rooms only (Fog of War)
    for (const room of explored) {
      const { sx, sy } = toScreen(room.cx, room.cz);
      const half = cellPx * 0.43;

      ctx.fillStyle =
        room.cx === hud.cellX && room.cz === hud.cellZ
          ? 'rgba(220, 38, 38, 0.22)'
          : room.pinned
            ? 'rgba(245, 158, 11, 0.18)'
            : room.hasObjective
              ? 'rgba(56, 189, 248, 0.15)'
              : 'rgba(39, 39, 42, 0.72)';
      ctx.fillRect(sx - half, sy - half, half * 2, half * 2);

      // Draw walls vs open passages
      ctx.strokeStyle = 'rgba(161, 161, 170, 0.72)';
      ctx.lineWidth = 1.6;
      const drawWall = (x1: number, y1: number, x2: number, y2: number, isOpen: boolean) => {
        if (isOpen) {
          ctx.strokeStyle = 'rgba(113, 113, 122, 0.22)';
          ctx.setLineDash([3, 4]);
        } else {
          ctx.strokeStyle = 'rgba(212, 212, 216, 0.75)';
          ctx.setLineDash([]);
        }
        ctx.beginPath();
        ctx.moveTo(x1, y1);
        ctx.lineTo(x2, y2);
        ctx.stroke();
      };
      drawWall(sx - half, sy - half, sx + half, sy - half, room.openN);
      drawWall(sx - half, sy + half, sx + half, sy + half, room.openS);
      drawWall(sx + half, sy - half, sx + half, sy + half, room.openE);
      drawWall(sx - half, sy - half, sx - half, sy + half, room.openW);
      ctx.setLineDash([]);

      // Hiding locker indicator
      if (room.hasHidingSpot) {
        ctx.fillStyle = '#a1a1aa';
        ctx.fillRect(sx - half + 4, sy + half - 9, 5, 5);
      }
      // Objective marker
      if (room.hasObjective) {
        ctx.fillStyle = '#38bdf8';
        ctx.beginPath();
        ctx.arc(sx + half - 7, sy - half + 7, 3.5, 0, Math.PI * 2);
        ctx.fill();
      }
      // Player route pin
      if (room.pinned) {
        ctx.strokeStyle = '#f59e0b';
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.arc(sx, sy, 8, 0, Math.PI * 2);
        ctx.stroke();
      }

      ctx.fillStyle = 'rgba(161, 161, 170, 0.65)';
      ctx.font = '9px monospace';
      ctx.fillText(`${room.cx},${room.cz}`, sx - half + 4, sy - half + 10);
    }

    // Current player marker
    ctx.fillStyle = '#f4f4f5';
    ctx.beginPath();
    ctx.arc(centerX, centerY, 5, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#ef4444';
    ctx.lineWidth = 1.5;
    ctx.stroke();
  }, [open, tab, explored, hud.cellX, hud.cellZ]);

  if (!open) return null;

  const handleCanvasClick = (e: React.MouseEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const rect = canvas.getBoundingClientRect();
    const scaleX = canvas.width / rect.width;
    const scaleY = canvas.height / rect.height;
    const mx = (e.clientX - rect.left) * scaleX;
    const my = (e.clientY - rect.top) * scaleY;
    const cellPx = 44;
    const cx = hud.cellX + Math.round((mx - canvas.width / 2) / cellPx);
    const cz = hud.cellZ + Math.round((my - canvas.height / 2) / cellPx);
    onTogglePin(cx, cz);
  };

  return (
    <div className="fixed inset-0 z-40 flex items-center justify-center bg-black/78 p-4 font-mono text-zinc-200">
      <div className="w-full max-w-4xl border border-zinc-800 bg-[#08090c] shadow-2xl">
        {/* Top bar */}
        <div className="flex items-center justify-between border-b border-zinc-800 px-5 py-3.5">
          <div className="flex items-center gap-6">
            <span className="text-[11px] font-bold tracking-[0.22em] text-zinc-100 uppercase">
              FIELD KIT // {hud.chapterNumberLabel}
            </span>
            <div className="flex items-center gap-1 border border-zinc-800 bg-zinc-950 p-0.5">
              <button
                type="button"
                onClick={() => setTab('map')}
                className={`flex items-center gap-1.5 px-3 py-1 text-[10px] tracking-[0.16em] uppercase transition-colors ${
                  tab === 'map'
                    ? 'bg-zinc-100 text-zinc-950 font-semibold'
                    : 'text-zinc-400 hover:text-zinc-100'
                }`}
              >
                <MapIcon className="h-3.5 w-3.5" />
                Portable Map [TAB]
              </button>
              <button
                type="button"
                onClick={() => setTab('recorder')}
                className={`flex items-center gap-1.5 px-3 py-1 text-[10px] tracking-[0.16em] uppercase transition-colors ${
                  tab === 'recorder'
                    ? 'bg-zinc-100 text-zinc-950 font-semibold'
                    : 'text-zinc-400 hover:text-zinc-100'
                }`}
              >
                <Disc className="h-3.5 w-3.5" />
                Recorder & Encounters [J]
              </button>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="flex items-center gap-1.5 border border-zinc-800 px-2.5 py-1 text-[10px] tracking-[0.16em] text-zinc-400 uppercase hover:border-zinc-500 hover:text-zinc-100"
          >
            <X className="h-3.5 w-3.5" />
            Close
          </button>
        </div>

        {tab === 'map' ? (
          <div className="grid grid-cols-1 gap-0 md:grid-cols-3">
            <div className="relative border-b border-zinc-800 p-4 md:col-span-2 md:border-b-0 md:border-r">
              <div className="mb-2 flex items-center justify-between text-[10px] tracking-[0.15em] text-zinc-400 uppercase">
                <span className="flex items-center gap-1.5">
                  <Compass className="h-3.5 w-3.5 text-zinc-300" />
                  Fog-of-War Chart · Explored Rooms ({explored.length})
                </span>
                <span className="tabular-nums text-zinc-500">
                  POS [{hud.cellX}, {hud.cellZ}] · F{hud.floorLevel}
                </span>
              </div>
              <canvas
                ref={canvasRef}
                width={540}
                height={360}
                onClick={handleCanvasClick}
                className="w-full cursor-crosshair border border-zinc-800 bg-[#07080a]"
              />
              <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2 text-[10px] text-zinc-500">
                <span>Click any explored room to pin/unpin a tactical route marker.</span>
                <div className="flex items-center gap-4">
                  <span className="flex items-center gap-1">
                    <span className="inline-block h-2 w-2 bg-sky-400" /> Objective
                  </span>
                  <span className="flex items-center gap-1">
                    <span className="inline-block h-2 w-2 bg-zinc-400" /> Hiding Locker
                  </span>
                  <span className="flex items-center gap-1">
                    <span className="inline-block h-2 w-2 border border-amber-400" /> Pinned Route
                  </span>
                </div>
              </div>
            </div>

            <div className="flex flex-col justify-between p-4 text-[11px]">
              <div className="space-y-4">
                <div>
                  <div className="text-[10px] tracking-[0.18em] text-zinc-500 uppercase">
                    Active Zone
                  </div>
                  <div className="mt-1 text-sm font-semibold text-zinc-100">{hud.zoneName}</div>
                  <div className="mt-0.5 text-[10px] text-zinc-400">{hud.biomeLabel}</div>
                </div>

                <div>
                  <div className="text-[10px] tracking-[0.18em] text-zinc-500 uppercase">
                    Mission Modifiers ({modifiers.length})
                  </div>
                  {modifiers.length === 0 ? (
                    <div className="mt-1 text-[10px] text-zinc-500">Standard sector conditions.</div>
                  ) : (
                    <div className="mt-1.5 space-y-2">
                      {modifiers.map((m) => (
                        <div key={m.id} className="border border-zinc-800/90 bg-zinc-950/70 p-2">
                          <div className="flex items-center justify-between text-[10px] font-semibold text-zinc-200 uppercase">
                            <span>{m.label}</span>
                            <span className="text-zinc-500">{m.severity}</span>
                          </div>
                          <div className="mt-0.5 text-[10px] leading-relaxed text-zinc-400">
                            {m.effectSummary}
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                <div>
                  <div className="text-[10px] tracking-[0.18em] text-zinc-500 uppercase">
                    Pinned Waypoints
                  </div>
                  {explored.filter((r) => r.pinned).length === 0 ? (
                    <div className="mt-1 text-[10px] text-zinc-500">No rooms pinned yet.</div>
                  ) : (
                    <div className="mt-1 space-y-1">
                      {explored
                        .filter((r) => r.pinned)
                        .map((r) => (
                          <div
                            key={`${r.cx},${r.cz}`}
                            className="flex items-center justify-between border border-zinc-800 px-2 py-1 text-[10px]"
                          >
                            <span className="flex items-center gap-1.5 text-amber-300 tabular-nums">
                              <MapPin className="h-3 w-3" />
                              Cell [{r.cx}, {r.cz}] · F{r.floor}
                            </span>
                            <button
                              type="button"
                              onClick={() => onTogglePin(r.cx, r.cz)}
                              className="text-zinc-500 hover:text-zinc-200"
                            >
                              Clear
                            </button>
                          </div>
                        ))}
                    </div>
                  )}
                </div>
              </div>

              <div className="mt-4 border-t border-zinc-800 pt-3 text-[10px] text-zinc-500">
                Uncharted rooms stay concealed until physically explored. No hostile positions are
                revealed on this chart.
              </div>
            </div>
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-0 md:grid-cols-2">
            {/* Handheld Microcassette Recorder */}
            <div className="border-b border-zinc-800 p-4 md:border-b-0 md:border-r">
              <div className="mb-3 flex items-center justify-between">
                <span className="flex items-center gap-1.5 text-[10px] font-semibold tracking-[0.18em] text-zinc-300 uppercase">
                  <Volume2 className="h-3.5 w-3.5" />
                  Microcassette Archive ({tapes.length})
                </span>
                <span className="text-[10px] text-zinc-500 uppercase">Offline Tape Deck</span>
              </div>

              {tapes.length === 0 ? (
                <div className="border border-zinc-800 bg-zinc-950 p-4 text-[11px] text-zinc-500">
                  No field recordings captured yet. Explore objectives and intercom corridors to
                  record clues.
                </div>
              ) : (
                <div className="space-y-3">
                  <div className="max-h-44 space-y-1 overflow-y-auto pr-1">
                    {tapes.map((t) => (
                      <button
                        key={t.id}
                        type="button"
                        onClick={() => {
                          setSelectedTapeId(t.id);
                          onPlayTape();
                        }}
                        className={`flex w-full items-center justify-between border px-2.5 py-2 text-left text-[10px] transition-colors ${
                          activeTape?.id === t.id
                            ? 'border-zinc-400 bg-zinc-900 text-zinc-100'
                            : 'border-zinc-800 bg-zinc-950 text-zinc-400 hover:border-zinc-700 hover:text-zinc-200'
                        }`}
                      >
                        <span className="truncate font-semibold uppercase">{t.title}</span>
                        <span className="ml-2 shrink-0 tabular-nums text-zinc-500">
                          {formatTapeTime(t.timeSec)}
                        </span>
                      </button>
                    ))}
                  </div>

                  {activeTape && (
                    <div className="border border-zinc-800 bg-zinc-950 p-3">
                      <div className="flex items-center justify-between">
                        <span className="text-[10px] font-semibold tracking-[0.14em] text-zinc-200 uppercase">
                          {activeTape.title}
                        </span>
                        <button
                          type="button"
                          onClick={onPlayTape}
                          className="flex items-center gap-1 border border-zinc-700 px-2 py-0.5 text-[10px] text-zinc-300 hover:border-zinc-400 hover:text-white"
                        >
                          <Play className="h-2.5 w-2.5" /> Replay
                        </button>
                      </div>
                      <p className="mt-2 text-[11px] leading-relaxed text-zinc-300">
                        &ldquo;{activeTape.transcript}&rdquo;
                      </p>
                      {activeTape.decodedHint && (
                        <div className="mt-2 border-t border-zinc-800 pt-2 text-[10px] text-amber-300/90">
                          EXTRACTION NOTE: {activeTape.decodedHint}
                        </div>
                      )}
                    </div>
                  )}
                </div>
              )}
            </div>

            {/* Predator Encounter Journal */}
            <div className="p-4">
              <div className="mb-3 flex items-center justify-between">
                <span className="flex items-center gap-1.5 text-[10px] font-semibold tracking-[0.18em] text-zinc-300 uppercase">
                  <ShieldAlert className="h-3.5 w-3.5 text-red-400" />
                  Predator Encounter Log ({encounters.length})
                </span>
                <span className="text-[10px] text-zinc-500 uppercase">
                  {hud.aiPersonalityLabel ?? 'WATCHER'}
                </span>
              </div>

              {encounters.length === 0 ? (
                <div className="border border-zinc-800 bg-zinc-950 p-4 text-[11px] text-zinc-500">
                  No confirmed hostile encounters logged in this sector yet.
                </div>
              ) : (
                <div className="max-h-72 space-y-2 overflow-y-auto pr-1">
                  {encounters.map((enc) => (
                    <div key={enc.id} className="border border-zinc-800 bg-zinc-950 p-2.5 text-[10px]">
                      <div className="flex items-center justify-between text-zinc-400">
                        <span className="font-semibold text-zinc-200 uppercase">
                          {enc.outcome} · {enc.fsmState}
                        </span>
                        <span className="tabular-nums text-zinc-500">
                          {formatTapeTime(enc.timeSec)} · {enc.biome.toUpperCase()}
                        </span>
                      </div>
                      <div className="mt-1 text-zinc-300">{enc.summary}</div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
