import React, { useState } from 'react';
import {
  Download,
  Eye,
  EyeOff,
  Flame,
  Gamepad2,
  Monitor,
  RotateCcw,
  Sliders,
  Volume2,
  VolumeX,
} from 'lucide-react';
import {
  DisplayMode,
  EngineSettings,
  GraphicsQuality,
  MonsterMode,
  ResolutionPreset,
  VhsPreset,
} from '../engine/types';
import type { DesktopZipStatus } from '../App';

type SettingsTab = 'display' | 'graphics' | 'audio' | 'controls';

interface SettingsPanelProps {
  settings: EngineSettings;
  desktopZip?: DesktopZipStatus;
  onUpdateSettings: (partial: Partial<EngineSettings>) => void;
  onResetSettings: () => void;
  compact?: boolean;
}

const RESOLUTIONS: Array<[ResolutionPreset, string]> = [
  ['native', 'Native'],
  ['1280x720', '1280×720'],
  ['1600x900', '1600×900'],
  ['1920x1080', '1920×1080'],
  ['2560x1440', '2560×1440'],
];

const DISPLAY_MODES: Array<[DisplayMode, string]> = [
  ['windowed', 'Windowed'],
  ['borderless', 'Borderless'],
  ['fullscreen', 'Fullscreen'],
];

const GRAPHICS_QUALITIES: Array<[GraphicsQuality, string]> = [
  ['low', 'Low'],
  ['medium', 'Medium'],
  ['high', 'High'],
  ['ultra', 'Ultra'],
];

const VHS_PRESETS: Array<[VhsPreset, string]> = [
  ['cinematic', 'Cinematic'],
  ['1996', '1996 VHS'],
  ['degraded', 'Degraded'],
];

const MONSTER_MODES: Array<[MonsterMode, string]> = [
  ['stalking', 'Predator'],
  ['distant', 'Distant'],
  ['off', 'Off'],
];

export const SettingsPanel: React.FC<SettingsPanelProps> = ({
  settings,
  desktopZip,
  onUpdateSettings,
  onResetSettings,
  compact = false,
}) => {
  const [activeTab, setActiveTab] = useState<SettingsTab>('display');

  const tabs: Array<{ id: SettingsTab; label: string; icon: React.ReactNode }> = [
    { id: 'display', label: 'Display', icon: <Monitor className="h-3.5 w-3.5" /> },
    { id: 'graphics', label: 'Graphics', icon: <Sliders className="h-3.5 w-3.5" /> },
    { id: 'audio', label: 'Audio & AI', icon: <Volume2 className="h-3.5 w-3.5" /> },
    { id: 'controls', label: 'Controls', icon: <Gamepad2 className="h-3.5 w-3.5" /> },
  ];

  const isDesktopRuntime =
    typeof window !== 'undefined' &&
    Boolean((window as unknown as { thresholdDesktop?: { isDesktop?: boolean } }).thresholdDesktop?.isDesktop);

  return (
    <div className="space-y-4">
      {/* Tab navigation bar */}
      <div className="grid grid-cols-4 gap-1 rounded border border-white/10 bg-[#07090d] p-1">
        {tabs.map((tab) => (
          <button
            key={tab.id}
            type="button"
            onClick={() => setActiveTab(tab.id)}
            className={`flex items-center justify-center gap-1.5 rounded px-2 py-1.5 text-xs font-medium transition-colors cursor-pointer ${
              activeTab === tab.id
                ? 'bg-[#d9c38c] text-[#0c0d10]'
                : 'text-white/65 hover:bg-white/[0.06] hover:text-white'
            }`}
          >
            {tab.icon}
            <span className="truncate">{tab.label}</span>
          </button>
        ))}
      </div>

      {/* Tab Body */}
      <div className={`space-y-3.5 ${compact ? 'min-h-[210px]' : 'min-h-[240px]'}`}>
        {activeTab === 'display' && (
          <>
            {/* Resolution Preset */}
            <div className="space-y-1.5">
              <div className="flex items-center justify-between">
                <span className="text-xs font-medium text-white/85">Resolution</span>
                <span className="font-vhs text-[11px] text-[#d9c38c]">
                  {settings.resolutionPreset === 'native' ? 'Display Native' : settings.resolutionPreset}
                </span>
              </div>
              <div className="grid grid-cols-3 sm:grid-cols-5 gap-1">
                {RESOLUTIONS.map(([preset, label]) => (
                  <button
                    key={preset}
                    type="button"
                    onClick={() => onUpdateSettings({ resolutionPreset: preset })}
                    className={`rounded border px-2 py-1.5 font-vhs text-[11px] transition-colors cursor-pointer ${
                      settings.resolutionPreset === preset
                        ? 'border-[#d9c38c] bg-[#d9c38c]/20 text-[#f5e7be]'
                        : 'border-white/10 bg-white/[0.03] text-white/65 hover:bg-white/[0.08] hover:text-white'
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>
            </div>

            {/* Display Mode */}
            <div className="space-y-1.5">
              <div className="flex items-center justify-between">
                <span className="text-xs font-medium text-white/85">Display Mode</span>
                <span className="font-vhs text-[11px] text-white/45">
                  {isDesktopRuntime ? 'Desktop Native Window' : 'Browser Viewport'}
                </span>
              </div>
              <div className="grid grid-cols-3 gap-1.5">
                {DISPLAY_MODES.map(([mode, label]) => (
                  <button
                    key={mode}
                    type="button"
                    onClick={() => onUpdateSettings({ displayMode: mode })}
                    className={`rounded border px-2.5 py-1.5 text-xs font-medium transition-colors cursor-pointer ${
                      settings.displayMode === mode
                        ? 'border-[#d9c38c] bg-[#d9c38c]/20 text-[#f5e7be]'
                        : 'border-white/10 bg-white/[0.03] text-white/65 hover:bg-white/[0.08] hover:text-white'
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>
            </div>

            {/* Internal Render Scale */}
            <div className="space-y-1">
              <div className="flex items-center justify-between text-xs">
                <span className="font-medium text-white/85">Render Scale</span>
                <span className="font-vhs text-[#d9c38c] tabular-nums">
                  {settings.renderScalePct}%
                </span>
              </div>
              <input
                type="range"
                min={60}
                max={125}
                step={5}
                value={settings.renderScalePct}
                onChange={(e) => onUpdateSettings({ renderScalePct: Number(e.target.value) })}
                className="w-full accent-[#d9c38c] cursor-pointer"
              />
            </div>

            {/* Adaptive 60 FPS DRS + Show FPS Counter */}
            <div className="grid grid-cols-2 gap-2 pt-0.5">
              <button
                type="button"
                onClick={() => onUpdateSettings({ adaptiveDrs: !settings.adaptiveDrs })}
                className={`flex items-center justify-between rounded border px-3 py-2 text-xs transition-colors cursor-pointer ${
                  settings.adaptiveDrs
                    ? 'border-emerald-400/45 bg-emerald-500/12 text-emerald-200'
                    : 'border-white/10 bg-white/[0.03] text-white/60'
                }`}
              >
                <span>60 FPS Auto-Scale</span>
                <span className="font-vhs text-[11px]">{settings.adaptiveDrs ? 'ON' : 'OFF'}</span>
              </button>

              <button
                type="button"
                onClick={() => onUpdateSettings({ showFpsCounter: !settings.showFpsCounter })}
                className={`flex items-center justify-between rounded border px-3 py-2 text-xs transition-colors cursor-pointer ${
                  settings.showFpsCounter
                    ? 'border-emerald-400/45 bg-emerald-500/12 text-emerald-200'
                    : 'border-white/10 bg-white/[0.03] text-white/60'
                }`}
              >
                <span>Show FPS Counter</span>
                <span className="font-vhs text-[11px]">{settings.showFpsCounter ? 'ON' : 'OFF'}</span>
              </button>
            </div>
          </>
        )}

        {activeTab === 'graphics' && (
          <>
            {/* Graphics Quality Preset */}
            <div className="space-y-1.5">
              <div className="flex items-center justify-between">
                <span className="text-xs font-medium text-white/85">Graphics Quality</span>
                <span className="font-vhs text-[11px] text-[#d9c38c] uppercase">
                  {settings.graphicsQuality}
                </span>
              </div>
              <div className="grid grid-cols-4 gap-1.5">
                {GRAPHICS_QUALITIES.map(([quality, label]) => (
                  <button
                    key={quality}
                    type="button"
                    onClick={() =>
                      onUpdateSettings({
                        graphicsQuality: quality,
                        shadowsEnabled: quality === 'low' ? false : settings.shadowsEnabled,
                      })
                    }
                    className={`rounded border px-2 py-1.5 text-xs font-medium transition-colors cursor-pointer ${
                      settings.graphicsQuality === quality
                        ? 'border-[#d9c38c] bg-[#d9c38c]/20 text-[#f5e7be]'
                        : 'border-white/10 bg-white/[0.03] text-white/65 hover:bg-white/[0.08] hover:text-white'
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>
            </div>

            {/* Camera / VHS Filter */}
            <div className="space-y-1.5">
              <span className="text-xs font-medium text-white/85 block">Camera Optics &amp; VHS Filter</span>
              <div className="grid grid-cols-3 gap-1.5">
                {VHS_PRESETS.map(([preset, label]) => (
                  <button
                    key={preset}
                    type="button"
                    onClick={() => onUpdateSettings({ vhsPreset: preset })}
                    className={`rounded border px-2.5 py-1.5 text-xs font-medium transition-colors cursor-pointer ${
                      settings.vhsPreset === preset
                        ? 'border-[#d9c38c] bg-[#d9c38c]/20 text-[#f5e7be]'
                        : 'border-white/10 bg-white/[0.03] text-white/65 hover:bg-white/[0.08] hover:text-white'
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>
            </div>

            {/* Dynamic Shadows */}
            <div className="grid grid-cols-2 gap-2 pt-1">
              <button
                type="button"
                onClick={() => onUpdateSettings({ shadowsEnabled: !settings.shadowsEnabled })}
                className={`flex items-center justify-between rounded border px-3 py-2 text-xs transition-colors cursor-pointer ${
                  settings.shadowsEnabled && settings.graphicsQuality !== 'low'
                    ? 'border-[#d9c38c]/45 bg-[#d9c38c]/14 text-[#f5e7be]'
                    : 'border-white/10 bg-white/[0.03] text-white/60'
                }`}
              >
                <span>Dynamic Shadows</span>
                <span className="font-vhs text-[11px]">
                  {settings.shadowsEnabled && settings.graphicsQuality !== 'low' ? 'ON' : 'OFF'}
                </span>
              </button>

              <button
                type="button"
                onClick={() => onUpdateSettings({ headBob: !settings.headBob })}
                className={`flex items-center justify-between rounded border px-3 py-2 text-xs transition-colors cursor-pointer ${
                  settings.headBob
                    ? 'border-[#d9c38c]/45 bg-[#d9c38c]/14 text-[#f5e7be]'
                    : 'border-white/10 bg-white/[0.03] text-white/60'
                }`}
              >
                <span>Camera Head Bob</span>
                <span className="font-vhs text-[11px]">{settings.headBob ? 'ON' : 'OFF'}</span>
              </button>
            </div>
          </>
        )}

        {activeTab === 'audio' && (
          <>
            {/* Master Volume */}
            <div className="space-y-1">
              <div className="flex items-center justify-between text-xs">
                <span className="font-medium text-white/85">Master Volume</span>
                <span className="font-vhs text-[#d9c38c] tabular-nums">
                  {settings.audioEnabled ? `${Math.round(settings.audioVolume * 100)}%` : 'MUTED'}
                </span>
              </div>
              <input
                type="range"
                min={0}
                max={100}
                step={2}
                value={Math.round(settings.audioVolume * 100)}
                onChange={(e) =>
                  onUpdateSettings({
                    audioVolume: Number(e.target.value) / 100,
                    audioEnabled: Number(e.target.value) > 0,
                  })
                }
                className="w-full accent-[#d9c38c] cursor-pointer"
              />
            </div>

            {/* Audio Mute + God Mode */}
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => onUpdateSettings({ audioEnabled: !settings.audioEnabled })}
                className={`flex items-center justify-between rounded border px-3 py-2 text-xs transition-colors cursor-pointer ${
                  settings.audioEnabled
                    ? 'border-white/22 bg-white/10 text-white'
                    : 'border-white/10 bg-white/[0.03] text-white/55'
                }`}
              >
                <span className="flex items-center gap-1.5">
                  {settings.audioEnabled ? (
                    <Volume2 className="h-3.5 w-3.5" />
                  ) : (
                    <VolumeX className="h-3.5 w-3.5" />
                  )}
                  <span>Spatial Audio</span>
                </span>
                <span className="font-vhs text-[11px]">{settings.audioEnabled ? 'ON' : 'MUTED'}</span>
              </button>

              <button
                type="button"
                onClick={() => onUpdateSettings({ godMode: !settings.godMode })}
                className={`flex items-center justify-between rounded border px-3 py-2 text-xs font-medium transition-colors cursor-pointer ${
                  settings.godMode
                    ? 'border-red-400/60 bg-red-500/20 text-red-100'
                    : 'border-white/10 bg-white/[0.03] text-white/60'
                }`}
              >
                <span className="flex items-center gap-1.5">
                  <Flame className="h-3.5 w-3.5" />
                  <span>GOD MODE AI</span>
                </span>
                <span className="font-vhs text-[11px]">{settings.godMode ? 'ON' : 'OFF'}</span>
              </button>
            </div>

            {/* Entity Aggression Mode */}
            <div className="space-y-1.5 pt-1">
              <div className="flex items-center justify-between">
                <span className="text-xs font-medium text-white/85">Entity Stalking Mode</span>
                <span className="flex items-center gap-1 font-vhs text-[11px] text-amber-200/85">
                  {settings.monsterMode === 'off' ? (
                    <EyeOff className="h-3 w-3" />
                  ) : (
                    <Eye className="h-3 w-3" />
                  )}
                  <span>{settings.monsterMode.toUpperCase()}</span>
                </span>
              </div>
              <div className="grid grid-cols-3 gap-1.5">
                {MONSTER_MODES.map(([mode, label]) => (
                  <button
                    key={mode}
                    type="button"
                    onClick={() => onUpdateSettings({ monsterMode: mode })}
                    className={`rounded border px-2.5 py-1.5 text-xs font-medium transition-colors cursor-pointer ${
                      settings.monsterMode === mode
                        ? 'border-amber-400/65 bg-amber-500/18 text-amber-100'
                        : 'border-white/10 bg-white/[0.03] text-white/65 hover:bg-white/[0.08] hover:text-white'
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>
            </div>
          </>
        )}

        {activeTab === 'controls' && (
          <>
            {/* Field of View */}
            <div className="space-y-1">
              <div className="flex items-center justify-between text-xs">
                <span className="font-medium text-white/85">Camera Field of View (FOV)</span>
                <span className="font-vhs text-[#d9c38c] tabular-nums">{settings.fov}°</span>
              </div>
              <input
                type="range"
                min={60}
                max={105}
                step={1}
                value={settings.fov}
                onChange={(e) => onUpdateSettings({ fov: Number(e.target.value) })}
                className="w-full accent-[#d9c38c] cursor-pointer"
              />
            </div>

            {/* Mouse Look Sensitivity */}
            <div className="space-y-1">
              <div className="flex items-center justify-between text-xs">
                <span className="font-medium text-white/85">Mouse Sensitivity</span>
                <span className="font-vhs text-[#d9c38c] tabular-nums">
                  {settings.mouseSensitivity.toFixed(2)}×
                </span>
              </div>
              <input
                type="range"
                min={0.4}
                max={2.2}
                step={0.05}
                value={settings.mouseSensitivity}
                onChange={(e) => onUpdateSettings({ mouseSensitivity: Number(e.target.value) })}
                className="w-full accent-[#d9c38c] cursor-pointer"
              />
            </div>

            {/* Invert Y + Head Bob */}
            <div className="grid grid-cols-2 gap-2 pt-0.5">
              <button
                type="button"
                onClick={() => onUpdateSettings({ invertY: !settings.invertY })}
                className={`flex items-center justify-between rounded border px-3 py-2 text-xs transition-colors cursor-pointer ${
                  settings.invertY
                    ? 'border-[#d9c38c]/45 bg-[#d9c38c]/14 text-[#f5e7be]'
                    : 'border-white/10 bg-white/[0.03] text-white/60'
                }`}
              >
                <span>Invert Y-Axis</span>
                <span className="font-vhs text-[11px]">{settings.invertY ? 'ON' : 'OFF'}</span>
              </button>

              <button
                type="button"
                onClick={() => onUpdateSettings({ headBob: !settings.headBob })}
                className={`flex items-center justify-between rounded border px-3 py-2 text-xs transition-colors cursor-pointer ${
                  settings.headBob
                    ? 'border-[#d9c38c]/45 bg-[#d9c38c]/14 text-[#f5e7be]'
                    : 'border-white/10 bg-white/[0.03] text-white/60'
                }`}
              >
                <span>Walking Head Bob</span>
                <span className="font-vhs text-[11px]">{settings.headBob ? 'ON' : 'OFF'}</span>
              </button>
            </div>

            <p className="font-vhs text-[11px] text-white/45 leading-relaxed pt-1">
              WASD Move · Shift Sprint · Space Interact · F Flashlight · G New AI Level · X AI
              Director · V AI Console · Esc Pause
            </p>
          </>
        )}
      </div>

      {/* Footer: Reset Defaults + Direct Windows .EXE .ZIP Download */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-t border-white/10 pt-3">
        <button
          type="button"
          onClick={onResetSettings}
          className="flex items-center gap-1.5 rounded border border-white/12 bg-white/[0.03] px-2.5 py-1.5 text-xs text-white/65 hover:bg-white/[0.08] hover:text-white transition-colors cursor-pointer"
        >
          <RotateCcw className="h-3.5 w-3.5" />
          <span>Reset Defaults</span>
        </button>

        {!isDesktopRuntime && desktopZip && (
          <a
            href={desktopZip.downloadUrl}
            download={desktopZip.fileName}
            className={`flex items-center gap-2 rounded border px-3 py-1.5 text-xs font-semibold transition-colors ${
              desktopZip.ready
                ? 'border-sky-400/55 bg-sky-500/20 text-sky-100 hover:bg-sky-500/30'
                : 'border-white/12 bg-white/[0.04] text-white/55 pointer-events-none'
            }`}
          >
            <Download className="h-3.5 w-3.5" />
            <span>
              {desktopZip.ready
                ? `Download Windows .EXE (.ZIP${desktopZip.sizeMb ? ` · ${desktopZip.sizeMb} MB` : ''})`
                : 'Packaging Windows .EXE (.ZIP)...'}
            </span>
          </a>
        )}
      </div>
    </div>
  );
};
