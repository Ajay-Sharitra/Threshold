extends SceneTree

const Data = preload("res://scripts/campaign_data.gd")
const Acoustics = preload("res://scripts/stealth_acoustics.gd")
const World = preload("res://scripts/world_streamer.gd")
const Objective = preload("res://scripts/objective_controller.gd")

func _initialize() -> void:
	call_deferred("_run_validation")

func _run_validation() -> void:
	var failures: Array[String] = []
	_check(failures, Data.CHAPTERS.size() == 6, "Six campaign chapters are present")
	for chapter_index in range(Data.CHAPTERS.size()):
		var chapter: Dictionary = Data.CHAPTERS[chapter_index]
		_check(failures, chapter.objectives.size() == 3, "Chapter %d has three objectives" % (chapter_index + 1))
		var unique_mechanics: Dictionary = {}
		for objective in chapter.objectives:
			var mechanic := String(objective.mechanic)
			_check(failures, Data.OBJECTIVE_STEPS.has(mechanic), "Objective mechanic %s has a step definition" % mechanic)
			_check(failures, not unique_mechanics.has(mechanic), "Chapter %d does not repeat mechanic %s" % [chapter_index + 1, mechanic])
			unique_mechanics[mechanic] = true
			_check(failures, Data.get_steps(mechanic).size() >= 2, "Mechanic %s has a multi-stage procedure" % mechanic)

	_check(failures, Data.OBJECTIVE_STEPS.size() == 8, "Eight distinct objective mechanics are implemented")
	for surface in ["carpet", "tile", "metal", "concrete", "stone", "water"]:
		var crouch: Dictionary = Acoustics.get_profile(surface, "crouch", 1.0)
		var walk: Dictionary = Acoustics.get_profile(surface, "walk", 1.0)
		var sprint: Dictionary = Acoustics.get_profile(surface, "sprint", 1.0)
		_check(failures, crouch.loudness < walk.loudness and walk.loudness < sprint.loudness, "%s sound intensity increases from crouch to sprint" % surface)
		_check(failures, crouch.radius < walk.radius and walk.radius < sprint.radius, "%s hearing radius increases from crouch to sprint" % surface)
	_check(failures, Acoustics.get_surface("poolrooms", true) == "water", "Submerged Poolrooms movement overrides tile")
	_check(failures, Acoustics.get_surface("cavern", false) == "stone", "Cavern floors are not incorrectly classified as water")
	for cell in [Vector2i(0, 0), Vector2i(-2, -4), Vector2i(3, 9)]:
		_check(failures, World.edge_is_open(cell, "north") == World.edge_is_open(cell + Vector2i(0, -1), "south"), "North/south doors match between adjacent cells")
		_check(failures, World.edge_is_open(cell, "east") == World.edge_is_open(cell + Vector2i(1, 0), "west"), "East/west doors match between adjacent cells")

	var route := World.find_cell_path(Vector2i(0, 0), Vector2i(7, -5), 94127)
	_check(failures, not route.is_empty(), "Room graph finds a route across the streamed world")
	if route.size() > 1:
		for index in range(1, route.size()):
			var prior: Vector2i = route[index - 1]
			var current: Vector2i = route[index]
			_check(failures, absi(prior.x - current.x) + absi(prior.y - current.y) == 1, "Predator route advances through adjacent rooms")
			var side := "north" if current.y < prior.y else "south" if current.y > prior.y else "east" if current.x > prior.x else "west"
			_check(failures, World.edge_is_open(prior, side, 94127), "Predator route crosses only a real open doorway")

	var objective := Objective.new()
	objective.configure("test_water", "water_purification", "TEST ROOM", false)
	root.add_child(objective)
	_check(failures, objective.try_input("interact"), "Water pump accepts the filter replacement action")
	_check(failures, objective.try_input("forward"), "Water pump accepts repeated priming action")
	_check(failures, objective.try_input("forward"), "Water pump accepts second priming action")
	_check(failures, objective.try_input("forward"), "Water pump accepts third priming action")
	_check(failures, objective.try_input("right"), "Water pump accepts bypass action")
	_check(failures, objective.try_input("confirm"), "Water pump accepts clean-flow verification")
	_check(failures, objective.completed, "Water pump completes only after all procedure stages")
	objective.free()

	if failures.is_empty():
		print("[PASS] Godot THRESHOLD validation: six chapters, eight unique mechanics, six acoustic surfaces, symmetric room doors and multi-stage objective flow.")
		quit(0)
	else:
		for failure in failures:
			push_error(failure)
		quit(1)

func _check(failures: Array[String], condition: bool, description: String) -> void:
	if not condition:
		failures.append(description)
