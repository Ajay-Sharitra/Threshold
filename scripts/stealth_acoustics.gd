extends RefCounted
class_name StealthAcoustics

const BIOME_SURFACES: Dictionary = {
	"backrooms": "carpet",
	"poolrooms": "tile",
	"school": "tile",
	"arcade": "tile",
	"library": "carpet",
	"playrooms": "carpet",
	"supermarket": "tile",
	"mall": "tile",
	"emerald": "stone",
	"house": "carpet",
	"neural": "stone",
	"hospital": "tile",
	"metro": "metal",
	"industrial": "metal",
	"hotel": "carpet",
	"bunker": "metal",
	"office": "carpet",
	"cavern": "stone",
	"apartments": "carpet",
	"fracture": "stone",
	"research": "metal",
	"parking": "concrete",
	"water_treatment": "metal",
	"warehouse": "concrete",
	"theme_park": "tile"
}

const PROFILES: Dictionary = {
	"carpet": {
		"crouch": {"loudness": 0.045, "radius": 3.5, "noise": 9},
		"walk": {"loudness": 0.16, "radius": 8.0, "noise": 30},
		"sprint": {"loudness": 0.56, "radius": 20.0, "noise": 70}
	},
	"tile": {
		"crouch": {"loudness": 0.075, "radius": 4.5, "noise": 13},
		"walk": {"loudness": 0.24, "radius": 11.0, "noise": 44},
		"sprint": {"loudness": 0.70, "radius": 25.0, "noise": 86}
	},
	"metal": {
		"crouch": {"loudness": 0.11, "radius": 5.5, "noise": 18},
		"walk": {"loudness": 0.31, "radius": 14.0, "noise": 56},
		"sprint": {"loudness": 0.84, "radius": 30.0, "noise": 100}
	},
	"concrete": {
		"crouch": {"loudness": 0.065, "radius": 4.0, "noise": 12},
		"walk": {"loudness": 0.22, "radius": 10.0, "noise": 40},
		"sprint": {"loudness": 0.64, "radius": 23.0, "noise": 78}
	},
	"stone": {
		"crouch": {"loudness": 0.06, "radius": 4.0, "noise": 11},
		"walk": {"loudness": 0.20, "radius": 10.0, "noise": 38},
		"sprint": {"loudness": 0.62, "radius": 22.0, "noise": 76}
	},
	"water": {
		"crouch": {"loudness": 0.20, "radius": 9.0, "noise": 28},
		"walk": {"loudness": 0.46, "radius": 18.0, "noise": 58},
		"sprint": {"loudness": 0.86, "radius": 30.0, "noise": 94}
	}
}

static func get_profile(surface: String, movement: String, speed_factor: float = 1.0) -> Dictionary:
	var surface_profile: Dictionary = PROFILES.get(surface, PROFILES.concrete)
	var profile: Dictionary = surface_profile.get(movement, surface_profile.walk)
	var pace := clampf(speed_factor, 0.0, 1.0)
	var scale := 0.86 + pace * 0.14
	return {
		"surface": surface,
		"loudness": minf(0.98, float(profile.loudness) * scale),
		"radius": float(profile.radius) * (0.9 + scale * 0.1),
		"noise": roundi(float(profile.noise) * scale)
	}

static func get_noise_target(surface: String, movement: String, speed_factor: float = 1.0, hidden: bool = false) -> int:
	if hidden:
		return 2
	if movement == "idle":
		return 5
	return int(get_profile(surface, movement, speed_factor).noise)

static func get_surface(biome: String, submerged: bool = false) -> String:
	if submerged:
		return "water"
	return String(BIOME_SURFACES.get(biome, "concrete"))
