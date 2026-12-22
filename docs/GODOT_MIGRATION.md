# THRESHOLD — Native Godot migration

## Engine decision

The primary runtime is now a native **Godot 4.8 Standard (GDScript)** project. The React/Three.js/Electron application is retained as a legacy reference, not as the active game engine. The Godot 4.8 stable release was published on 10 December 2026. The project intentionally uses the Compatibility renderer and a 426×240 internal viewport for broad hardware support and the PSX presentation.

Official engine information:
- Godot 4.8 stable release: https://godotengine.org/download/archive/4.8-stable/
- Windows download and requirements: https://godotengine.org/download/windows/

## New native runtime

- `project.godot` is the project entry point.
- `scenes/main.tscn` launches the native game scene.
- `scripts/world_streamer.gd` streams deterministic room chunks in a one-room-per-frame budget.
- `scripts/player_controller.gd` implements first-person movement, sprint, crouch, stamina, flashlight and interaction.
- `scripts/predator_controller.gd` implements 12 personality profiles, vision, hearing, investigation, chase, search and return states.
- `scripts/objective_controller.gd` implements eight physical multi-stage objective types with distinct 3D silhouettes.
- `scripts/stealth_acoustics.gd` shares surface profiles between the HUD and Predator hearing.
- `scripts/audio_director.gd` synthesizes footstep and objective cues using Godot's audio stream generator.
- `scripts/campaign_state.gd` persists chapter and objective progress.
- `shaders/psx_post.gdshader` applies a low-resolution palette and ordered-dither pass.

## Legacy source

The `src/`, `electron/` and Node package files are retained temporarily as migration references. They are no longer the intended runtime entry point once the Godot port is accepted. Do not add new gameplay features to the legacy Three.js engine.

## Export

The Windows Desktop preset is defined in `export_presets.cfg`. CI downloads the official 4.8 stable engine and export templates, imports the project, runs headless validation, and exports a self-contained Windows executable with embedded PCK.

## Acceptance boundary

The Godot project is the primary game runtime and the Windows release workflow. A successful headless parse/test and Windows export proves that the project loads, deterministic gameplay checks pass, the exported executable starts, and the setup installer compiles. It does not prove complete parity with every legacy scene, all GOAP/neural AI behavior, all environment and prop variants, recorded voice performance, sustained target-PC FPS, or a complete manual playthrough. Those remain further porting and QA work; the legacy engine is not silently claimed to have been translated line-for-line.
