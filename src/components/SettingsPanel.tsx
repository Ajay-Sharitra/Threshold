import React, { useEffect, useState } from 'react';
import {
  DEFAULT_ACCESSIBILITY,
  DEFAULT_AUDIO_BUSES,
  DEFAULT_KEYBINDS,
  formatKeyCode,
  GRAPHICS_PRESET_PROFILES,
  PersistentSaveData,
} from '../engine/saveManager';
import {
  AiDifficulty,
  AudioBusVolumes,
  DisplayMode,
  EngineSettings,
  GraphicsQuality,
  KeybindMap,
  MenuBackdropId,
  ResolutionPreset,
  VhsPreset,
} from '../engine/types';

export interface SettingsPanelProps {
  settings: EngineSettings;
  saveData?: PersistentSaveData;
  desktopZipReady?: boolean;
  desktopZipSizeMb?: string | null;
  desktopZipUrl?: string;
  onUpdateSettings: (partial: Partial<EngineSettings>) => void;
  onResetSettings: () => void;
  onResetAiMemory?: () => void;
  onExportAiMemory?: () => void;
  onExportSaveJson?: () => void;
  onResetSaveData?: () => void;
  onOpenReconDossier?: () => void;
  onPlayUiCue?: (kind: 'hover' | 'click' | 'confirm' | 'alert' | 'error') => void;
}

type SettingsTab = 'display' | 'graphics' | 'audio' | 'controls' | 'accessibility' | 'system';

const KEYBIND_LABELS: Array<{ key: keyof KeybindMap; label: string }> = [
  { key: 'moveForward', label: 'Move Forward' },
  { key: 'moveBack', label: 'Move Backward' },
  { key: 'moveLeft', label: 'Strafe Left' },
  { key: 'moveRight', label: 'Strafe Right' },
  { key: 'sprint', label: 'Sprint' },
  { key: 'crouch', label: 'Crouch Toggle' },
  { key: 'interact', label: 'Interact / Use' },
  { key: 'flashlight', label: 'Flashlight Toggle' },
  { key: 'inventory', label: 'Inventory & Gear' },
  { key: 'map', label: 'Portable Map' },
  { key: 'recorder', label: 'Microcassette Recorder' },
  { key: 'decoy', label: 'Deploy Acoustic Decoy' },
  { key: 'flare', label: 'Ignite Flare / Throw Prop' },
  { key: 'medkit', label: 'Apply Field Stabilizer' },
  { key: 'mission', label: 'Mission Graph' },
  { key: 'aiConsole', label: 'AI Operations Console' },
];

const AUDIO_BUS_LABELS: Array<{ key: keyof AudioBusVolumes; label: string; desc: string }> = [
  { key: 'master', label: 'Master Output', desc: 'Global dynamic range bus' },
  { key: 'ambience', label: 'Room Ambience', desc: 'Infrasonic pressure, HVAC, ballast hum' },
  { key: 'music', label: 'Dread & Music', desc: 'Distant ghost hall pads & tension beds' },
  { key: 'environment', label: 'Environment', desc: 'Doors, carts, klaxons, machinery' },
  { key: 'player', label: 'Player Foley', desc: 'Footsteps, breathing, heartbeat' },
  { key: 'predator', label: 'Predator Cues', desc: 'Pursuer steps, stalker strings, vanishes' },
  { key: 'ui', label: 'Terminal UI', desc: 'Menu clicks, alerts, relay feedback' },
  { key: 'voice', label: 'Voice Synthesis', desc: 'Predator whispers & intercepted PA speech' },
];

const MENU_BACKDROPS: Array<{ id: MenuBackdropId; label: string }> = [
  { id: 'security_room', label: 'Security Monitoring Room' },
  { id: 'empty_mall', label: 'Abandoned Mall Concourse' },
  { id: 'research_corridor', label: 'Dark Research Corridor' },
  { id: 'hotel_reception', label: 'Empty Hotel Reception' },
  { id: 'institutional_hallway', label: 'Flickering Institutional Hallway' },
];

export const SettingsPanel: React.FC<SettingsPanelProps> = ({
  settings,
  saveData,
  desktopZipReady,
  desktopZipSizeMb,
  desktopZipUrl = '/api/download-windows-exe',
  onUpdateSettings,
  onResetSettings,
  onResetAiMemory,
  onExportAiMemory,
  onExportSaveJson,
  onResetSaveData,
  onOpenReconDossier,
  onPlayUiCue,
}) => {
  const [tab, setTab] = useState<SettingsTab>('graphics');
  const [listeningKey, setListeningKey] = useState<keyof KeybindMap | null>(null);
  const [confirmResetSave, setConfirmResetSave] = useState(false);

  const buses = settings.audioBuses ?? { ...DEFAULT_AUDIO_BUSES, master: settings.audioVolume };
  const keybinds = settings.keybinds ?? DEFAULT_KEYBINDS;
  const acc = settings.accessibility ?? DEFAULT_ACCESSIBILITY;

  useEffect(() => {
    if (!listeningKey) return;
    const onKey = (e: KeyboardEvent) => {
      e.preventDefault();
      e.stopPropagation();
      if (e.code === 'Escape') {
        setListeningKey(null);
        return;
      }
      onUpdateSettings({
        keybinds: {
          ...keybinds,
          [listeningKey]: e.code,
        },
      });
      onPlayUiCue?.('confirm');
      setListeningKey(null);
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [listeningKey, keybinds, onUpdateSettings, onPlayUiCue]);

  const applyGraphicsPreset = (preset: GraphicsQuality) => {
    onPlayUiCue?.('click');
    if (preset === 'custom') {
      onUpdateSettings({ graphicsQuality: 'custom' });
      return;
    }
    const profile = GRAPHICS_PRESET_PROFILES[preset] ?? GRAPHICS_PRESET_PROFILES.high;
    onUpdateSettings({
      graphicsQuality: preset,
      shadowsEnabled: profile.shadowsEnabled,
      renderScalePct: profile.renderScalePct,
      optics: {
        ...settings.optics,
        ...profile.optics,
      },
    });
  };

  const updateBus = (busKey: keyof AudioBusVolumes, value: number) => {
    const nextBuses: AudioBusVolumes = { ...buses, [busKey]: value };
    onUpdateSettings({
      audioBuses: nextBuses,
      audioVolume: busKey === 'master' ? value : nextBuses.master,
    });
  };

  return (
    <div className="space-y-5 text-[#e5e2d9]">
      {/* Tab Navigation Bar */}
      <div className="flex flex-wrap items-center gap-1 border-b border-[#22262f] pb-3">
        {(
          [
            { id: 'display', label: 'DISPLAY' },
            { id: 'graphics', label: 'GRAPHICS' },
            { id: 'audio', label: 'AUDIO (8-BUS)' },
            { id: 'controls', label: 'CONTROLS' },
            { id: 'accessibility', label: 'ACCESSIBILITY' },
            { id: 'system', label: 'SAVE & SYSTEM' },
          ] as const
        ).map((item) => (
          <button
            key={item.id}
            type="button"
            onClick={() => {
              onPlayUiCue?.('click');
              setTab(item.id);
            }}
            className={`px-3 py-1.5 border font-mono-tech text-[10px] tracking-[0.16em] uppercase transition-colors cursor-pointer ${
              tab === item.id
                ? 'border-[#d6b87a] bg-[#12151b] text-[#d6b87a]'
                : 'border-[#22262f] bg-[#07080a] text-[#989b9f] hover:border-[#3c4352] hover:text-[#e5e2d9]'
            }`}
          >
            {item.label}
          </button>
        ))}
      </div>

      {/* DISPLAY TAB */}
      {tab === 'display' && (
        <div className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="border border-[#22262f] bg-[#07080a] p-4 space-y-2.5">
              <div className="font-mono-tech text-[10px] uppercase tracking-[0.16em] text-[#989b9f]">
                DISPLAY MODE
              </div>
              <div className="grid grid-cols-3 gap-1.5">
                {(['windowed', 'borderless', 'fullscreen'] as DisplayMode[]).map((mode) => (
                  <button
                    key={mode}
                    type="button"
                    onClick={() => onUpdateSettings({ displayMode: mode })}
                    className={`py-2 border font-mono-tech text-[10px] uppercase tracking-[0.12em] cursor-pointer ${
                      settings.displayMode === mode
                        ? 'border-[#d6b87a] bg-[#12151b] text-[#d6b87a]'
                        : 'border-[#22262f] text-[#989b9f] hover:border-[#3c4352]'
                    }`}
                  >
                    {mode}
                  </button>
                ))}
              </div>
            </div>

            <div className="border border-[#22262f] bg-[#07080a] p-4 space-y-2.5">
              <div className="font-mono-tech text-[10px] uppercase tracking-[0.16em] text-[#989b9f]">
                RENDER RESOLUTION
              </div>
              <div className="grid grid-cols-3 gap-1.5">
                {(['native', '1280x720', '1600x900', '1920x1080', '2560x1440'] as ResolutionPreset[]).map(
                  (res) => (
                    <button
                      key={res}
                      type="button"
                      onClick={() => onUpdateSettings({ resolutionPreset: res })}
                      className={`py-1.5 border font-mono-tech text-[10px] uppercase cursor-pointer ${
                        settings.resolutionPreset === res
                          ? 'border-[#d6b87a] bg-[#12151b] text-[#d6b87a]'
                          : 'border-[#22262f] text-[#989b9f] hover:border-[#3c4352]'
                      }`}
                    >
                      {res}
                    </button>
                  ),
                )}
              </div>
            </div>
          </div>

          <div className="border border-[#22262f] bg-[#07080a] p-4 space-y-3">
            <div className="flex items-center justify-between font-mono-tech text-xs">
              <span className="text-[#989b9f]">RENDER SCALE</span>
              <span className="tabular-nums text-[#d6b87a]">{settings.renderScalePct}%</span>
            </div>
            <input
              type="range"
              min={50}
              max={135}
              step={5}
              value={settings.renderScalePct}
              onChange={(e) =>
                onUpdateSettings({
                  renderScalePct: Number(e.target.value),
                  graphicsQuality: 'custom',
                })
              }
              className="w-full accent-[#d6b87a]"
            />

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2">
              <label className="flex items-center justify-between border border-[#22262f] px-3 py-2 cursor-pointer">
                <span className="font-mono-tech text-[11px] text-[#e5e2d9]">
                  ADAPTIVE 60 FPS SCALING (DRS)
                </span>
                <input
                  type="checkbox"
                  checked={settings.adaptiveDrs}
                  onChange={(e) => onUpdateSettings({ adaptiveDrs: e.target.checked })}
                  className="accent-[#d6b87a]"
                />
              </label>
              <label className="flex items-center justify-between border border-[#22262f] px-3 py-2 cursor-pointer">
                <span className="font-mono-tech text-[11px] text-[#e5e2d9]">
                  SHOW FPS TELEMETRY
                </span>
                <input
                  type="checkbox"
                  checked={settings.showFpsCounter}
                  onChange={(e) => onUpdateSettings({ showFpsCounter: e.target.checked })}
                  className="accent-[#d6b87a]"
                />
              </label>
            </div>
          </div>
        </div>
      )}

      {/* GRAPHICS TAB */}
      {tab === 'graphics' && (
        <div className="space-y-4">
          {/* 5 Explicit Graphics Presets */}
          <div className="border border-[#22262f] bg-[#07080a] p-4 space-y-3">
            <div className="flex items-center justify-between">
              <span className="font-mono-tech text-[10px] uppercase tracking-[0.16em] text-[#989b9f]">
                RENDERING PRESET
              </span>
              <span className="font-mono-tech text-[10px] text-[#d6b87a] uppercase">
                ACES FILMIC · PMREM IBL
              </span>
            </div>
            <div className="grid grid-cols-5 gap-1.5">
              {(['cinematic', 'high', 'medium', 'low', 'custom'] as GraphicsQuality[]).map(
                (tier) => (
                  <button
                    key={tier}
                    type="button"
                    onClick={() => applyGraphicsPreset(tier)}
                    className={`py-2 border font-mono-tech text-[10px] uppercase tracking-[0.12em] cursor-pointer ${
                      settings.graphicsQuality === tier
                        ? 'border-[#d6b87a] bg-[#12151b] text-[#d6b87a]'
                        : 'border-[#22262f] text-[#989b9f] hover:border-[#3c4352]'
                    }`}
                  >
                    {tier}
                  </button>
                ),
              )}
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            {/* Optical / Post-Processing Preset */}
            <div className="border border-[#22262f] bg-[#07080a] p-4 space-y-3">
              <div className="font-mono-tech text-[10px] uppercase tracking-[0.16em] text-[#989b9f]">
                OPTICAL SIGNAL PROFILE
              </div>
              <div className="grid grid-cols-3 gap-1.5">
                {(
                  [
                    { id: 'cinematic', label: 'CLEAN FILM' },
                    { id: '1996', label: 'ANALOG 1996' },
                    { id: 'degraded', label: 'DEGRADED' },
                  ] as Array<{ id: VhsPreset; label: string }>
                ).map((p) => (
                  <button
                    key={p.id}
                    type="button"
                    onClick={() => onUpdateSettings({ vhsPreset: p.id })}
                    className={`py-1.5 border font-mono-tech text-[10px] uppercase cursor-pointer ${
                      settings.vhsPreset === p.id
                        ? 'border-[#d6b87a] bg-[#12151b] text-[#d6b87a]'
                        : 'border-[#22262f] text-[#989b9f] hover:border-[#3c4352]'
                    }`}
                  >
                    {p.label}
                  </button>
                ))}
              </div>
              <label className="flex items-center justify-between border border-[#22262f] px-3 py-2 cursor-pointer">
                <span className="font-mono-tech text-[11px]">REAL-TIME DYNAMIC SHADOWS</span>
                <input
                  type="checkbox"
                  checked={settings.shadowsEnabled}
                  onChange={(e) =>
                    onUpdateSettings({
                      shadowsEnabled: e.target.checked,
                      graphicsQuality: 'custom',
                    })
                  }
                  className="accent-[#d6b87a]"
                />
              </label>
            </div>

            {/* Menu 3D Environment Selector */}
            <div className="border border-[#22262f] bg-[#07080a] p-4 space-y-2.5">
              <div className="font-mono-tech text-[10px] uppercase tracking-[0.16em] text-[#989b9f]">
                TITLE 3D SURVEILLANCE FEED
              </div>
              <div className="space-y-1">
                {MENU_BACKDROPS.map((b) => (
                  <button
                    key={b.id}
                    type="button"
                    onClick={() => onUpdateSettings({ menuBackdrop: b.id })}
                    className={`w-full px-2.5 py-1.5 border text-left font-mono-tech text-[10px] uppercase tracking-[0.1em] cursor-pointer ${
                      (settings.menuBackdrop ?? 'security_room') === b.id
                        ? 'border-[#d6b87a] bg-[#12151b] text-[#d6b87a]'
                        : 'border-[#1a1e26] text-[#989b9f] hover:border-[#3c4352]'
                    }`}
                  >
                    {b.label}
                  </button>
                ))}
              </div>
            </div>
          </div>

          {/* Fine Optics Sliders */}
          <div className="border border-[#22262f] bg-[#07080a] p-4 grid grid-cols-1 sm:grid-cols-2 gap-4">
            {(
              [
                { key: 'filmGrain', label: 'Film Grain' },
                { key: 'bloom', label: 'Atmospheric Halation' },
                { key: 'vignette', label: 'Lens Vignette' },
                { key: 'chromaticAberration', label: 'Chromatic Fringe' },
              ] as const
            ).map((opt) => (
              <div key={opt.key} className="space-y-1">
                <div className="flex justify-between font-mono-tech text-[10px] uppercase">
                  <span className="text-[#989b9f]">{opt.label}</span>
                  <span className="tabular-nums text-[#e5e2d9]">
                    {Math.round(settings.optics[opt.key] * 100)}%
                  </span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={1}
                  step={0.05}
                  value={settings.optics[opt.key]}
                  onChange={(e) =>
                    onUpdateSettings({
                      graphicsQuality: 'custom',
                      optics: { ...settings.optics, [opt.key]: Number(e.target.value) },
                    })
                  }
                  className="w-full accent-[#d6b87a]"
                />
              </div>
            ))}
          </div>
        </div>
      )}

      {/* 8-BUS AUDIO TAB */}
      {tab === 'audio' && (
        <div className="space-y-4">
          <div className="flex items-center justify-between border border-[#22262f] bg-[#07080a] px-4 py-3">
            <div>
              <div className="font-mono-tech text-xs uppercase text-[#e5e2d9]">
                SPATIAL 3D AUDIO ENGINE (8-BUS MATRIX)
              </div>
              <div className="font-mono-tech text-[10px] text-[#646972]">
                Predator-proximity adaptive ducking &amp; acoustic wall occlusion active
              </div>
            </div>
            <div className="flex items-center gap-3">
              <button
                type="button"
                onClick={() => onPlayUiCue?.('confirm')}
                className="px-2.5 py-1 border border-[#22262f] hover:border-[#d6b87a] font-mono-tech text-[10px] uppercase text-[#d6b87a] cursor-pointer"
              >
                TEST TONE
              </button>
              <label className="flex items-center gap-2 font-mono-tech text-xs cursor-pointer">
                <input
                  type="checkbox"
                  checked={settings.audioEnabled}
                  onChange={(e) => onUpdateSettings({ audioEnabled: e.target.checked })}
                  className="accent-[#d6b87a]"
                />
                <span>{settings.audioEnabled ? 'ON' : 'MUTED'}</span>
              </label>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            {AUDIO_BUS_LABELS.map((b) => (
              <div key={b.key} className="border border-[#22262f] bg-[#07080a] p-3 space-y-1.5">
                <div className="flex items-center justify-between font-mono-tech text-[11px]">
                  <span className="uppercase text-[#e5e2d9]">{b.label}</span>
                  <span className="tabular-nums text-[#d6b87a]">
                    {Math.round(buses[b.key] * 100)}%
                  </span>
                </div>
                <div className="text-[10px] text-[#646972]">{b.desc}</div>
                <input
                  type="range"
                  min={0}
                  max={1}
                  step={0.02}
                  value={buses[b.key]}
                  onChange={(e) => updateBus(b.key, Number(e.target.value))}
                  className="w-full accent-[#d6b87a]"
                />
              </div>
            ))}
          </div>
        </div>
      )}

      {/* CONTROLS & KEYBINDS TAB */}
      {tab === 'controls' && (
        <div className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 border border-[#22262f] bg-[#07080a] p-4">
            <div className="space-y-1">
              <div className="flex justify-between font-mono-tech text-[10px] uppercase">
                <span className="text-[#989b9f]">MOUSE SENSITIVITY</span>
                <span className="tabular-nums text-[#d6b87a]">
                  {settings.mouseSensitivity.toFixed(2)}x
                </span>
              </div>
              <input
                type="range"
                min={0.35}
                max={2.4}
                step={0.05}
                value={settings.mouseSensitivity}
                onChange={(e) => onUpdateSettings({ mouseSensitivity: Number(e.target.value) })}
                className="w-full accent-[#d6b87a]"
              />
            </div>

            <div className="space-y-1">
              <div className="flex justify-between font-mono-tech text-[10px] uppercase">
                <span className="text-[#989b9f]">FIELD OF VIEW (FOV)</span>
                <span className="tabular-nums text-[#d6b87a]">{settings.fov}°</span>
              </div>
              <input
                type="range"
                min={60}
                max={105}
                step={1}
                value={settings.fov}
                onChange={(e) => onUpdateSettings({ fov: Number(e.target.value) })}
                className="w-full accent-[#d6b87a]"
              />
            </div>

            <label className="flex items-center justify-between border border-[#22262f] px-3 py-2 cursor-pointer">
              <span className="font-mono-tech text-[11px]">INVERT VERTICAL LOOK (Y)</span>
              <input
                type="checkbox"
                checked={settings.invertY}
                onChange={(e) => onUpdateSettings({ invertY: e.target.checked })}
                className="accent-[#d6b87a]"
              />
            </label>

            <label className="flex items-center justify-between border border-[#22262f] px-3 py-2 cursor-pointer">
              <span className="font-mono-tech text-[11px]">HANDHELD HEAD-BOB</span>
              <input
                type="checkbox"
                checked={settings.headBob}
                onChange={(e) => onUpdateSettings({ headBob: e.target.checked })}
                className="accent-[#d6b87a]"
              />
            </label>
          </div>

          <div className="border border-[#22262f] bg-[#07080a] p-4">
            <div className="flex items-center justify-between mb-3">
              <span className="font-mono-tech text-[10px] uppercase tracking-[0.16em] text-[#989b9f]">
                KEY BINDINGS {listeningKey ? '— PRESS ANY KEY (ESC CANCEL)' : ''}
              </span>
              <button
                type="button"
                onClick={() => onUpdateSettings({ keybinds: { ...DEFAULT_KEYBINDS } })}
                className="font-mono-tech text-[10px] uppercase text-[#d6b87a] hover:underline cursor-pointer"
              >
                RESTORE DEFAULTS
              </button>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5 max-h-56 overflow-y-auto pr-1">
              {KEYBIND_LABELS.map((item) => {
                const isListening = listeningKey === item.key;
                return (
                  <div
                    key={item.key}
                    className="flex items-center justify-between border border-[#1a1e26] px-2.5 py-1.5"
                  >
                    <span className="text-xs text-[#989b9f]">{item.label}</span>
                    <button
                      type="button"
                      onClick={() => setListeningKey(isListening ? null : item.key)}
                      className={`px-2.5 py-0.5 border font-mono-tech text-[10px] uppercase min-w-[74px] cursor-pointer ${
                        isListening
                          ? 'border-[#d6b87a] bg-[#1a160c] text-[#d6b87a]'
                          : 'border-[#22262f] bg-[#0d0f13] text-[#e5e2d9] hover:border-[#d6b87a]'
                      }`}
                    >
                      {isListening ? 'PRESS KEY' : formatKeyCode(keybinds[item.key])}
                    </button>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {/* ACCESSIBILITY TAB */}
      {tab === 'accessibility' && (
        <div className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 border border-[#22262f] bg-[#07080a] p-4">
            <label className="flex items-center justify-between border border-[#22262f] px-3 py-2 cursor-pointer">
              <span className="font-mono-tech text-[11px]">DIEGETIC SUBTITLES</span>
              <input
                type="checkbox"
                checked={acc.subtitlesEnabled}
                onChange={(e) =>
                  onUpdateSettings({
                    accessibility: { ...acc, subtitlesEnabled: e.target.checked },
                  })
                }
                className="accent-[#d6b87a]"
              />
            </label>

            <div className="flex items-center justify-between border border-[#22262f] px-3 py-1.5">
              <span className="font-mono-tech text-[11px]">SUBTITLE SIZE</span>
              <div className="flex gap-1">
                {(
                  [
                    { id: 'standard', label: 'STD' },
                    { id: 'large', label: 'LG' },
                    { id: 'extra_large', label: 'XL' },
                  ] as const
                ).map((sz) => (
                  <button
                    key={sz.id}
                    type="button"
                    onClick={() =>
                      onUpdateSettings({ accessibility: { ...acc, subtitleSize: sz.id } })
                    }
                    className={`px-2 py-0.5 border font-mono-tech text-[10px] uppercase cursor-pointer ${
                      acc.subtitleSize === sz.id
                        ? 'border-[#d6b87a] text-[#d6b87a]'
                        : 'border-[#22262f] text-[#989b9f]'
                    }`}
                  >
                    {sz.label}
                  </button>
                ))}
              </div>
            </div>

            <label className="flex items-center justify-between border border-[#22262f] px-3 py-2 cursor-pointer">
              <span className="font-mono-tech text-[11px]">HIGH CONTRAST MODE</span>
              <input
                type="checkbox"
                checked={acc.highContrast}
                onChange={(e) =>
                  onUpdateSettings({ accessibility: { ...acc, highContrast: e.target.checked } })
                }
                className="accent-[#d6b87a]"
              />
            </label>

            <label className="flex items-center justify-between border border-[#22262f] px-3 py-2 cursor-pointer">
              <span className="font-mono-tech text-[11px]">COLORBLIND TEXT TAGS</span>
              <input
                type="checkbox"
                checked={acc.colorblindIndicators}
                onChange={(e) =>
                  onUpdateSettings({
                    accessibility: { ...acc, colorblindIndicators: e.target.checked },
                  })
                }
                className="accent-[#d6b87a]"
              />
            </label>

            <label className="flex items-center justify-between border border-[#22262f] px-3 py-2 cursor-pointer">
              <span className="font-mono-tech text-[11px]">CAMERA SHAKE EFFECTS</span>
              <input
                type="checkbox"
                checked={acc.cameraShake}
                onChange={(e) =>
                  onUpdateSettings({ accessibility: { ...acc, cameraShake: e.target.checked } })
                }
                className="accent-[#d6b87a]"
              />
            </label>

            <div className="space-y-1 border border-[#22262f] px-3 py-2">
              <div className="flex justify-between font-mono-tech text-[10px]">
                <span className="text-[#989b9f]">TEXT SCALE</span>
                <span className="tabular-nums text-[#d6b87a]">
                  {Math.round(acc.textScale * 100)}%
                </span>
              </div>
              <input
                type="range"
                min={0.85}
                max={1.3}
                step={0.05}
                value={acc.textScale}
                onChange={(e) =>
                  onUpdateSettings({
                    accessibility: { ...acc, textScale: Number(e.target.value) },
                  })
                }
                className="w-full accent-[#d6b87a]"
              />
            </div>
          </div>
        </div>
      )}

      {/* SAVE & SYSTEM TAB */}
      {tab === 'system' && (
        <div className="space-y-4">
          <div className="border border-[#22262f] bg-[#07080a] p-4 space-y-3">
            <div className="font-mono-tech text-[10px] uppercase tracking-[0.16em] text-[#989b9f]">
              PREDATOR AI INTELLIGENCE &amp; PRIVACY
            </div>
            <div className="grid grid-cols-4 gap-1.5">
              {(['forgiving', 'adaptive', 'relentless', 'nightmare'] as AiDifficulty[]).map((d) => (
                <button
                  key={d}
                  type="button"
                  onClick={() => onUpdateSettings({ aiDifficulty: d })}
                  className={`py-1.5 border font-mono-tech text-[10px] uppercase cursor-pointer ${
                    settings.aiDifficulty === d
                      ? 'border-[#d6b87a] bg-[#12151b] text-[#d6b87a]'
                      : 'border-[#22262f] text-[#989b9f]'
                  }`}
                >
                  {d}
                </button>
              ))}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
              <label className="flex items-center justify-between border border-[#22262f] px-3 py-2 cursor-pointer">
                <span className="font-mono-tech text-[11px]">PERSISTENT PREDATOR MEMORY</span>
                <input
                  type="checkbox"
                  checked={settings.allowPersistentMemory}
                  onChange={(e) => onUpdateSettings({ allowPersistentMemory: e.target.checked })}
                  className="accent-[#d6b87a]"
                />
              </label>
              <label className="flex items-center justify-between border border-[#22262f] px-3 py-2 cursor-pointer">
                <span className="font-mono-tech text-[11px]">ENVIRONMENT RECON TELEMETRY</span>
                <input
                  type="checkbox"
                  checked={settings.allowTelemetry}
                  onChange={(e) => onUpdateSettings({ allowTelemetry: e.target.checked })}
                  className="accent-[#d6b87a]"
                />
              </label>
            </div>
          </div>

          <div className="border border-[#22262f] bg-[#07080a] p-4 space-y-3">
            <div className="flex items-center justify-between">
              <span className="font-mono-tech text-[10px] uppercase tracking-[0.16em] text-[#989b9f]">
                VERSIONED SAVE ARCHIVE (SCHEMA V{saveData?.version ?? 3})
              </span>
              {saveData && (
                <span className="font-mono-tech text-[10px] text-[#646972] tabular-nums">
                  {saveData.progression.completedMissionCount} MISSIONS ·{' '}
                  {saveData.progression.discoveredLoreIds.length} LORE
                </span>
              )}
            </div>

            <div className="flex flex-wrap gap-2">
              {onOpenReconDossier && (
                <button
                  type="button"
                  onClick={onOpenReconDossier}
                  className="px-3 py-1.5 border border-[#22262f] hover:border-[#d6b87a] font-mono-tech text-[10px] uppercase text-[#e5e2d9] cursor-pointer"
                >
                  SUBJECT RECON DOSSIER
                </button>
              )}
              {onExportSaveJson && (
                <button
                  type="button"
                  onClick={onExportSaveJson}
                  className="px-3 py-1.5 border border-[#22262f] hover:border-[#d6b87a] font-mono-tech text-[10px] uppercase text-[#e5e2d9] cursor-pointer"
                >
                  EXPORT SAVE JSON
                </button>
              )}
              {onExportAiMemory && (
                <button
                  type="button"
                  onClick={onExportAiMemory}
                  className="px-3 py-1.5 border border-[#22262f] hover:border-[#d6b87a] font-mono-tech text-[10px] uppercase text-[#e5e2d9] cursor-pointer"
                >
                  EXPORT AI WEIGHTS
                </button>
              )}
              {onResetAiMemory && (
                <button
                  type="button"
                  onClick={onResetAiMemory}
                  className="px-3 py-1.5 border border-[#22262f] hover:border-[#b93838] font-mono-tech text-[10px] uppercase text-[#989b9f] hover:text-[#e5e2d9] cursor-pointer"
                >
                  WIPE AI MEMORY
                </button>
              )}
              <button
                type="button"
                onClick={onResetSettings}
                className="px-3 py-1.5 border border-[#22262f] hover:border-[#d6b87a] font-mono-tech text-[10px] uppercase text-[#989b9f] hover:text-[#e5e2d9] cursor-pointer"
              >
                RESET SETTINGS
              </button>
              {onResetSaveData && (
                <button
                  type="button"
                  onClick={() => {
                    if (!confirmResetSave) {
                      setConfirmResetSave(true);
                      return;
                    }
                    onResetSaveData();
                    setConfirmResetSave(false);
                  }}
                  className="px-3 py-1.5 border border-[#3d2323] hover:border-[#b93838] font-mono-tech text-[10px] uppercase text-[#d98a8a] cursor-pointer"
                >
                  {confirmResetSave ? 'CONFIRM WIPE SAVE' : 'RESET SAVE FILE'}
                </button>
              )}
            </div>

            {desktopZipReady && (
              <div className="pt-2 border-t border-[#1a1e26] flex items-center justify-between">
                <span className="font-mono-tech text-[11px] text-[#989b9f]">
                  WINDOWS x64 DESKTOP BUILD {desktopZipSizeMb ? `(${desktopZipSizeMb} MB)` : ''}
                </span>
                <a
                  href={desktopZipUrl}
                  download
                  className="px-3 py-1.5 bg-[#d6b87a] text-[#07080a] font-mono-tech text-[10px] font-semibold uppercase tracking-[0.14em] hover:bg-[#e5ca92]"
                >
                  DOWNLOAD .EXE ZIP
                </a>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
