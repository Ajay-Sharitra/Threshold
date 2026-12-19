import React, { useMemo, useState } from 'react';
import {
  X,
  RefreshCw,
  CheckCircle2,
  AlertTriangle,
  GitBranch,
  Shield,
  Zap,
  Droplets,
  Wind,
  Cpu,
} from 'lucide-react';
import {
  ArchitecturalStyleId,
  BiomeType,
  EnvironmentSystemSnapshot,
  MissionGraph,
  MissionNode,
} from '../engine/types';
import { ALL_OBJECTIVE_FAMILIES, PART1_ENVIRONMENT_LIBRARY } from '../engine/missionGenerator';
import { ARCHITECTURAL_STYLES } from '../engine/sectorBlueprint';

interface MissionDebuggerModalProps {
  open: boolean;
  mission: MissionGraph | null;
  envSystems: EnvironmentSystemSnapshot;
  architecturalStyle: ArchitecturalStyleId;
  onClose: () => void;
  onRegenerate: (seed?: number, biome?: BiomeType) => void;
}

function getNodeColors(node: MissionNode): { stroke: string; fill: string; text: string; label: string } {
  const status =
    node.status ??
    (node.completed
      ? 'completed'
      : node.failed
        ? 'failed'
        : node.active
          ? 'active'
          : node.optional
            ? 'optional'
            : 'locked');

  switch (status) {
    case 'completed':
      return { stroke: '#10b981', fill: '#06261d', text: '#6ee7b7', label: 'COMPLETED' };
    case 'in_progress':
      return { stroke: '#38bdf8', fill: '#082032', text: '#7dd3fc', label: 'IN PROGRESS' };
    case 'active':
      return { stroke: '#f59e0b', fill: '#261a06', text: '#fde68a', label: 'ACTIVE' };
    case 'available':
      return { stroke: '#eab308', fill: '#211c08', text: '#fef08a', label: 'AVAILABLE' };
    case 'failed':
      return { stroke: '#ef4444', fill: '#2a0b0d', text: '#fca5a5', label: 'FAILED' };
    case 'abandoned':
      return { stroke: '#71717a', fill: '#18181b', text: '#a1a1aa', label: 'ABANDONED' };
    case 'optional':
      return { stroke: '#22d3ee', fill: '#082329', text: '#67e8f9', label: 'OPTIONAL' };
    case 'replaced':
      return { stroke: '#a855f7', fill: '#1f102e', text: '#d8b4fe', label: 'REPLACED' };
    case 'locked':
    default:
      return { stroke: '#52525b', fill: '#141418', text: '#a1a1aa', label: 'LOCKED' };
  }
}

export const MissionDebuggerModal: React.FC<MissionDebuggerModalProps> = ({
  open,
  mission,
  envSystems,
  architecturalStyle,
  onClose,
  onRegenerate,
}) => {
  const [selectedBiome, setSelectedBiome] = useState<BiomeType | 'auto'>('auto');
  const [customSeedInput, setCustomSeedInput] = useState<string>('');

  const graphLayout = useMemo(() => {
    if (!mission) return { nodes: [], edges: [], width: 760, height: 260 };

    const byId = new Map(mission.nodes.map((n) => [n.id, n]));
    const depthMemo = new Map<string, number>();

    const getDepth = (id: string, stack = new Set<string>()): number => {
      if (depthMemo.has(id)) return depthMemo.get(id)!;
      if (stack.has(id)) return 0;
      stack.add(id);
      const node = byId.get(id);
      if (!node || node.requires.length === 0) {
        depthMemo.set(id, 0);
        return 0;
      }
      let maxPrev = 0;
      for (const req of node.requires) {
        if (req.startsWith('route:')) {
          const group = req.slice(6);
          const groupNodes = mission.nodes.filter((m) => m.alternativeGroup === group);
          for (const gn of groupNodes) {
            maxPrev = Math.max(maxPrev, getDepth(gn.id, stack) + 1);
          }
        } else {
          maxPrev = Math.max(maxPrev, getDepth(req, stack) + 1);
        }
      }
      depthMemo.set(id, maxPrev);
      return maxPrev;
    };

    const columns = new Map<number, MissionNode[]>();
    for (const node of mission.nodes) {
      const col = getDepth(node.id);
      const list = columns.get(col) ?? [];
      list.push(node);
      columns.set(col, list);
    }

    const colKeys = Array.from(columns.keys()).sort((a, b) => a - b);
    const colWidth = 180;
    const nodeW = 150;
    const nodeH = 62;
    const width = Math.max(740, colKeys.length * colWidth + 60);
    const maxRows = Math.max(1, ...Array.from(columns.values()).map((c) => c.length));
    const height = Math.max(240, maxRows * 90 + 44);

    const positioned: Array<{ node: MissionNode; x: number; y: number; w: number; h: number }> = [];
    const posMap = new Map<string, { x: number; y: number }>();

    colKeys.forEach((col, ci) => {
      const list = columns.get(col) ?? [];
      const spacing = height / (list.length + 1);
      list.forEach((node, ri) => {
        const x = 28 + ci * colWidth;
        const y = spacing * (ri + 1) - nodeH * 0.5;
        positioned.push({ node, x, y, w: nodeW, h: nodeH });
        posMap.set(node.id, { x, y });
      });
    });

    const edges: Array<{ x1: number; y1: number; x2: number; y2: number; dashed: boolean }> = [];
    for (const node of mission.nodes) {
      const to = posMap.get(node.id);
      if (!to) continue;
      for (const req of node.requires) {
        if (req.startsWith('route:')) {
          const group = req.slice(6);
          for (const alt of mission.nodes.filter((m) => m.alternativeGroup === group)) {
            const from = posMap.get(alt.id);
            if (from) {
              edges.push({
                x1: from.x + nodeW,
                y1: from.y + nodeH * 0.5,
                x2: to.x,
                y2: to.y + nodeH * 0.5,
                dashed: true,
              });
            }
          }
        } else {
          const from = posMap.get(req);
          if (from) {
            edges.push({
              x1: from.x + nodeW,
              y1: from.y + nodeH * 0.5,
              x2: to.x,
              y2: to.y + nodeH * 0.5,
              dashed: false,
            });
          }
        }
      }
    }

    return { nodes: positioned, edges, width, height };
  }, [mission]);

  if (!open) return null;

  const handleGenerateClick = () => {
    const parsedSeed = customSeedInput.trim() ? Number.parseInt(customSeedInput.trim(), 10) : undefined;
    const validSeed = parsedSeed !== undefined && Number.isFinite(parsedSeed) ? parsedSeed : undefined;
    onRegenerate(validSeed, selectedBiome === 'auto' ? undefined : selectedBiome);
  };

  const styleLabel = ARCHITECTURAL_STYLES[architecturalStyle]?.label ?? architecturalStyle;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/82 p-4 font-mono text-zinc-100">
      <div className="flex max-h-[92vh] w-full max-w-5xl flex-col overflow-hidden border border-zinc-700 bg-zinc-950 shadow-2xl">
        {/* Header Bar */}
        <div className="flex items-center justify-between border-b border-zinc-800 px-5 py-3.5">
          <div className="flex items-center gap-3">
            <GitBranch className="h-4 w-4 text-amber-400" />
            <div>
              <h2 className="text-sm font-semibold tracking-wider text-zinc-100 uppercase">
                Procedural Mission Graph &amp; Validation Console
              </h2>
              <p className="text-[11px] text-zinc-400">
                {ALL_OBJECTIVE_FAMILIES.length} Objective Families · 15 Modifiers · {PART1_ENVIRONMENT_LIBRARY.length} Library Environments · Play-Simulation Verified
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="flex items-center gap-1.5 border border-zinc-700 bg-zinc-900 px-3 py-1.5 text-xs text-zinc-300 transition hover:border-zinc-500 hover:text-white cursor-pointer"
          >
            <X className="h-3.5 w-3.5" /> Close [M]
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-5 space-y-5">
          {/* Live Generator Controls */}
          <div className="flex flex-wrap items-end gap-3 border border-zinc-800 bg-zinc-900/60 p-3.5">
            <div className="flex flex-col gap-1">
              <label className="text-[10px] uppercase tracking-wider text-zinc-400">
                Target Environment ({PART1_ENVIRONMENT_LIBRARY.length} Library Sectors)
              </label>
              <select
                value={selectedBiome}
                onChange={(e) => setSelectedBiome(e.target.value as BiomeType | 'auto')}
                className="border border-zinc-700 bg-zinc-950 px-2.5 py-1.5 text-xs text-zinc-100 outline-none focus:border-amber-500"
              >
                <option value="auto">Auto (Procedural Rotation)</option>
                {PART1_ENVIRONMENT_LIBRARY.map((b) => (
                  <option key={b} value={b}>
                    {b.replace(/_/g, ' ').toUpperCase()}
                  </option>
                ))}
              </select>
            </div>

            <div className="flex flex-col gap-1">
              <label className="text-[10px] uppercase tracking-wider text-zinc-400">
                Deterministic Seed (optional)
              </label>
              <input
                type="text"
                value={customSeedInput}
                onChange={(e) => setCustomSeedInput(e.target.value)}
                placeholder={mission ? String(mission.seed) : 'Random'}
                className="w-36 border border-zinc-700 bg-zinc-950 px-2.5 py-1.5 text-xs text-zinc-100 outline-none focus:border-amber-500"
              />
            </div>

            <button
              type="button"
              onClick={handleGenerateClick}
              className="flex items-center gap-2 border border-amber-500/70 bg-amber-500/15 px-4 py-1.5 text-xs font-semibold text-amber-200 transition hover:bg-amber-500/25 cursor-pointer"
            >
              <RefreshCw className="h-3.5 w-3.5" />
              Generate &amp; Launch Validated Sector
            </button>
          </div>

          {!mission ? (
            <div className="border border-zinc-800 bg-zinc-900/40 p-6 text-center text-xs text-zinc-400">
              No active procedural mission in this mode. Click{' '}
              <strong className="text-amber-300">Generate &amp; Launch Validated Sector</strong> above to enter Endless Expedition.
            </div>
          ) : (
            <>
              {/* Mission Metadata Strip */}
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                <div className="border border-zinc-800 bg-zinc-900/50 p-3">
                  <div className="text-[10px] uppercase text-zinc-500">Mission Codename</div>
                  <div className="mt-0.5 text-xs font-semibold text-amber-300">{mission.title}</div>
                  <div className="text-[10px] text-zinc-400">{mission.category} · {mission.sectorCode}</div>
                </div>
                <div className="border border-zinc-800 bg-zinc-900/50 p-3">
                  <div className="text-[10px] uppercase text-zinc-500">Architecture</div>
                  <div className="mt-0.5 text-xs font-semibold text-zinc-100">
                    {mission.biome.replace(/_/g, ' ').toUpperCase()}
                  </div>
                  <div className="text-[10px] text-zinc-400">{styleLabel}</div>
                </div>
                <div className="border border-zinc-800 bg-zinc-900/50 p-3">
                  <div className="text-[10px] uppercase text-zinc-500">Seed &amp; Region</div>
                  <div className="mt-0.5 text-xs font-semibold text-zinc-100">
                    #{mission.seed} · ~{mission.estimatedMinutes}m
                  </div>
                  <div className="text-[10px] text-zinc-400">{mission.regionName}</div>
                </div>
                <div className="border border-zinc-800 bg-zinc-900/50 p-3">
                  <div className="text-[10px] uppercase text-zinc-500">Validation Engine</div>
                  <div className="mt-0.5 flex items-center gap-1.5 text-xs font-semibold text-emerald-400">
                    {mission.validation.valid ? (
                      <>
                        <CheckCircle2 className="h-3.5 w-3.5" /> PASSED ({mission.validation.reachableCellCount}/{mission.validation.totalCellCount} rooms)
                      </>
                    ) : (
                      <>
                        <AlertTriangle className="h-3.5 w-3.5 text-red-400" /> FAILED
                      </>
                    )}
                  </div>
                  <div className="text-[10px] text-zinc-400">
                    Alt Branches: {mission.validation.alternativeBranchCount} · Attempts: {mission.validation.attempts}
                  </div>
                </div>
              </div>

              {/* Active Mission Modifiers Strip */}
              {mission.modifiers && mission.modifiers.length > 0 && (
                <div className="border border-zinc-800 bg-zinc-900/50 p-3 space-y-2">
                  <div className="text-[10px] font-semibold uppercase tracking-wider text-amber-300">
                    Active Mission Modifiers ({mission.modifiers.length})
                  </div>
                  <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3">
                    {mission.modifiers.map((mod) => (
                      <div key={mod.id} className="border border-zinc-800 bg-zinc-950 p-2">
                        <div className="flex items-center justify-between text-[11px]">
                          <span className="font-semibold text-zinc-100">{mod.label}</span>
                          <span
                            className={
                              mod.severity === 'extreme'
                                ? 'text-red-400'
                                : mod.severity === 'high'
                                  ? 'text-amber-300'
                                  : 'text-sky-300'
                            }
                          >
                            {mod.severity.toUpperCase()}
                          </span>
                        </div>
                        <p className="mt-0.5 text-[10px] text-zinc-400">{mod.effectSummary}</p>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* Interactive SVG Dependency Graph */}
              <div className="border border-zinc-800 bg-black/70 p-3">
                <div className="mb-2 flex items-center justify-between text-[11px] text-zinc-400">
                  <span className="uppercase tracking-wider text-zinc-300">
                    Mission Objective Dependency Graph (DAG)
                  </span>
                  <span>
                    Solid = Prerequisite · Dashed = Alternative Route (Either satisfies unlock)
                  </span>
                </div>
                <div className="overflow-x-auto">
                  <svg width={graphLayout.width} height={graphLayout.height} className="block min-w-full">
                    <defs>
                      <marker
                        id="arrow-solid"
                        viewBox="0 0 10 10"
                        refX="8"
                        refY="5"
                        markerWidth="6"
                        markerHeight="6"
                        orient="auto-start-reverse"
                      >
                        <path d="M 0 1 L 10 5 L 0 9 z" fill="#71717a" />
                      </marker>
                      <marker
                        id="arrow-alt"
                        viewBox="0 0 10 10"
                        refX="8"
                        refY="5"
                        markerWidth="6"
                        markerHeight="6"
                        orient="auto-start-reverse"
                      >
                        <path d="M 0 1 L 10 5 L 0 9 z" fill="#38bdf8" />
                      </marker>
                    </defs>

                    {graphLayout.edges.map((e, idx) => (
                      <line
                        key={idx}
                        x1={e.x1}
                        y1={e.y1}
                        x2={e.x2 - 4}
                        y2={e.y2}
                        stroke={e.dashed ? '#38bdf8' : '#71717a'}
                        strokeWidth={e.dashed ? 1.5 : 1.75}
                        strokeDasharray={e.dashed ? '5 4' : undefined}
                        markerEnd={e.dashed ? 'url(#arrow-alt)' : 'url(#arrow-solid)'}
                      />
                    ))}

                    {graphLayout.nodes.map(({ node, x, y, w, h }) => {
                      const st = getNodeColors(node);
                      return (
                        <g key={node.id} transform={`translate(${x},${y})`}>
                          <rect
                            width={w}
                            height={h}
                            rx={3}
                            fill={st.fill}
                            stroke={node.optional ? '#22d3ee' : st.stroke}
                            strokeWidth={node.active ? 2 : 1.25}
                          />
                          <text x={8} y={16} fill={st.text} fontSize={10} fontWeight={700}>
                            {node.title.slice(0, 21)}
                          </text>
                          <text x={8} y={31} fill="#9ca3af" fontSize={9}>
                            {node.family.toUpperCase()} · ({node.dx},{node.dz})
                          </text>
                          <text x={8} y={46} fill={node.optional ? '#67e8f9' : '#d4d4d8'} fontSize={8.5}>
                            {node.optional ? 'OPTIONAL' : st.label}
                            {node.alternativeGroup ? ' · ALT ROUTE' : ''}
                            {node.puzzleCode ? ` · CODE ${node.puzzleCode}` : ''}
                          </text>
                        </g>
                      );
                    })}
                  </svg>
                </div>
              </div>

              {/* Coupled Environmental Systems & Validation Details */}
              <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
                <div className="border border-zinc-800 bg-zinc-900/50 p-3.5">
                  <div className="mb-2 text-[11px] font-semibold uppercase tracking-wider text-zinc-300">
                    Coupled Environmental Simulation State
                  </div>
                  <div className="grid grid-cols-2 gap-2 text-xs">
                    <div className="flex items-center gap-2 text-zinc-300">
                      <Zap className="h-3.5 w-3.5 text-amber-400" />
                      Power:{' '}
                      <strong className={envSystems.powerOnline ? 'text-emerald-400' : 'text-red-400'}>
                        {envSystems.powerOnline ? 'ONLINE' : 'OUTAGE'}
                      </strong>
                    </div>
                    <div className="flex items-center gap-2 text-zinc-300">
                      <Droplets className="h-3.5 w-3.5 text-cyan-400" />
                      Water: <strong>{envSystems.waterLevelM.toFixed(2)}m</strong> (
                      {envSystems.pumpsRunning ? 'Draining' : envSystems.waterFlooded ? 'Flooded' : 'Dry'})
                    </div>
                    <div className="flex items-center gap-2 text-zinc-300">
                      <Wind className="h-3.5 w-3.5 text-emerald-300" />
                      Air Quality: <strong>{envSystems.airQualityPct}%</strong>
                    </div>
                    <div className="flex items-center gap-2 text-zinc-300">
                      <Shield className="h-3.5 w-3.5 text-sky-400" />
                      Security: <strong>{envSystems.securityActive ? 'ARMED' : 'BYPASSED'}</strong>
                    </div>
                    <div className="flex items-center gap-2 text-zinc-300">
                      <Cpu className="h-3.5 w-3.5 text-purple-300" />
                      Barricades: <strong>{envSystems.barricadesActive}</strong> · Distraction:{' '}
                      <strong>{envSystems.machineryDistractionSec}s</strong>
                    </div>
                  </div>
                </div>

                <div className="border border-zinc-800 bg-zinc-900/50 p-3.5">
                  <div className="mb-2 text-[11px] font-semibold uppercase tracking-wider text-zinc-300">
                    Mission Validation Checklist
                  </div>
                  <ul className="space-y-1 text-[11px] text-zinc-300">
                    {mission.validation.checks.map((c, idx) => (
                      <li key={idx} className={c.passed ? 'text-zinc-300' : 'text-red-400'}>
                        {c.passed ? '✓' : '✗'} <strong>{c.name}:</strong> {c.detail}
                      </li>
                    ))}
                  </ul>
                </div>
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
};
