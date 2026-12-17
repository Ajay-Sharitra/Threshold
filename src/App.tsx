/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useCallback, useEffect, useRef, useState } from 'react';
import { LiminalEngine } from './engine/LiminalEngine';
import {
  AiMindTelemetry,
  AiOverrideCommand,
  EngineSettings,
  HudSnapshot,
} from './engine/types';
import { CamcorderHud } from './components/CamcorderHud';
import { AiMindVisualizer } from './components/AiMindVisualizer';
import { ExitClearanceTerminal } from './components/ExitClearanceTerminal';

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
  dreadLevel: 8,
  adaptedBiomeLabel: null,
  predatorErosionPct: 0,
  neuralAccuracyPct: 20,
  neuralPredictedMove: 'ADVANCE',
  neuralSteps: 0,
  aiPhase: 0,
  aiPhaseLabel: 'PHASE 0 · DORMANT LISTENING',
  aiIntelligencePct: 0,
  playerName: null,
  nameRevealed: false,
  hudHijackText: null,
  activeAnomalyLabel: null,
  interactionPrompt: null,
  inspectMessage: null,
  inspectIsTrauma: false,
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
  const [visualizerOpen, setVisualizerOpen] = useState(false);
  const [intakeOpen, setIntakeOpen] = useState(false);
  const [mindTelemetry, setMindTelemetry] = useState<AiMindTelemetry | null>(null);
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

  const setVisualizerState = useCallback(
    (nextOpen: boolean) => {
      setVisualizerOpen(nextOpen);
      if (nextOpen) {
        updateSettings({ autoWalk: true });
      }
      engineRef.current?.setVisualizerOpen(nextOpen);
      if (nextOpen && engineRef.current) {
        setMindTelemetry(engineRef.current.getAiMindTelemetry());
      }
    },
    [updateSettings],
  );

  const handleToggleVisualizer = useCallback(() => {
    setVisualizerOpen((prev) => {
      const next = !prev;
      if (next) {
        updateSettings({ autoWalk: true });
      }
      engineRef.current?.setVisualizerOpen(next);
      if (next && engineRef.current) {
        setMindTelemetry(engineRef.current.getAiMindTelemetry());
      }
      return next;
    });
  }, [updateSettings]);

  const handleAiOverride = useCallback((cmd: AiOverrideCommand) => {
    if (!engineRef.current) {
      return { accepted: false, message: 'Engine offline.' };
    }
    const result = engineRef.current.dispatchAiOverride(cmd);
    setMindTelemetry(engineRef.current.getAiMindTelemetry());
    return result;
  }, []);

  const handleTriggerAnomaly = useCallback(() => {
    engineRef.current?.triggerAnomaly();
  }, []);

  const handleShiftLayout = useCallback(() => {
    engineRef.current?.triggerLayoutShift();
  }, []);

  const handleSynthesizeLevel = useCallback(() => {
    engineRef.current?.synthesizeNewNeuralLevel();
  }, []);

  const handleInteract = useCallback(() => {
    engineRef.current?.interact();
  }, []);

  const handleEnterFirstPerson = useCallback(() => {
    engineRef.current?.requestPointerLock();
  }, []);

  const handleCloseIntake = useCallback(() => {
    setIntakeOpen(false);
    engineRef.current?.setInputPaused(false);
  }, []);

  const handleSubmitTerminalName = useCallback((name: string) => {
    engineRef.current?.submitPlayerNameFromTerminal(name);
    if (engineRef.current) {
      setMindTelemetry(engineRef.current.getAiMindTelemetry());
    }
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
        () => setIntakeOpen(true),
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

  // Poll live AI Mind telemetry at ~8Hz ONLY while the Visualizer panel is open
  useEffect(() => {
    if (!visualizerOpen) return;
    const poll = () => {
      if (engineRef.current) {
        setMindTelemetry(engineRef.current.getAiMindTelemetry());
      }
    };
    poll();
    const id = window.setInterval(poll, 125);
    return () => window.clearInterval(id);
  }, [visualizerOpen]);

  // Global keyboard shortcuts (Space interact/portal, V AI Mind, F light, H dock, E event, R distort, G AI level, M audio)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.repeat) return;
      if (intakeOpen) {
        if (e.code === 'Escape') {
          handleCloseIntake();
        }
        return;
      }
      const target = e.target as HTMLElement | null;
      if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA')) return;

      if (e.code === 'Space') {
        e.preventDefault();
        engineRef.current?.interact();
      } else if (e.code === 'KeyV') {
        handleToggleVisualizer();
      } else if (e.code === 'Escape' && visualizerOpen) {
        setVisualizerState(false);
      } else if (e.code === 'KeyF') {
        updateSettings({ flashlightOn: !settingsRef.current.flashlightOn });
      } else if (e.code === 'KeyH') {
        setDockOpen((prev) => !prev);
      } else if (e.code === 'KeyE') {
        engineRef.current?.triggerAnomaly();
      } else if (e.code === 'KeyR') {
        engineRef.current?.triggerLayoutShift();
      } else if (e.code === 'KeyG') {
        engineRef.current?.synthesizeNewNeuralLevel();
      } else if (e.code === 'KeyM') {
        updateSettings({ audioEnabled: !settingsRef.current.audioEnabled });
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [updateSettings, handleToggleVisualizer, setVisualizerState, visualizerOpen, intakeOpen, handleCloseIntake]);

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

      {/* Diegetic 1996 Backrooms Exit Clearance Terminal (triggered only by in-world 3D terminal) */}
      {!webglError && intakeOpen && (
        <ExitClearanceTerminal
          existingName={hud.playerName}
          onSubmitName={handleSubmitTerminalName}
          onClose={handleCloseIntake}
        />
      )}

      {/* Live Enemy AI Mind Visualizer & Troubleshooting Console */}
      {!webglError && visualizerOpen && (
        <AiMindVisualizer
          telemetry={mindTelemetry}
          autoWalk={settings.autoWalk}
          onClose={() => setVisualizerState(false)}
          onOverride={handleAiOverride}
        />
      )}

      {/* Camcorder HUD & Collapsible Bottom Dock */}
      {!webglError && (
        <CamcorderHud
          hud={hud}
          settings={settings}
          dockOpen={dockOpen}
          visualizerOpen={visualizerOpen}
          onToggleDock={() => setDockOpen((prev) => !prev)}
          onToggleVisualizer={handleToggleVisualizer}
          onUpdateSettings={updateSettings}
          onTriggerAnomaly={handleTriggerAnomaly}
          onShiftLayout={handleShiftLayout}
          onSynthesizeLevel={handleSynthesizeLevel}
          onInteract={handleInteract}
          onEnterFirstPerson={handleEnterFirstPerson}
        />
      )}
    </main>
  );
}
