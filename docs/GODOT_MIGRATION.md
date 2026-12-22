# THRESHOLD — Native Godot migration

## Engine decision

The primary runtime is migrating from the React/Three.js/Electron application to a native **Godot 4.8 Standard (GDScript)** project. The Godot 4.8 stable release was published on 10 December 2026. The project intentionally uses the Compatibility renderer and a 426×240 internal viewport for broad hardware support and the PSX presentation.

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

A successful headless parse/test and Windows export only proves that the Godot project loads, its deterministic gameplay tests pass, and the executable can be produced. Full feature parity with every legacy scene, all generated architecture/props, the former web AI integration, professional voice performance, and target-PC FPS still require successive porting and hands-on playtesting. The Godot project is the new engine foundation; the legacy engine is not silently claimed to have been translated line-for-line.
