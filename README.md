# THRESHOLD — Godot Edition

**Engine:** Godot 4.8 stable · GDScript · Compatibility renderer  
**Project entry:** `project.godot`  
**Main scene:** `res://scenes/main.tscn`

THRESHOLD is a first-person PSX-inspired survival-horror game set across six Backrooms levels. **Godot 4.8 is now the primary game engine and Windows release path.** The older Three.js/React/Electron implementation remains in the repository only as a reference during final feature-parity work.

## Open and run

1. Install the standard (non-.NET) Godot 4.8 editor.
2. Open the repository root's `project.godot`.
3. Press **F6/F5** or choose **Run Project**.

No Node.js, npm, Electron, browser or external model runtime is required to run the Godot project.

Official engine downloads:
- [Godot 4.8 stable archive](https://godotengine.org/download/archive/4.8-stable/)
- [Godot Windows download](https://godotengine.org/download/windows/)

## Controls

| Control | Action |
|---|---|
| W / A / S / D | Move |
| Mouse | Look |
| Shift | Sprint (uses stamina) |
| C | Crouch |
| E | Interact / operate / hide / exit |
| Space | Confirm objective stages |
| A / D / W | Directional objective controls when focused |
| F | Toggle flashlight |
| Q | Use calm supply |
| Esc | Pause / release mouse |

## Native systems currently ported

- First-person CharacterBody3D movement, mouse look, crouch, sprint and stamina.
- 426×240 internal render resolution, nearest-neighbour scaling and palette/ordered-dither post-process.
- Procedural, deterministic room streaming with one new room generated per frame.
- Six chapter definitions: Backrooms, Poolrooms, Night School, Endless House, Ruined Mall and Predator Core.
- Eight different physical objective stations with multi-stage input procedures and unique low-poly models.
- Surface-aware stealth for carpet, tile, metal, concrete, stone and water.
- Predator patrol, sight, acoustic investigation, chase, search and return states; 12 personality profiles.
- Physical locker hiding, flashlight battery, calm supplies, pickups and pushable shopping carts.
- Procedural footstep and objective audio using Godot's AudioStreamGenerator.
- Campaign save/load and chapter exit progression.

## Validation and Windows export

The Godot CI workflow imports/parses the project, runs deterministic gameplay tests, exports a Windows x64 executable, performs a headless startup smoke test and uploads the artifact:

`.github/workflows/windows-release.yml`

Run the local validation suite after importing the project:

```powershell
godot --headless --editor --path . --import --quit
godot --headless --path . --script res://tests/validate_godot.gd
```

Export from the editor using the **Windows Desktop** preset, or from the command line:

```powershell
godot --headless --path . --export-release "Windows Desktop" build/THRESHOLD.exe
```

## Engine status and remaining parity work

Godot is the primary runtime. The `src/` and `electron/` directories are retained temporarily as a legacy reference; they are not used to launch or package the current Windows game. The root `package.json` has been marked as a legacy reference package, and its old commands use the `legacy:` prefix. Do not run the old Electron packaging scripts to build THRESHOLD.

The port includes the campaign, native room streaming, first-person movement, objective procedures, Predator perception/pathing, stealth acoustics, survival supplies, menus, PSX post-processing and Windows export. It is **not yet a line-for-line translation of every legacy system**: the former neural/GOAP AI depth, all legacy prop and architecture variants, voice delivery, and complete chapter-by-chapter manual QA still need further parity work.

CI verifies Godot import, deterministic gameplay tests, Windows export, headless executable startup and setup-installer compilation. It does **not** prove sustained FPS on your PC or a complete manual campaign playthrough. The on-screen FPS/CPU meter is included for the next hardware test.
