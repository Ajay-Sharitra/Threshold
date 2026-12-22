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
		waypoints.append(Vector3(float(cell.x) * CELL_SIZE, 0.0, float(cell.y) * CELL_SIZE))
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
	_build_biome_architecture(root, cell, biome, rng)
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


func _is_objective_bay(cell: Vector2i, side: float, local_z: float, clearance: float = 2.3) -> bool:
	var chapter: Dictionary = CampaignData.get_chapter(chapter_index)
	for slot in chapter.objectives:
		if slot.cell != cell:
			continue
		var objective_side := -1.0 if cell.x <= 0 else 1.0
		if signf(side) == objective_side and absf(local_z + 5.4) < clearance:
			return true
	return false

func _build_biome_architecture(root: Node3D, cell: Vector2i, biome: String, rng: RandomNumberGenerator) -> void:
	match biome:
		"backrooms":
			# Yellowed cubicle corridors and wall-mounted fluorescent service runs.
			for side in [-1.0, 1.0]:
				var x: float = float(side) * 5.6
				if not _is_objective_bay(cell, side, -2.0, 2.4):
					_add_static_box(root, "CubiclePartition", Vector3(x, 1.05, -2.0), Vector3(0.16, 2.1, 5.0), wall_material)
					_add_static_box(root, "CubicleReturn", Vector3(x - side * 0.72, 1.05, 0.45), Vector3(1.45, 2.1, 0.16), wall_material)
				_add_static_box(root, "YellowedWallTrim", Vector3(side * 8.20, 0.85, 0), Vector3(0.11, 0.12, 15.0), trim_material)
			if rng.randf() > 0.45:
				_add_static_box(root, "ServiceNoticeBoard", Vector3(-7.35, 2.05, -3.0), Vector3(0.10, 0.85, 1.55), prop_material)
		"poolrooms":
			# Repeated tiled pillars, waterline bands and recessed aqueduct bays.
			for x in [-8.0, 8.0]:
				for z in [-7.2, 7.2]:
					_add_static_cylinder(root, "PoolroomColumn", Vector3(x, 2.0, z), 0.42, 4.0, wall_material, 10)
					_add_static_box(root, "ColumnCapital", Vector3(x, 3.78, z), Vector3(1.08, 0.24, 1.08), trim_material)
					_add_static_box(root, "ColumnPlinth", Vector3(x, 0.17, z), Vector3(1.0, 0.34, 1.0), trim_material)
			for side in [-1.0, 1.0]:
				_add_static_box(root, "AqueductWallBand", Vector3(side * 8.18, 1.25, 0), Vector3(0.12, 0.18, 16.8), trim_material)
		"school":
			# Classroom furniture and locker banks stay to the side of the route.
			for side in [-1.0, 1.0]:
				var x: float = float(side) * 6.8
				for index in range(4):
					var z := -5.0 + float(index) * 2.8
					if _is_objective_bay(cell, side, z, 2.4):
						continue
					_add_static_box(root, "SchoolLockerBank", Vector3(x, 1.0, z), Vector3(0.72, 2.0, 2.25), prop_material)
					for door_index in range(3):
						_add_static_box(root, "LockerDoorSeam", Vector3(x - side * 0.37, 1.0, z - 0.68 + float(door_index) * 0.68), Vector3(0.035, 1.72, 0.025), trim_material)
			for z in [-3.1, 1.6]:
				_add_static_box(root, "ClassroomDeskTop", Vector3(-4.7, 0.82, z), Vector3(1.65, 0.13, 0.92), prop_material)
				for leg_x in [-0.68, 0.68]:
					_add_static_box(root, "ClassroomDeskLeg", Vector3(-4.7 + leg_x, 0.40, z), Vector3(0.08, 0.8, 0.08), trim_material)
			_add_static_box(root, "ClassroomBlackboard", Vector3(0, 2.45, -8.18), Vector3(5.2, 1.25, 0.10), trim_material)
		"house":
			# Domestic floorplan: couch, low table and kitchen storage.
			_add_static_box(root, "LivingRoomSofaBase", Vector3(-6.5, 0.42, 1.2), Vector3(3.0, 0.48, 1.15), prop_material)
			_add_static_box(root, "LivingRoomSofaBack", Vector3(-6.5, 1.08, 1.65), Vector3(3.0, 0.95, 0.25), wall_material)
			for x in [-7.82, -5.18]:
				_add_static_box(root, "SofaArm", Vector3(x, 0.82, 1.2), Vector3(0.34, 0.8, 1.15), trim_material)
			_add_static_box(root, "CoffeeTable", Vector3(-5.2, 0.52, -1.0), Vector3(1.65, 0.14, 0.85), trim_material)
			_add_static_box(root, "KitchenCabinetLower", Vector3(7.0, 0.72, -2.8), Vector3(1.5, 1.4, 2.5), prop_material)
			_add_static_box(root, "KitchenCounter", Vector3(6.96, 1.48, -2.8), Vector3(1.62, 0.13, 2.65), wall_material)
			_add_static_box(root, "KitchenUpperCabinet", Vector3(7.0, 2.55, -2.8), Vector3(0.72, 1.15, 2.5), prop_material)
		"mall":
			# Shopfronts, display windows and benches establish the concourse.
			for side in [-1.0, 1.0]:
				var x: float = float(side) * 8.05
				_add_static_box(root, "StorefrontHeader", Vector3(x, 3.0, 0), Vector3(0.25, 0.42, 12.5), trim_material)
				for z in [-5.6, -1.9, 1.9, 5.6]:
					if _is_objective_bay(cell, side, z, 2.4):
						continue
					_add_static_box(root, "StorefrontMullion", Vector3(x, 1.85, z), Vector3(0.26, 3.3, 0.20), prop_material)
					_add_static_box(root, "DisplayWindow", Vector3(x - side * 0.10, 1.9, z + 1.75), Vector3(0.045, 2.5, 3.25), water_material)
				_add_static_box(root, "ShopSignPanel", Vector3(x - side * 0.18, 3.35, 0), Vector3(0.08, 0.48, 3.4), trim_material)
			for z in [-2.9, 3.2]:
				_add_static_box(root, "ConcourseBenchSeat", Vector3(5.7, 0.56, z), Vector3(2.2, 0.15, 0.62), trim_material)
				for x in [4.8, 6.6]:
					_add_static_box(root, "ConcourseBenchLeg", Vector3(x, 0.28, z), Vector3(0.10, 0.56, 0.55), prop_material)
		"neural":
			# Organic containment pylons and suspended cable trunks frame the core.
			for side in [-1.0, 1.0]:
				for z in [-6.0, 0.0, 6.0]:
					if _is_objective_bay(cell, side, z, 2.4):
						continue
					_add_static_cylinder(root, "NeuralContainmentPylon", Vector3(side * 7.5, 2.1, z), 0.34, 4.2, trim_material, 7)
					_add_static_box(root, "PylonBase", Vector3(side * 7.5, 0.18, z), Vector3(1.0, 0.36, 1.0), prop_material)
					_add_static_box(root, "PylonCrown", Vector3(side * 7.5, 3.9, z), Vector3(0.88, 0.28, 0.88), wall_material)
			for z in [-4.5, 4.5]:
				_add_static_box(root, "NeuralCableTrunk", Vector3(0, 3.25, z), Vector3(9.5, 0.15, 0.18), trim_material)

func _add_static_cylinder(parent: Node3D, label: String, position: Vector3, radius: float, height: float, material: Material, segments: int = 8) -> StaticBody3D:
	var body := StaticBody3D.new()
	body.name = label
	body.position = position
	body.collision_layer = 1
	body.collision_mask = 1
	var mesh := MeshInstance3D.new()
	var cylinder := CylinderMesh.new()
	cylinder.top_radius = radius
	cylinder.bottom_radius = radius
	cylinder.height = height
	cylinder.radial_segments = segments
	mesh.mesh = cylinder
	mesh.material_override = material
	body.add_child(mesh)
	var collision := CollisionShape3D.new()
	var shape := CylinderShape3D.new()
	shape.radius = radius
	shape.height = height
	collision.shape = shape
	body.add_child(collision)
	parent.add_child(body)
	return body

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
	light.set_script(preload("res://scripts/flicker_light.gd"))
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

func get_next_objective_target(player_position: Vector3) -> Dictionary:
	var chapter: Dictionary = CampaignData.get_chapter(chapter_index)
	var best: Dictionary = {}
	var best_distance := INF
	for slot in chapter.objectives:
		if campaign_state != null and bool(campaign_state.call("is_objective_complete", String(slot.id))):
			continue
		var side := -6.35 if slot.cell.x <= 0 else 6.35
		var target_position := Vector3(float(slot.cell.x) * CELL_SIZE + side, 0.0, float(slot.cell.y) * CELL_SIZE - 5.4)
		var distance := Vector2(player_position.x - target_position.x, player_position.z - target_position.z).length()
		if distance < best_distance:
			best_distance = distance
			var presentation: Dictionary = CampaignData.OBJECTIVE_PRESENTATION.get(String(slot.mechanic), {})
			best = {
				"id": String(slot.id),
				"label": String(presentation.get("name", slot.mechanic)) + " - " + String(slot.wing),
				"position": target_position,
				"distance": distance,
				"is_exit": false
			}
	if best.is_empty():
		var exit_cell: Vector2i = chapter.exit_cell
		var exit_position := Vector3(float(exit_cell.x) * CELL_SIZE, 0.0, float(exit_cell.y) * CELL_SIZE - 7.2)
		best = {
			"id": "exit",
			"label": String(chapter.exit_name),
			"position": exit_position,
			"distance": Vector2(player_position.x - exit_position.x, player_position.z - exit_position.z).length(),
			"is_exit": true
		}
	return best

func get_surface_at(world_position: Vector3) -> String:
	var biome: String = CampaignData.get_chapter(chapter_index).biome
	# Room cells are centred on multiples of CELL_SIZE. Pool water occupies both
	# side basins, matching the visible water strips at x = +/-7.1 m.
	var local_x := fposmod(world_position.x + CELL_SIZE * 0.5, CELL_SIZE) - CELL_SIZE * 0.5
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
