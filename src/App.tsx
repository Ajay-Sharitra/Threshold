/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useCallback, useEffect, useRef, useState } from 'react';
import { LiminalEngine } from './engine/LiminalEngine';
import { EngineSettings, HudSnapshot } from './engine/types';
import { CamcorderHud } from './components/CamcorderHud';

const INITIAL_SETTINGS: EngineSettings = {
  biomePreference: 'seamless',
  vhsPreset: '1996',
  monsterMode: 'stalking',
  flashlightOn: true,
  audioEnabled: true,
  audioVolume: 0.72,
  autoWalk: true,
};

const INITIAL_HUD: HudSnapshot = {
  biomeLabel: 'Level 0 · Backrooms',
  biomeType: 'backrooms',
  floorLevel: 1,
  cellX: 0,
  cellZ: 0,
  roomSerial: 1,
  visitCount: 1,
  layoutShifts: 0,
  dreadLevel: 12,
  adaptedBiomeLabel: null,
  activeAnomalyLabel: null,
  interactionPrompt: null,
  inspectMessage: null,
  tapeSeconds: 0,
  pointerLocked: false,
  webglFailed: false,
};

export default function App() {
  const canvasMountRef = useRef<HTMLDivElement | null>(null);
  const engineRef = useRef<LiminalEngine | null>(null);

  const [settings, setSettings] = useState<EngineSettings>(INITIAL_SETTINGS);
  const [hud, setHud] = useState<HudSnapshot>(INITIAL_HUD);
  const [dockOpen, setDockOpen] = useState(true);
  const [webglError, setWebglError] = useState<string | null>(null);

  const settingsRef = useRef(settings);
  settingsRef.current = settings;

  const updateSettings = useCallback((partial: Partial<EngineSettings>) => {
    setSettings((prev) => {
      const next = { ...prev, ...partial };
      engineRef.current?.unlockAudio();
      engineRef.current?.updateSettings(next);
      return next;
    });
  }, []);

  const handleTriggerAnomaly = useCallback(() => {
    engineRef.current?.triggerAnomaly();
  }, []);

  const handleShiftLayout = useCallback(() => {
    engineRef.current?.triggerLayoutShift();
  }, []);

  const handleInteract = useCallback(() => {
    engineRef.current?.interact();
  }, []);

  const handleEnterFirstPerson = useCallback(() => {
    engineRef.current?.requestPointerLock();
  }, []);

  // Mount Three.js WebGL engine once inside isolated container
  useEffect(() => {
    const container = canvasMountRef.current;
    if (!container) return;

    try {
      const engine = new LiminalEngine(
        container,
        settingsRef.current,
        (snapshot) => setHud(snapshot),
        (active) => setSettings((prev) => ({ ...prev, autoWalk: active })),
      );
      engineRef.current = engine;

      return () => {
        engine.dispose();
        engineRef.current = null;
      };
    } catch (err) {
      setWebglError(
        err instanceof Error
          ? err.message
          : 'Unable to initialize WebGL 3D context on this device.',
      );
      return undefined;
    }
  }, []);

  // Global keyboard shortcuts (Space interact/portal, F light, H dock, E horror event, R distort, M audio)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.repeat) return;
      if (e.code === 'Space') {
        e.preventDefault();
        engineRef.current?.interact();
      } else if (e.code === 'KeyF') {
        updateSettings({ flashlightOn: !settingsRef.current.flashlightOn });
      } else if (e.code === 'KeyH') {
        setDockOpen((prev) => !prev);
      } else if (e.code === 'KeyE') {
        engineRef.current?.triggerAnomaly();
      } else if (e.code === 'KeyR') {
        engineRef.current?.triggerLayoutShift();
      } else if (e.code === 'KeyM') {
        updateSettings({ audioEnabled: !settingsRef.current.audioEnabled });
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [updateSettings]);

  return (
    <main className="relative h-screen w-screen overflow-hidden bg-[#09090b]">
      {/* Dedicated isolated WebGL canvas mount */}
      <div
        ref={canvasMountRef}
        className="absolute inset-0 h-full w-full cursor-crosshair"
        aria-label="Interactive 3D procedurally generated liminal horror viewport"
      />

      {/* Graceful fallback if WebGL is unavailable */}
      {(webglError || hud.webglFailed) && (
        <div className="fixed inset-0 z-40 flex items-center justify-center bg-[#0c0d10] p-8 text-center">
          <div className="max-w-md space-y-3 border border-white/12 bg-[#14161a] p-6 rounded-xl">
            <h2 className="text-lg font-semibold text-[#f0ede2]">
              3D Graphics Context Unavailable
            </h2>
            <p className="text-sm text-white/70">
              {webglError ??
                'The WebGL rendering context was interrupted. Reload the view to resume real-time liminal space generation.'}
            </p>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="rounded-lg bg-[#d9c38c] px-4 py-2 text-xs font-semibold text-[#111214] cursor-pointer"
            >
              Reload Viewport
            </button>
          </div>
        </div>
      )}

      {/* Camcorder HUD & Collapsible Bottom Dock */}
      {!webglError && (
        <CamcorderHud
          hud={hud}
          settings={settings}
          dockOpen={dockOpen}
          onToggleDock={() => setDockOpen((prev) => !prev)}
          onUpdateSettings={updateSettings}
          onTriggerAnomaly={handleTriggerAnomaly}
          onShiftLayout={handleShiftLayout}
          onInteract={handleInteract}
          onEnterFirstPerson={handleEnterFirstPerson}
        />
      )}
    </main>
  );
}
