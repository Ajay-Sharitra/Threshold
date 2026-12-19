/**
 * THRESHOLD APOCALYPSE — PART 3 OF 3
 * Consolidated Feature System Catalogue (8 Interconnected Domains).
 *
 * Rather than implementing disconnected gimmicks, THRESHOLD consolidates
 * candidate survival-horror systems across 8 cohesive pillars ranked by
 * player value and real runtime integration.
 */

export type FeatureDomainId =
  | 'WORLD'
  | 'PLAYER'
  | 'PREDATOR'
  | 'MISSIONS'
  | 'ENVIRONMENT'
  | 'GAME_MODES'
  | 'PRESENTATION'
  | 'PROGRESSION';

export interface FeatureSystemModule {
  id: string;
  domain: FeatureDomainId;
  title: string;
  summary: string;
  dependencies: string[];
  priority: 'core' | 'high' | 'modular';
  status: 'integrated';
  consolidatedIdeasCount: number;
}

export const FEATURE_DOMAIN_LABELS: Record<FeatureDomainId, string> = {
  WORLD: 'World & Architecture',
  PLAYER: 'Player & Equipment',
  PREDATOR: 'Predator Intelligence',
  MISSIONS: 'Procedural Missions',
  ENVIRONMENT: 'Environmental Detail',
  GAME_MODES: 'Game Modes',
  PRESENTATION: 'Presentation & Audio',
  PROGRESSION: 'Persistence & Archive',
};

export const FEATURE_SYSTEM_CATALOGUE: FeatureSystemModule[] = [
  // A. WORLD (125 consolidated concepts)
  {
    id: 'world_multi_floor_architecture',
    domain: 'WORLD',
    title: 'Multi-Floor Sector Blueprints & Circulation Loops',
    summary: '26 architectural worlds across 10 distinct styles with verified BFS connectivity, stairwells, elevators, and structural circulation loops.',
    dependencies: ['sectorBlueprint', 'worldGenerator'],
    priority: 'core',
    status: 'integrated',
    consolidatedIdeasCount: 38,
  },
  {
    id: 'world_coupled_facility_sim',
    domain: 'WORLD',
    title: 'Coupled Power, Water, Ventilation & Security Simulation',
    summary: 'Submerged corridor flooding, power outages, oxygen depletion, emergency lighting, and security camera sweeps linked directly to player actions.',
    dependencies: ['environmentSimulation', 'lighting'],
    priority: 'core',
    status: 'integrated',
    consolidatedIdeasCount: 34,
  },
  {
    id: 'world_dynamic_mutations',
    domain: 'WORLD',
    title: 'Mission-Safe Layout Shifts & Gravity Inversion',
    summary: 'Out-of-sight corridor shifts, localized blackouts, and spatial anomalies validated to never block mandatory mission paths.',
    dependencies: ['worldGenerator', 'predatorDirector'],
    priority: 'high',
    status: 'integrated',
    consolidatedIdeasCount: 28,
  },
  {
    id: 'world_environmental_decay',
    domain: 'WORLD',
    title: 'PBR Material Variation, PMREM Reflections & Wear',
    summary: 'Procedural normal/roughness maps, wet specular puddles, RoomEnvironment IBL reflections, and architectural trim framing.',
    dependencies: ['textures', 'architectureMaterials'],
    priority: 'core',
    status: 'integrated',
    consolidatedIdeasCount: 25,
  },

  // B. PLAYER (125 consolidated concepts)
  {
    id: 'player_inventory_crafting',
    domain: 'PLAYER',
    title: 'Tactical Inventory, Condition Tracking & Field Crafting',
    summary: 'Grid inventory with item inspection, condition gauges, equipment slots, dropping, and field combinations (Flash-Lure Beacon, Bypass Charge).',
    dependencies: ['InventoryOverlay', 'LiminalEngine'],
    priority: 'core',
    status: 'integrated',
    consolidatedIdeasCount: 34,
  },
  {
    id: 'player_physics_cart',
    domain: 'PLAYER',
    title: '60 Hz Rigid-Body Physics & Articulated Shopping Cart',
    summary: '12-component rolling cart with steering, swivel casters, cargo mass physics, first-person pushing arms, and dynamic prop throwing.',
    dependencies: ['physicsWorld', 'shoppingCartSystem'],
    priority: 'core',
    status: 'integrated',
    consolidatedIdeasCount: 36,
  },
  {
    id: 'player_stealth_acoustics',
    domain: 'PLAYER',
    title: 'Crouch Stealth, Locker Hiding & Acoustic Exposure',
    summary: 'Surface-aware footstep noise, light visibility exposure, hiding lockers, barricade bracing, and stamina/composure/oxygen management.',
    dependencies: ['LiminalEngine', 'predatorIntelligence'],
    priority: 'core',
    status: 'integrated',
    consolidatedIdeasCount: 30,
  },
  {
    id: 'player_field_tools',
    domain: 'PLAYER',
    title: 'Fog-of-War Portable Map & Microcassette Recorder',
    summary: 'Explored-only tactical map with route pinning (zero Predator wallhack) paired with an audio transcript recorder and encounter log.',
    dependencies: ['FieldToolsOverlay', 'LiminalEngine'],
    priority: 'high',
    status: 'integrated',
    consolidatedIdeasCount: 25,
  },

  // C. PREDATOR (140 consolidated concepts)
  {
    id: 'predator_perception_uncertainty',
    domain: 'PREDATOR',
    title: 'Non-Omniscient Vision, Occluded Hearing & 6-Category Uncertainty',
    summary: 'FOV/light/hiding vision model and wall/floor-occluded hearing distinguishing confirmed sightings, old trails, sounds, decoys, and ambient hum.',
    dependencies: ['predatorIntelligence', 'spatialAudio'],
    priority: 'core',
    status: 'integrated',
    consolidatedIdeasCount: 36,
  },
  {
    id: 'predator_navmesh_flanking',
    domain: 'PREDATOR',
    title: 'Multi-Floor NavMesh with Dynamic Cart Obstacles & Flanking',
    summary: 'Room connectivity graph with stair/elevator off-mesh links, closed-door weights, Part 1 shopping-cart obstacle awareness, and secondary flank routes.',
    dependencies: ['navigationMesh', 'sectorBlueprint'],
    priority: 'core',
    status: 'integrated',
    consolidatedIdeasCount: 32,
  },
  {
    id: 'predator_goap_qlearning',
    domain: 'PREDATOR',
    title: 'Hybrid GOAP + Behavior Tree + Online Q-Learning & 12 Personalities',
    summary: '12 distinct Predator personalities executing multi-step GOAP plans while learning player habits and tactic win rates across sessions.',
    dependencies: ['predatorGoap', 'predatorIntelligence', 'gameModes'],
    priority: 'core',
    status: 'integrated',
    consolidatedIdeasCount: 44,
  },
  {
    id: 'predator_body_language',
    domain: 'PREDATOR',
    title: '14-State Procedural Body-Language Animator',
    summary: 'Smooth cross-state pose blending, turning anticipation, clamped head look-at, and velocity-synchronized heel-strike footsteps.',
    dependencies: ['predatorAnimator', 'anomalySystem'],
    priority: 'core',
    status: 'integrated',
    consolidatedIdeasCount: 28,
  },

  // D. MISSIONS (130 consolidated concepts)
  {
    id: 'missions_20_families_dag',
    domain: 'MISSIONS',
    title: '20 Objective Families, 20 Templates & 9-State DAG Lifecycle',
    summary: 'Branching alternative routes, optional side tasks, terminal cipher puzzles, moral choices, and dynamic objective replacement.',
    dependencies: ['missionGenerator', 'MissionInteractiveModal'],
    priority: 'core',
    status: 'integrated',
    consolidatedIdeasCount: 48,
  },
  {
    id: 'missions_15_modifiers_antirepeat',
    domain: 'MISSIONS',
    title: '15 Active Mission Modifiers & 20-Mission Anti-Repetition',
    summary: 'Environmental and Predator modifiers coupled to deterministic seeds with a 20-run history window preventing repeated templates.',
    dependencies: ['missionGenerator', 'saveManager'],
    priority: 'core',
    status: 'integrated',
    consolidatedIdeasCount: 42,
  },
  {
    id: 'missions_play_simulation',
    domain: 'MISSIONS',
    title: 'Automated Play-Simulation Solvability Auditor',
    summary: 'Deterministic solver steps through every generated mission graph before launch to guarantee 100% deadlock-free extraction.',
    dependencies: ['missionGenerator', 'MissionDebuggerModal'],
    priority: 'core',
    status: 'integrated',
    consolidatedIdeasCount: 40,
  },

  // E. ENVIRONMENT (120 consolidated concepts)
  {
    id: 'env_semantic_placement',
    domain: 'ENVIRONMENT',
    title: 'Semantic Wall-Anchored Prop Placement & Quality Auditor',
    summary: 'Strict clearance zones, zero clipping, zero middle-of-room clutter, and an expanded storytelling library (workstations, vending machines, monitors, clocks, medical stands, luggage).',
    dependencies: ['semanticPlacement', 'props'],
    priority: 'core',
    status: 'integrated',
    consolidatedIdeasCount: 64,
  },
  {
    id: 'env_procedural_animation',
    domain: 'ENVIRONMENT',
    title: 'Power-Reactive Environmental Animation Engine',
    summary: 'Exhaust fans, flickering ballasts, swinging signage, water drip ripples, curtain draft sway, and animated facility machinery.',
    dependencies: ['environmentalAnimator', 'lighting'],
    priority: 'high',
    status: 'integrated',
    consolidatedIdeasCount: 56,
  },

  // F. GAME MODES (120 consolidated concepts)
  {
    id: 'modes_ten_pillars',
    domain: 'GAME_MODES',
    title: '12 Playable Survival-Horror & Sandbox Modes',
    summary: 'Endless Expedition, The Hunt, Investigation, The Facility, Infinite Descent, Nightmare Contracts, Predator Observation, Architect Sandbox, Daily Nightmare, Custom Expedition, Campaign, and GOD MODE.',
    dependencies: ['gameModes', 'LiminalEngine'],
    priority: 'core',
    status: 'integrated',
    consolidatedIdeasCount: 120,
  },

  // G. PRESENTATION (125 consolidated concepts)
  {
    id: 'pres_industrial_gui_cinematic_menu',
    domain: 'PRESENTATION',
    title: 'Industrial Surveillance UI & 5 Animated 3D Menu Environments',
    summary: 'Redesigned minimal HUD, Mission Briefing, Inventory, AI Operations Console, and progression-reactive 3D menu backdrops with distant Predator silhouettes.',
    dependencies: ['GameScreens', 'CamcorderHud', 'AiMindVisualizer', 'LiminalEngine'],
    priority: 'core',
    status: 'integrated',
    consolidatedIdeasCount: 65,
  },
  {
    id: 'pres_8bus_adaptive_audio',
    domain: 'PRESENTATION',
    title: '8-Bus Adaptive Spatial Audio & 5 Cinematic Rendering Presets',
    summary: 'Independent Master/Ambience/Music/Environment/Player/Predator/UI/Voice buses, Predator-proximity adaptive ducking, and Cinematic/High/Medium/Low/Custom ACES rendering presets.',
    dependencies: ['spatialAudio', 'LiminalEngine', 'vhsShader'],
    priority: 'core',
    status: 'integrated',
    consolidatedIdeasCount: 60,
  },

  // H. PROGRESSION (115 consolidated concepts)
  {
    id: 'prog_versioned_save_accessibility',
    domain: 'PROGRESSION',
    title: 'Versioned Save Architecture, Discovery Archive & Full Accessibility',
    summary: 'Schema-versioned v3 persistence with migration, backup, corruption recovery, key remapping, subtitle scaling, high contrast, and colorblind indicators.',
    dependencies: ['saveManager', 'SettingsPanel'],
    priority: 'core',
    status: 'integrated',
    consolidatedIdeasCount: 115,
  },
];

export function getTotalConsolidatedFeatureIdeas(): number {
  return FEATURE_SYSTEM_CATALOGUE.reduce((sum, m) => sum + m.consolidatedIdeasCount, 0);
}
