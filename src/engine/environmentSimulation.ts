import * as THREE from 'three';
import { EnvironmentSystemSnapshot, MissionGraph } from './types';

export interface EnvSystemEvent {
  kind: 'power' | 'water' | 'ventilation' | 'security' | 'machinery' | 'barricade';
  message: string;
  noiseLoudness: number;
  noiseRadiusM: number;
  worldPos?: THREE.Vector3;
}

/**
 * Interconnected Environmental Simulation Engine:
 * - POWER: Drives lighting intensity, elevator operability, and security camera power.
 *   Restoring power unlocks powered lifts & doors, but illuminates corridors (raising visibility to the Predator!).
 * - WATER: Controls animated water level height (0.0m..0.95m). Flooded tunnels slow the player & drain oxygen.
 *   Running drainage pumps opens flooded routes, while emitting loud 36m machinery noise that draws the Predator!
 * - VENTILATION: Controls breathable air quality (0..100%). Failure reduces stamina & oxygen; restoring opens vent bypasses.
 * - SECURITY: Controls surveillance cameras & locked doors. Disabling unlocks restricted wings, but disables motion assistance.
 * - MACHINERY: Creates high-decibel timed distractions at industrial consoles/conveyors to draw the Predator away.
 */
export class EnvironmentSimulation {
  public powerOnline = true;
  public emergencyLighting = false;
  public waterFlooded = false;
  public waterLevelM = 0.0;
  public targetWaterLevelM = 0.0;
  public pumpsRunning = false;
  public ventilationOnline = true;
  public airQualityPct = 100;
  public securityActive = false;
  public camerasAlerted = false;
  public elevatorPowered = true;
  public machineryDistractionSec = 0;
  public activeDistractorPos: THREE.Vector3 | null = null;
  public readonly barricadedDoors = new Set<string>();
  private cameraAlertCooldown = 0;

  public configureForMission(mission: MissionGraph | null): void {
    this.barricadedDoors.clear();
    this.machineryDistractionSec = 0;
    this.activeDistractorPos = null;
    this.camerasAlerted = false;
    this.cameraAlertCooldown = 0;

    if (!mission) {
      this.powerOnline = true;
      this.emergencyLighting = false;
      this.waterFlooded = false;
      this.waterLevelM = 0.0;
      this.targetWaterLevelM = 0.0;
      this.pumpsRunning = false;
      this.ventilationOnline = true;
      this.airQualityPct = 100;
      this.securityActive = false;
      this.elevatorPowered = true;
      return;
    }

    const init = mission.initialSystems;
    this.powerOnline = init.powerOnline;
    this.emergencyLighting = !init.powerOnline;
    this.waterFlooded = init.waterFlooded;
    this.waterLevelM = init.waterFlooded ? 0.86 : 0.0;
    this.targetWaterLevelM = this.waterLevelM;
    this.pumpsRunning = false;
    this.ventilationOnline = init.ventilationOnline;
    this.airQualityPct = init.ventilationOnline ? 96 : 58;
    this.securityActive = init.securityActive;
    this.elevatorPowered = init.elevatorPowered && init.powerOnline;
  }

  public togglePower(worldPos?: THREE.Vector3, forceOnline?: boolean): EnvSystemEvent {
    const next = forceOnline !== undefined ? forceOnline : !this.powerOnline;
    this.powerOnline = next;
    this.emergencyLighting = !next;
    this.elevatorPowered = next;
    if (!next) {
      this.camerasAlerted = false;
    }
    return {
      kind: 'power',
      message: next
        ? 'AUXILIARY POWER RESTORED — Elevators & bright corridor lighting online (visibility increased).'
        : 'CIRCUIT BREAKER CUT — Sector plunged into emergency lighting (lower visibility, lifts offline).',
      noiseLoudness: next ? 0.78 : 0.45,
      noiseRadiusM: next ? 30 : 18,
      worldPos,
    };
  }

  public activateDrainagePumps(worldPos?: THREE.Vector3): EnvSystemEvent {
    this.pumpsRunning = true;
    this.targetWaterLevelM = 0.02;
    return {
      kind: 'water',
      message:
        'DRAINAGE PUMPS ENGAGED — Flooded passages draining rapidly. Loud turbine vibration is alerting the Predator!',
      noiseLoudness: 0.92,
      noiseRadiusM: 38,
      worldPos,
    };
  }

  public restoreVentilation(worldPos?: THREE.Vector3): EnvSystemEvent {
    this.ventilationOnline = true;
    this.airQualityPct = Math.min(100, this.airQualityPct + 25);
    return {
      kind: 'ventilation',
      message:
        'VENTILATION FANS RESTORED — Breathable air circulating through ducts; service airlocks unsealed.',
      noiseLoudness: 0.62,
      noiseRadiusM: 25,
      worldPos,
    };
  }

  public toggleSecurityNetwork(worldPos?: THREE.Vector3, forceDisable?: boolean): EnvSystemEvent {
    const nextActive = forceDisable !== undefined ? !forceDisable : !this.securityActive;
    this.securityActive = nextActive;
    this.camerasAlerted = false;
    return {
      kind: 'security',
      message: nextActive
        ? 'SECURITY NETWORK RE-ENGAGED — Monitored sectors active.'
        : 'SECURITY OVERRIDDEN — Restricted doors unlocked & surveillance blinded (HUD motion telemetry reduced).',
      noiseLoudness: 0.52,
      noiseRadiusM: 22,
      worldPos,
    };
  }

  public triggerMachineryDistraction(worldPos: THREE.Vector3): EnvSystemEvent {
    this.machineryDistractionSec = 16.0;
    this.activeDistractorPos = worldPos.clone();
    return {
      kind: 'machinery',
      message:
        'HEAVY MACHINERY TRIGGERED — Mechanical clatter is drawing the Predator toward this room for 16s!',
      noiseLoudness: 0.98,
      noiseRadiusM: 44,
      worldPos: worldPos.clone(),
    };
  }

  public addBarricade(doorId: string, worldPos?: THREE.Vector3): EnvSystemEvent {
    this.barricadedDoors.add(doorId);
    return {
      kind: 'barricade',
      message: 'DOORWAY BARRICADED — Heavy wedge brace will stall Predator pursuit through this chokepoint.',
      noiseLoudness: 0.72,
      noiseRadiusM: 26,
      worldPos,
    };
  }

  public update(
    dt: number,
    playerInMonitoredRoom: boolean,
    playerCrouching: boolean,
    playerHiding: boolean,
    playerSpeed: number,
  ): { triggeredCameraAlarm: boolean; waterJustDrained: boolean } {
    let waterJustDrained = false;
    if (this.waterLevelM !== this.targetWaterLevelM) {
      const prev = this.waterLevelM;
      const rate = this.pumpsRunning ? 0.14 : 0.04;
      if (this.waterLevelM > this.targetWaterLevelM) {
        this.waterLevelM = Math.max(this.targetWaterLevelM, this.waterLevelM - dt * rate);
      } else {
        this.waterLevelM = Math.min(this.targetWaterLevelM, this.waterLevelM + dt * rate);
      }
      if (prev > 0.18 && this.waterLevelM <= 0.18) {
        this.waterFlooded = false;
        this.pumpsRunning = false;
        waterJustDrained = true;
      }
    }

    if (this.ventilationOnline) {
      this.airQualityPct = Math.min(100, this.airQualityPct + dt * 5.2);
    } else {
      this.airQualityPct = Math.max(18, this.airQualityPct - dt * 1.45);
    }

    if (this.machineryDistractionSec > 0) {
      this.machineryDistractionSec = Math.max(0, this.machineryDistractionSec - dt);
      if (this.machineryDistractionSec <= 0) {
        this.activeDistractorPos = null;
      }
    }

    let triggeredCameraAlarm = false;
    this.cameraAlertCooldown = Math.max(0, this.cameraAlertCooldown - dt);
    if (
      this.securityActive &&
      this.powerOnline &&
      playerInMonitoredRoom &&
      !playerCrouching &&
      !playerHiding &&
      playerSpeed > 1.8
    ) {
      this.camerasAlerted = true;
      if (this.cameraAlertCooldown <= 0) {
        this.cameraAlertCooldown = 8.5;
        triggeredCameraAlarm = true;
      }
    } else if (this.cameraAlertCooldown <= 3.0) {
      this.camerasAlerted = false;
    }

    return { triggeredCameraAlarm, waterJustDrained };
  }

  public getSnapshot(): EnvironmentSystemSnapshot {
    return {
      powerOnline: this.powerOnline,
      emergencyLighting: this.emergencyLighting,
      waterFlooded: this.waterFlooded,
      waterLevelM: Number(this.waterLevelM.toFixed(2)),
      pumpsRunning: this.pumpsRunning,
      ventilationOnline: this.ventilationOnline,
      airQualityPct: Math.round(this.airQualityPct),
      securityActive: this.securityActive,
      camerasAlerted: this.camerasAlerted,
      elevatorPowered: this.elevatorPowered,
      machineryDistractionSec: Math.ceil(this.machineryDistractionSec),
      barricadesActive: this.barricadedDoors.size,
    };
  }
}
