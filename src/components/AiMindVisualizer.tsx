import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Activity,
  Brain,
  Camera,
  Cpu,
  Crosshair,
  Download,
  Eye,
  EyeOff,
  FastForward,
  Flame,
  FolderOpen,
  Image as ImageIcon,
  Lock,
  MessageSquareWarning,
  Pause,
  Play,
  Radio,
  RefreshCw,
  ShieldAlert,
  Terminal,
  Trash2,
  UserRoundSearch,
  VolumeX,
  X,
  Zap,
} from 'lucide-react';
import {
  AiDifficulty,
  AiMindTelemetry,
  AiOverrideCommand,
  AiPersonalityId,
  AiPovCameraMode,
  AiThoughtEvent,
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
};

const PERSONALITY_LIST = Object.keys(AI_PERSONALITY_META) as AiPersonalityId[];

const THOUGHT_STYLE: Record<AiThoughtEvent['kind'], { tag: string; tagClass: string }> = {
  resisted: { tag: 'RESISTED', tagClass: 'text-red-300' },
  mutation: { tag: 'SHIFT', tagClass: 'text-amber-300' },
  stalker: { tag: 'ENTITY', tagClass: 'text-rose-300' },
  challenge: { tag: 'VOICE', tagClass: 'text-violet-300' },
  autonomous: { tag: 'AUTO', tagClass: 'text-orange-300' },
  override_ok: { tag: 'EXEC', tagClass: 'text-emerald-300' },
  prediction: { tag: 'BAYES', tagClass: 'text-sky-300' },
};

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

  const [mapMode, setMapMode] = useState<MapClickMode>('rewrite_cell');
  const [feedback, setFeedback] = useState<{
    accepted: boolean;
    message: string;
    seq: number;
  } | null>(null);
  const [sliderDraft, setSliderDraft] = useState<number>(telemetry?.autonomyLevel ?? 84);
  const [nameDraft, setNameDraft] = useState<string>(telemetry?.playerName ?? '');
  const [cliInput, setCliInput] = useState('');
  const [cliLog, setCliLog] = useState<ConsoleLogLine[]>([
    {
      id: 1,
      kind: 'info',
      text: 'PREDATOR-OS v5.0 READY · Type "help" for commands (blackout, ambush, seal, fold, invert, pause, diag, personality, difficulty, resetmem).',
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
    if (telemetry) {
      setSliderDraft(telemetry.autonomyLevel);
    }
  }, [telemetry?.autonomyLevel]);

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
    const arg = parts.slice(1).join(' ');

    if (verb === 'help' || verb === '?') {
      appendCli(
        'info',
        'CMDS: blackout | ambush [ahead|behind] | seal | fold | invert | synth | evolve | pause | resume | diag | personality <id> | difficulty <forgiving|adaptive|relentless|nightmare> | resetmem | project | pov <eyes|ambush|overwatch> | clear',
      );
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
      (['forgiving', 'adaptive', 'relentless', 'nightmare'] as string[]).includes(arg.toLowerCase())
    ) {
      sendCommand({ type: 'set_difficulty', difficulty: arg.toLowerCase() as AiDifficulty });
      return;
    }
    if (verb === 'project' || verb === 'vault' || verb === 'file') {
      sendCommand({ type: 'project_memory_artifact' });
      return;
    }
    if (verb === 'clear') {
      setCliLog([]);
      return;
    }
    if (verb === 'blackout' || verb === 'lights') {
      sendCommand({ type: 'blackout_circuit' });
      return;
    }
    if (verb === 'ambush' || verb === 'hunt' || verb === 'spawn') {
      sendCommand({ type: 'force_ambush', behind: arg.toLowerCase() !== 'ahead' });
      return;
    }
    if (verb === 'seal' || verb === 'trap') {
      sendCommand({ type: 'seal_predicted' });
      return;
    }
    if (verb === 'fold' || verb === 'warp' || verb === 'shift') {
      sendCommand({ type: 'non_euclid_fold' });
      return;
    }
    if (verb === 'synth' || verb === 'level') {
      sendCommand({ type: 'synthesize_level' });
      return;
    }
    if (verb === 'evolve' || verb === 'phase') {
      sendCommand({ type: 'advance_phase' });
      return;
    }
    if (verb === 'reveal') {
      sendCommand({ type: 'trigger_name_reveal' });
      return;
    }
    if (verb === 'provoke' || verb === 'challenge' || verb === 'taunt') {
      sendCommand({ type: 'force_challenge' });
      return;
    }
    if (verb === 'banish') {
      sendCommand({ type: 'banish_enemy' });
      return;
    }
    if (verb === 'mute' || verb === 'silence') {
      sendCommand({ type: 'silence_voice' });
      return;
    }
    if (verb === 'name' && arg.length >= 2) {
      setNameDraft(arg);
      sendCommand({ type: 'set_player_name', name: arg });
      return;
    }
    if (verb === 'autonomy' && arg) {
      const n = Number(arg);
      if (!Number.isNaN(n)) {
        sendCommand({ type: 'set_autonomy', value: n });
        return;
      }
    }
    if (verb === 'pov') {
      const m = arg.toLowerCase();
      if (m === 'eyes' || m === 'entity') {
        onChangePovMode('entity_eyes');
        appendCli('ok', 'OPTICAL FEED → ENTITY EYES');
        return;
      }
      if (m === 'ambush' || m === 'cctv') {
        onChangePovMode('ambush_cam');
        appendCli('ok', 'OPTICAL FEED → BAYESIAN AMBUSH CAM');
        return;
      }
      if (m === 'overwatch' || m === 'chase') {
        onChangePovMode('overwatch');
        appendCli('ok', 'OPTICAL FEED → PREDATORY OVERWATCH');
        return;
      }
    }
    appendCli('resist', `UNKNOWN DIRECTIVE "${trimmed}" — type "help" for valid commands.`);
  };

  // Draw Live Top-Down Tactical Sector Map (9x9 grid, walls, A* nav path, acoustic sonar rings, mutations, trails, Entity)
  useEffect(() => {
    const canvas = mapCanvasRef.current;
    if (!canvas || !telemetry) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const size = 264;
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

    const pulse = 0.5 + 0.5 * Math.sin(telemetry.timestampSec * 7.5);

    for (const c of telemetry.cells) {
      const col = c.cx - (pcx - 4);
      const row = c.cz - (pcz - 4);
      if (col < 0 || col >= gridSpan || row < 0 || row >= gridSpan) continue;

      const x0 = pad + col * cellPx;
      const y0 = pad + row * cellPx;

      ctx.fillStyle = BIOME_MAP_FILL[c.biome] ?? '#181b22';
      ctx.fillRect(x0 + 1, y0 + 1, cellPx - 2, cellPx - 2);

      if (c.corrupted) {
        ctx.fillStyle = 'rgba(220, 48, 48, 0.25)';
        ctx.fillRect(x0 + 1, y0 + 1, cellPx - 2, cellPx - 2);
      }

      if (c.mutatedAgoSec !== undefined && c.mutatedAgoSec < 18) {
        const fade = Math.max(0.15, 1 - c.mutatedAgoSec / 18);
        ctx.strokeStyle = `rgba(251, 191, 36, ${fade * (0.55 + pulse * 0.45)})`;
        ctx.lineWidth = 1.8;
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

    // Active Acoustic Event Sonar Rings (real hearing perception)
    for (const ev of telemetry.soundEvents ?? []) {
      const [sx, sy] = worldToCanvas(ev.position.x, ev.position.z);
      const radiusPx = Math.min(cellPx * 3.2, (ev.radiusM / CELL_SIZE) * cellPx * 0.65);
      ctx.save();
      ctx.strokeStyle = 'rgba(250, 204, 21, 0.72)';
      ctx.lineWidth = 1.3;
      ctx.beginPath();
      ctx.arc(sx, sy, Math.max(4, radiusPx * (0.55 + pulse * 0.45)), 0, Math.PI * 2);
      ctx.stroke();
      ctx.fillStyle = '#facc15';
      ctx.beginPath();
      ctx.arc(sx, sy, 2.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    // Real A* Navigation Path (emerald dashed waypoints)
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

    // Predicted target cell reticle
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

    // Player trail
    if (telemetry.playerTrail.length > 1) {
      ctx.strokeStyle = 'rgba(56, 189, 248, 0.5)';
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      telemetry.playerTrail.forEach((pt, i) => {
        const [tx, ty] = worldToCanvas(pt.x, pt.z);
        if (i === 0) ctx.moveTo(tx, ty);
        else ctx.lineTo(tx, ty);
      });
      ctx.stroke();
    }

    // Predicted Trajectory
    if (telemetry.predictedWaypoints.length > 0) {
      const [px, py] = worldToCanvas(telemetry.playerX, telemetry.playerZ);
      ctx.save();
      ctx.setLineDash([4, 3]);
      ctx.strokeStyle = '#c084fc';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(px, py);
      for (const wp of telemetry.predictedWaypoints) {
        const [wx, wy] = worldToCanvas(wp.x, wp.z);
        ctx.lineTo(wx, wy);
      }
      ctx.stroke();
      ctx.restore();
    }

    // Entity trail & vector
    if (telemetry.enemyTrail.length > 1) {
      ctx.strokeStyle = 'rgba(248, 113, 113, 0.45)';
      ctx.lineWidth = 1.4;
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

    // Diagnostic mode: draw entity acoustic & visual sensing radii
    if (telemetry.diagnosticMode) {
      ctx.save();
      ctx.strokeStyle = 'rgba(248, 113, 113, 0.32)';
      ctx.lineWidth = 1;
      ctx.setLineDash([2, 3]);
      ctx.beginPath();
      ctx.arc(ex, ey, cellPx * 1.9, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }

    ctx.save();
    ctx.setLineDash([3, 3]);
    ctx.strokeStyle = 'rgba(248, 113, 113, 0.65)';
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.moveTo(ex, ey);
    ctx.lineTo(etx, ety);
    ctx.stroke();
    ctx.restore();

    const clampedEx = Math.max(pad + 6, Math.min(size - pad - 6, ex));
    const clampedEy = Math.max(pad + 6, Math.min(size - pad - 6, ey));
    ctx.save();
    ctx.translate(clampedEx, clampedEy);
    ctx.strokeStyle = telemetry.enemyVisible ? '#ff3b3b' : '#f97316';
    ctx.fillStyle = telemetry.enemyVisible ? '#ff3b3b' : 'rgba(249, 115, 22, 0.38)';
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
    ctx.fillStyle = 'rgba(56, 189, 248, 0.2)';
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.arc(0, 0, cellPx * 1.4, lookAngle - 0.52, lookAngle + 0.52);
    ctx.closePath();
    ctx.fill();

    ctx.rotate(lookAngle);
    ctx.fillStyle = '#38bdf8';
    ctx.beginPath();
    ctx.moveTo(6, 0);
    ctx.lineTo(-4, -3.8);
    ctx.lineTo(-2.2, 0);
    ctx.lineTo(-4, 3.8);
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

    const w = 310;
    const h = 112;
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
      { vals: telemetry.nnHidden.filter((_, i) => i % 2 === 0), x: 112, label: 'RNN 24' },
      { vals: telemetry.nnMlp.filter((_, i) => i % 2 === 0), x: 200, label: 'MLP 16' },
      { vals: telemetry.nnProbs, x: 282, label: 'OUT 5' },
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
          if (strength < 0.09) continue;
          const alpha = Math.min(0.62, strength * 0.85);
          ctx.strokeStyle =
            src[i].v * dst[j].v >= 0
              ? `rgba(192, 132, 252, ${alpha})`
              : `rgba(248, 113, 113, ${alpha})`;
          ctx.lineWidth = Math.min(1.4, 0.45 + strength * 1.2);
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
        const r = lIdx === 3 ? 4.0 : 2.6 + mag * 1.2;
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
  }, [telemetry]);

  const handleMapClick = (e: React.MouseEvent<HTMLCanvasElement>) => {
    if (!telemetry || !mapCanvasRef.current) return;
    const rect = mapCanvasRef.current.getBoundingClientRect();
    const rx = ((e.clientX - rect.left) / rect.width) * 264;
    const ry = ((e.clientY - rect.top) / rect.height) * 264;
    const pad = 8;
    const cellPx = (264 - pad * 2) / 9;
    const col = Math.floor((rx - pad) / cellPx);
    const row = Math.floor((ry - pad) / cellPx);
    if (col < 0 || col >= 9 || row < 0 || row >= 9) return;

    const targetCx = telemetry.playerCellX - 4 + col;
    const targetCz = telemetry.playerCellZ - 4 + row;
    sendCommand({ type: mapMode, cellX: targetCx, cellZ: targetCz });
  };

  if (!telemetry) return null;

  return (
    <section
      aria-label="Exclusive Predator AI Operations Console"
      className="fixed inset-0 z-30 flex flex-col bg-transparent text-[#e5e8ef] select-none"
    >
      {/* OPAQUE TOP OPERATIONS HEADER BAR */}
      <header className="flex flex-wrap items-center justify-between gap-3 border-b border-[#252c38] bg-[#080a0e] px-4 py-2">
        <div className="flex items-center gap-3 min-w-0">
          <Brain className="h-4 w-4 text-red-400 shrink-0" />
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-3 font-vhs text-xs tracking-wider text-white">
              <span className="font-semibold">PREDATOR CORE · AI OPERATIONS CONSOLE</span>
              <span className="text-[#8a96aa] tabular-nums">
                {hud.biomeLabel.toUpperCase()} · SEED {telemetry.worldSeed}
              </span>
              <span className="text-rose-300">FSM: {telemetry.fsmState}</span>
              {autoWalk && (
                <span className="text-amber-300 text-[11px]">SUBJECT AUTO-WALK</span>
              )}
            </div>
            <div className="flex flex-wrap items-center gap-3 font-vhs text-[11px] text-[#8f9bb0] truncate">
              <span className="text-amber-200">{telemetry.personalityLabel}</span>
              <span className="text-sky-300">ARCHETYPE: {telemetry.playerArchetype.toUpperCase()}</span>
              <span className="tabular-nums">
                DIRECTOR: {telemetry.directorStage.toUpperCase()} ({telemetry.directorTensionPct}%)
              </span>
              <span className="tabular-nums text-emerald-300">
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
            {telemetry.directorPaused ? (
              <Play className="h-3 w-3" />
            ) : (
              <Pause className="h-3 w-3" />
            )}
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
            <span>Diagnostics {telemetry.diagnosticMode ? 'ON' : 'OFF'}</span>
          </button>

          <button
            type="button"
            disabled={telemetry.aiPhase >= 3}
            onClick={() => sendCommand({ type: 'advance_phase' })}
            className={`flex items-center gap-1 border px-2 py-1 font-vhs text-[11px] transition-colors ${
              telemetry.aiPhase >= 3
                ? 'border-white/10 bg-white/[0.02] text-white/35 cursor-not-allowed'
                : 'border-amber-400/50 bg-amber-500/15 text-amber-200 hover:bg-amber-500/28 cursor-pointer'
            }`}
          >
            <FastForward className="h-3 w-3" />
            <span>{telemetry.aiPhase >= 3 ? 'MAX PHASE' : 'Evolve (+1)'}</span>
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

      {/* LIVE FEEDBACK STRIP */}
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

      {/* 3-COLUMN EXCLUSIVE WORKSPACE BODY */}
      <div className="flex-1 min-h-0 grid grid-cols-1 lg:grid-cols-[1.12fr_0.94fr_0.94fr]">
        {/* COLUMN 1: LIVE 3D GPU-SCISSORED OPTICAL MONITORS (TRANSPARENT CUTOUTS!) */}
        <div className="flex flex-col min-h-0 border-r border-[#252c38] bg-transparent">
          {/* AI POV BEZEL HEADER (OPAQUE) */}
          <div className="flex items-center justify-between gap-2 border-b border-[#252c38] bg-[#080a0e] px-3 py-1.5">
            <div className="flex items-center gap-2 font-vhs text-[11px] text-red-300">
              <Eye className="h-3.5 w-3.5 shrink-0" />
              <span>AI OPTICAL POV · {POV_MODE_LABELS[povMode]}</span>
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

          {/* LIVE 3D AI POV MONITOR CUTOUT */}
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
              <line x1="47" y1="50" x2="49" y2="50" stroke="rgba(248,113,113,0.65)" strokeWidth="0.35" />
              <line x1="51" y1="50" x2="53" y2="50" stroke="rgba(248,113,113,0.65)" strokeWidth="0.35" />
              <line x1="50" y1="47" x2="50" y2="49" stroke="rgba(248,113,113,0.65)" strokeWidth="0.35" />
              <line x1="50" y1="51" x2="50" y2="53" stroke="rgba(248,113,113,0.65)" strokeWidth="0.35" />
            </svg>

            <div className="pointer-events-none absolute top-2.5 left-3 flex flex-wrap items-center gap-3 font-vhs text-[10px] text-red-200 drop-shadow">
              <span className="tabular-nums">DIST {telemetry.enemyDistM.toFixed(1)}M</span>
              <span className={telemetry.enemyHasLos ? 'text-red-300 font-semibold' : 'text-amber-200'}>
                {telemetry.enemyHasLos ? 'DIRECT LOS LOCKED' : 'WALL OCCLUDED · ACOUSTIC TRACK'}
              </span>
              {telemetry.lastHeardLabel && (
                <span className="text-yellow-300">HEARD: {telemetry.lastHeardLabel.toUpperCase()}</span>
              )}
              {telemetry.blackoutActive && (
                <span className="text-amber-300 font-semibold">CIRCUIT BLACKOUT</span>
              )}
            </div>

            <div className="pointer-events-none absolute bottom-2 left-3 right-3 flex items-center justify-between font-vhs text-[10px] text-white/80 drop-shadow tabular-nums">
              <span>
                FSM: {telemetry.fsmState} · A* NODES: {telemetry.navPath?.length ?? 0}
              </span>
              <span>
                BAYES: {telemetry.nnPredictedLabel} ({telemetry.bayesianConfidencePct}% · ACC{' '}
                {telemetry.bayesianAccuracyPct}%)
              </span>
            </div>
          </div>

          {/* SUBJECT CAM BEZEL HEADER */}
          <div className="flex items-center justify-between border-y border-[#252c38] bg-[#080a0e] px-3 py-1.5">
            <div className="flex items-center gap-2 font-vhs text-[11px] text-sky-300">
              <Camera className="h-3.5 w-3.5 shrink-0" />
              <span>
                SUBJECT CAM ·{' '}
                {telemetry.playerName ? telemetry.playerName.toUpperCase() : 'UNIDENTIFIED'}
              </span>
            </div>
            <span className="font-vhs text-[10px] text-[#8d99ae] tabular-nums">
              CELL ({telemetry.playerCellX}, {telemetry.playerCellZ}) · {formatSec(telemetry.timestampSec)}
            </span>
          </div>

          {/* LIVE 3D SUBJECT CAM CUTOUT */}
          <div
            ref={subjectCamSlotRef}
            className="relative flex-1 min-h-[140px] bg-transparent overflow-hidden"
          >
            <div className="pointer-events-none absolute top-2 left-3 font-vhs text-[10px] text-sky-200/90 drop-shadow tabular-nums">
              REC · CAM-01 · {hud.biomeLabel.toUpperCase()} · {hud.modeTitle.toUpperCase()}
            </div>
            <div className="pointer-events-none absolute bottom-2 right-3 font-vhs text-[10px] text-white/75 drop-shadow tabular-nums">
              ARCHETYPE: {telemetry.playerArchetype.toUpperCase()} · FLOOR {hud.floorLevel}
            </div>
          </div>

          {/* BOTTOM BEZEL STRIP */}
          <div className="flex items-center justify-between border-t border-[#252c38] bg-[#080a0e] px-3 py-1.5 font-vhs text-[10px] text-[#8d99ae]">
            <span>DUAL-CAMERA GPU FEED · ACOUSTIC + LOS PERCEPTION</span>
            <span className="truncate max-w-[55%] text-rose-200">
              {telemetry.lastVoiceLine ? `"${telemetry.lastVoiceLine}"` : 'ACOUSTIC CHANNEL STANDBY'}
            </span>
          </div>
        </div>

        {/* COLUMN 2: TACTICAL SECTOR MAP, COGNITIVE INTELLIGENCE & RNN MONITOR */}
        <div className="flex flex-col min-h-0 overflow-y-auto border-r border-[#252c38] bg-[#090c11] p-3 space-y-2.5">
          {/* TACTICAL SECTOR MAP */}
          <div className="border border-[#232a36] bg-[#0c1017] p-2.5">
            <div className="mb-1.5 flex items-center justify-between font-vhs text-[11px]">
              <span className="text-white/90">
                SECTOR MAP · ({telemetry.playerCellX}, {telemetry.playerCellZ})
              </span>
              <span className="text-rose-300 tabular-nums">
                {telemetry.fsmState} · {telemetry.enemyDistM.toFixed(1)}M
              </span>
            </div>

            <div className="mx-auto max-w-[264px]">
              <canvas
                ref={mapCanvasRef}
                onClick={handleMapClick}
                className="w-full aspect-square border border-[#252c38] cursor-crosshair"
                title="Click any room cell to issue direct rewrite or relocation"
              />
            </div>

            <div className="mt-2 flex flex-wrap items-center justify-between gap-1 font-vhs text-[10px] text-[#95a2b7]">
              <span className="text-sky-300">■ Subject</span>
              <span className="text-rose-400">◆ Predator</span>
              <span className="text-emerald-300">⋯ A* Path</span>
              <span className="text-yellow-300">◎ Sound</span>
              <span className="text-violet-300">○ Pred</span>
            </div>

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

          {/* MULTI-LAYER COGNITIVE CORE (FSM, PERSONALITY, BAYESIAN MODEL, DIFFICULTY, MEMORY) */}
          <div className="border border-[#232a36] bg-[#0c1017] p-2.5 space-y-2 font-vhs text-[10px]">
            <div className="flex items-center justify-between">
              <span className="text-[#d9c38c]">MULTI-LAYER PREDATOR CORE</span>
              <span className="text-white/60 tabular-nums">
                TENSION {telemetry.directorTensionPct}% · {telemetry.directorStage.toUpperCase()}
              </span>
            </div>

            <div className="grid grid-cols-2 gap-1.5 text-white/75 tabular-nums">
              <div>
                FSM: <span className="text-rose-300 font-semibold">{telemetry.fsmState}</span>
              </div>
              <div className="text-right">
                STRATEGY: <span className="text-amber-200">{telemetry.activeStrategy}</span>
              </div>
              <div>
                BAYES PRED: <span className="text-sky-300">{telemetry.nnPredictedLabel}</span>
              </div>
              <div className="text-right">
                CONF/ACC:{' '}
                <span className="text-emerald-300">
                  {telemetry.bayesianConfidencePct}% / {telemetry.bayesianAccuracyPct}%
                </span>
              </div>
              <div>
                ARCHETYPE: <span className="text-violet-300 uppercase">{telemetry.playerArchetype}</span>
              </div>
              <div className="text-right">
                MEMORY:{' '}
                <span className="text-white/90">
                  {telemetry.persistentMemoryEnabled ? `${telemetry.memoryRecordCount} REC` : 'VOLATILE'}
                </span>
              </div>
            </div>

            {/* Personality & Difficulty Selectors */}
            <div className="grid grid-cols-2 gap-1.5 pt-1 border-t border-[#1e2430]">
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
                <option value="forgiving">Difficulty: Forgiving</option>
                <option value="adaptive">Difficulty: Adaptive</option>
                <option value="relentless">Difficulty: Relentless</option>
                <option value="nightmare">Difficulty: Nightmare</option>
              </select>
            </div>

            {/* Persistent Memory Controls */}
            <div className="grid grid-cols-3 gap-1 pt-0.5">
              <button
                type="button"
                onClick={() =>
                  sendCommand({
                    type: 'toggle_persistent_memory',
                    enabled: !telemetry.persistentMemoryEnabled,
                  })
                }
                className="border border-[#2a3140] bg-[#10151f] px-1.5 py-1 text-[9px] text-white/80 hover:bg-[#1a2232] cursor-pointer"
              >
                Mem: {telemetry.persistentMemoryEnabled ? 'SAVE' : 'OFF'}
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

          {/* LIVE SCRATCH RNN NEURAL ARCHITECTURE */}
          <div className="border border-[#232a36] bg-[#0c1017] p-2.5">
            <div className="mb-1.5 flex items-center justify-between font-vhs text-[11px]">
              <span className="text-white/90 tabular-nums">
                SCRATCH RNN · {telemetry.nnSteps} STEPS
              </span>
              <span className="text-violet-300 tabular-nums">
                ACC {telemetry.nnAccuracyPct}% · LOSS {telemetry.nnLoss.toFixed(2)}
              </span>
            </div>

            <canvas ref={netCanvasRef} className="w-full h-[112px] border border-[#252c38]" />

            <div className="mt-2 space-y-1">
              {MOVE_LABELS.map((label, idx) => {
                const pct = Math.round((telemetry.nnProbs[idx] ?? 0) * 100);
                const top = label === telemetry.nnPredictedLabel;
                return (
                  <div key={label} className="flex items-center gap-2 font-vhs text-[10px] tabular-nums">
                    <span className={`w-14 ${top ? 'text-violet-300 font-semibold' : 'text-[#8894a8]'}`}>
                      {label}
                    </span>
                    <div className="h-1.5 flex-1 bg-[#18202c]">
                      <div
                        className={`h-full ${top ? 'bg-violet-400' : 'bg-sky-400/60'}`}
                        style={{ width: `${Math.max(2, pct)}%` }}
                      />
                    </div>
                    <span className="w-8 text-right text-white/80">{pct}%</span>
                  </div>
                );
              })}
            </div>

            {/* World Mutation History */}
            {telemetry.mutationHistory && telemetry.mutationHistory.length > 0 && (
              <div className="mt-2 border-t border-[#232a36] pt-2 space-y-1 font-vhs text-[9px]">
                <div className="text-amber-300">WORLD MUTATION LOG</div>
                {telemetry.mutationHistory.slice(0, 3).map((m) => (
                  <div key={m.id} className="flex items-center justify-between gap-2 text-white/65">
                    <span className="truncate">{m.summary}</span>
                    <span className="shrink-0 text-white/40 tabular-nums">
                      {formatSec(m.timeSec)}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>

        {/* COLUMN 3: SUPERCHARGED AI POWERS DECK + INTERACTIVE CLI TERMINAL */}
        <div className="flex flex-col min-h-0 bg-[#090c11] p-3 space-y-2.5">
          {/* SUBJECT IDENTITY PROFILER + LIVE RECON TELEMETRY */}
          <div className="border border-red-500/25 bg-[#120b0f] p-2.5 space-y-2">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-1.5 font-vhs text-[11px] text-rose-200 truncate">
                <UserRoundSearch className="h-3.5 w-3.5 text-rose-400 shrink-0" />
                <span className="truncate">
                  SUBJECT:{' '}
                  <strong className="text-white">
                    {telemetry.playerName ? telemetry.playerName.toUpperCase() : 'ANONYMOUS'}
                  </strong>{' '}
                  · {telemetry.playerCity.toUpperCase()}
                </span>
              </div>
              <button
                type="button"
                onClick={() => sendCommand({ type: 'trigger_name_reveal' })}
                className="border border-red-400/55 bg-red-500/20 px-2 py-0.5 font-vhs text-[10px] text-red-100 hover:bg-red-500/35 cursor-pointer shrink-0"
              >
                Reveal Name
              </button>
            </div>
            <div className="grid grid-cols-2 gap-x-2 gap-y-0.5 font-vhs text-[10px] text-white/65 border-y border-white/8 py-1.5 tabular-nums">
              <div className="truncate">IP: <span className="text-red-200">{telemetry.recon.ip}</span></div>
              <div className="truncate text-right">PING: <span className="text-sky-200">{telemetry.recon.pingMs}ms</span></div>
              <div className="truncate">GPU: <span className="text-white/85">{telemetry.recon.gpuRenderer}</span></div>
              <div className="truncate text-right">NODE: <span className="text-white/85">{telemetry.recon.serverRegion}</span></div>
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
                className="flex-1 border border-[#2a3140] bg-[#07090d] px-2 py-1 font-vhs text-[11px] text-white placeholder:text-white/35 focus:border-rose-400/70 focus:outline-none"
              />
              <button
                type="submit"
                disabled={nameDraft.trim().length < 2}
                className="border border-[#343e52] bg-[#151b26] px-2.5 py-1 font-vhs text-[10px] text-white hover:bg-[#1e2636] disabled:opacity-40 cursor-pointer"
              >
                Lock
              </button>
            </form>
          </div>

          {/* SUPERCHARGED PREDATOR & GOD-MODE DIRECTIVES DECK */}
          <div className="border border-[#232a36] bg-[#0c1017] p-2.5 space-y-2">
            <div className="flex items-center justify-between font-vhs text-[11px] gap-2">
              <span className="flex items-center gap-1.5 text-red-200 truncate">
                <Activity className="h-3.5 w-3.5 text-red-400 shrink-0" />
                <span className="truncate">WORLD &amp; PREDATOR DIRECTIVES</span>
              </span>
              <button
                type="button"
                onClick={() => sendCommand({ type: 'set_god_mode', enabled: !telemetry.godMode })}
                className={`px-2 py-0.5 font-vhs text-[10px] font-semibold cursor-pointer shrink-0 ${
                  telemetry.godMode
                    ? 'bg-red-500 text-white hover:bg-red-400'
                    : 'border border-white/20 bg-white/[0.06] text-white/70'
                }`}
              >
                {telemetry.godMode ? `GOD MODE ${telemetry.chaosLevelPct}%` : 'STANDARD'}
              </button>
            </div>

            <div className="grid grid-cols-2 gap-1.5">
              <button
                type="button"
                onClick={() => sendCommand({ type: 'director_pulse' })}
                className="col-span-2 flex items-center justify-center gap-1.5 border border-red-400/70 bg-red-500/25 px-2 py-1.5 font-vhs text-[10px] font-semibold text-red-100 hover:bg-red-500/40 cursor-pointer"
              >
                <Flame className="h-3 w-3 shrink-0" />
                <span>AUTONOMOUS DIRECTOR PULSE</span>
              </button>
              <button
                type="button"
                onClick={() => sendCommand({ type: 'gravity_invert' })}
                className="flex items-center justify-center gap-1.5 border border-fuchsia-400/50 bg-fuchsia-500/18 px-2 py-1.5 font-vhs text-[10px] text-fuchsia-200 hover:bg-fuchsia-500/30 cursor-pointer"
              >
                <RefreshCw className="h-3 w-3 shrink-0" />
                <span>Invert Gravity</span>
              </button>
              <button
                type="button"
                onClick={() => sendCommand({ type: 'mirror_stalker' })}
                className="flex items-center justify-center gap-1.5 border border-rose-400/50 bg-rose-500/18 px-2 py-1.5 font-vhs text-[10px] text-rose-100 hover:bg-rose-500/32 cursor-pointer"
              >
                <Crosshair className="h-3 w-3 shrink-0" />
                <span>Mirror Stalker</span>
              </button>
              <button
                type="button"
                onClick={() => sendCommand({ type: 'crimson_lockdown' })}
                className="flex items-center justify-center gap-1.5 border border-red-500/55 bg-red-600/18 px-2 py-1.5 font-vhs text-[10px] text-red-200 hover:bg-red-600/32 cursor-pointer"
              >
                <Zap className="h-3 w-3 shrink-0" />
                <span>Crimson Lockdown</span>
              </button>
              <button
                type="button"
                onClick={() => sendCommand({ type: 'reality_fracture' })}
                className="flex items-center justify-center gap-1.5 border border-violet-400/50 bg-violet-500/18 px-2 py-1.5 font-vhs text-[10px] text-violet-200 hover:bg-violet-500/32 cursor-pointer"
              >
                <Cpu className="h-3 w-3 shrink-0" />
                <span>Reality Fracture</span>
              </button>
              <button
                type="button"
                onClick={() => sendCommand({ type: 'blackout_circuit' })}
                className="flex items-center justify-center gap-1.5 border border-amber-400/45 bg-amber-500/15 px-2 py-1.5 font-vhs text-[10px] text-amber-200 hover:bg-amber-500/28 cursor-pointer"
              >
                <Zap className="h-3 w-3 shrink-0" />
                <span>Blackout Lights</span>
              </button>
              <button
                type="button"
                onClick={() => sendCommand({ type: 'force_ambush', behind: true })}
                className="flex items-center justify-center gap-1.5 border border-red-400/50 bg-red-500/18 px-2 py-1.5 font-vhs text-[10px] text-red-100 hover:bg-red-500/32 cursor-pointer"
              >
                <Crosshair className="h-3 w-3 shrink-0" />
                <span>Deploy Ambush</span>
              </button>
              <button
                type="button"
                onClick={() => sendCommand({ type: 'seal_predicted' })}
                className="flex items-center justify-center gap-1.5 border border-orange-400/45 bg-orange-500/15 px-2 py-1.5 font-vhs text-[10px] text-orange-200 hover:bg-orange-500/28 cursor-pointer"
              >
                <Lock className="h-3 w-3 shrink-0" />
                <span>Seal Predicted</span>
              </button>
              <button
                type="button"
                onClick={() => sendCommand({ type: 'synthesize_level' })}
                className="flex items-center justify-center gap-1.5 border border-sky-400/40 bg-sky-500/12 px-2 py-1.5 font-vhs text-[10px] text-sky-200 hover:bg-sky-500/24 cursor-pointer"
              >
                <Cpu className="h-3 w-3 shrink-0" />
                <span>Synth AI Level</span>
              </button>
              <button
                type="button"
                onClick={() => sendCommand({ type: 'force_challenge' })}
                className="flex items-center justify-center gap-1.5 border border-rose-400/45 bg-rose-500/16 px-2 py-1.5 font-vhs text-[10px] text-rose-100 hover:bg-rose-500/28 cursor-pointer"
              >
                <MessageSquareWarning className="h-3 w-3 shrink-0" />
                <span>Taunt Voice</span>
              </button>
              <button
                type="button"
                onClick={() => sendCommand({ type: 'banish_enemy' })}
                className="flex items-center justify-center gap-1.5 border border-[#2c3445] bg-[#121722] px-2 py-1.5 font-vhs text-[10px] text-white/80 hover:bg-[#1a2232] cursor-pointer"
              >
                <EyeOff className="h-3 w-3 shrink-0" />
                <span>Banish (Resist)</span>
              </button>
              <button
                type="button"
                onClick={() => sendCommand({ type: 'silence_voice' })}
                className="flex items-center justify-center gap-1.5 border border-[#2c3445] bg-[#121722] px-2 py-1.5 font-vhs text-[10px] text-white/80 hover:bg-[#1a2232] cursor-pointer"
              >
                <VolumeX className="h-3 w-3 shrink-0" />
                <span>Mute (Resist)</span>
              </button>
            </div>

            {/* AUTONOMY SLIDER */}
            <div className="flex items-center gap-2 pt-1 border-t border-[#1e2430]">
              <Flame className="h-3.5 w-3.5 text-red-400 shrink-0" />
              <input
                aria-label="AI Autonomy Throttle"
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
                className="border border-red-400/40 bg-red-500/15 px-2 py-0.5 font-vhs text-[10px] text-red-200 hover:bg-red-500/28 cursor-pointer"
              >
                Set {sliderDraft}%
              </button>
            </div>
          </div>

          {/* MEMORY ARTIFACT VAULT AGENT */}
          <div className="border border-[#d9c38c]/30 bg-[#110f0b] p-2.5 space-y-1.5">
            <div className="flex items-center justify-between gap-2 font-vhs text-[10px]">
              <span className="flex items-center gap-1.5 text-[#f1dfb1] truncate">
                <FolderOpen className="h-3.5 w-3.5 text-[#d9c38c] shrink-0" />
                <span className="truncate">
                  VAULT ·{' '}
                  {telemetry.memoryVault.granted
                    ? `${telemetry.memoryVault.folderLabel} (${telemetry.memoryVault.unearthedCount}/${telemetry.memoryVault.totalIndexed})`
                    : 'NOT LINKED'}
                </span>
              </span>
              <div className="flex items-center gap-1 shrink-0">
                <button
                  type="button"
                  onClick={onGrantMemoryFolder}
                  className="border border-[#d9c38c]/45 bg-[#d9c38c]/15 px-2 py-0.5 text-[#f5e5ba] hover:bg-[#d9c38c]/28 cursor-pointer"
                >
                  {telemetry.memoryVault.granted ? 'Folder' : 'Grant'}
                </button>
                <button
                  type="button"
                  disabled={!telemetry.memoryVault.granted}
                  onClick={() => sendCommand({ type: 'project_memory_artifact' })}
                  className="flex items-center gap-1 border border-emerald-400/45 bg-emerald-500/16 px-2 py-0.5 text-emerald-200 hover:bg-emerald-500/30 disabled:opacity-35 cursor-pointer"
                >
                  <ImageIcon className="h-3 w-3" />
                  <span>Project 3D</span>
                </button>
              </div>
            </div>
          </div>

          {/* INTERACTIVE AI COMMAND TERMINAL + LIVE THOUGHT STREAM */}
          <div className="flex-1 min-h-0 flex flex-col border border-[#232a36] bg-[#07090d]">
            <div className="flex items-center justify-between border-b border-[#1e2430] bg-[#0c1017] px-2.5 py-1.5 font-vhs text-[10px] text-[#9aa6ba]">
              <span className="flex items-center gap-1.5 text-emerald-300">
                <Terminal className="h-3.5 w-3.5" />
                <span>PREDATOR COMMAND CONSOLE &amp; COGNITIVE FEED</span>
              </span>
              <span className="tabular-nums">{telemetry.thoughtLog.length} LOGS</span>
            </div>

            <div
              ref={cliScrollRef}
              className="flex-1 min-h-[110px] overflow-y-auto p-2 space-y-1.5 font-vhs text-[10px]"
            >
              {telemetry.thoughtLog.slice(0, 10).map((ev) => {
                const st = THOUGHT_STYLE[ev.kind];
                return (
                  <div key={ev.id} className="border border-white/8 bg-white/[0.02] px-2 py-1">
                    <div className="flex items-center justify-between gap-2">
                      <span className={`font-semibold ${st.tagClass}`}>
                        [{st.tag}] {ev.title}
                      </span>
                      <span className="text-white/40 shrink-0 tabular-nums">
                        {formatSec(ev.timeSec)}
                      </span>
                    </div>
                    <p className="text-white/70 leading-snug">{ev.detail}</p>
                  </div>
                );
              })}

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
                          : 'text-[#8d99ae]'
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
              className="flex items-center border-t border-[#1e2430] bg-[#0c1017] px-2 py-1.5 gap-1.5"
            >
              <span className="font-vhs text-xs text-emerald-400">&gt;</span>
              <input
                type="text"
                value={cliInput}
                onChange={(e) => setCliInput(e.target.value)}
                placeholder="blackout, ambush, invert, pause, diag, personality mimic, help..."
                className="flex-1 bg-transparent font-vhs text-[11px] text-white placeholder:text-white/30 focus:outline-none"
              />
              <button
                type="submit"
                className="border border-emerald-400/40 bg-emerald-500/15 px-2 py-0.5 font-vhs text-[10px] text-emerald-200 hover:bg-emerald-500/28 cursor-pointer"
              >
                RUN
              </button>
            </form>
          </div>
        </div>
      </div>
    </section>
  );
};
