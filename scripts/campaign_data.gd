extends RefCounted
class_name CampaignData

const CHAPTERS: Array[Dictionary] = [
	{
		"title": "LEVEL 0 - THE BACKROOMS",
		"subtitle": "Fluorescent Maintenance Labyrinth",
		"biome": "backrooms",
		"briefing": "Recover the spare fuse, balance the bypass wheel, and retrieve the maintenance cassette to unseal the Fire Exit.",
		"exit_name": "Sector 0 Fire Exit",
		"objectives": [
			{"id": "ch0_obj0", "cell": Vector2i(-2, -1), "wing": "West Maintenance Wing", "mechanic": "circuit_breaker"},
			{"id": "ch0_obj1", "cell": Vector2i(2, -2), "wing": "East Pressure Bypass", "mechanic": "pressure_valve"},
			{"id": "ch0_obj2", "cell": Vector2i(-1, -3), "wing": "North Archive Alcove", "mechanic": "memory_tape"}
		],
		"exit_cell": Vector2i(0, -4)
	},
	{
		"title": "LEVEL 37 - THE POOLROOMS",
		"subtitle": "Submerged Cathedral Aqueducts",
		"biome": "poolrooms",
		"briefing": "Balance the flooded bypass wheel, raise the jammed service shutter, and restore the clogged filtration pump to open the Aqueduct Bulkhead.",
		"exit_name": "Aqueduct Bulkhead Gate",
		"objectives": [
			{"id": "ch1_obj0", "cell": Vector2i(-2, -1), "wing": "West Basin Pier", "mechanic": "pressure_valve"},
			{"id": "ch1_obj1", "cell": Vector2i(2, -2), "wing": "East Cathedral Pool", "mechanic": "shutter_panel"},
			{"id": "ch1_obj2", "cell": Vector2i(1, -3), "wing": "North Overflow Gallery", "mechanic": "water_purification"}
		],
		"exit_cell": Vector2i(0, -4)
	},
	{
		"title": "LEVEL 52 - NIGHT SCHOOL",
		"subtitle": "Abandoned Institutional Wing",
		"biome": "school",
		"briefing": "Tune the classroom PA carrier, recover the teacher's microcassette, and restore the west wing backup fuse to unlock the North Exit.",
		"exit_name": "North Corridor Fire Door",
		"objectives": [
			{"id": "ch2_obj0", "cell": Vector2i(-1, -1), "wing": "Classroom 101 (West)", "mechanic": "pa_override"},
			{"id": "ch2_obj1", "cell": Vector2i(1, -2), "wing": "Classroom 104 (East)", "mechanic": "memory_tape"},
			{"id": "ch2_obj2", "cell": Vector2i(-1, -3), "wing": "Science Room 105 (West)", "mechanic": "circuit_breaker"}
		],
		"exit_cell": Vector2i(0, -4)
	},
	{
		"title": "LEVEL 974 - THE ENDLESS HOUSE",
		"subtitle": "Recurring Domestic Floorplan",
		"biome": "house",
		"briefing": "Recover the living-room tape, balance the kitchen gas bypass, and tune the bedroom intercom to unseal the Front Threshold.",
		"exit_name": "Front Threshold Door",
		"objectives": [
			{"id": "ch3_obj0", "cell": Vector2i(-1, -1), "wing": "Living Room", "mechanic": "memory_tape"},
			{"id": "ch3_obj1", "cell": Vector2i(1, -2), "wing": "Kitchen", "mechanic": "pressure_valve"},
			{"id": "ch3_obj2", "cell": Vector2i(-1, -3), "wing": "Master Bedroom", "mechanic": "pa_override"}
		],
		"exit_cell": Vector2i(0, -4)
	},
	{
		"title": "LEVEL 33 - THE RUINED MALL",
		"subtitle": "Two-Story Abandoned Concourse",
		"biome": "mall",
		"briefing": "Raise the west fire shutter, align the east atrium optical mirror array, and tune the mall announcement system to power the Service Exit.",
		"exit_name": "Concourse Service Exit",
		"objectives": [
			{"id": "ch4_obj0", "cell": Vector2i(-2, -1), "wing": "West Retail Concourse", "mechanic": "shutter_panel"},
			{"id": "ch4_obj1", "cell": Vector2i(2, -2), "wing": "East Fountain Atrium", "mechanic": "mirror_alignment"},
			{"id": "ch4_obj2", "cell": Vector2i(-1, -3), "wing": "North Anchor Hall", "mechanic": "pa_override"}
		],
		"exit_cell": Vector2i(0, -4)
	},
	{
		"title": "SECTOR OMEGA - PREDATOR CORE",
		"subtitle": "Counter-Engineered Neural Labyrinth",
		"biome": "neural",
		"briefing": "Sever the central neural core tether, raise the containment shutter, and tune the corrupted PA command channel to break the AI's hold and escape.",
		"exit_name": "Final Escape Gate",
		"objectives": [
			{"id": "ch5_obj0", "cell": Vector2i(-2, -1), "wing": "West Synapse Hall", "mechanic": "neural_anchor"},
			{"id": "ch5_obj1", "cell": Vector2i(2, -2), "wing": "East Folded Chamber", "mechanic": "shutter_panel"},
			{"id": "ch5_obj2", "cell": Vector2i(-1, -3), "wing": "Core Anchor Junction", "mechanic": "pa_override"}
		],
		"exit_cell": Vector2i(0, -4)
	}
]

const OBJECTIVE_PRESENTATION: Dictionary = {
	"circuit_breaker": {"name": "EMERGENCY FUSE RACK", "description": "Replace the fuse and physically pull the breaker handle."},
	"pressure_valve": {"name": "PRESSURE BYPASS WHEEL", "description": "Unlock the bypass, rotate the wheel, and seat the pressure lock."},
	"pa_override": {"name": "PUBLIC ADDRESS TUNER", "description": "Power the tuner, balance the carrier frequency, and confirm the broadcast."},
	"memory_tape": {"name": "MICROCASSETTE RECOVERY", "description": "Release the cassette latch and retrieve the physical recording."},
	"shutter_panel": {"name": "SERVICE SHUTTER CRANK", "description": "Unlock the rail, crank the shutter upward, and lock the access."},
	"neural_anchor": {"name": "NEURAL CONTAINMENT CORE", "description": "Expose the core and sever the tether twice."},
	"water_purification": {"name": "AQUEDUCT FILTRATION PUMP", "description": "Replace the filter, prime the pump, flush the bypass, and verify flow."},
	"mirror_alignment": {"name": "OPTICAL MIRROR ARRAY", "description": "Power the emitter, aim both reflectors, and lock the beam path."}
}

const OBJECTIVE_STEPS: Dictionary = {
	"circuit_breaker": [
		{"label": "Seat replacement fuse [E]", "input": "interact", "count": 1},
		{"label": "Pull breaker handle [SPACE]", "input": "confirm", "count": 1}
	],
	"pressure_valve": [
		{"label": "Unlock bypass wheel [E]", "input": "interact", "count": 1},
		{"label": "Turn wheel clockwise [D]", "input": "right", "count": 3},
		{"label": "Seat pressure lock [E]", "input": "interact", "count": 1}
	],
	"pa_override": [
		{"label": "Power PA tuner [E]", "input": "interact", "count": 1},
		{"label": "Tune carrier frequency left [A]", "input": "left", "count": 1},
		{"label": "Tune carrier frequency right [D]", "input": "right", "count": 1},
		{"label": "Confirm broadcast [SPACE]", "input": "confirm", "count": 1}
	],
	"memory_tape": [
		{"label": "Release cassette latch [E]", "input": "interact", "count": 1},
		{"label": "Retrieve memory tape [SPACE]", "input": "confirm", "count": 1}
	],
	"shutter_panel": [
		{"label": "Unlock service rail [E]", "input": "interact", "count": 1},
		{"label": "Crank shutter upward [W]", "input": "forward", "count": 3},
		{"label": "Lock service access [SPACE]", "input": "confirm", "count": 1}
	],
	"neural_anchor": [
		{"label": "Expose containment core [E]", "input": "interact", "count": 1},
		{"label": "Sever neural tether [SPACE]", "input": "confirm", "count": 2}
	],
	"water_purification": [
		{"label": "Replace clogged filter [E]", "input": "interact", "count": 1},
		{"label": "Prime pump [W]", "input": "forward", "count": 3},
		{"label": "Open flush bypass [D]", "input": "right", "count": 1},
		{"label": "Verify clean water flow [SPACE]", "input": "confirm", "count": 1}
	],
	"mirror_alignment": [
		{"label": "Power optical emitter [E]", "input": "interact", "count": 1},
		{"label": "Aim west reflector [A]", "input": "left", "count": 1},
		{"label": "Aim east reflector [D]", "input": "right", "count": 1},
		{"label": "Lock beam path [SPACE]", "input": "confirm", "count": 1}
	]
}

const SURFACES: Dictionary = {
	"backrooms": "carpet",
	"poolrooms": "tile",
	"school": "tile",
	"house": "carpet",
	"mall": "tile",
	"neural": "stone",
	"metro": "metal",
	"industrial": "metal",
	"cavern": "stone",
	"hospital": "tile",
	"office": "carpet"
}

static func get_chapter(index: int) -> Dictionary:
	return CHAPTERS[clampi(index, 0, CHAPTERS.size() - 1)]

static func get_steps(mechanic: String) -> Array:
	return OBJECTIVE_STEPS.get(mechanic, [])

static func get_surface(biome: String, submerged: bool = false) -> String:
	if submerged:
		return "water"
	return SURFACES.get(biome, "concrete")
