import React, { useEffect, useState } from 'react';
import {
  Activity,
  Cpu,
  Flame,
  FolderOpen,
  Globe,
  Play,
  Server,
  Settings,
  ShieldAlert,
  Sparkles,
  X,
} from 'lucide-react';
import {
  AiDossierResponse,
  EngineSettings,
  MemoryVaultSnapshot,
  SubjectEnvironmentRecon,
  SubjectIntakeProfile,
} from '../engine/types';
import { requestSubjectDossier } from '../engine/aiDirectorClient';
import type { DesktopZipStatus } from '../App';
import { SettingsPanel } from './SettingsPanel';
import { WindowsExeDownloadButton } from './WindowsExeDownloadButton';

interface PreGameDossierProps {
  recon: SubjectEnvironmentRecon;
  reconLoading: boolean;
  memoryVault: MemoryVaultSnapshot;
  settings: EngineSettings;
  desktopZip: DesktopZipStatus;
  onUpdateSettings: (partial: Partial<EngineSettings>) => void;
  onResetSettings: () => void;
  onGrantMemoryFolder: () => void;
  onClearMemoryVault: () => void;
  onResetAiMemory: () => void;
  onExportAiMemory: () => void;
  onCompleteIntake: (
    profile: SubjectIntakeProfile,
    launchMode: 'god_endless' | 'campaign' | 'title',
  ) => void;
}

const PHOBIA_OPTIONS = [
  'Darkness & Sudden Blackouts',
  'Being Watched From Behind',
  'Tight Corridors & Being Trapped',
  'Deep Flooded Spaces',
  'Uncanny Empty Homes',
];

const ALONE_OPTIONS = ['Yes, alone right now', 'Someone is nearby', 'Refuse to answer'];

export const PreGameDossier: React.FC<PreGameDossierProps> = ({
  recon,
  reconLoading,
  memoryVault,
  settings,
  desktopZip,
  onUpdateSettings,
  onResetSettings,
  onGrantMemoryFolder,
  onClearMemoryVault,
  onResetAiMemory,
  onExportAiMemory,
  onCompleteIntake,
}) => {
  const [name, setName] = useState('');
  const [phobia, setPhobia] = useState(PHOBIA_OPTIONS[1]);
  const [playingAlone, setPlayingAlone] = useState(ALONE_OPTIONS[0]);
  const [godMode, setGodMode] = useState(true);
  const [settingsOpen, setSettingsOpen] = useState(false);

  const isDesktopRuntime =
    typeof window !== 'undefined' &&
    Boolean((window as unknown as { thresholdDesktop?: { isDesktop?: boolean } }).thresholdDesktop?.isDesktop);

  const [phase, setPhase] = useState<'form' | 'analyzing' | 'dossier'>('form');
  const [dossier, setDossier] = useState<AiDossierResponse | null>(null);
  const [dossierError, setDossierError] = useState<string | null>(null);
  const [liveClock, setLiveClock] = useState(() =>
    new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' }),
  );

  useEffect(() => {
    const id = window.setInterval(() => {
      setLiveClock(
        new Date().toLocaleTimeString([], {
          hour: '2-digit',
          minute: '2-digit',
          second: '2-digit',
        }),
      );
    }, 1000);
    return () => window.clearInterval(id);
  }, []);

  const handleAnalyzeSubject = async (e: React.FormEvent) => {
    e.preventDefault();
    setPhase('analyzing');
    setDossierError(null);

    const { dossier: result, error } = await requestSubjectDossier({
      name: name.trim() || 'Unnamed Subject',
      phobia,
      playingAlone,
      godMode,
      localTime: liveClock,
      recon,
    });

    if (result) {
      setDossier(result);
    } else if (error) {
      setDossierError(error);
    }
    setPhase('dossier');
  };

  const launchWith = (mode: 'god_endless' | 'campaign' | 'title') => {
    onCompleteIntake(
      {
        name: name.trim(),
        phobia,
        playingAlone,
        godMode,
        dossier,
      },
      mode,
    );
  };

  const locationDisplay = [recon.city, recon.region, recon.country]
    .filter((p) => p && p.trim().length > 0)
    .join(', ');

  return (
    <section
      aria-label="Pre-game subject reconnaissance and intake"
      className="fixed inset-0 z-40 flex items-center justify-center bg-[#06070a]/92 p-4 sm:p-8 overflow-y-auto"
    >
      <div className="w-full max-w-5xl rounded-lg border border-red-500/25 bg-[#090b0f]/98 shadow-2xl overflow-hidden">
        {/* Top bar */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-white/10 bg-[#0d1016] px-6 py-4">
          <div className="space-y-0.5">
            <p className="font-vhs text-xs uppercase tracking-[0.26em] text-red-400">
              Threshold · Pre-Entry Autonomous Reconnaissance
            </p>
            <h1 className="font-vhs text-2xl sm:text-3xl font-semibold tracking-[0.12em] text-[#f3efe2]">
              SUBJECT LINK ESTABLISHED
            </h1>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <button
              type="button"
              onClick={() => onUpdateSettings({ allowTelemetry: !settings.allowTelemetry })}
              className={`flex items-center gap-1.5 rounded border px-3 py-1.5 text-xs font-medium transition-colors cursor-pointer ${
                settings.allowTelemetry
                  ? 'border-amber-400/45 bg-amber-500/12 text-amber-100 hover:bg-amber-500/22'
                  : 'border-emerald-400/50 bg-emerald-500/15 text-emerald-200 hover:bg-emerald-500/25'
              }`}
              title="Toggle live network/IP reconnaissance vs fictionalized offline dossier"
            >
              <span>Telemetry: {settings.allowTelemetry ? 'LIVE' : 'MASKED'}</span>
            </button>

            <button
              type="button"
              onClick={() => setSettingsOpen(true)}
              className="flex items-center gap-1.5 rounded border border-white/15 bg-white/[0.05] px-3 py-1.5 text-xs font-medium text-white/85 hover:bg-white/[0.12] hover:text-white transition-colors cursor-pointer"
            >
              <Settings className="h-3.5 w-3.5 text-[#d9c38c]" />
              <span>Settings</span>
            </button>

            {!isDesktopRuntime && (
              <WindowsExeDownloadButton
                desktopZip={desktopZip}
                className="flex items-center gap-1.5 rounded border border-sky-400/55 bg-sky-500/20 px-3 py-1.5 text-xs font-semibold text-sky-100 hover:bg-sky-500/30 transition-colors"
              />
            )}

            <div className="font-vhs text-right text-xs tabular-nums pl-1">
              <div className="text-[#f3efe2]">{liveClock}</div>
              <div className="text-white/50">{recon.timezone}</div>
            </div>
          </div>
        </div>

        {/* Main 2-column split */}
        <div className="grid grid-cols-1 lg:grid-cols-12 divide-y lg:divide-y-0 lg:divide-x divide-white/10">
          {/* LEFT COLUMN: Live Auto-Detected Browser, IP, Location, GPU & Server Recon */}
          <div className="lg:col-span-5 p-6 space-y-5 bg-[#07090d]">
            <div className="flex items-center justify-between">
              <h2 className="font-vhs text-xs uppercase tracking-[0.2em] text-[#d9c38c]">
                Live Environment Scan
              </h2>
              <span className="font-vhs text-[11px] text-white/55 tabular-nums">
                {reconLoading ? 'Probing network...' : `Ping ${recon.pingMs} ms`}
              </span>
            </div>

            {/* Network & Geolocation */}
            <div className="space-y-2 border-t border-white/8 pt-3">
              <div className="flex items-center gap-2 text-xs font-medium text-red-300">
                <Globe className="h-3.5 w-3.5" />
                <span>Network &amp; Physical Location</span>
              </div>
              <dl className="grid grid-cols-2 gap-x-3 gap-y-1.5 font-vhs text-xs">
                <dt className="text-white/45">Public IP</dt>
                <dd className="text-right text-[#f3efe2] tabular-nums truncate">{recon.ip}</dd>

                <dt className="text-white/45">Location</dt>
                <dd className="text-right text-[#f3efe2] truncate" title={locationDisplay}>
                  {locationDisplay || 'Scanning...'}
                </dd>

                <dt className="text-white/45">Network / ISP</dt>
                <dd className="text-right text-white/80 truncate" title={recon.isp}>
                  {recon.isp}
                </dd>

                {recon.latitude !== null && recon.longitude !== null && (
                  <>
                    <dt className="text-white/45">Coordinates</dt>
                    <dd className="text-right text-amber-200/90 tabular-nums">
                      {recon.latitude.toFixed(2)}, {recon.longitude.toFixed(2)}
                    </dd>
                  </>
                )}

                <dt className="text-white/45">Link Type</dt>
                <dd className="text-right text-white/75">{recon.networkType}</dd>
              </dl>
            </div>

            {/* Server Architecture */}
            <div className="space-y-2 border-t border-white/8 pt-3">
              <div className="flex items-center gap-2 text-xs font-medium text-sky-300">
                <Server className="h-3.5 w-3.5" />
                <span>Server &amp; AI Core Node</span>
              </div>
              <dl className="grid grid-cols-2 gap-x-3 gap-y-1.5 font-vhs text-xs">
                <dt className="text-white/45">Server Host</dt>
                <dd className="text-right text-[#f3efe2] truncate" title={recon.serverHost}>
                  {recon.serverHost}
                </dd>

                <dt className="text-white/45">Region / Zone</dt>
                <dd className="text-right text-white/80 truncate">{recon.serverRegion}</dd>

                <dt className="text-white/45">Host Node</dt>
                <dd className="text-right text-white/75 truncate">{recon.serverNode}</dd>

                <dt className="text-white/45">Autonomous Core</dt>
                <dd
                  className={`text-right ${
                    recon.aiEngineOnline ? 'text-emerald-300' : 'text-amber-300'
                  }`}
                >
                  {recon.aiEngineOnline ? 'Gemini 4 + Local RNN' : 'Local Neural Engine'}
                </dd>
              </dl>
            </div>

            {/* Client Hardware Fingerprint */}
            <div className="space-y-2 border-t border-white/8 pt-3">
              <div className="flex items-center gap-2 text-xs font-medium text-[#d9c38c]">
                <Cpu className="h-3.5 w-3.5" />
                <span>Client Hardware Profile</span>
              </div>
              <dl className="grid grid-cols-2 gap-x-3 gap-y-1.5 font-vhs text-xs">
                <dt className="text-white/45">GPU Renderer</dt>
                <dd className="text-right text-[#f3efe2] truncate" title={recon.gpuRenderer}>
                  {recon.gpuRenderer}
                </dd>

                <dt className="text-white/45">OS / Browser</dt>
                <dd className="text-right text-white/80">
                  {recon.osLabel} · {recon.browserLabel}
                </dd>

                <dt className="text-white/45">CPU / Display</dt>
                <dd className="text-right text-white/80 tabular-nums">
                  {recon.cpuCores} Threads · {recon.screenLabel}
                </dd>

                {recon.memoryGb !== null && (
                  <>
                    <dt className="text-white/45">Memory</dt>
                    <dd className="text-right text-white/80 tabular-nums">{recon.memoryGb} GB</dd>
                  </>
                )}

                {recon.batteryPct !== null && (
                  <>
                    <dt className="text-white/45">Device Battery</dt>
                    <dd className="text-right text-amber-200 tabular-nums">
                      {recon.batteryPct}% {recon.batteryCharging ? '(Charging)' : '(Draining)'}
                    </dd>
                  </>
                )}
              </dl>
            </div>

            <p className="font-vhs text-[11px] leading-relaxed text-white/45 border-t border-white/8 pt-3">
              The autonomous predator reads these live signals during play to customize corridors,
              wall warnings, and spoken taunts. Data stays in this session only.
            </p>
          </div>

          {/* RIGHT COLUMN: Psychological Intake Form -> Live AI Dossier */}
          <div className="lg:col-span-7 p-6 flex flex-col justify-between space-y-5">
            {phase === 'form' && (
              <form onSubmit={handleAnalyzeSubject} className="space-y-5">
                <div className="space-y-1">
                  <h2 className="font-vhs text-sm uppercase tracking-[0.18em] text-[#f3efe2]">
                    Subject Psychological Calibration
                  </h2>
                  <p className="text-xs text-white/60 leading-relaxed">
                    Answer before entering. The AI architect will synthesize a bespoke hunting
                    doctrine and continuously invent custom 3D levels around your answers.
                  </p>
                </div>

                {/* 1. Name */}
                <div className="space-y-1.5">
                  <label
                    htmlFor="intake-subject-name"
                    className="block text-xs font-medium text-white/80"
                  >
                    1. What should the entity call you?
                  </label>
                  <input
                    id="intake-subject-name"
                    type="text"
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder="Enter your name (or leave blank to stay anonymous)"
                    maxLength={22}
                    autoFocus
                    className="w-full rounded-md border border-white/15 bg-[#0c0f15] px-3.5 py-2.5 font-vhs text-sm text-[#f3efe2] placeholder:text-white/30 focus:border-red-400/70 focus:outline-none"
                  />
                </div>

                {/* 2. Primary Fear */}
                <div className="space-y-2">
                  <span className="block text-xs font-medium text-white/80">
                    2. Which unsettles you most?
                  </span>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
                    {PHOBIA_OPTIONS.map((opt) => (
                      <button
                        key={opt}
                        type="button"
                        onClick={() => setPhobia(opt)}
                        className={`rounded border px-3 py-2 text-left text-xs transition-colors cursor-pointer ${
                          phobia === opt
                            ? 'border-red-400/70 bg-red-500/15 text-[#ffddd6]'
                            : 'border-white/12 bg-white/[0.03] text-white/75 hover:bg-white/[0.08]'
                        }`}
                      >
                        {opt}
                      </button>
                    ))}
                  </div>
                </div>

                {/* 3. Playing alone */}
                <div className="space-y-2">
                  <span className="block text-xs font-medium text-white/80">
                    3. Are you alone in the room right now?
                  </span>
                  <div className="grid grid-cols-3 gap-1.5">
                    {ALONE_OPTIONS.map((opt) => (
                      <button
                        key={opt}
                        type="button"
                        onClick={() => setPlayingAlone(opt)}
                        className={`rounded border px-2.5 py-2 text-center text-xs transition-colors cursor-pointer ${
                          playingAlone === opt
                            ? 'border-[#d9c38c]/75 bg-[#d9c38c]/15 text-[#f4e4b8]'
                            : 'border-white/12 bg-white/[0.03] text-white/70 hover:bg-white/[0.08]'
                        }`}
                      >
                        {opt}
                      </button>
                    ))}
                  </div>
                </div>

                {/* 4. GOD MODE Toggle */}
                <div className="rounded-md border border-red-500/35 bg-red-950/20 p-3.5 flex items-center justify-between gap-4">
                  <div className="space-y-0.5">
                    <div className="flex items-center gap-2 text-xs font-semibold text-red-200">
                      <Flame className="h-4 w-4 text-red-400" />
                      <span>GOD MODE · Unchained Autonomous AI</span>
                    </div>
                    <p className="text-[11px] text-red-100/70 leading-relaxed">
                      Maximum AI autonomy: invents new 3D nightmare levels on the go, tilts
                      gravity, spawns mirror stalkers, triggers crimson lockdowns, and hijacks your
                      HUD with live telemetry.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setGodMode((prev) => !prev)}
                    className={`shrink-0 rounded px-3 py-1.5 font-vhs text-xs font-semibold transition-colors cursor-pointer ${
                      godMode
                        ? 'bg-red-500 text-white hover:bg-red-400'
                        : 'border border-white/20 bg-white/[0.06] text-white/70 hover:bg-white/[0.12]'
                    }`}
                  >
                    {godMode ? 'ENABLED' : 'STANDARD'}
                  </button>
                </div>

                {/* 5. Optional Local Memory Artifact Vault (100% Local Opt-In) */}
                <div className="rounded-md border border-[#d9c38c]/30 bg-[#12100b]/80 p-3.5 flex items-center justify-between gap-4">
                  <div className="space-y-0.5 min-w-0">
                    <div className="flex items-center gap-2 text-xs font-semibold text-[#f1dfb1]">
                      <FolderOpen className="h-4 w-4 text-[#d9c38c] shrink-0" />
                      <span className="truncate">
                        {memoryVault.granted
                          ? `Memory Vault Linked · ${memoryVault.folderLabel}`
                          : 'Memory Artifact Vault (Optional Opt-In)'}
                      </span>
                    </div>
                    <p className="text-[11px] text-white/65 leading-relaxed">
                      {memoryVault.granted
                        ? `${memoryVault.unearthedCount} of ${memoryVault.totalIndexed} local files unearthed (${memoryVault.imageCount} img · ${memoryVault.audioCount} audio · ${memoryVault.textCount} text). Processed 100% locally.`
                        : 'Grant one folder of your choice so the AI gradually discovers 1–2 files per run, projects your images onto corridor walls, and warps audio/text into the maze (100% local, never uploaded).'}
                    </p>
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    {memoryVault.granted && (
                      <button
                        type="button"
                        onClick={onClearMemoryVault}
                        className="rounded border border-white/15 bg-white/[0.04] px-2.5 py-1.5 font-vhs text-xs text-white/70 hover:bg-white/[0.12] hover:text-white transition-colors cursor-pointer"
                      >
                        Clear
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={onGrantMemoryFolder}
                      className="rounded border border-[#d9c38c]/55 bg-[#d9c38c]/15 px-3 py-1.5 font-vhs text-xs font-semibold text-[#f5e5ba] hover:bg-[#d9c38c]/28 transition-colors cursor-pointer"
                    >
                      {memoryVault.granted ? 'Change Folder' : 'Grant Folder'}
                    </button>
                  </div>
                </div>

                {/* Submit & Fast Skip */}
                <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                  <button
                    type="button"
                    onClick={() => launchWith('title')}
                    className="text-xs text-white/55 hover:text-white transition-colors cursor-pointer"
                  >
                    Skip to Title Screen
                  </button>

                  <button
                    type="submit"
                    className="flex items-center gap-2 rounded-md bg-red-500 px-5 py-2.5 text-sm font-semibold text-white hover:bg-red-400 transition-colors cursor-pointer"
                  >
                    <Sparkles className="h-4 w-4" />
                    <span>Generate AI Dossier &amp; Proceed</span>
                  </button>
                </div>
              </form>
            )}

            {phase === 'analyzing' && (
              <div className="flex-1 flex flex-col items-center justify-center text-center py-12 space-y-4">
                <Activity className="h-9 w-9 text-red-400 animate-spin" />
                <div className="space-y-1.5">
                  <h2 className="font-vhs text-lg tracking-wider text-[#f3efe2]">
                    COMPILING PSYCHOLOGICAL PROFILE
                  </h2>
                  <p className="font-vhs text-xs text-white/60 max-w-md">
                    Correlating {recon.city} network node ({recon.ip}), {recon.gpuRenderer}, and
                    stated fear ({phobia}) into custom neural hunting doctrine...
                  </p>
                </div>
              </div>
            )}

            {phase === 'dossier' && (
              <div className="space-y-5 flex-1 flex flex-col justify-between">
                <div className="space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/10 pb-3">
                    <div>
                      <p className="font-vhs text-[11px] uppercase tracking-[0.2em] text-red-400">
                        AI Subject Dossier Compiled
                      </p>
                      <h2 className="font-vhs text-xl font-semibold text-[#f3efe2]">
                        {dossier?.codename ?? `SUBJECT · ${(name.trim() || 'UNKNOWN').toUpperCase()}`}
                      </h2>
                    </div>
                    <div className="font-vhs text-right tabular-nums">
                      <div className="text-[11px] text-white/50">AI Threat Lock</div>
                      <div className="text-lg font-semibold text-red-400">
                        {dossier?.threatRatingPct ?? 94}%
                      </div>
                    </div>
                  </div>

                  {dossierError && (
                    <div className="rounded border border-amber-400/35 bg-amber-950/30 p-3 flex items-start gap-2.5 text-xs text-amber-200">
                      <ShieldAlert className="h-4 w-4 shrink-0 mt-0.5" />
                      <div>
                        Cloud Gemini Director returned an error ({dossierError}). Local Recurrent
                        Neural Predator &amp; Autonomous Synthesizer remain at full power.
                      </div>
                    </div>
                  )}

                  <div className="space-y-3">
                    <div className="rounded border border-white/10 bg-[#07090d] p-4 space-y-2">
                      <div className="font-vhs text-[11px] uppercase tracking-[0.18em] text-[#d9c38c]">
                        Hunting Doctrine · {dossier?.huntingDoctrine ?? 'ADAPTIVE SPATIAL PREDATION'}
                      </div>
                      <p className="text-sm leading-relaxed text-[#ece8dc]">
                        {dossier?.psychEval ??
                          `Subject tracked via ${recon.city} (${recon.ip}) running ${recon.gpuRenderer}. Spatial corridors calibrated to exploit ${phobia.toLowerCase()}.`}
                      </p>
                    </div>

                    <div className="rounded border border-red-500/30 bg-[#14080a] p-4">
                      <div className="font-vhs text-[11px] uppercase tracking-[0.18em] text-red-400 mb-1">
                        Direct Transmission
                      </div>
                      <p className="font-vhs text-sm italic text-[#ffd2ca]">
                        &ldquo;
                        {dossier?.openingWhisper ??
                          `Welcome to the architecture${name.trim() ? `, ${name.trim()}` : ''}. It is ${liveClock} in ${recon.city}, and every corridor ahead is already listening.`}
                        &rdquo;
                      </p>
                    </div>
                  </div>
                </div>

                {/* Launch options */}
                <div className="space-y-2.5 pt-2">
                  <button
                    type="button"
                    onClick={() => launchWith('god_endless')}
                    className="flex w-full items-center justify-between rounded-md bg-red-500 px-4 py-3 text-left text-sm font-semibold text-white hover:bg-red-400 transition-colors cursor-pointer"
                  >
                    <span className="flex items-center gap-2.5">
                      <Flame className="h-4 w-4" />
                      <span>Enter GOD MODE · Endless Autonomous Nightmare</span>
                    </span>
                    <span className="font-vhs text-xs text-white/85">AI Builds Every Level</span>
                  </button>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    <button
                      type="button"
                      onClick={() => launchWith('campaign')}
                      className="flex items-center justify-center gap-2 rounded-md bg-[#d9c38c] px-4 py-2.5 text-xs font-semibold text-[#0d0e11] hover:bg-[#ead8a8] transition-colors cursor-pointer"
                    >
                      <Play className="h-3.5 w-3.5 fill-current" />
                      <span>Start 6-Chapter Campaign</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => launchWith('title')}
                      className="rounded-md border border-white/15 bg-white/[0.04] px-4 py-2.5 text-xs font-medium text-white/80 hover:bg-white/[0.1] cursor-pointer"
                    >
                      Open Title &amp; Chapter Select
                    </button>
                  </div>
                </div>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Pre-Entry Settings & Resolution Modal */}
      {settingsOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#07080a]/92 p-4">
          <div className="w-full max-w-2xl border border-[#22262f] bg-[#0d0f13] p-6 space-y-4 max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between border-b border-[#22262f] pb-3">
              <div>
                <p className="font-mono-tech text-[10px] uppercase tracking-[0.2em] text-[#d6b87a]">
                  THRESHOLD · CONFIGURATION
                </p>
                <h2 className="font-display text-lg font-semibold uppercase text-[#e5e2d9]">
                  Display, Graphics &amp; 8-Bus Audio
                </h2>
              </div>
              <button
                type="button"
                onClick={() => setSettingsOpen(false)}
                className="border border-[#22262f] hover:border-[#d6b87a] p-1.5 text-[#989b9f] hover:text-[#e5e2d9] cursor-pointer"
                aria-label="Close settings"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <SettingsPanel
              settings={settings}
              desktopZipReady={desktopZip.ready}
              desktopZipSizeMb={desktopZip.sizeMb}
              desktopZipUrl={desktopZip.downloadUrl}
              onUpdateSettings={onUpdateSettings}
              onResetSettings={onResetSettings}
              onResetAiMemory={onResetAiMemory}
              onExportAiMemory={onExportAiMemory}
            />
          </div>
        </div>
      )}
    </section>
  );
};
