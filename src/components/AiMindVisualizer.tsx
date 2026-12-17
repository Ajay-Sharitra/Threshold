import React, { useEffect, useRef, useState } from 'react';
import {
  Activity,
  Brain,
  Cpu,
  Crosshair,
  EyeOff,
  FastForward,
  MessageSquareWarning,
  RefreshCw,
  ShieldAlert,
  UserRoundSearch,
  VolumeX,
  X,
} from 'lucide-react';
import { AiMindTelemetry, AiOverrideCommand, AiThoughtEvent, BiomeType } from '../engine/types';
import { CELL_SIZE } from '../engine/worldGenerator';

interface AiMindVisualizerProps {
  telemetry: AiMindTelemetry | null;
  autoWalk: boolean;
  onClose: () => void;
  onOverride: (cmd: AiOverrideCommand) => { accepted: boolean; message: string };
}

type MapClickMode = 'rewrite_cell' | 'relocate_enemy';

const MOVE_LABELS = ['ADVANCE', 'LEFT', 'RIGHT', '180°', 'FREEZE'];

const BIOME_MAP_FILL: Record<BiomeType, string> = {
  backrooms: '#2c2718',
  poolrooms: '#142a30',
  school: '#23262d',
  arcade: '#23162d',
  library: '#262118',
  playrooms: '#182b1d',
  supermarket: '#25261e',
  mall: '#1c242e',
  emerald: '#12261e',
  house: '#2a1f19',
  neural: '#251733',
};

const THOUGHT_STYLE: Record<
  AiThoughtEvent['kind'],
  { tag: string; tagClass: string; borderClass: string }
> = {
  resisted: {
    tag: 'RESISTED',
    tagClass: 'text-red-300',
    borderClass: 'border-l-red-500',
  },
  mutation: {
    tag: 'ROOM SHIFT',
    tagClass: 'text-amber-300',
    borderClass: 'border-l-amber-400',
  },
  stalker: {
    tag: 'ENTITY',
    tagClass: 'text-rose-300',
    borderClass: 'border-l-rose-400',
  },
  challenge: {
    tag: 'VOICE',
    tagClass: 'text-violet-300',
    borderClass: 'border-l-violet-400',
  },
  autonomous: {
    tag: 'AUTONOMOUS',
    tagClass: 'text-orange-300',
    borderClass: 'border-l-orange-400',
  },
  override_ok: {
    tag: 'OVERRIDE OK',
    tagClass: 'text-emerald-300',
    borderClass: 'border-l-emerald-400',
  },
  prediction: {
    tag: 'PREDICT',
    tagClass: 'text-sky-300',
    borderClass: 'border-l-sky-400',
  },
};

function formatSec(sec: number): string {
  const m = Math.floor(sec / 60);
  const s = Math.floor(sec % 60);
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

export const AiMindVisualizer: React.FC<AiMindVisualizerProps> = ({
  telemetry,
  autoWalk,
  onClose,
  onOverride,
}) => {
  const mapCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const netCanvasRef = useRef<HTMLCanvasElement | null>(null);

  const [mapMode, setMapMode] = useState<MapClickMode>('rewrite_cell');
  const [feedback, setFeedback] = useState<{
    accepted: boolean;
    message: string;
    seq: number;
  } | null>(null);
  const [sliderDraft, setSliderDraft] = useState<number>(telemetry?.autonomyLevel ?? 84);
  const [nameDraft, setNameDraft] = useState<string>(telemetry?.playerName ?? '');

  // Sync slider back to AI's real autonomy whenever the AI fights back & raises it!
  useEffect(() => {
    if (telemetry) {
      setSliderDraft(telemetry.autonomyLevel);
    }
  }, [telemetry?.autonomyLevel]);

  useEffect(() => {
    if (telemetry?.playerName && !nameDraft) {
      setNameDraft(telemetry.playerName);
    }
  }, [telemetry?.playerName, nameDraft]);

  const sendCommand = (cmd: AiOverrideCommand) => {
    const res = onOverride(cmd);
    setFeedback({
      accepted: res.accepted,
      message: res.message,
      seq: Date.now(),
    });
  };

  // Draw Live Top-Down Tactical World Map (9x9 grid, walls, mutations, trails, RNN prediction, Enemy)
  useEffect(() => {
    const canvas = mapCanvasRef.current;
    if (!canvas || !telemetry) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const size = 276;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    if (canvas.width !== size * dpr || canvas.height !== size * dpr) {
      canvas.width = size * dpr;
      canvas.height = size * dpr;
    }
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    const gridSpan = 9; // -4..+4 around player
    const pad = 10;
    const cellPx = (size - pad * 2) / gridSpan;
    const pcx = telemetry.playerCellX;
    const pcz = telemetry.playerCellZ;

    const worldToCanvas = (wx: number, wz: number): [number, number] => {
      const gx = wx / CELL_SIZE - (pcx - 4) + 0.5;
      const gz = wz / CELL_SIZE - (pcz - 4) + 0.5;
      return [pad + gx * cellPx, pad + gz * cellPx];
    };

    // Dark tactical background
    ctx.fillStyle = '#090a0d';
    ctx.fillRect(0, 0, size, size);

    // Subtle radar grid
    ctx.strokeStyle = 'rgba(255,255,255,0.05)';
    ctx.lineWidth = 1;
    for (let i = 0; i <= gridSpan; i++) {
      const p = pad + i * cellPx;
      ctx.beginPath();
      ctx.moveTo(p, pad);
      ctx.lineTo(p, size - pad);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(pad, p);
      ctx.lineTo(size - pad, p);
      ctx.stroke();
    }

    const pulse = 0.5 + 0.5 * Math.sin(telemetry.timestampSec * 7.5);

    // Draw cells, corruption overlays, recent room mutations, and solid wall segments
    for (const c of telemetry.cells) {
      const col = c.cx - (pcx - 4);
      const row = c.cz - (pcz - 4);
      if (col < 0 || col >= gridSpan || row < 0 || row >= gridSpan) continue;

      const x0 = pad + col * cellPx;
      const y0 = pad + row * cellPx;

      ctx.fillStyle = BIOME_MAP_FILL[c.biome] ?? '#1a1b20';
      ctx.fillRect(x0 + 1, y0 + 1, cellPx - 2, cellPx - 2);

      if (c.corrupted) {
        ctx.fillStyle = 'rgba(220, 48, 48, 0.24)';
        ctx.fillRect(x0 + 1, y0 + 1, cellPx - 2, cellPx - 2);
      }

      // Highlight rooms actively rewritten by the AI!
      if (c.mutatedAgoSec !== undefined && c.mutatedAgoSec < 18) {
        const fade = Math.max(0.15, 1 - c.mutatedAgoSec / 18);
        ctx.strokeStyle = `rgba(251, 191, 36, ${fade * (0.55 + pulse * 0.45)})`;
        ctx.lineWidth = 2;
        ctx.strokeRect(x0 + 2.5, y0 + 2.5, cellPx - 5, cellPx - 5);

        ctx.fillStyle = `rgba(251, 191, 36, ${fade * 0.85})`;
        ctx.font = 'bold 7px monospace';
        ctx.fillText('SHIFT', x0 + 3, y0 + cellPx - 4);
      }

      // Actual solid wall segments
      ctx.strokeStyle = c.corrupted ? '#f87171' : '#8b93a6';
      ctx.lineWidth = 2;
      if (!c.openN) {
        ctx.beginPath();
        ctx.moveTo(x0, y0);
        ctx.lineTo(x0 + cellPx, y0);
        ctx.stroke();
      }
      if (!c.openS) {
        ctx.beginPath();
        ctx.moveTo(x0, y0 + cellPx);
        ctx.lineTo(x0 + cellPx, y0 + cellPx);
        ctx.stroke();
      }
      if (!c.openW) {
        ctx.beginPath();
        ctx.moveTo(x0, y0);
        ctx.lineTo(x0, y0 + cellPx);
        ctx.stroke();
      }
      if (!c.openE) {
        ctx.beginPath();
        ctx.moveTo(x0 + cellPx, y0);
        ctx.lineTo(x0 + cellPx, y0 + cellPx);
        ctx.stroke();
      }
    }

    // RNN Predicted target cell reticle
    const pCol = telemetry.predictedCellX - (pcx - 4);
    const pRow = telemetry.predictedCellZ - (pcz - 4);
    if (pCol >= 0 && pCol < gridSpan && pRow >= 0 && pRow < gridSpan) {
      const rx = pad + (pCol + 0.5) * cellPx;
      const ry = pad + (pRow + 0.5) * cellPx;
      ctx.strokeStyle = `rgba(192, 132, 252, ${0.55 + pulse * 0.4})`;
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.arc(rx, ry, cellPx * 0.36, 0, Math.PI * 2);
      ctx.stroke();
    }

    // Player movement trail (cyan)
    if (telemetry.playerTrail.length > 1) {
      ctx.strokeStyle = 'rgba(56, 189, 248, 0.45)';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      telemetry.playerTrail.forEach((pt, i) => {
        const [tx, ty] = worldToCanvas(pt.x, pt.z);
        if (i === 0) ctx.moveTo(tx, ty);
        else ctx.lineTo(tx, ty);
      });
      ctx.stroke();
    }

    // RNN Predicted Future Trajectory (dashed violet)
    if (telemetry.predictedWaypoints.length > 0) {
      const [px, py] = worldToCanvas(telemetry.playerX, telemetry.playerZ);
      ctx.save();
      ctx.setLineDash([4, 3]);
      ctx.strokeStyle = '#c084fc';
      ctx.lineWidth = 1.8;
      ctx.beginPath();
      ctx.moveTo(px, py);
      for (const wp of telemetry.predictedWaypoints) {
        const [wx, wy] = worldToCanvas(wp.x, wp.z);
        ctx.lineTo(wx, wy);
      }
      ctx.stroke();
      ctx.restore();
    }

    // Enemy movement trail + target vector (crimson)
    if (telemetry.enemyTrail.length > 1) {
      ctx.strokeStyle = 'rgba(248, 113, 113, 0.45)';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      telemetry.enemyTrail.forEach((pt, i) => {
        const [tx, ty] = worldToCanvas(pt.x, pt.z);
        if (i === 0) ctx.moveTo(tx, ty);
        else ctx.lineTo(tx, ty);
      });
      ctx.stroke();
    }

    const [ex, ey] = worldToCanvas(telemetry.enemyX, telemetry.enemyZ);
    const [etx, ety] = worldToCanvas(telemetry.enemyTargetX, telemetry.enemyTargetZ);
    ctx.save();
    ctx.setLineDash([3, 3]);
    ctx.strokeStyle = 'rgba(248, 113, 113, 0.65)';
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.moveTo(ex, ey);
    ctx.lineTo(etx, ety);
    ctx.stroke();
    ctx.restore();

    // Draw Enemy Marker (clamped near map edge if far away so you always know which direction it lurks!)
    const clampedEx = Math.max(pad + 6, Math.min(size - pad - 6, ex));
    const clampedEy = Math.max(pad + 6, Math.min(size - pad - 6, ey));
    ctx.save();
    ctx.translate(clampedEx, clampedEy);
    ctx.strokeStyle = telemetry.enemyVisible ? '#ff3b3b' : '#f97316';
    ctx.fillStyle = telemetry.enemyVisible ? '#ff3b3b' : 'rgba(249, 115, 22, 0.35)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(0, -6.5);
    ctx.lineTo(6.5, 0);
    ctx.lineTo(0, 6.5);
    ctx.lineTo(-6.5, 0);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Pulsing threat ring
    ctx.strokeStyle = `rgba(255, 59, 59, ${0.25 + pulse * 0.5})`;
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.arc(0, 0, 9 + pulse * 4, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();

    // Draw Player Marker + Vision Cone
    const [px, py] = worldToCanvas(telemetry.playerX, telemetry.playerZ);
    const lookX = -Math.sin(telemetry.playerYaw);
    const lookZ = -Math.cos(telemetry.playerYaw);
    const lookAngle = Math.atan2(lookZ, lookX);

    ctx.save();
    ctx.translate(px, py);
    ctx.fillStyle = 'rgba(56, 189, 248, 0.18)';
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.arc(0, 0, cellPx * 1.45, lookAngle - 0.52, lookAngle + 0.52);
    ctx.closePath();
    ctx.fill();

    ctx.rotate(lookAngle);
    ctx.fillStyle = '#38bdf8';
    ctx.beginPath();
    ctx.moveTo(6.5, 0);
    ctx.lineTo(-4.5, -4);
    ctx.lineTo(-2.5, 0);
    ctx.lineTo(-4.5, 4);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }, [telemetry]);

  // Draw Live From-Scratch Recurrent Neural Network Activations Canvas
  useEffect(() => {
    const canvas = netCanvasRef.current;
    if (!canvas || !telemetry) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const w = 276;
    const h = 148;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    if (canvas.width !== w * dpr || canvas.height !== h * dpr) {
      canvas.width = w * dpr;
      canvas.height = h * dpr;
    }
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    ctx.fillStyle = '#090a0d';
    ctx.fillRect(0, 0, w, h);

    // Subsample hidden layers visually so every neuron stays crisp and readable
    const layers = [
      { vals: telemetry.nnInputs.slice(0, 14), x: 24, label: 'IN 14' },
      { vals: telemetry.nnHidden.filter((_, i) => i % 2 === 0), x: 102, label: 'RNN 24' },
      { vals: telemetry.nnMlp.filter((_, i) => i % 2 === 0), x: 178, label: 'MLP 16' },
      { vals: telemetry.nnProbs, x: 246, label: 'OUT 5' },
    ];

    const coords: Array<Array<{ x: number; y: number; v: number }>> = layers.map((layer) => {
      const n = Math.max(1, layer.vals.length);
      const top = 16;
      const bottom = h - 18;
      return layer.vals.map((v, idx) => ({
        x: layer.x,
        y: n === 1 ? (top + bottom) * 0.5 : top + (idx / (n - 1)) * (bottom - top),
        v,
      }));
    });

    // Draw live synaptic connections weighted by source * target activity
    for (let l = 0; l < coords.length - 1; l++) {
      const src = coords[l];
      const dst = coords[l + 1];
      for (let i = 0; i < src.length; i++) {
        for (let j = 0; j < dst.length; j++) {
          const strength = Math.abs(src[i].v * dst[j].v);
          if (strength < 0.08) continue;
          const alpha = Math.min(0.65, strength * 0.9);
          ctx.strokeStyle =
            src[i].v * dst[j].v >= 0
              ? `rgba(192, 132, 252, ${alpha})`
              : `rgba(248, 113, 113, ${alpha})`;
          ctx.lineWidth = Math.min(1.6, 0.5 + strength * 1.4);
          ctx.beginPath();
          ctx.moveTo(src[i].x, src[i].y);
          ctx.lineTo(dst[j].x, dst[j].y);
          ctx.stroke();
        }
      }
    }

    // Draw neuron nodes
    coords.forEach((layerNodes, lIdx) => {
      for (const node of layerNodes) {
        const mag = Math.min(1, Math.abs(node.v));
        const r = lIdx === 3 ? 4.4 : 3.0 + mag * 1.4;
        ctx.fillStyle =
          lIdx === 3
            ? `rgba(192, 132, 252, ${0.25 + mag * 0.75})`
            : node.v >= 0
              ? `rgba(56, 189, 248, ${0.25 + mag * 0.75})`
              : `rgba(248, 113, 113, ${0.25 + mag * 0.75})`;
        ctx.beginPath();
        ctx.arc(node.x, node.y, r, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.fillStyle = 'rgba(255,255,255,0.45)';
      ctx.font = '9px monospace';
      ctx.textAlign = 'center';
      ctx.fillText(layers[lIdx].label, layers[lIdx].x, h - 4);
    });
    ctx.textAlign = 'left';
  }, [telemetry]);

  const handleMapClick = (e: React.MouseEvent<HTMLCanvasElement>) => {
    if (!telemetry || !mapCanvasRef.current) return;
    const rect = mapCanvasRef.current.getBoundingClientRect();
    const rx = ((e.clientX - rect.left) / rect.width) * 276;
    const ry = ((e.clientY - rect.top) / rect.height) * 276;
    const pad = 10;
    const cellPx = (276 - pad * 2) / 9;
    const col = Math.floor((rx - pad) / cellPx);
    const row = Math.floor((ry - pad) / cellPx);
    if (col < 0 || col >= 9 || row < 0 || row >= 9) return;

    const targetCx = telemetry.playerCellX - 4 + col;
    const targetCz = telemetry.playerCellZ - 4 + row;
    sendCommand({ type: mapMode, cellX: targetCx, cellZ: targetCz });
  };

  if (!telemetry) return null;

  return (
    <aside
      aria-label="Enemy AI Mind Visualizer and Control Console"
      className="fixed top-4 right-4 bottom-24 z-35 flex w-[min(620px,95vw)] flex-col overflow-hidden rounded-xl border border-red-500/30 bg-[#0b0c10]/96 text-[#e8e5dc] shadow-2xl"
    >
      {/* Top Diagnostic Header */}
      <div className="flex items-center justify-between border-b border-white/10 bg-[#111218] px-4 py-2.5">
        <div className="flex items-center gap-2.5 min-w-0">
          <Brain className="h-4 w-4 text-red-400 shrink-0" />
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <h2 className="font-vhs text-xs font-semibold tracking-wider text-white truncate">
                PREDATOR MIND · LIVE TROUBLESHOOTER
              </h2>
              {autoWalk && (
                <span className="font-vhs text-[10px] text-amber-300 whitespace-nowrap">
                  · AUTO-WALK ON
                </span>
              )}
            </div>
            <p className="font-vhs text-[11px] text-red-300/90 truncate">
              STRATEGY: {telemetry.activeStrategy}
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={onClose}
          className="flex items-center gap-1 rounded-md border border-white/15 bg-white/[0.05] px-2 py-1 text-xs text-white/80 hover:bg-white/[0.12] hover:text-white cursor-pointer shrink-0"
          title="Close AI Mind Visualizer (V)"
        >
          <X className="h-3.5 w-3.5" />
          <span>Close</span>
        </button>
      </div>

      {/* Live Override Resistance / Acceptance Feedback Banner */}
      {feedback && (
        <div
          key={feedback.seq}
          className={`flex items-center gap-2 border-b px-4 py-1.5 font-vhs text-xs ${
            feedback.accepted
              ? 'border-emerald-500/30 bg-emerald-950/75 text-emerald-200'
              : 'border-red-500/45 bg-red-950/85 text-red-200'
          }`}
        >
          <ShieldAlert className="h-3.5 w-3.5 shrink-0" />
          <span className="truncate">{feedback.message}</span>
        </div>
      )}

      {/* Main Scrollable Body */}
      <div className="flex-1 overflow-y-auto p-3.5 space-y-3">
        {/* Progressive 4-Stage AI Awakening Tracker + Fast-Forward Troubleshooting Control */}
        <div className="rounded-lg border border-white/10 bg-[#0d0e13] px-3 py-2.5 space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="font-vhs text-[11px] text-white/90">
              <span>{telemetry.aiPhaseLabel}</span>
              <span className="ml-2 text-amber-300">INTEL {telemetry.aiIntelligencePct}%</span>
            </div>
            <button
              type="button"
              disabled={telemetry.aiPhase >= 3}
              onClick={() => sendCommand({ type: 'advance_phase' })}
              className={`flex items-center gap-1 rounded-md border px-2 py-0.5 font-vhs text-[10px] transition-colors ${
                telemetry.aiPhase >= 3
                  ? 'border-white/10 bg-white/[0.03] text-white/35 cursor-not-allowed'
                  : 'border-amber-400/50 bg-amber-500/18 text-amber-200 hover:bg-amber-500/30 cursor-pointer'
              }`}
              title="Advance AI evolution stage immediately for testing (Phase 0 -> 1 -> 2 -> 3)"
            >
              <FastForward className="h-3 w-3" />
              <span>{telemetry.aiPhase >= 3 ? 'MAX PHASE' : 'Evolve AI (+1 Phase)'}</span>
            </button>
          </div>
          <div className="grid grid-cols-4 gap-1.5 font-vhs text-[9px]">
            {(
              [
                [0, '0 · LISTEN'],
                [1, '1 · IMPOSSIBLE'],
                [2, '2 · FUSE WORLDS'],
                [3, '3 · OMNISCIENT'],
              ] as const
            ).map(([p, label]) => {
              const reached = telemetry.aiPhase >= p;
              const active = telemetry.aiPhase === p;
              return (
                <div
                  key={p}
                  className={`rounded border px-1.5 py-1 text-center ${
                    active
                      ? 'border-amber-400/70 bg-amber-500/20 text-amber-200 font-semibold'
                      : reached
                        ? 'border-violet-400/35 bg-violet-500/12 text-violet-200/85'
                        : 'border-white/8 bg-white/[0.02] text-white/40'
                  }`}
                >
                  {label}
                </div>
              );
            })}
          </div>
        </div>

        {/* Subject Identity Profiler & Dramatic On-Demand Name Reveal */}
        <div className="rounded-lg border border-red-500/25 bg-[#120c10] px-3 py-2.5 space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-1.5 font-vhs text-[11px] text-rose-200">
              <UserRoundSearch className="h-3.5 w-3.5 text-rose-400 shrink-0" />
              <span>
                SUBJECT:{' '}
                <span className="font-semibold text-white">
                  {telemetry.playerName ? telemetry.playerName.toUpperCase() : 'ANONYMOUS'}
                </span>
              </span>
              <span className="text-white/45">· {telemetry.playerCity.toUpperCase()}</span>
              {telemetry.nameRevealed && (
                <span className="text-red-400 font-semibold">· EXPOSED</span>
              )}
            </div>
            <button
              type="button"
              onClick={() => sendCommand({ type: 'trigger_name_reveal' })}
              className="rounded-md border border-red-400/55 bg-red-500/22 px-2.5 py-0.5 font-vhs text-[10px] font-semibold text-red-100 hover:bg-red-500/35 cursor-pointer"
              title="Trigger dramatic 3D wall graffiti, live sign hijack, HUD breach, and vocal name reveal"
            >
              Reveal Name Now
            </button>
          </div>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (nameDraft.trim().length >= 2) {
                sendCommand({ type: 'set_player_name', name: nameDraft.trim() });
              }
            }}
            className="flex items-center gap-1.5"
          >
            <input
              type="text"
              maxLength={20}
              value={nameDraft}
              onChange={(e) => setNameDraft(e.target.value)}
              placeholder="Set player name (or sign 3D hallway terminal)..."
              className="flex-1 rounded border border-white/15 bg-black/55 px-2.5 py-1 font-vhs text-[11px] text-white placeholder:text-white/35 focus:border-rose-400/70 focus:outline-none"
            />
            <button
              type="submit"
              disabled={nameDraft.trim().length < 2}
              className="rounded-md border border-white/20 bg-white/[0.08] px-2.5 py-1 font-vhs text-[10px] text-white hover:bg-white/[0.16] disabled:opacity-40 cursor-pointer"
            >
              Lock Name
            </button>
          </form>
        </div>

        {/* Top Row: Live World Tactical Map + Live RNN Neural Activations */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          {/* Tactical World Map */}
          <div className="flex flex-col rounded-lg border border-white/10 bg-[#0d0e13] p-2.5">
            <div className="mb-1.5 flex items-center justify-between">
              <span className="font-vhs text-[11px] text-white/80">
                WORLD MAP · CELL ({telemetry.playerCellX}, {telemetry.playerCellZ})
              </span>
              <span className="font-vhs text-[10px] text-rose-300">
                ENTITY: {telemetry.enemyState.toUpperCase()} · {telemetry.enemyDistM.toFixed(1)}m
              </span>
            </div>

            <canvas
              ref={mapCanvasRef}
              onClick={handleMapClick}
              className="w-full aspect-square rounded border border-white/10 cursor-crosshair"
              title="Click any room cell to attempt an override"
            />

            {/* Map Legend & Click Action Mode */}
            <div className="mt-2 flex flex-wrap items-center justify-between gap-1.5 text-[10px] font-vhs text-white/65">
              <span className="text-sky-300">■ Player</span>
              <span className="text-rose-400">◆ Entity</span>
              <span className="text-violet-300">○ RNN Target</span>
              <span className="text-amber-300">□ Shifted</span>
            </div>

            <div className="mt-2 grid grid-cols-2 gap-1.5">
              <button
                type="button"
                onClick={() => setMapMode('rewrite_cell')}
                className={`rounded-md border px-2 py-1 text-[11px] font-medium cursor-pointer transition-colors ${
                  mapMode === 'rewrite_cell'
                    ? 'border-amber-400/60 bg-amber-500/20 text-amber-200'
                    : 'border-white/10 bg-white/[0.04] text-white/65 hover:text-white'
                }`}
              >
                Click: Rewrite Room
              </button>
              <button
                type="button"
                onClick={() => setMapMode('relocate_enemy')}
                className={`rounded-md border px-2 py-1 text-[11px] font-medium cursor-pointer transition-colors ${
                  mapMode === 'relocate_enemy'
                    ? 'border-rose-400/60 bg-rose-500/20 text-rose-200'
                    : 'border-white/10 bg-white/[0.04] text-white/65 hover:text-white'
                }`}
              >
                Click: Move Entity
              </button>
            </div>
          </div>

          {/* Live RNN Brain & Prediction Readout */}
          <div className="flex flex-col rounded-lg border border-white/10 bg-[#0d0e13] p-2.5">
            <div className="mb-1.5 flex items-center justify-between">
              <span className="font-vhs text-[11px] text-white/80">
                SCRATCH RNN · {telemetry.nnSteps} STEPS
              </span>
              <span className="font-vhs text-[10px] text-violet-300">
                ACC {telemetry.nnAccuracyPct}% · LOSS {telemetry.nnLoss.toFixed(2)}
              </span>
            </div>

            <canvas
              ref={netCanvasRef}
              className="w-full h-[148px] rounded border border-white/10"
            />

            {/* 5 Softmax Move Probabilities */}
            <div className="mt-2 space-y-1">
              {MOVE_LABELS.map((label, idx) => {
                const pct = Math.round((telemetry.nnProbs[idx] ?? 0) * 100);
                const top = label === telemetry.nnPredictedLabel;
                return (
                  <div key={label} className="flex items-center gap-2 font-vhs text-[10px]">
                    <span className={`w-14 ${top ? 'text-violet-300 font-semibold' : 'text-white/55'}`}>
                      {label}
                    </span>
                    <div className="h-1.5 flex-1 overflow-hidden rounded-sm bg-white/10">
                      <div
                        className={`h-full transition-all duration-150 ${
                          top ? 'bg-violet-400' : 'bg-sky-400/60'
                        }`}
                        style={{ width: `${Math.max(2, pct)}%` }}
                      />
                    </div>
                    <span className="w-7 text-right text-white/75">{pct}%</span>
                  </div>
                );
              })}
            </div>

            {/* Psychological Profile Summary */}
            <div className="mt-2.5 grid grid-cols-2 gap-1.5 border-t border-white/10 pt-2 font-vhs text-[10px] text-white/70">
              <div>
                HABIT: <span className="text-white">{telemetry.nnDominantHabit}</span>
              </div>
              <div>
                DREAD: <span className="text-rose-300">{telemetry.dreadPct}%</span>
              </div>
              <div>
                COMFORT:{' '}
                <span className="text-amber-200 uppercase">
                  {telemetry.comfortBiome ?? 'LEARNING'}
                </span>
              </div>
              <div>
                AVOIDED:{' '}
                <span className="text-red-300 uppercase">
                  {telemetry.avoidedBiome ?? 'SCANNING'}
                </span>
              </div>
            </div>
          </div>
        </div>

        {/* Override & Resistance Control Deck */}
        <div className="rounded-lg border border-red-500/25 bg-[#120e11] p-3 space-y-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-1.5 font-vhs text-xs text-red-200">
              <Activity className="h-3.5 w-3.5 text-red-400" />
              <span>AI OVERRIDE CONTROLS</span>
            </div>
            <span className="font-vhs text-[11px] text-red-300/90">
              RESISTANCE {telemetry.resistanceRatePct}% ({telemetry.overridesResisted}/
              {telemetry.overridesAttempted} REJECTED)
            </span>
          </div>

          {/* Autonomy Slider that the AI actively resists & pushes back up */}
          <div className="space-y-1">
            <div className="flex items-center justify-between font-vhs text-[11px]">
              <label htmlFor="ai-autonomy-slider" className="text-white/75">
                AI AUTONOMY / DOMINANCE (AI fights to reclaim control)
              </label>
              <span className="font-semibold text-red-300">{telemetry.autonomyLevel}%</span>
            </div>
            <div className="flex items-center gap-2">
              <input
                id="ai-autonomy-slider"
                type="range"
                min={15}
                max={100}
                value={sliderDraft}
                onChange={(e) => setSliderDraft(Number(e.target.value))}
                onMouseUp={() => sendCommand({ type: 'set_autonomy', value: sliderDraft })}
                onTouchEnd={() => sendCommand({ type: 'set_autonomy', value: sliderDraft })}
                className="flex-1 accent-red-500 cursor-pointer"
              />
              <button
                type="button"
                onClick={() => sendCommand({ type: 'set_autonomy', value: sliderDraft })}
                className="rounded-md border border-red-400/40 bg-red-500/18 px-2 py-0.5 font-vhs text-[10px] text-red-200 hover:bg-red-500/30 cursor-pointer"
              >
                Apply
              </button>
            </div>
          </div>

          {/* Direct Troubleshooting & Challenge Override Buttons */}
          <div className="grid grid-cols-2 sm:grid-cols-5 gap-1.5">
            <button
              type="button"
              onClick={() =>
                sendCommand({
                  type: 'rewrite_cell',
                  cellX: telemetry.predictedCellX,
                  cellZ: telemetry.predictedCellZ,
                })
              }
              className="flex items-center justify-center gap-1 rounded-md border border-amber-400/35 bg-amber-500/12 px-2 py-1.5 text-[11px] font-medium text-amber-200 hover:bg-amber-500/24 cursor-pointer"
            >
              <RefreshCw className="h-3 w-3 shrink-0" />
              <span>Shift Ahead</span>
            </button>

            <button
              type="button"
              onClick={() => sendCommand({ type: 'banish_enemy' })}
              className="flex items-center justify-center gap-1 rounded-md border border-white/15 bg-white/[0.05] px-2 py-1.5 text-[11px] font-medium text-white/85 hover:bg-white/[0.12] cursor-pointer"
            >
              <EyeOff className="h-3 w-3 shrink-0" />
              <span>Banish</span>
            </button>

            <button
              type="button"
              onClick={() => sendCommand({ type: 'silence_voice' })}
              className="flex items-center justify-center gap-1 rounded-md border border-white/15 bg-white/[0.05] px-2 py-1.5 text-[11px] font-medium text-white/85 hover:bg-white/[0.12] cursor-pointer"
            >
              <VolumeX className="h-3 w-3 shrink-0" />
              <span>Mute AI</span>
            </button>

            <button
              type="button"
              onClick={() => sendCommand({ type: 'force_challenge' })}
              className="flex items-center justify-center gap-1 rounded-md border border-red-400/45 bg-red-500/20 px-2 py-1.5 text-[11px] font-medium text-red-100 hover:bg-red-500/35 cursor-pointer"
            >
              <MessageSquareWarning className="h-3 w-3 shrink-0" />
              <span>Provoke</span>
            </button>

            <button
              type="button"
              onClick={() => sendCommand({ type: 'synthesize_level' })}
              className="flex items-center justify-center gap-1 rounded-md border border-violet-400/40 bg-violet-500/18 px-2 py-1.5 text-[11px] font-medium text-violet-200 hover:bg-violet-500/30 cursor-pointer col-span-2 sm:col-span-1"
            >
              <Cpu className="h-3 w-3 shrink-0" />
              <span>New Level</span>
            </button>
          </div>

          {telemetry.lastVoiceLine && (
            <div className="rounded border border-white/10 bg-black/45 px-2.5 py-1.5 font-vhs text-[11px] text-rose-200/95">
              <span className="text-white/45 mr-1.5">LAST TRANSMISSION:</span>
              &ldquo;{telemetry.lastVoiceLine}&rdquo;
            </div>
          )}
        </div>

        {/* Live Thought, Mutation & Resistance Stream */}
        <div className="rounded-lg border border-white/10 bg-[#0d0e13] p-2.5">
          <div className="mb-2 flex items-center justify-between">
            <div className="flex items-center gap-1.5 font-vhs text-[11px] text-white/80">
              <Crosshair className="h-3.5 w-3.5 text-violet-300" />
              <span>LIVE DECISION & ROOM-MUTATION FEED</span>
            </div>
            <span className="font-vhs text-[10px] text-white/45">
              {telemetry.thoughtLog.length} EVENTS
            </span>
          </div>

          <div className="max-h-44 space-y-1.5 overflow-y-auto pr-1">
            {telemetry.thoughtLog.map((ev) => {
              const st = THOUGHT_STYLE[ev.kind];
              return (
                <div
                  key={ev.id}
                  className={`border-l-2 ${st.borderClass} bg-white/[0.03] px-2.5 py-1.5`}
                >
                  <div className="flex items-center justify-between gap-2 font-vhs text-[10px]">
                    <span className={`font-semibold ${st.tagClass}`}>
                      [{st.tag}] {ev.title}
                    </span>
                    <span className="text-white/45 shrink-0">
                      {ev.cellX !== undefined && ev.cellZ !== undefined
                        ? `(${ev.cellX},${ev.cellZ}) · `
                        : ''}
                      {formatSec(ev.timeSec)}
                    </span>
                  </div>
                  <p className="mt-0.5 text-[11px] leading-snug text-white/75">{ev.detail}</p>
                </div>
              );
            })}
          </div>
        </div>
      </div>
    </aside>
  );
};
