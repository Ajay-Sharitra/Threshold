import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Activity,
  Brain,
  Camera,
  Download,
  Ear,
  Eye,
  FastForward,
  FolderOpen,
  Image as ImageIcon,
  Layers,
  Pause,
  Play,
  Radio,
  ShieldAlert,
  Sparkles,
  Terminal,
  Trash2,
  UserRoundSearch,
  Volume2,
  X,
  Zap,
} from 'lucide-react';
import {
  AiDifficulty,
  AiMindTelemetry,
  AiOverrideCommand,
  AiPersonalityId,
  AiPovCameraMode,
  BiomeType,
  HudSnapshot,
  ViewportRect,
} from '../engine/types';
import { AI_PERSONALITY_META } from '../engine/gameModes';
import { CELL_SIZE } from '../engine/worldGenerator';

interface AiMindVisualizerProps {
  telemetry: AiMindTelemetry | null;
  hud: HudSnapshot;
  autoWalk: boolean;
  povMode: AiPovCameraMode;
  onChangePovMode: (mode: AiPovCameraMode) => void;
  onUpdateViewports: (aiPov: ViewportRect | null, subjectCam: ViewportRect | null) => void;
  onClose: () => void;
  onOverride: (cmd: AiOverrideCommand) => { accepted: boolean; message: string };
  onGrantMemoryFolder: () => void;
  onExportAiMemory: () => void;
}

type MapClickMode = 'rewrite_cell' | 'relocate_enemy';
type ConsoleTab = 'perception' | 'evolution' | 'director' | 'mission' | 'controls';

interface ConsoleLogLine {
  id: number;
  kind: 'cmd' | 'ok' | 'resist' | 'info';
  text: string;
}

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
  hospital: '#1b2b2b',
  metro: '#1f232a',
  airport: '#1b2330',
  industrial: '#2b2019',
  hotel: '#2c191d',
  bunker: '#1f251d',
  office: '#20262e',
  cavern: '#181e24',
  apartments: '#28231d',
  fracture: '#281533',
  research: '#142c33',
  parking: '#242528',
  water_treatment: '#112a2e',
  warehouse: '#2b2218',
  theme_park: '#2e1628',
};

const PERSONALITY_LIST = Object.keys(AI_PERSONALITY_META) as AiPersonalityId[];

const POV_MODE_LABELS: Record<AiPovCameraMode, string> = {
  entity_eyes: 'ENTITY EYES',
  ambush_cam: 'AMBUSH CAM',
  overwatch: 'OVERWATCH',
};

function formatSec(sec: number): string {
  const m = Math.floor(sec / 60);
  const s = Math.floor(sec % 60);
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

export const AiMindVisualizer: React.FC<AiMindVisualizerProps> = ({
  telemetry,
  hud,
  autoWalk,
  povMode,
  onChangePovMode,
  onUpdateViewports,
  onClose,
  onOverride,
  onGrantMemoryFolder,
  onExportAiMemory,
}) => {
  const aiPovSlotRef = useRef<HTMLDivElement | null>(null);
  const subjectCamSlotRef = useRef<HTMLDivElement | null>(null);
  const mapCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const netCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const cliScrollRef = useRef<HTMLDivElement | null>(null);

  const [activeTab, setActiveTab] = useState<ConsoleTab>('perception');
  const [mapMode, setMapMode] = useState<MapClickMode>('rewrite_cell');
  const [feedback, setFeedback] = useState<{
    accepted: boolean;
    message: string;
    seq: number;
  } | null>(null);
  const [nameDraft, setNameDraft] = useState<string>(telemetry?.playerName ?? '');
  const [cliInput, setCliInput] = useState('');
  const [cliLog, setCliLog] = useState<ConsoleLogLine[]>([
    {
      id: 1,
      kind: 'info',
      text: 'PREDATOR-OS v7.0 · 12 Personalities · GOAP/BT · Multi-Floor NavMesh · Type "help" for directives.',
    },
  ]);

  const appendCli = useCallback((kind: ConsoleLogLine['kind'], text: string) => {
    setCliLog((prev) => [...prev.slice(-26), { id: Date.now() + Math.random(), kind, text }]);
  }, []);

  useEffect(() => {
    if (cliScrollRef.current) {
      cliScrollRef.current.scrollTop = cliScrollRef.current.scrollHeight;
    }
  }, [cliLog]);

  // Measure transparent WebGL cutouts and report exact screen rects to LiminalEngine for GPU scissor rendering
  const syncViewportRects = useCallback(() => {
    const povEl = aiPovSlotRef.current;
    const subEl = subjectCamSlotRef.current;
    const povR = povEl ? povEl.getBoundingClientRect() : null;
    const subR = subEl ? subEl.getBoundingClientRect() : null;

    onUpdateViewports(
      povR && povR.width > 20 && povR.height > 20
        ? { x: povR.left, y: povR.top, width: povR.width, height: povR.height }
        : null,
      subR && subR.width > 20 && subR.height > 20
        ? { x: subR.left, y: subR.top, width: subR.width, height: subR.height }
        : null,
    );
  }, [onUpdateViewports]);

  useEffect(() => {
    syncViewportRects();
    const raf = requestAnimationFrame(syncViewportRects);
    const ro = new ResizeObserver(syncViewportRects);
    if (aiPovSlotRef.current) ro.observe(aiPovSlotRef.current);
    if (subjectCamSlotRef.current) ro.observe(subjectCamSlotRef.current);
    window.addEventListener('resize', syncViewportRects);
    return () => {
      cancelAnimationFrame(raf);
      ro.disconnect();
      window.removeEventListener('resize', syncViewportRects);
      onUpdateViewports(null, null);
    };
  }, [syncViewportRects, onUpdateViewports]);

  useEffect(() => {
    if (telemetry?.playerName && !nameDraft) {
      setNameDraft(telemetry.playerName);
    }
  }, [telemetry?.playerName, nameDraft]);

  const sendCommand = useCallback(
    (cmd: AiOverrideCommand) => {
      const res = onOverride(cmd);
      setFeedback({
        accepted: res.accepted,
        message: res.message,
        seq: Date.now(),
      });
      appendCli(res.accepted ? 'ok' : 'resist', res.message);
    },
    [onOverride, appendCli],
  );

  const executeCliLine = (raw: string) => {
    const trimmed = raw.trim();
    if (!trimmed) return;
    appendCli('cmd', `> ${trimmed}`);
    const parts = trimmed.split(/\s+/);
    const verb = parts[0].toLowerCase();
    const arg = parts.slice(1).join(' ').toLowerCase();

    if (verb === 'help' || verb === '?') {
      appendCli(
        'info',
        'CMDS: event <visual|audio|architectural|entity> | personality <watcher|hunter|manipulator|trapper|mimic|architect|opportunist|patient|territorial|stalker|adaptive|predator_prime> | difficulty <forgiving|adaptive|relentless|nightmare> | pause | resume | diag | blackout | ambush | seal | fold | invert | resetmem | clear',
      );
      return;
    }
    if (verb === 'event' && (['visual', 'audio', 'architectural', 'entity'] as string[]).includes(arg)) {
      sendCommand({
        type: 'trigger_test_event',
        category: arg as 'visual' | 'audio' | 'architectural' | 'entity',
      });
      return;
    }
    if (verb === 'pause') {
      sendCommand({ type: 'pause_director', paused: true });
      return;
    }
    if (verb === 'resume') {
      sendCommand({ type: 'pause_director', paused: false });
      return;
    }
    if (verb === 'invert' || verb === 'gravity') {
      sendCommand({ type: 'gravity_invert' });
      return;
    }
    if (verb === 'diag' || verb === 'diagnostics') {
      sendCommand({ type: 'toggle_diagnostics', enabled: !(telemetry?.diagnosticMode ?? false) });
      return;
    }
    if (verb === 'resetmem') {
      sendCommand({ type: 'reset_ai_memory' });
      return;
    }
    if (verb === 'personality' && PERSONALITY_LIST.includes(arg as AiPersonalityId)) {
      sendCommand({ type: 'set_personality', personality: arg as AiPersonalityId });
      return;
    }
    if (
      verb === 'difficulty' &&
      (['forgiving', 'adaptive', 'relentless', 'nightmare'] as string[]).includes(arg)
    ) {
      sendCommand({ type: 'set_difficulty', difficulty: arg as AiDifficulty });
      return;
    }
    if (verb === 'blackout') {
      sendCommand({ type: 'blackout_circuit' });
      return;
    }
    if (verb === 'ambush') {
      sendCommand({ type: 'force_ambush', behind: arg !== 'ahead' });
      return;
    }
    if (verb === 'seal') {
      sendCommand({ type: 'seal_predicted' });
      return;
    }
    if (verb === 'fold') {
      sendCommand({ type: 'non_euclid_fold' });
      return;
    }
    if (verb === 'project' || verb === 'vault') {
      sendCommand({ type: 'project_memory_artifact' });
      return;
    }
    if (verb === 'clear') {
      setCliLog([]);
      return;
    }
    if (verb === 'pov') {
      if (arg === 'eyes' || arg === 'entity') {
        onChangePovMode('entity_eyes');
        appendCli('ok', 'OPTICAL FEED → ENTITY EYES');
        return;
      }
      if (arg === 'ambush') {
        onChangePovMode('ambush_cam');
        appendCli('ok', 'OPTICAL FEED → AMBUSH CAM');
        return;
      }
      if (arg === 'overwatch') {
        onChangePovMode('overwatch');
        appendCli('ok', 'OPTICAL FEED → OVERWATCH');
        return;
      }
    }
    appendCli('resist', `UNKNOWN DIRECTIVE "${trimmed}" — type "help".`);
  };

  // Draw Live Top-Down Tactical Perception & Multi-Floor A* Nav Canvas
  useEffect(() => {
    const canvas = mapCanvasRef.current;
    if (!canvas || !telemetry) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const size = 280;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    if (canvas.width !== size * dpr || canvas.height !== size * dpr) {
      canvas.width = size * dpr;
      canvas.height = size * dpr;
    }
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    const gridSpan = 9;
    const pad = 8;
    const cellPx = (size - pad * 2) / gridSpan;
    const pcx = telemetry.playerCellX;
    const pcz = telemetry.playerCellZ;

    const worldToCanvas = (wx: number, wz: number): [number, number] => {
      const gx = wx / CELL_SIZE - (pcx - 4) + 0.5;
      const gz = wz / CELL_SIZE - (pcz - 4) + 0.5;
      return [pad + gx * cellPx, pad + gz * cellPx];
    };

    ctx.fillStyle = '#07090d';
    ctx.fillRect(0, 0, size, size);

    ctx.strokeStyle = 'rgba(148,163,184,0.08)';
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

    const pulse = 0.5 + 0.5 * Math.sin(telemetry.timestampSec * 7.2);

    // Architectural Cells & Walls
    for (const c of telemetry.cells) {
      const col = c.cx - (pcx - 4);
      const row = c.cz - (pcz - 4);
      if (col < 0 || col >= gridSpan || row < 0 || row >= gridSpan) continue;

      const x0 = pad + col * cellPx;
      const y0 = pad + row * cellPx;

      ctx.fillStyle = BIOME_MAP_FILL[c.biome] ?? '#181b22';
      ctx.fillRect(x0 + 1, y0 + 1, cellPx - 2, cellPx - 2);

      if (c.corrupted) {
        ctx.fillStyle = 'rgba(220, 48, 48, 0.22)';
        ctx.fillRect(x0 + 1, y0 + 1, cellPx - 2, cellPx - 2);
      }

      if (c.mutatedAgoSec !== undefined && c.mutatedAgoSec < 18) {
        const fade = Math.max(0.15, 1 - c.mutatedAgoSec / 18);
        ctx.strokeStyle = `rgba(251, 191, 36, ${fade * (0.55 + pulse * 0.45)})`;
        ctx.lineWidth = 1.6;
        ctx.strokeRect(x0 + 2.5, y0 + 2.5, cellPx - 5, cellPx - 5);
      }

      ctx.strokeStyle = c.corrupted ? '#f87171' : '#8b95a8';
      ctx.lineWidth = 1.8;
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

    // Guarded Chokepoint Marker (Trapper / Guard state)
    if (telemetry.guardedCell) {
      const gCol = telemetry.guardedCell.cx - (pcx - 4);
      const gRow = telemetry.guardedCell.cz - (pcz - 4);
      if (gCol >= 0 && gCol < gridSpan && gRow >= 0 && gRow < gridSpan) {
        const gx = pad + (gCol + 0.5) * cellPx;
        const gy = pad + (gRow + 0.5) * cellPx;
        ctx.strokeStyle = '#fb923c';
        ctx.lineWidth = 1.6;
        ctx.strokeRect(gx - 7, gy - 7, 14, 14);
      }
    }

    // Active Acoustic Event Sonar Rings (occluded hearing)
    for (const ev of telemetry.soundEvents ?? []) {
      const [sx, sy] = worldToCanvas(ev.position.x, ev.position.z);
      const radiusPx = Math.min(cellPx * 3.0, (ev.radiusM / CELL_SIZE) * cellPx * 0.62);
      ctx.save();
      ctx.strokeStyle = ev.suspiciousDecoy
        ? 'rgba(192, 132, 252, 0.72)'
        : 'rgba(250, 204, 21, 0.72)';
      ctx.lineWidth = 1.3;
      ctx.beginPath();
      ctx.arc(sx, sy, Math.max(4, radiusPx * (0.55 + pulse * 0.45)), 0, Math.PI * 2);
      ctx.stroke();
      ctx.fillStyle = ev.suspiciousDecoy ? '#c084fc' : '#facc15';
      ctx.beginPath();
      ctx.arc(sx, sy, 2.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    // NavMesh Connectivity & Off-Mesh Links (doors, stairs, elevators, blocked edges)
    if (telemetry.navMesh?.roomLinks && telemetry.navMesh.roomLinks.length > 0) {
      ctx.save();
      ctx.lineWidth = 1.1;
      for (const link of telemetry.navMesh.roomLinks) {
        const c1 = link.fromCx - (pcx - 4);
        const r1 = link.fromCz - (pcz - 4);
        const c2 = link.toCx - (pcx - 4);
        const r2 = link.toCz - (pcz - 4);
        if (
          c1 < -1 || c1 > gridSpan || r1 < -1 || r1 > gridSpan ||
          c2 < -1 || c2 > gridSpan || r2 < -1 || r2 > gridSpan
        ) {
          continue;
        }
        const x1 = pad + (c1 + 0.5) * cellPx;
        const y1 = pad + (r1 + 0.5) * cellPx;
        const x2 = pad + (c2 + 0.5) * cellPx;
        const y2 = pad + (r2 + 0.5) * cellPx;
        ctx.strokeStyle =
          link.kind === 'blocked'
            ? 'rgba(239, 68, 68, 0.55)'
            : link.kind === 'stair' || link.kind === 'elevator'
              ? 'rgba(56, 189, 248, 0.65)'
              : 'rgba(148, 163, 184, 0.16)';
        ctx.beginPath();
        ctx.moveTo(x1, y1);
        ctx.lineTo(x2, y2);
        ctx.stroke();
      }
      ctx.restore();
    }

    // Alternate Flanking Route (NavMesh secondary A* path)
    if (telemetry.navMesh?.alternatePath && telemetry.navMesh.alternatePath.length > 1) {
      ctx.save();
      ctx.setLineDash([2, 3]);
      ctx.strokeStyle = 'rgba(192, 132, 252, 0.72)';
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      telemetry.navMesh.alternatePath.forEach((wp, idx) => {
        const [wx, wy] = worldToCanvas(wp.x, wp.z);
        if (idx === 0) ctx.moveTo(wx, wy);
        else ctx.lineTo(wx, wy);
      });
      ctx.stroke();
      ctx.restore();
    }

    // Real A* Multi-Floor Navigation Path
    if (telemetry.navPath && telemetry.navPath.length > 0) {
      const [ex0, ey0] = worldToCanvas(telemetry.enemyX, telemetry.enemyZ);
      ctx.save();
      ctx.setLineDash([3, 2]);
      ctx.strokeStyle = '#34d399';
      ctx.lineWidth = 1.8;
      ctx.beginPath();
      ctx.moveTo(ex0, ey0);
      for (const wp of telemetry.navPath) {
        const [wx, wy] = worldToCanvas(wp.x, wp.z);
        ctx.lineTo(wx, wy);
      }
      ctx.stroke();
      ctx.fillStyle = '#34d399';
      for (const wp of telemetry.navPath) {
        const [wx, wy] = worldToCanvas(wp.x, wp.z);
        ctx.beginPath();
        ctx.arc(wx, wy, 2.1, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }

    // Non-Omniscient Predator Belief Position (Confirmed vs Uncertain)
    const belief = telemetry.perception?.lastConfirmedPos ?? telemetry.perception?.strategicTarget;
    if (belief && telemetry.perception.beliefConfidencePct > 8) {
      const bCol = belief.cellX - (pcx - 4);
      const bRow = belief.cellZ - (pcz - 4);
      if (bCol >= 0 && bCol < gridSpan && bRow >= 0 && bRow < gridSpan) {
        const bx = pad + (bCol + 0.5) * cellPx;
        const by = pad + (bRow + 0.5) * cellPx;
        ctx.save();
        ctx.strokeStyle = telemetry.perception.hasConfirmedSighting ? '#ef4444' : '#f59e0b';
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.arc(bx, by, cellPx * 0.34, 0, Math.PI * 2);
        ctx.moveTo(bx - 6, by);
        ctx.lineTo(bx + 6, by);
        ctx.moveTo(bx, by - 6);
        ctx.lineTo(bx, by + 6);
        ctx.stroke();
        ctx.restore();
      }
    }

    // Player trail
    if (telemetry.playerTrail.length > 1) {
      ctx.strokeStyle = 'rgba(56, 189, 248, 0.48)';
      ctx.lineWidth = 1.3;
      ctx.beginPath();
      telemetry.playerTrail.forEach((pt, i) => {
        const [tx, ty] = worldToCanvas(pt.x, pt.z);
        if (i === 0) ctx.moveTo(tx, ty);
        else ctx.lineTo(tx, ty);
      });
      ctx.stroke();
    }

    // Predator Entity + Real 108° Vision Cone + Hearing Radius
    const [ex, ey] = worldToCanvas(telemetry.enemyX, telemetry.enemyZ);
    const clampedEx = Math.max(pad + 6, Math.min(size - pad - 6, ex));
    const clampedEy = Math.max(pad + 6, Math.min(size - pad - 6, ey));

    const predatorAngle = Math.atan2(Math.cos(telemetry.enemyYaw), Math.sin(telemetry.enemyYaw));
    const halfFovRad = ((telemetry.perception?.visionFovDeg ?? 108) * 0.5 * Math.PI) / 180;
    const visionRadiusPx = Math.min(
      cellPx * 3.4,
      ((telemetry.perception?.visionRangeM ?? 18) / CELL_SIZE) * cellPx,
    );

    ctx.save();
    ctx.translate(clampedEx, clampedEy);
    ctx.fillStyle = telemetry.perception?.hasConfirmedSighting
      ? 'rgba(239, 68, 68, 0.24)'
      : 'rgba(245, 158, 11, 0.14)';
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.arc(0, 0, visionRadiusPx, predatorAngle - halfFovRad, predatorAngle + halfFovRad);
    ctx.closePath();
    ctx.fill();

    if (telemetry.diagnosticMode) {
      const hearPx = Math.min(
        cellPx * 3.9,
        ((telemetry.perception?.hearingRangeM ?? 24) / CELL_SIZE) * cellPx,
      );
      ctx.strokeStyle = 'rgba(250, 204, 21, 0.28)';
      ctx.lineWidth = 1;
      ctx.setLineDash([2, 3]);
      ctx.beginPath();
      ctx.arc(0, 0, hearPx, 0, Math.PI * 2);
      ctx.stroke();
      ctx.setLineDash([]);
    }

    ctx.strokeStyle = telemetry.enemyVisible ? '#ff3b3b' : '#f97316';
    ctx.fillStyle = telemetry.enemyVisible ? '#ff3b3b' : 'rgba(249, 115, 22, 0.45)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(0, -6);
    ctx.lineTo(6, 0);
    ctx.lineTo(0, 6);
    ctx.lineTo(-6, 0);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.restore();

    // Player Marker + Vision Cone
    const [px, py] = worldToCanvas(telemetry.playerX, telemetry.playerZ);
    const lookX = -Math.sin(telemetry.playerYaw);
    const lookZ = -Math.cos(telemetry.playerYaw);
    const lookAngle = Math.atan2(lookZ, lookX);

    ctx.save();
    ctx.translate(px, py);
    ctx.fillStyle = 'rgba(56, 189, 248, 0.18)';
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.arc(0, 0, cellPx * 1.25, lookAngle - 0.5, lookAngle + 0.5);
    ctx.closePath();
    ctx.fill();

    ctx.rotate(lookAngle);
    ctx.fillStyle = '#38bdf8';
    ctx.beginPath();
    ctx.moveTo(6, 0);
    ctx.lineTo(-4, -3.6);
    ctx.lineTo(-2.2, 0);
    ctx.lineTo(-4, 3.6);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }, [telemetry]);

  // Draw Live Scratch RNN Activations when Evolution tab is active
  useEffect(() => {
    const canvas = netCanvasRef.current;
    if (!canvas || !telemetry || activeTab !== 'evolution') return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const w = 300;
    const h = 104;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    if (canvas.width !== w * dpr || canvas.height !== h * dpr) {
      canvas.width = w * dpr;
      canvas.height = h * dpr;
    }
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.fillStyle = '#07090d';
    ctx.fillRect(0, 0, w, h);

    const layers = [
      { vals: telemetry.nnInputs.slice(0, 14), x: 24, label: 'IN 14' },
      { vals: telemetry.nnHidden.filter((_, i) => i % 2 === 0), x: 108, label: 'RNN 24' },
      { vals: telemetry.nnMlp.filter((_, i) => i % 2 === 0), x: 192, label: 'MLP 16' },
      { vals: telemetry.nnProbs, x: 274, label: 'OUT 5' },
    ];

    const coords = layers.map((layer) => {
      const n = Math.max(1, layer.vals.length);
      const top = 12;
      const bottom = h - 16;
      return layer.vals.map((v, idx) => ({
        x: layer.x,
        y: n === 1 ? (top + bottom) * 0.5 : top + (idx / (n - 1)) * (bottom - top),
        v,
      }));
    });

    for (let l = 0; l < coords.length - 1; l++) {
      const src = coords[l];
      const dst = coords[l + 1];
      for (let i = 0; i < src.length; i++) {
        for (let j = 0; j < dst.length; j++) {
          const strength = Math.abs(src[i].v * dst[j].v);
          if (strength < 0.1) continue;
          const alpha = Math.min(0.6, strength * 0.8);
          ctx.strokeStyle =
            src[i].v * dst[j].v >= 0
              ? `rgba(192, 132, 252, ${alpha})`
              : `rgba(248, 113, 113, ${alpha})`;
          ctx.lineWidth = Math.min(1.4, 0.45 + strength * 1.1);
          ctx.beginPath();
          ctx.moveTo(src[i].x, src[i].y);
          ctx.lineTo(dst[j].x, dst[j].y);
          ctx.stroke();
        }
      }
    }

    coords.forEach((layerNodes, lIdx) => {
      for (const node of layerNodes) {
        const mag = Math.min(1, Math.abs(node.v));
        const r = lIdx === 3 ? 3.8 : 2.5 + mag * 1.1;
        ctx.fillStyle =
          lIdx === 3
            ? `rgba(192, 132, 252, ${0.28 + mag * 0.72})`
            : node.v >= 0
              ? `rgba(56, 189, 248, ${0.28 + mag * 0.72})`
              : `rgba(248, 113, 113, ${0.28 + mag * 0.72})`;
        ctx.beginPath();
        ctx.arc(node.x, node.y, r, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.fillStyle = 'rgba(180,192,210,0.55)';
      ctx.font = '9px monospace';
      ctx.textAlign = 'center';
      ctx.fillText(layers[lIdx].label, layers[lIdx].x, h - 3);
    });
    ctx.textAlign = 'left';
  }, [telemetry, activeTab]);

  const handleMapClick = (e: React.MouseEvent<HTMLCanvasElement>) => {
    if (!telemetry || !mapCanvasRef.current) return;
    const rect = mapCanvasRef.current.getBoundingClientRect();
    const rx = ((e.clientX - rect.left) / rect.width) * 280;
    const ry = ((e.clientY - rect.top) / rect.height) * 280;
    const pad = 8;
    const cellPx = (280 - pad * 2) / 9;
    const col = Math.floor((rx - pad) / cellPx);
    const row = Math.floor((ry - pad) / cellPx);
    if (col < 0 || col >= 9 || row < 0 || row >= 9) return;

    const targetCx = telemetry.playerCellX - 4 + col;
    const targetCz = telemetry.playerCellZ - 4 + row;
    sendCommand({ type: mapMode, cellX: targetCx, cellZ: targetCz });
  };

  if (!telemetry) return null;

  const perc = telemetry.perception;
  const evol = telemetry.evolution;
  const beliefLabel = perc.hasConfirmedSighting
    ? 'CONFIRMED SIGHTING'
    : perc.beliefConfidencePct > 15
      ? perc.beliefState.replace(/_/g, ' ')
      : 'NO CONTACT';

  return (
    <section
      aria-label="Autonomous Predator AI Operations & Diagnostics Console"
      className="fixed inset-0 z-30 flex flex-col bg-transparent text-[#e5e2d9] select-none"
    >
      {/* OPAQUE TOP OPERATIONS HEADER */}
      <header className="flex flex-wrap items-center justify-between gap-3 border-b border-[#22262f] bg-[#07080a] px-4 py-2.5">
        <div className="flex items-center gap-3 min-w-0">
          <Brain className="h-4 w-4 text-[#d6b87a] shrink-0" />
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-3 font-mono-tech text-xs tracking-wider text-[#e5e2d9]">
              <span className="font-display font-semibold uppercase tracking-[0.1em]">
                PREDATOR OPERATIONS CONSOLE
              </span>
              <span className="text-[#d96b6b]">FSM: {telemetry.fsmState}</span>
              <span className="text-[#9ec5d8]">ANIM: {telemetry.animationState.toUpperCase()}</span>
              <span className="text-[#989b9f] tabular-nums">
                {hud.biomeLabel.toUpperCase()} · SEED {telemetry.worldSeed}
              </span>
              {autoWalk && <span className="text-[#d6b87a] text-[11px]">AUTO-WALK</span>}
            </div>
            <div className="flex flex-wrap items-center gap-3 font-mono-tech text-[11px] text-[#989b9f] truncate">
              <span className="text-[#d6b87a]">{telemetry.personalityLabel}</span>
              <span className="text-[#e5e2d9]">GOAL: {telemetry.currentGoal.toUpperCase()}</span>
              <span className="tabular-nums">
                DIRECTOR: {telemetry.directorStage} ({telemetry.directorTensionPct}%)
              </span>
              <span className="tabular-nums text-[#989b9f]">
                {telemetry.fps} FPS · DRS {telemetry.renderScalePct}%
              </span>
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-1.5 shrink-0">
          <button
            type="button"
            onClick={() =>
              sendCommand({ type: 'pause_director', paused: !telemetry.directorPaused })
            }
            className={`flex items-center gap-1 border px-2 py-1 font-vhs text-[11px] cursor-pointer transition-colors ${
              telemetry.directorPaused
                ? 'border-amber-400/65 bg-amber-500/20 text-amber-200'
                : 'border-[#2c3445] bg-[#12161f] text-white/80 hover:bg-[#1a2230]'
            }`}
          >
            {telemetry.directorPaused ? <Play className="h-3 w-3" /> : <Pause className="h-3 w-3" />}
            <span>{telemetry.directorPaused ? 'Resume Director' : 'Pause Director'}</span>
          </button>

          <button
            type="button"
            onClick={() =>
              sendCommand({ type: 'toggle_diagnostics', enabled: !telemetry.diagnosticMode })
            }
            className={`flex items-center gap-1 border px-2 py-1 font-vhs text-[11px] cursor-pointer transition-colors ${
              telemetry.diagnosticMode
                ? 'border-sky-400/65 bg-sky-500/20 text-sky-200'
                : 'border-[#2c3445] bg-[#12161f] text-white/75 hover:bg-[#1a2230]'
            }`}
          >
            <Radio className="h-3 w-3" />
            <span>Overlay {telemetry.diagnosticMode ? 'ON' : 'OFF'}</span>
          </button>

          <button
            type="button"
            onClick={onClose}
            className="flex items-center gap-1.5 border border-[#343e4f] bg-[#12161f] px-3 py-1 font-vhs text-[11px] text-white hover:bg-[#1b2230] cursor-pointer"
            title="Return to First-Person View (V or Esc)"
          >
            <X className="h-3.5 w-3.5" />
            <span>Exit [V]</span>
          </button>
        </div>
      </header>

      {/* LIVE COMMAND FEEDBACK STRIP */}
      {feedback && (
        <div
          key={feedback.seq}
          className={`flex items-center gap-2 border-b px-4 py-1 font-vhs text-[11px] ${
            feedback.accepted
              ? 'border-emerald-500/35 bg-[#0a1d17] text-emerald-200'
              : 'border-red-500/45 bg-[#230b0f] text-red-200'
          }`}
        >
          <ShieldAlert className="h-3.5 w-3.5 shrink-0" />
          <span className="truncate">{feedback.message}</span>
        </div>
      )}

      {/* 3-COLUMN WORKSPACE */}
      <div className="flex-1 min-h-0 grid grid-cols-1 lg:grid-cols-[1.08fr_0.92fr_1.0fr]">
        {/* COLUMN 1: DUAL GPU-SCISSORED LIVE 3D FEEDS */}
        <div className="flex flex-col min-h-0 border-r border-[#252c38] bg-transparent">
          <div className="flex items-center justify-between gap-2 border-b border-[#252c38] bg-[#080a0e] px-3 py-1.5">
            <div className="flex items-center gap-2 font-vhs text-[11px] text-red-300">
              <Eye className="h-3.5 w-3.5 shrink-0" />
              <span>PREDATOR OPTICAL FEED · {POV_MODE_LABELS[povMode]}</span>
            </div>
            <div className="flex items-center gap-1">
              {(['entity_eyes', 'ambush_cam', 'overwatch'] as const).map((m) => (
                <button
                  key={m}
                  type="button"
                  onClick={() => onChangePovMode(m)}
                  className={`border px-2 py-0.5 font-vhs text-[10px] cursor-pointer transition-colors ${
                    povMode === m
                      ? 'border-red-400/70 bg-red-500/20 text-red-100'
                      : 'border-[#252c38] bg-[#0e1219] text-[#8d99ae] hover:text-white'
                  }`}
                >
                  {POV_MODE_LABELS[m]}
                </button>
              ))}
            </div>
          </div>

          <div
            ref={aiPovSlotRef}
            className="relative flex-[1.55] min-h-[210px] bg-transparent overflow-hidden"
          >
            <svg
              className="pointer-events-none absolute inset-0 h-full w-full"
              viewBox="0 0 100 100"
              preserveAspectRatio="none"
            >
              <path d="M 3 12 L 3 4 L 11 4" fill="none" stroke="rgba(248,113,113,0.75)" strokeWidth="0.45" />
              <path d="M 89 4 L 97 4 L 97 12" fill="none" stroke="rgba(248,113,113,0.75)" strokeWidth="0.45" />
              <path d="M 3 88 L 3 96 L 11 96" fill="none" stroke="rgba(248,113,113,0.75)" strokeWidth="0.45" />
              <path d="M 89 96 L 97 96 L 97 88" fill="none" stroke="rgba(248,113,113,0.75)" strokeWidth="0.45" />
            </svg>

            <div className="pointer-events-none absolute top-2.5 left-3 flex flex-wrap items-center gap-3 font-vhs text-[10px] text-red-200 drop-shadow tabular-nums">
              <span>DIST {telemetry.enemyDistM.toFixed(1)}M</span>
              <span className={perc.hasConfirmedSighting ? 'text-red-300 font-semibold' : 'text-amber-200'}>
                {beliefLabel} ({perc.beliefConfidencePct}%)
              </span>
              <span>FLOOR {telemetry.enemyFloor + 1}</span>
              <span>{telemetry.enemySpeedMps.toFixed(1)} M/S</span>
            </div>

            <div className="pointer-events-none absolute bottom-2 left-3 right-3 flex items-center justify-between font-vhs text-[10px] text-white/80 drop-shadow tabular-nums">
              <span>
                FSM: {telemetry.fsmState} · A* WAYPOINTS: {telemetry.navPath.length}
              </span>
              <span>
                VIS EXP: {Math.round(perc.visualExposureScore * 100)}% · INFLUENCE: {telemetry.influenceEnergyPct}%
              </span>
            </div>
          </div>

          <div className="flex items-center justify-between border-y border-[#252c38] bg-[#080a0e] px-3 py-1.5">
            <div className="flex items-center gap-2 font-vhs text-[11px] text-sky-300">
              <Camera className="h-3.5 w-3.5 shrink-0" />
              <span>
                SUBJECT CAM · {telemetry.playerName ? telemetry.playerName.toUpperCase() : 'UNIDENTIFIED'}
              </span>
            </div>
            <span className="font-vhs text-[10px] text-[#8d99ae] tabular-nums">
              CELL ({telemetry.playerCellX}, {telemetry.playerCellZ}) · {formatSec(telemetry.timestampSec)}
            </span>
          </div>

          <div
            ref={subjectCamSlotRef}
            className="relative flex-1 min-h-[140px] bg-transparent overflow-hidden"
          >
            <div className="pointer-events-none absolute top-2 left-3 font-vhs text-[10px] text-sky-200/90 drop-shadow tabular-nums">
              CAM-01 · {hud.biomeLabel.toUpperCase()} · VIS {hud.visibilityPct}% · NOISE {hud.noiseLevelPct}%
            </div>
            <div className="pointer-events-none absolute bottom-2 right-3 font-vhs text-[10px] text-white/75 drop-shadow tabular-nums">
              ARCHETYPE: {telemetry.playerArchetype} · FLOOR {hud.floorLevel}
            </div>
          </div>

          <div className="flex items-center justify-between border-t border-[#252c38] bg-[#080a0e] px-3 py-1.5 font-vhs text-[10px] text-[#8d99ae]">
            <span>NON-OMNISCIENT PERCEPTION · ZERO WALL-HACK TRACKING</span>
            <span className="truncate max-w-[52%] text-rose-200">
              {telemetry.lastVoiceLine ? `"${telemetry.lastVoiceLine}"` : 'ACOUSTIC CHANNEL STANDBY'}
            </span>
          </div>
        </div>

        {/* COLUMN 2: TACTICAL PERCEPTION & NAVIGATION MAP */}
        <div className="flex flex-col min-h-0 overflow-y-auto border-r border-[#252c38] bg-[#090c11] p-3 space-y-2.5">
          <div className="border border-[#232a36] bg-[#0c1017] p-2.5">
            <div className="mb-1.5 flex items-center justify-between font-vhs text-[11px]">
              <span className="text-white/90">
                PERCEPTION & NAV GRAPH · ({telemetry.playerCellX}, {telemetry.playerCellZ})
              </span>
              <span className="text-rose-300 tabular-nums">
                {telemetry.fsmState} · {telemetry.enemyDistM.toFixed(1)}M
              </span>
            </div>

            <div className="mx-auto max-w-[280px]">
              <canvas
                ref={mapCanvasRef}
                onClick={handleMapClick}
                className="w-full aspect-square border border-[#252c38] cursor-crosshair"
                title="Click any room cell to rewrite room or relocate entity"
              />
            </div>

            <div className="mt-2 flex flex-wrap items-center justify-between gap-1 font-vhs text-[10px] text-[#95a2b7]">
              <span className="text-sky-300">■ Player</span>
              <span className="text-rose-400">◆ Predator + FOV</span>
              <span className="text-amber-300">⊕ Belief</span>
              <span className="text-emerald-300">⋯ A* Path</span>
              <span className="text-violet-300">⋯ Flank</span>
              <span className="text-yellow-300">◎ Sound</span>
            </div>

            {telemetry.navMesh && (
              <div className="mt-1.5 grid grid-cols-4 gap-1 border-t border-[#1d2430] pt-1.5 font-vhs text-[9px] text-[#8d99ae] tabular-nums">
                <span>NODES {telemetry.navMesh.nodeCount}</span>
                <span>STAIRS {telemetry.navMesh.offMeshLinks}</span>
                <span>CARTS {telemetry.navMesh.dynamicObstacles}</span>
                <span className="text-right">BLK {telemetry.navMesh.blockedEdges}</span>
              </div>
            )}

            <div className="mt-2 grid grid-cols-2 gap-1.5">
              <button
                type="button"
                onClick={() => setMapMode('rewrite_cell')}
                className={`border px-2 py-1 font-vhs text-[10px] cursor-pointer transition-colors ${
                  mapMode === 'rewrite_cell'
                    ? 'border-amber-400/65 bg-amber-500/20 text-amber-200'
                    : 'border-[#252c38] bg-[#0f141d] text-[#8d99ae] hover:text-white'
                }`}
              >
                Click: Rewrite Room
              </button>
              <button
                type="button"
                onClick={() => setMapMode('relocate_enemy')}
                className={`border px-2 py-1 font-vhs text-[10px] cursor-pointer transition-colors ${
                  mapMode === 'relocate_enemy'
                    ? 'border-rose-400/65 bg-rose-500/20 text-rose-200'
                    : 'border-[#252c38] bg-[#0f141d] text-[#8d99ae] hover:text-white'
                }`}
              >
                Click: Move Entity
              </button>
            </div>
          </div>

          {/* PERSONALITY & DIFFICULTY QUICK BAR */}
          <div className="border border-[#232a36] bg-[#0c1017] p-2.5 space-y-2 font-vhs text-[10px]">
            <div className="flex items-center justify-between">
              <span className="text-[#d9c38c]">ACTIVE PERSONALITY & DIFFICULTY</span>
              <span className="text-white/55 tabular-nums">
                INFLUENCE {telemetry.influenceEnergyPct}%
              </span>
            </div>
            <div className="grid grid-cols-2 gap-1.5">
              <select
                aria-label="Predator AI Personality"
                value={telemetry.personalityId}
                onChange={(e) =>
                  sendCommand({
                    type: 'set_personality',
                    personality: e.target.value as AiPersonalityId,
                  })
                }
                className="border border-[#2a3140] bg-[#07090d] px-1.5 py-1 text-[10px] text-[#f3efe2] focus:outline-none"
              >
                {PERSONALITY_LIST.map((pid) => (
                  <option key={pid} value={pid}>
                    {AI_PERSONALITY_META[pid].label}
                  </option>
                ))}
              </select>

              <select
                aria-label="Predator AI Difficulty"
                value={telemetry.aiDifficulty}
                onChange={(e) =>
                  sendCommand({
                    type: 'set_difficulty',
                    difficulty: e.target.value as AiDifficulty,
                  })
                }
                className="border border-[#2a3140] bg-[#07090d] px-1.5 py-1 text-[10px] text-rose-200 uppercase focus:outline-none"
              >
                <option value="forgiving">Easy / Forgiving</option>
                <option value="adaptive">Normal / Adaptive</option>
                <option value="relentless">Hard / Relentless</option>
                <option value="nightmare">Nightmare</option>
              </select>
            </div>
            <div className="text-[10px] text-white/60 leading-snug">
              {AI_PERSONALITY_META[telemetry.personalityId].tagline}
            </div>
          </div>

          {/* ACTIVE MISSION & ENVIRONMENTAL STATE SUMMARY */}
          <div className="border border-[#232a36] bg-[#0c1017] p-2.5 space-y-1.5 font-vhs text-[10px]">
            <div className="flex items-center justify-between text-[#d9c38c]">
              <span>WORLD SYSTEMS & MISSION LINK</span>
              <span className="text-white/55">
                {hud.activeMission ? hud.activeMission.sectorCode : hud.biomeLabel.toUpperCase()}
              </span>
            </div>
            <div className="grid grid-cols-2 gap-1 text-white/75 tabular-nums">
              <div>POWER: <span className={hud.envSystems.powerOnline ? 'text-emerald-300' : 'text-red-300'}>{hud.envSystems.powerOnline ? 'ONLINE' : 'BLACKOUT'}</span></div>
              <div className="text-right">FLOOD: <span className={hud.envSystems.waterFlooded ? 'text-sky-300' : 'text-white/60'}>{hud.envSystems.waterFlooded ? `${hud.envSystems.waterLevelM.toFixed(1)}M` : 'DRY'}</span></div>
              <div>VENT O2: <span className="text-sky-200">{Math.round(hud.envSystems.airQualityPct)}%</span></div>
              <div className="text-right">BARRICADES: <span className="text-amber-300">{hud.envSystems.barricadesActive}</span></div>
            </div>
          </div>
        </div>

        {/* COLUMN 3: 5-TAB DIAGNOSTICS & CONTROL WORKSPACE */}
        <div className="flex flex-col min-h-0 bg-[#090c11]">
          {/* TAB BAR */}
          <div className="grid grid-cols-5 border-b border-[#252c38] bg-[#07090d] font-vhs text-[10px]">
            {(
              [
                ['perception', 'PERCEPT'],
                ['evolution', 'MEMORY'],
                ['director', 'DIRECTOR'],
                ['mission', 'MISSION'],
                ['controls', 'CLI/CTRL'],
              ] as const
            ).map(([tabId, label]) => (
              <button
                key={tabId}
                type="button"
                onClick={() => setActiveTab(tabId)}
                className={`py-2 px-1 border-r last:border-r-0 border-[#1e2430] cursor-pointer transition-colors ${
                  activeTab === tabId
                    ? 'bg-[#121824] text-white border-b-2 border-b-red-400'
                    : 'text-[#8491a6] hover:text-white'
                }`}
              >
                {label}
              </button>
            ))}
          </div>

          <div className="flex-1 min-h-0 overflow-y-auto p-3 space-y-2.5">
            {/* TAB 1: REAL PERCEPTION, BELIEF STATE & RECENT ACOUSTICS */}
            {activeTab === 'perception' && (
              <>
                <div className="border border-[#232a36] bg-[#0c1017] p-2.5 space-y-2 font-vhs text-[10px]">
                  <div className="flex items-center justify-between text-sky-300">
                    <span className="flex items-center gap-1.5">
                      <Eye className="h-3.5 w-3.5" />
                      VISION & BELIEF STATE
                    </span>
                    <span className={perc.hasConfirmedSighting ? 'text-red-300 font-semibold' : 'text-amber-200'}>
                      {beliefLabel}
                    </span>
                  </div>

                  <div className="grid grid-cols-2 gap-1.5 text-white/80 tabular-nums">
                    <div>VISION RANGE: <span className="text-white">{perc.visionRangeM}M</span></div>
                    <div className="text-right">FOV CONE: <span className="text-white">{perc.visionFovDeg}°</span></div>
                    <div>LOS CONTACT: <span className={perc.hasConfirmedSighting ? 'text-red-300' : 'text-white/50'}>{perc.hasConfirmedSighting ? 'CONFIRMED' : 'CLEAR'}</span></div>
                    <div className="text-right">EXPOSURE: <span className="text-rose-300">{Math.round(perc.visualExposureScore * 100)}%</span></div>
                    <div>BELIEF CELL: <span className="text-amber-200">{perc.lastConfirmedPos ? `(${perc.lastConfirmedPos.cellX}, ${perc.lastConfirmedPos.cellZ})` : perc.strategicTarget ? `(${perc.strategicTarget.cellX}, ${perc.strategicTarget.cellZ})` : 'NONE'}</span></div>
                    <div className="text-right">CONFIDENCE: <span className="text-emerald-300">{perc.beliefConfidencePct}%</span></div>
                    <div>LAST SIGHTED: <span className="text-white/75">{perc.lastConfirmedPos ? `${perc.lastConfirmedPos.ageSec.toFixed(1)}S AGO` : 'NEVER'}</span></div>
                    <div className="text-right">DISTURBANCES: <span className="text-amber-300">{perc.recentDisturbances.length}</span></div>
                    <div>UNCERTAINTY: <span className="text-violet-300">{(perc.uncertaintyClass ?? 'OLD_LOCATION').replace(/_/g, ' ')}</span></div>
                    <div className="text-right">LIGHT EXP: <span className="text-amber-200">{Math.round((perc.lightExposure01 ?? perc.visualExposureScore) * 100)}%</span></div>
                    <div>DECOYS FLAGGED: <span className="text-fuchsia-300">{perc.falseDistractionsIdentified ?? 0}</span></div>
                    <div className="text-right">ENV FILTERED: <span className="text-white/60">{perc.environmentalNoisesFiltered ?? 0}</span></div>
                  </div>
                </div>

                {/* GOAP STRATEGIC PLANNER & ACTIVE BEHAVIOR TREE */}
                {telemetry.goapPlan && (
                  <div className="border border-[#232a36] bg-[#0c1017] p-2.5 space-y-1.5 font-vhs text-[10px]">
                    <div className="flex items-center justify-between text-violet-300">
                      <span>GOAP PLAN &amp; BEHAVIOR TREE</span>
                      <span className="tabular-nums text-white/70">
                        COST {telemetry.goapPlan.totalCost.toFixed(1)} · RISK {Math.round(telemetry.goapPlan.estimatedRisk01 * 100)}%
                      </span>
                    </div>
                    <div className="flex items-center justify-between text-white/85">
                      <span>GOAL: <strong className="text-amber-200">{telemetry.goapPlan.goalName}</strong></span>
                      <span className="text-emerald-300 truncate max-w-[52%]">{telemetry.goapPlan.activeBtNode}</span>
                    </div>
                    <div className="space-y-1">
                      {telemetry.goapPlan.steps.map((st, idx) => (
                        <div
                          key={`${st.action}-${idx}`}
                          className="flex items-center justify-between border border-[#1c2330] bg-[#080b10] px-2 py-1 tabular-nums"
                        >
                          <span className="text-white/80">
                            {idx + 1}. {st.action.replace(/_/g, ' ')}
                          </span>
                          <span
                            className={
                              st.status === 'active'
                                ? 'text-amber-300'
                                : st.status === 'done'
                                  ? 'text-emerald-300'
                                  : 'text-white/45'
                            }
                          >
                            {st.status.toUpperCase()} ({st.cost.toFixed(1)})
                          </span>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                <div className="border border-[#232a36] bg-[#0c1017] p-2.5 space-y-2 font-vhs text-[10px]">
                  <div className="flex items-center justify-between text-yellow-300">
                    <span className="flex items-center gap-1.5">
                      <Ear className="h-3.5 w-3.5" />
                      OCCLUDED HEARING &amp; ACOUSTICS
                    </span>
                    <span className="tabular-nums text-white/70">
                      RANGE {perc.hearingRangeM}M · MASK {Math.round(perc.ambientMasking01 * 100)}%
                    </span>
                  </div>

                  <div className="text-white/70">
                    LAST HEARD: <span className="text-yellow-200">{telemetry.lastHeardLabel ?? 'SILENCE'}</span>
                  </div>

                  <div className="space-y-1 max-h-[155px] overflow-y-auto pr-1">
                    {telemetry.soundEvents.length === 0 ? (
                      <div className="text-white/40 italic">No active acoustic traces in hearing memory.</div>
                    ) : (
                      telemetry.soundEvents.slice(0, 8).map((ev) => (
                        <div
                          key={ev.id}
                          className="flex items-center justify-between gap-2 border border-[#1c2330] bg-[#080b10] px-2 py-1 tabular-nums"
                        >
                          <span className="truncate text-white/85">
                            {ev.kind.toUpperCase()} ({ev.cellX},{ev.cellZ})
                            {ev.suspiciousDecoy ? ' [DECOY?]' : ''}
                          </span>
                          <span className="shrink-0 text-white/55">
                            {Math.round(ev.perceivedLoudness * 100)}% · {ev.occludingWalls}W
                          </span>
                        </div>
                      ))
                    )}
                  </div>
                </div>
              </>
            )}

            {/* TAB 2: PERSISTENT MEMORY, EVOLUTION & ONLINE LEARNING */}
            {activeTab === 'evolution' && (
              <>
                <div className="border border-[#232a36] bg-[#0c1017] p-2.5 space-y-2 font-vhs text-[10px]">
                  <div className="flex items-center justify-between text-amber-300">
                    <span className="flex items-center gap-1.5">
                      <Sparkles className="h-3.5 w-3.5" />
                      MEASURABLE PREDATOR EVOLUTION
                    </span>
                    <span className="tabular-nums text-white/65">
                      {telemetry.memoryRecordCount} RECORDS
                    </span>
                  </div>

                  {(
                    [
                      ['Locker Search Bias', evol.lockerSearchBias, `${evol.lockerHidesObserved} observed`],
                      ['Route Intercept Bias', evol.routeInterceptBias, `${telemetry.bayesianAccuracyPct}% acc`],
                      ['Power Monitor Bias', evol.powerMonitorBias, `${evol.powerTogglesObserved} toggles`],
                      ['Corridor Guard Bias', evol.corridorGuardBias, evol.topEscapeCorridor ? `lane ${evol.topEscapeCorridor}` : 'learning'],
                      ['Decoy Skepticism', evol.decoySkepticism, `${evol.decoysObserved} decoys`],
                    ] as const
                  ).map(([label, val, note]) => {
                    const pct = Math.round(val * 100);
                    return (
                      <div key={label} className="space-y-0.5 tabular-nums">
                        <div className="flex items-center justify-between text-white/80">
                          <span>{label}</span>
                          <span className="text-amber-200">{pct}% ({note})</span>
                        </div>
                        <div className="h-1.5 w-full bg-[#18202c]">
                          <div className="h-full bg-amber-400" style={{ width: `${Math.max(2, pct)}%` }} />
                        </div>
                      </div>
                    );
                  })}

                  <div className="grid grid-cols-3 gap-1.5 pt-2 border-t border-[#1e2430]">
                    <button
                      type="button"
                      onClick={() =>
                        sendCommand({
                          type: 'toggle_persistent_memory',
                          enabled: !telemetry.persistentMemoryEnabled,
                        })
                      }
                      className="border border-[#2a3140] bg-[#10151f] px-1.5 py-1 text-[9px] text-white/85 hover:bg-[#1a2232] cursor-pointer"
                    >
                      Save: {telemetry.persistentMemoryEnabled ? 'ON' : 'OFF'}
                    </button>
                    <button
                      type="button"
                      onClick={onExportAiMemory}
                      className="flex items-center justify-center gap-1 border border-sky-400/40 bg-sky-500/12 px-1.5 py-1 text-[9px] text-sky-200 hover:bg-sky-500/24 cursor-pointer"
                    >
                      <Download className="h-2.5 w-2.5" />
                      <span>Export</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => sendCommand({ type: 'reset_ai_memory' })}
                      className="flex items-center justify-center gap-1 border border-red-400/40 bg-red-500/12 px-1.5 py-1 text-[9px] text-red-200 hover:bg-red-500/24 cursor-pointer"
                    >
                      <Trash2 className="h-2.5 w-2.5" />
                      <span>Reset</span>
                    </button>
                  </div>
                </div>

                {/* PLAYER BEHAVIOR MODEL & ONLINE Q-LEARNING */}
                {telemetry.behaviorModel && (
                  <div className="border border-[#232a36] bg-[#0c1017] p-2.5 space-y-2 font-vhs text-[10px]">
                    <div className="flex items-center justify-between text-sky-300">
                      <span>BEHAVIOR MODEL &amp; Q-LEARNING</span>
                      <span className="text-amber-200">
                        REACT: {telemetry.behaviorModel.anomalyReaction}
                      </span>
                    </div>
                    <div className="grid grid-cols-2 gap-1 text-white/75 tabular-nums">
                      <div>WALK / SPRINT: <span className="text-white">{Math.round(telemetry.behaviorModel.walkingFreq * 100)}% / {Math.round(telemetry.behaviorModel.sprintFreq * 100)}%</span></div>
                      <div className="text-right">CROUCH / HIDE: <span className="text-white">{Math.round(telemetry.behaviorModel.crouchFreq * 100)}% / {Math.round(telemetry.behaviorModel.hideFreq * 100)}%</span></div>
                      <div>RISK TOLERANCE: <span className="text-amber-300">{Math.round(telemetry.behaviorModel.riskTolerance * 100)}%</span></div>
                      <div className="text-right">CART DISTURB: <span className="text-cyan-300">{telemetry.behaviorModel.cartDisturbancesObserved}</span></div>
                      <div>INVESTIGATIONS OK: <span className="text-emerald-300">{telemetry.behaviorModel.successfulInvestigations}</span></div>
                      <div className="text-right">FAILED HUNTS: <span className="text-rose-300">{telemetry.behaviorModel.failedHunts}</span></div>
                    </div>
                    {telemetry.behaviorModel.tacticQValues.length > 0 && (
                      <div className="space-y-1 border-t border-[#1e2430] pt-1.5">
                        <div className="text-[#8d99ae]">TACTIC Q-VALUES (WIN RATE):</div>
                        {telemetry.behaviorModel.tacticQValues.slice(0, 5).map((q) => {
                          const barPct = Math.max(4, Math.min(100, Math.round((q.qValue + 1) * 50)));
                          return (
                            <div key={q.tactic} className="flex items-center gap-2 tabular-nums">
                              <span className="w-24 truncate text-white/80">{q.tactic.toUpperCase()}</span>
                              <div className="h-1.5 flex-1 bg-[#18202c]">
                                <div
                                  className={q.qValue >= 0 ? 'h-full bg-emerald-400' : 'h-full bg-rose-400'}
                                  style={{ width: `${barPct}%` }}
                                />
                              </div>
                              <span className="w-16 text-right text-white/65">
                                {q.qValue >= 0 ? '+' : ''}{q.qValue.toFixed(2)} ({q.wins}/{q.tries})
                              </span>
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </div>
                )}

                <div className="border border-[#232a36] bg-[#0c1017] p-2.5 space-y-2 font-vhs text-[10px]">
                  <div className="flex items-center justify-between">
                    <span className="text-white/90 tabular-nums">ONLINE RNN · {telemetry.nnSteps} STEPS</span>
                    <span className="text-violet-300 tabular-nums">
                      PRED {telemetry.nnPredictedLabel} ({telemetry.nnAccuracyPct}%)
                    </span>
                  </div>
                  <canvas ref={netCanvasRef} className="w-full h-[104px] border border-[#252c38]" />
                  <div className="space-y-1">
                    {MOVE_LABELS.map((label, idx) => {
                      const pct = Math.round((telemetry.nnProbs[idx] ?? 0) * 100);
                      return (
                        <div key={label} className="flex items-center gap-2 tabular-nums">
                          <span className="w-14 text-[#8894a8]">{label}</span>
                          <div className="h-1.5 flex-1 bg-[#18202c]">
                            <div className="h-full bg-violet-400/80" style={{ width: `${Math.max(2, pct)}%` }} />
                          </div>
                          <span className="w-8 text-right text-white/80">{pct}%</span>
                        </div>
                      );
                    })}
                  </div>
                </div>
              </>
            )}

            {/* TAB 3: AUTONOMOUS WORLD DIRECTOR, DECISION LOG & TEST TRIGGERS */}
            {activeTab === 'director' && (
              <>
                <div className="border border-[#232a36] bg-[#0c1017] p-2.5 space-y-2 font-vhs text-[10px]">
                  <div className="flex items-center justify-between text-rose-300">
                    <span className="flex items-center gap-1.5">
                      <Activity className="h-3.5 w-3.5" />
                      WORLD DIRECTOR PACING
                    </span>
                    <span className="tabular-nums">
                      {telemetry.directorStage} · {telemetry.directorTensionPct}%
                    </span>
                  </div>
                  <div className="flex items-center justify-between text-white/65 tabular-nums">
                    <span>STATUS: {telemetry.directorPaused ? 'PAUSED' : 'AUTONOMOUS'}</span>
                    <span>SILENCE WINDOW: {telemetry.directorSilenceSec.toFixed(1)}S</span>
                  </div>
                  <div className="flex items-center justify-between text-white/55 text-[9px] tabular-nums">
                    <span>RUNTIME: {telemetry.offlineModeActive ? 'OFFLINE LOCAL ENGINE' : telemetry.localLlmMode}</span>
                    <span>ANOMALIES: {telemetry.activeAnomaliesList?.length ?? 0} ACTIVE</span>
                  </div>

                  <div className="pt-1 border-t border-[#1e2430]">
                    <div className="mb-1 text-[#95a2b7]">TRIGGER DIAGNOSTIC HORROR EVENT:</div>
                    <div className="grid grid-cols-2 gap-1.5">
                      {(
                        [
                          ['visual', 'Visual Event', Eye],
                          ['audio', 'Audio Event', Volume2],
                          ['architectural', 'Arch Shift', Layers],
                          ['entity', 'Entity Cue', Zap],
                        ] as const
                      ).map(([cat, label, Icon]) => (
                        <button
                          key={cat}
                          type="button"
                          onClick={() => sendCommand({ type: 'trigger_test_event', category: cat })}
                          className="flex items-center justify-center gap-1.5 border border-[#2c3445] bg-[#10151f] px-2 py-1 text-[10px] text-white/85 hover:bg-[#1a2232] cursor-pointer"
                        >
                          <Icon className="h-3 w-3 text-amber-300" />
                          <span>{label}</span>
                        </button>
                      ))}
                    </div>
                  </div>
                </div>

                {/* VERIFIABLE UTILITY AI DECISION HISTORY */}
                <div className="border border-[#232a36] bg-[#0c1017] p-2.5 space-y-1.5 font-vhs text-[10px]">
                  <div className="text-sky-300">RECENT UTILITY AI DECISIONS</div>
                  <div className="space-y-1 max-h-[155px] overflow-y-auto pr-1">
                    {telemetry.decisionHistory.length === 0 ? (
                      <div className="text-white/40 italic">Awaiting first strategic evaluation...</div>
                    ) : (
                      telemetry.decisionHistory.slice(0, 8).map((d) => (
                        <div key={d.id} className="border border-[#1c2330] bg-[#080b10] px-2 py-1">
                          <div className="flex items-center justify-between tabular-nums">
                            <span className="text-white font-semibold">
                              {d.fromState} → {d.toState} ({d.utilityScore.toFixed(2)})
                            </span>
                            <span className="text-white/45">{formatSec(d.timeSec)}</span>
                          </div>
                          <div className="text-white/60 text-[9px] truncate">
                            {d.goal} · {d.confidencePct}% conf · {d.reason}
                          </div>
                        </div>
                      ))
                    )}
                  </div>
                </div>

                {/* CONTEXTUAL HORROR EVENTS & MUTATIONS */}
                <div className="border border-[#232a36] bg-[#0c1017] p-2.5 space-y-1.5 font-vhs text-[10px]">
                  <div className="text-amber-300">HORROR EVENTS &amp; MUTATIONS</div>
                  <div className="space-y-1 max-h-[140px] overflow-y-auto pr-1">
                    {telemetry.horrorEventHistory.length === 0 && telemetry.mutationHistory.length === 0 ? (
                      <div className="text-white/40 italic">No contextual events triggered yet.</div>
                    ) : (
                      telemetry.horrorEventHistory.slice(0, 6).map((evt) => (
                        <div
                          key={evt.id}
                          className="flex items-center justify-between gap-2 border border-[#1c2330] bg-[#080b10] px-2 py-1 tabular-nums"
                        >
                          <span className="truncate text-white/80">
                            [{evt.category.toUpperCase()}] {evt.summary}
                          </span>
                          <span className="shrink-0 text-white/45">{formatSec(evt.timeSec)}</span>
                        </div>
                      ))
                    )}
                  </div>
                </div>
              </>
            )}

            {/* TAB 4: EMBEDDED PROCEDURAL MISSION GRAPH & MODIFIERS */}
            {activeTab === 'mission' && (
              <>
                {!hud.activeMission ? (
                  <div className="border border-[#232a36] bg-[#0c1017] p-3 font-vhs text-[10px] text-white/55">
                    No active procedural mission graph in this mode. Launch Procedural Expedition or press [M] to inspect &amp; generate validated sectors.
                  </div>
                ) : (
                  <>
                    <div className="border border-[#232a36] bg-[#0c1017] p-2.5 space-y-1.5 font-vhs text-[10px]">
                      <div className="flex items-center justify-between text-amber-300">
                        <span className="truncate font-semibold">{hud.activeMission.title}</span>
                        <span className="tabular-nums text-white/60">#{hud.activeMission.seed}</span>
                      </div>
                      <div className="flex items-center justify-between text-white/65">
                        <span>{hud.activeMission.sectorCode} · {hud.activeMission.category}</span>
                        <span className={hud.activeMission.validation.valid ? 'text-emerald-300' : 'text-red-300'}>
                          {hud.activeMission.validation.valid ? 'SOLVABILITY PASSED' : 'CHECK FAILED'}
                        </span>
                      </div>
                      {hud.activeMission.modifiers && hud.activeMission.modifiers.length > 0 && (
                        <div className="space-y-1 border-t border-[#1e2430] pt-1.5">
                          <div className="text-[#8d99ae]">ACTIVE MISSION MODIFIERS:</div>
                          {hud.activeMission.modifiers.map((mod) => (
                            <div
                              key={mod.id}
                              className="border border-[#252c38] bg-[#080b10] px-2 py-1"
                            >
                              <div className="flex items-center justify-between">
                                <span className="text-amber-200">{mod.label}</span>
                                <span
                                  className={
                                    mod.severity === 'extreme'
                                      ? 'text-red-300'
                                      : mod.severity === 'high'
                                        ? 'text-amber-300'
                                        : 'text-sky-300'
                                  }
                                >
                                  {mod.severity.toUpperCase()}
                                </span>
                              </div>
                              <div className="text-[9px] text-white/55">{mod.effectSummary}</div>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>

                    <div className="border border-[#232a36] bg-[#0c1017] p-2.5 space-y-1.5 font-vhs text-[10px]">
                      <div className="flex items-center justify-between text-sky-300">
                        <span>OBJECTIVE LIFECYCLE ({hud.activeMission.nodes.length} NODES)</span>
                        <span className="text-white/50">9-STATE DAG</span>
                      </div>
                      <div className="space-y-1 max-h-[250px] overflow-y-auto pr-1">
                        {hud.activeMission.nodes.map((node) => {
                          const st =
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
                          const stColor =
                            st === 'completed'
                              ? 'text-emerald-300 border-emerald-500/40'
                              : st === 'active' || st === 'in_progress' || st === 'available'
                                ? 'text-amber-200 border-amber-500/45'
                                : st === 'failed' || st === 'abandoned'
                                  ? 'text-red-300 border-red-500/45'
                                  : st === 'optional' || st === 'replaced'
                                    ? 'text-cyan-300 border-cyan-500/40'
                                    : 'text-white/45 border-[#252c38]';
                          return (
                            <div
                              key={node.id}
                              className="flex items-center justify-between gap-2 border border-[#1c2330] bg-[#080b10] px-2 py-1"
                            >
                              <div className="min-w-0">
                                <div className="truncate text-white/85">{node.title}</div>
                                <div className="truncate text-[9px] text-white/45 tabular-nums">
                                  {node.family.toUpperCase()} · ({node.dx},{node.dz}) F{node.floor + 1}
                                </div>
                              </div>
                              <span className={`shrink-0 border px-1.5 py-0.5 text-[9px] ${stColor}`}>
                                {st.toUpperCase()}
                              </span>
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  </>
                )}
              </>
            )}

            {/* TAB 4: SUBJECT RECON, TACTICAL OVERRIDES & CLI */}
            {activeTab === 'controls' && (
              <>
                <div className="border border-red-500/25 bg-[#120b0f] p-2.5 space-y-2 font-vhs text-[10px]">
                  <div className="flex items-center justify-between gap-2">
                    <span className="flex items-center gap-1.5 text-rose-200 truncate">
                      <UserRoundSearch className="h-3.5 w-3.5 text-rose-400 shrink-0" />
                      SUBJECT: {telemetry.playerName ? telemetry.playerName.toUpperCase() : 'ANONYMOUS'}
                    </span>
                    <button
                      type="button"
                      onClick={() => sendCommand({ type: 'trigger_name_reveal' })}
                      className="border border-red-400/55 bg-red-500/20 px-2 py-0.5 text-[10px] text-red-100 hover:bg-red-500/35 cursor-pointer"
                    >
                      Reveal Name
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
                      placeholder="Assign subject name..."
                      className="flex-1 border border-[#2a3140] bg-[#07090d] px-2 py-1 text-[10px] text-white placeholder:text-white/35 focus:outline-none"
                    />
                    <button
                      type="submit"
                      disabled={nameDraft.trim().length < 2}
                      className="border border-[#2c3445] bg-[#141a24] px-2 py-1 text-[10px] text-white hover:bg-[#1e2736] cursor-pointer disabled:opacity-40"
                    >
                      Set
                    </button>
                  </form>

                  <div className="grid grid-cols-2 gap-1.5 pt-1 border-t border-white/10">
                    <button
                      type="button"
                      onClick={() => sendCommand({ type: 'blackout_circuit' })}
                      className="border border-amber-400/40 bg-amber-500/12 px-2 py-1 text-amber-200 hover:bg-amber-500/25 cursor-pointer"
                    >
                      Sector Blackout
                    </button>
                    <button
                      type="button"
                      onClick={() => sendCommand({ type: 'force_ambush', behind: true })}
                      className="border border-red-400/40 bg-red-500/12 px-2 py-1 text-red-200 hover:bg-red-500/25 cursor-pointer"
                    >
                      Rear Ambush
                    </button>
                    <button
                      type="button"
                      onClick={() => sendCommand({ type: 'non_euclid_fold' })}
                      className="border border-violet-400/40 bg-violet-500/12 px-2 py-1 text-violet-200 hover:bg-violet-500/25 cursor-pointer"
                    >
                      Non-Euclid Fold
                    </button>
                    <button
                      type="button"
                      onClick={() => sendCommand({ type: 'gravity_invert' })}
                      className="border border-sky-400/40 bg-sky-500/12 px-2 py-1 text-sky-200 hover:bg-sky-500/25 cursor-pointer"
                    >
                      Gravity Invert
                    </button>
                    <button
                      type="button"
                      onClick={onGrantMemoryFolder}
                      className="flex items-center justify-center gap-1 border border-[#2c3445] bg-[#10151f] px-2 py-1 text-white/80 hover:bg-[#1a2232] cursor-pointer"
                    >
                      <FolderOpen className="h-3 w-3" />
                      <span>Memory Vault</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => sendCommand({ type: 'project_memory_artifact' })}
                      className="flex items-center justify-center gap-1 border border-[#2c3445] bg-[#10151f] px-2 py-1 text-white/80 hover:bg-[#1a2232] cursor-pointer"
                    >
                      <ImageIcon className="h-3 w-3" />
                      <span>Project File</span>
                    </button>
                  </div>
                </div>

                {/* INTERACTIVE CLI */}
                <div className="border border-[#232a36] bg-[#07090d] p-2.5 flex flex-col space-y-1.5 font-vhs text-[10px]">
                  <div className="flex items-center justify-between text-emerald-300">
                    <span className="flex items-center gap-1.5">
                      <Terminal className="h-3.5 w-3.5" />
                      PREDATOR-OS v6.0 CLI
                    </span>
                    <button
                      type="button"
                      disabled={telemetry.aiPhase >= 3}
                      onClick={() => sendCommand({ type: 'advance_phase' })}
                      className="flex items-center gap-1 border border-amber-400/40 bg-amber-500/15 px-1.5 py-0.5 text-[9px] text-amber-200 cursor-pointer disabled:opacity-40"
                    >
                      <FastForward className="h-2.5 w-2.5" />
                      <span>Phase {telemetry.aiPhase}</span>
                    </button>
                  </div>

                  <div
                    ref={cliScrollRef}
                    className="h-[145px] overflow-y-auto space-y-1 bg-[#05070a] p-2 border border-[#1a202c]"
                  >
                    {cliLog.map((line) => (
                      <div
                        key={line.id}
                        className={
                          line.kind === 'cmd'
                            ? 'text-sky-300'
                            : line.kind === 'ok'
                              ? 'text-emerald-300'
                              : line.kind === 'resist'
                                ? 'text-red-300'
                                : 'text-[#8e9bb0]'
                        }
                      >
                        {line.text}
                      </div>
                    ))}
                  </div>

                  <form
                    onSubmit={(e) => {
                      e.preventDefault();
                      executeCliLine(cliInput);
                      setCliInput('');
                    }}
                    className="flex items-center gap-1.5"
                  >
                    <input
                      type="text"
                      value={cliInput}
                      onChange={(e) => setCliInput(e.target.value)}
                      placeholder='Type command (e.g. "event audio", "personality trapper")...'
                      className="flex-1 border border-[#2a3140] bg-[#0b0e14] px-2 py-1 text-[10px] text-white placeholder:text-white/35 focus:outline-none"
                    />
                    <button
                      type="submit"
                      className="border border-emerald-400/45 bg-emerald-500/15 px-2.5 py-1 text-[10px] text-emerald-200 hover:bg-emerald-500/25 cursor-pointer"
                    >
                      Run
                    </button>
                  </form>
                </div>
              </>
            )}
          </div>
        </div>
      </div>
    </section>
  );
};
