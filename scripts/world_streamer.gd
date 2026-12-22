extends Node3D
class_name WorldStreamer

signal objective_spawned(objective: ObjectiveController)
signal exit_spawned(exit_gate: ExitGate)

const CELL_SIZE: float = 18.0
const ACTIVE_RADIUS: int = 2
const ROOM_HEIGHT: float = 4.4
const STREAM_BUILD_BUDGET: int = 1

var player_ref: Node3D
var campaign_state: Node
var chapter_index: int = 0
var world_seed: int = 94127
var center_cell: Vector2i = Vector2i(999999, 999999)
var cells: Dictionary = {}
var desired_cells: Dictionary = {}
var pending_cells: Array[Vector2i] = []
var floor_material: StandardMaterial3D
var wall_material: StandardMaterial3D
var trim_material: StandardMaterial3D
var prop_material: StandardMaterial3D
var water_material: StandardMaterial3D

const BIOME_PALETTES: Dictionary = {
	"backrooms": [Color("b3aa70"), Color("d2c88d"), Color("69624d")],
	"poolrooms": [Color("a8d6ce"), Color("e3f0e7"), Color("398e9b")],
	"school": [Color("858b92"), Color("b9b8a9"), Color("4e5967")],
	"house": [Color("93887b"), Color("d1c5af"), Color("544e48")],
	"mall": [Color("7f8791"), Color("c3c5c4"), Color("4b5867")],
	"neural": [Color("34324b"), Color("5d587c"), Color("a36cbd")]
}

func _ready() -> void:
	_create_materials()

func configure(player: Node3D, chapter: int, seed_value: int = 94127, state: Node = null) -> void:
	player_ref = player
	campaign_state = state
	chapter_index = clampi(chapter, 0, CampaignData.CHAPTERS.size() - 1)
	world_seed = seed_value + chapter_index * 7919
	_create_materials()
	_refresh_stream(Vector2i.ZERO)
	set_process(true)

func _process(_delta: float) -> void:
	if player_ref == null:
		return
	var player_cell := Vector2i(floori(player_ref.global_position.x / CELL_SIZE), floori(player_ref.global_position.z / CELL_SIZE))
	if player_cell != center_cell:
		_refresh_stream(player_cell)
	if not pending_cells.is_empty():
		var next_cell: Vector2i = pending_cells.pop_front()
		if desired_cells.has(next_cell) and not cells.has(next_cell):
			_build_cell(next_cell)

func _create_materials() -> void:
	var biome: String = CampaignData.get_chapter(chapter_index).biome
	var palette: Array = BIOME_PALETTES.get(biome, BIOME_PALETTES.backrooms)
	floor_material = _make_material(palette[0])
	wall_material = _make_material(palette[1])
	trim_material = _make_material(palette[2])
	prop_material = _make_material(Color("43474d"))
	water_material = _make_material(Color(0.12, 0.52, 0.61, 0.68), true)
	water_material.transparency = BaseMaterial3D.TRANSPARENCY_ALPHA

func _make_material(color: Color, glow: bool = false) -> StandardMaterial3D:
	var material := StandardMaterial3D.new()
	material.albedo_color = color
	material.roughness = 1.0
	material.metallic = 0.02
	if glow:
		material.emission_enabled = true
		material.emission = color * 0.18
	return material

func _refresh_stream(new_center: Vector2i) -> void:
	center_cell = new_center
	desired_cells.clear()
	for dx in range(-ACTIVE_RADIUS, ACTIVE_RADIUS + 1):
		for dz in range(-ACTIVE_RADIUS, ACTIVE_RADIUS + 1):
			var key := new_center + Vector2i(dx, dz)
			desired_cells[key] = true
	for key in cells.keys():
		if not desired_cells.has(key):
			var node: Node3D = cells[key]
			node.queue_free()
			cells.erase(key)
	var missing: Array[Vector2i] = []
	for key in desired_cells.keys():
		if not cells.has(key):
			missing.append(key)
	missing.sort_custom(func(a: Vector2i, b: Vector2i) -> bool:
		return a.distance_squared_to(new_center) < b.distance_squared_to(new_center)
	)
	pending_cells = missing

func _build_cell(cell: Vector2i) -> void:
	var root := Node3D.new()
	root.name = "Room_%d_%d" % [cell.x, cell.y]
	root.position = Vector3(cell.x * CELL_SIZE, 0, cell.y * CELL_SIZE)
	add_child(root)
	cells[cell] = root
	_add_static_box(root, "Floor", Vector3(0, -0.12, 0), Vector3(CELL_SIZE, 0.24, CELL_SIZE), floor_material)
	_add_static_box(root, "Ceiling", Vector3(0, ROOM_HEIGHT + 0.12, 0), Vector3(CELL_SIZE, 0.24, CELL_SIZE), wall_material)
	_build_walls(root, cell)
	_build_room_dressing(root, cell)
	_build_light(root)
	if chapter_index < CampaignData.CHAPTERS.size():
		_build_campaign_landmarks(root, cell)

func _build_walls(root: Node3D, cell: Vector2i) -> void:
	_add_wall_side(root, "north", _edge_open(cell, "north"))
	_add_wall_side(root, "south", _edge_open(cell, "south"))
	_add_wall_side(root, "west", _edge_open(cell, "west"))
	_add_wall_side(root, "east", _edge_open(cell, "east"))

func _edge_open(cell: Vector2i, side: String) -> bool:
	return edge_is_open(cell, side, world_seed)

static func edge_is_open(cell: Vector2i, side: String, seed_value: int = 94127) -> bool:
	var token := ""
	match side:
		"north": token = "h:%d:%d" % [cell.x, cell.y]
		"south": token = "h:%d:%d" % [cell.x, cell.y + 1]
		"west": token = "v:%d:%d" % [cell.x, cell.y]
		"east": token = "v:%d:%d" % [cell.x + 1, cell.y]
	return absi(hash(token) + seed_value) % 5 != 0

static func find_cell_path(start_cell: Vector2i, goal_cell: Vector2i, seed_value: int = 94127, max_visited: int = 1200) -> Array[Vector2i]:
	if start_cell == goal_cell:
		return [start_cell]

	var queue: Array[Vector2i] = [start_cell]
	var queue_head := 0
	var came_from: Dictionary = {start_cell: start_cell}
	var directions: Array[Dictionary] = [
		{"offset": Vector2i(0, -1), "side": "north"},
		{"offset": Vector2i(1, 0), "side": "east"},
		{"offset": Vector2i(0, 1), "side": "south"},
		{"offset": Vector2i(-1, 0), "side": "west"}
	]

	while queue_head < queue.size() and came_from.size() < max_visited:
		var current := queue[queue_head]
		queue_head += 1
		for direction in directions:
			var side := String(direction.side)
			if not edge_is_open(current, side, seed_value):
				continue
			var next_cell: Vector2i = current + direction.offset
			if came_from.has(next_cell):
				continue
			came_from[next_cell] = current
			if next_cell == goal_cell:
				var reversed_path: Array[Vector2i] = [goal_cell]
				var cursor := goal_cell
				while cursor != start_cell:
					cursor = came_from[cursor]
					reversed_path.append(cursor)
				reversed_path.reverse()
				return reversed_path
			queue.append(next_cell)

	return []

func get_navigation_path(from_world: Vector3, to_world: Vector3) -> Array[Vector3]:
	var start_cell := Vector2i(floori(from_world.x / CELL_SIZE), floori(from_world.z / CELL_SIZE))
	var goal_cell := Vector2i(floori(to_world.x / CELL_SIZE), floori(to_world.z / CELL_SIZE))
	var cell_path := find_cell_path(start_cell, goal_cell, world_seed)
	if cell_path.is_empty():
		return [to_world]

	var waypoints: Array[Vector3] = []
	for i in range(1, cell_path.size()):
		var cell: Vector2i = cell_path[i]
		waypoints.append(Vector3((float(cell.x) + 0.5) * CELL_SIZE, 0.0, (float(cell.y) + 0.5) * CELL_SIZE))
	if waypoints.is_empty() or waypoints.back().distance_to(to_world) > 1.0:
		waypoints.append(to_world)
	return waypoints

func _add_wall_side(root: Node3D, side: String, has_door: bool) -> void:
	var wall_y := ROOM_HEIGHT * 0.5
	var wall_height := ROOM_HEIGHT
	var wall_depth := 0.34
	var boundary := CELL_SIZE * 0.5 - wall_depth * 0.5
	var door_width := 4.0
	var segment := (CELL_SIZE - door_width) * 0.5
	match side:
		"north", "south":
			var z := -boundary if side == "north" else boundary
			if has_door:
				_add_static_box(root, side + "_left", Vector3(-CELL_SIZE * 0.5 + segment * 0.5, wall_y, z), Vector3(segment, wall_height, wall_depth), wall_material)
				_add_static_box(root, side + "_right", Vector3(CELL_SIZE * 0.5 - segment * 0.5, wall_y, z), Vector3(segment, wall_height, wall_depth), wall_material)
				_add_static_box(root, side + "_lintel", Vector3(0, 3.48, z), Vector3(door_width, 1.84, wall_depth), wall_material)
			else:
				_add_static_box(root, side + "_wall", Vector3(0, wall_y, z), Vector3(CELL_SIZE, wall_height, wall_depth), wall_material)
		"west", "east":
			var x := -boundary if side == "west" else boundary
			if has_door:
				_add_static_box(root, side + "_left", Vector3(x, wall_y, -CELL_SIZE * 0.5 + segment * 0.5), Vector3(wall_depth, wall_height, segment), wall_material)
				_add_static_box(root, side + "_right", Vector3(x, wall_y, CELL_SIZE * 0.5 - segment * 0.5), Vector3(wall_depth, wall_height, segment), wall_material)
				_add_static_box(root, side + "_lintel", Vector3(x, 3.48, 0), Vector3(wall_depth, 1.84, door_width), wall_material)
			else:
				_add_static_box(root, side + "_wall", Vector3(x, wall_y, 0), Vector3(wall_depth, wall_height, CELL_SIZE), wall_material)

func _build_room_dressing(root: Node3D, cell: Vector2i) -> void:
	var rng := RandomNumberGenerator.new()
	rng.seed = absi(hash("%d:%d:%d" % [world_seed, cell.x, cell.y]))
	var biome: String = CampaignData.get_chapter(chapter_index).biome
	# A clean circulation spine is deliberate. Props stay against the walls and in alcoves.
	var side_count := rng.randi_range(2, 4)
	for index in range(side_count):
		var side := -1.0 if index % 2 == 0 else 1.0
		var x := side * rng.randf_range(6.0, 7.6)
		var z := rng.randf_range(-6.8, 6.8)
		var choice := rng.randi_range(0, 3)
		var chapter: Dictionary = CampaignData.get_chapter(chapter_index)
		var objective_bay_blocked := false
		for objective_slot in chapter.objectives:
			if objective_slot.cell == cell:
				var objective_side := -1.0 if cell.x <= 0 else 1.0
				if signf(x) == objective_side and absf(z + 5.4) < 2.2:
					objective_bay_blocked = true
		if objective_bay_blocked:
			continue
		if choice == 0:
			_add_static_box(root, "WallCabinet", Vector3(x, 1.0, z), Vector3(0.78, 2.0, 0.62), prop_material)
		elif choice == 1:
			_add_static_box(root, "MaintenanceCrate", Vector3(x, 0.52, z), Vector3(0.95, 1.04, 0.88), trim_material)
		elif choice == 2:
			_add_static_box(root, "StorageTable", Vector3(x, 0.84, z), Vector3(1.30, 0.12, 0.72), prop_material)
			for leg_x in [-0.52, 0.52]:
				for leg_z in [-0.25, 0.25]:
					_add_static_box(root, "TableLeg", Vector3(x + leg_x, 0.40, z + leg_z), Vector3(0.10, 0.80, 0.10), prop_material)
		else:
			_add_static_box(root, "PipeRun", Vector3(x, 2.7, z), Vector3(0.16, 0.16, 2.8), trim_material)
	if biome == "poolrooms":
		for x in [-7.1, 7.1]:
			var water := MeshInstance3D.new()
			var plane := BoxMesh.new()
			plane.size = Vector3(2.3, 0.025, CELL_SIZE - 0.5)
			water.mesh = plane
			water.material_override = water_material
			water.position = Vector3(x, 0.015, 0)
			root.add_child(water)
	_add_ceiling_fixture(root, Vector3(0, ROOM_HEIGHT - 0.10, 0))
	if rng.randf() > 0.54 and player_ref is PlayerController:
		var locker := HidingSpot.new()
		locker.configure(player_ref as PlayerController)
		var locker_side := -1.0 if rng.randf() < 0.5 else 1.0
		locker.position = Vector3(locker_side * 7.55, 0, 4.25)
		root.add_child(locker)
	if rng.randf() > 0.69:
		var pickup := SurvivalPickup.new()
		pickup.configure("battery" if rng.randf() < 0.62 else "calm")
		pickup.position = Vector3(rng.randf_range(-5.0, 5.0), 0, rng.randf_range(-3.0, 5.5))
		root.add_child(pickup)
	if CampaignData.get_chapter(chapter_index).biome == "mall" and rng.randf() > 0.70:
		var cart := ShoppingCart.new()
		cart.position = Vector3(rng.randf_range(-4.5, 4.5), 0.1, rng.randf_range(-4.0, 4.0))
		root.add_child(cart)
	# Occasional divider wall creates rooms-within-rooms, while its centre gap remains navigable.
	if rng.randf() > 0.62:
		_add_static_box(root, "LowPartition", Vector3(rng.randf_range(-1.0, 1.0), 1.15, rng.randf_range(-2.0, 2.0)), Vector3(5.2, 2.3, 0.22), wall_material)

func _add_ceiling_fixture(root: Node3D, position: Vector3) -> void:
	_add_static_box(root, "FluorescentHousing", position, Vector3(3.0, 0.12, 0.48), trim_material)
	var tube := MeshInstance3D.new()
	var box := BoxMesh.new()
	box.size = Vector3(2.65, 0.045, 0.22)
	tube.mesh = box
	var light_material := StandardMaterial3D.new()
	light_material.albedo_color = Color("f4edc9")
	light_material.emission_enabled = true
	light_material.emission = Color("f4edc9") * 0.45
	tube.material_override = light_material
	tube.position = position + Vector3(0, -0.09, 0)
	root.add_child(tube)

func _build_light(root: Node3D) -> void:
	var light := OmniLight3D.new()
	light.position = Vector3(0, 3.85, 0)
	light.light_color = Color("f2edcf")
	light.light_energy = 1.5
	light.omni_range = 15.0
	light.shadow_enabled = false
	root.add_child(light)

func _build_campaign_landmarks(root: Node3D, cell: Vector2i) -> void:
	var chapter: Dictionary = CampaignData.get_chapter(chapter_index)
	for slot in chapter.objectives:
		if slot.cell == cell:
			var objective := ObjectiveController.new()
			objective.configure(String(slot.id), String(slot.mechanic), String(slot.wing), true, campaign_state)
			objective.position = Vector3(-6.35 if cell.x <= 0 else 6.35, 0, -5.4)
			objective.objective_prompt_changed.connect(_on_objective_prompt)
			objective.interaction_feedback.connect(_on_interaction_feedback)
			objective.objective_completed.connect(_on_objective_completed)
			root.add_child(objective)
			objective_spawned.emit(objective)
	var exit_cell: Vector2i = chapter.exit_cell
	if cell == exit_cell:
		var gate := ExitGate.new()
		gate.configure(String(chapter.exit_name), chapter_index, campaign_state)
		gate.position = Vector3(0, 0, -7.2)
		gate.chapter_exit_requested.connect(_on_exit_requested)
		root.add_child(gate)
		exit_spawned.emit(gate)

func _on_objective_prompt(prompt: String) -> void:
	pass

func _on_interaction_feedback(message: String) -> void:
	pass

func _on_objective_completed(_objective_id: String, _mechanic: String) -> void:
	pass

func _on_exit_requested() -> void:
	pass

func _add_static_box(parent: Node3D, label: String, position: Vector3, size: Vector3, material: Material) -> StaticBody3D:
	var body := StaticBody3D.new()
	body.name = label
	body.position = position
	body.collision_layer = 1
	body.collision_mask = 1
	var mesh := MeshInstance3D.new()
	var box_mesh := BoxMesh.new()
	box_mesh.size = size
	mesh.mesh = box_mesh
	mesh.material_override = material
	body.add_child(mesh)
	var collision := CollisionShape3D.new()
	var shape := BoxShape3D.new()
	shape.size = size
	collision.shape = shape
	body.add_child(collision)
	parent.add_child(body)
	return body

func get_surface_at(world_position: Vector3) -> String:
	var biome: String = CampaignData.get_chapter(chapter_index).biome
	var local_x := world_position.x - floorf(world_position.x / CELL_SIZE) * CELL_SIZE
	if biome == "poolrooms" and absf(local_x) > 6.0:
		return "water"
	return CampaignData.get_surface(biome, false)

func set_chapter(index: int) -> void:
	chapter_index = clampi(index, 0, CampaignData.CHAPTERS.size() - 1)
	for node in cells.values():
		(node as Node).queue_free()
	cells.clear()
	pending_cells.clear()
	center_cell = Vector2i(999999, 999999)
	_create_materials()
	_refresh_stream(Vector2i.ZERO)
