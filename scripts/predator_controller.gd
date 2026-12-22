extends CharacterBody3D
class_name PredatorController

signal player_caught
signal state_changed(state_name: String)

enum State { PATROL, INVESTIGATE, CHASE, SEARCH, RETURN }

const PERSONALITIES: Dictionary = {
	"watcher": {"speed": 3.1, "vision": 17.0, "hearing": 1.35, "patience": 10.0},
	"hunter": {"speed": 4.7, "vision": 20.0, "hearing": 0.90, "patience": 6.0},
	"manipulator": {"speed": 3.5, "vision": 18.0, "hearing": 1.25, "patience": 13.0},
	"trapper": {"speed": 3.4, "vision": 15.0, "hearing": 1.5, "patience": 15.0},
	"mimic": {"speed": 3.8, "vision": 18.0, "hearing": 1.2, "patience": 11.0},
	"architect": {"speed": 3.0, "vision": 16.0, "hearing": 1.7, "patience": 14.0},
	"opportunist": {"speed": 4.2, "vision": 18.0, "hearing": 1.0, "patience": 7.0},
	"patient": {"speed": 3.2, "vision": 16.0, "hearing": 1.45, "patience": 18.0},
	"territorial": {"speed": 3.7, "vision": 19.0, "hearing": 1.1, "patience": 16.0},
	"stalker": {"speed": 3.6, "vision": 21.0, "hearing": 1.3, "patience": 12.0},
	"adaptive": {"speed": 4.0, "vision": 19.0, "hearing": 1.55, "patience": 12.0},
	"predator_prime": {"speed": 5.0, "vision": 23.0, "hearing": 1.5, "patience": 20.0}
}

var player_ref: PlayerController
var world_ref: WorldStreamer
var personality: String = "watcher"
var profile: Dictionary = PERSONALITIES.watcher
var state: State = State.PATROL
var target_position: Vector3
var last_known_player_position: Vector3
var state_timer: float = 0.0
var attack_cooldown: float = 0.0
var patrol_origin: Vector3
var patrol_goal: Vector3
var rng := RandomNumberGenerator.new()
var _visual_root: Node3D
var route_waypoints: Array[Vector3] = []
var route_index: int = 0
var route_refresh_timer: float = 0.0
var route_goal_cell: Vector2i = Vector2i(999999, 999999)

func configure(player: PlayerController, world: WorldStreamer, chapter_index: int) -> void:
	player_ref = player
	world_ref = world
	rng.seed = 73421 + chapter_index * 191
	var names: Array = PERSONALITIES.keys()
	personality = String(names[chapter_index % names.size()])
	profile = PERSONALITIES[personality]
	patrol_origin = global_position
	patrol_goal = patrol_origin
	target_position = patrol_origin

func _ready() -> void:
	collision_layer = 4
	collision_mask = 1
	floor_snap_length = 0.3
	var capsule := CapsuleShape3D.new()
	capsule.radius = 0.43
	capsule.height = 2.05
	var collider := CollisionShape3D.new()
	collider.shape = capsule
	collider.position.y = 1.02
	add_child(collider)
	_build_creature()
	rng.randomize()

func _build_creature() -> void:
	_visual_root = Node3D.new()
	_visual_root.name = "PredatorSilhouette"
	add_child(_visual_root)
	var hide := _make_material(Color("17191f"))
	var edge := _make_material(Color("3d263b"))
	var eyes := _make_material(Color("ff4359"), true)
	_add_capsule("Torso", 0.36, 1.2, Vector3(0, 1.1, 0), hide)
	_add_sphere("Skull", 0.30, Vector3(0, 1.92, -0.05), edge)
	_add_box("Jaw", Vector3(0.34, 0.14, 0.38), Vector3(0, 1.72, -0.20), hide)
	for x in [-0.16, 0.16]:
		_add_sphere("Eye", 0.045, Vector3(x, 1.95, -0.31), eyes)
		_add_capsule("Arm", 0.09, 1.0, Vector3(x * 2.3, 1.0, 0), hide, deg_to_rad(14.0 * signf(x)))
		_add_capsule("Leg", 0.13, 0.9, Vector3(x * 1.2, 0.25, 0.03), edge)
	_add_capsule("Neck", 0.12, 0.45, Vector3(0, 1.55, 0), edge)

func _make_material(color: Color, glow: bool = false) -> StandardMaterial3D:
	var m := StandardMaterial3D.new()
	m.albedo_color = color
	m.roughness = 1.0
	if glow:
		m.emission_enabled = true
		m.emission = color * 2.0
	return m

func _add_box(label: String, size: Vector3, pos: Vector3, mat: Material) -> void:
	var mesh := BoxMesh.new()
	mesh.size = size
	var node := MeshInstance3D.new()
	node.name = label
	node.mesh = mesh
	node.material_override = mat
	node.position = pos
	_visual_root.add_child(node)

func _add_sphere(label: String, radius: float, pos: Vector3, mat: Material) -> void:
	var mesh := SphereMesh.new()
	mesh.radius = radius
	mesh.height = radius * 2.0
	mesh.radial_segments = 8
	mesh.rings = 5
	var node := MeshInstance3D.new()
	node.name = label
	node.mesh = mesh
	node.material_override = mat
	node.position = pos
	_visual_root.add_child(node)

func _add_capsule(label: String, radius: float, height: float, pos: Vector3, mat: Material, tilt: float = 0.0) -> void:
	var mesh := CapsuleMesh.new()
	mesh.radius = radius
	mesh.height = height
	mesh.radial_segments = 7
	mesh.rings = 3
	var node := MeshInstance3D.new()
	node.name = label
	node.mesh = mesh
	node.material_override = mat
	node.position = pos
	node.rotation.z = tilt
	_visual_root.add_child(node)

func _physics_process(delta: float) -> void:
	if player_ref == null or not is_instance_valid(player_ref):
		return
	if not is_on_floor():
		velocity.y -= 9.8 * delta
	else:
		velocity.y = -0.1
	attack_cooldown = maxf(0.0, attack_cooldown - delta)
	state_timer = maxf(0.0, state_timer - delta)

	if _can_see_player():
		last_known_player_position = player_ref.global_position
		_set_state(State.CHASE)
	elif state == State.CHASE:
		_set_state(State.SEARCH)
		state_timer = float(profile.patience) * 0.55
		target_position = last_known_player_position

	match state:
		State.PATROL:
			if global_position.distance_to(patrol_goal) < 1.3 or patrol_goal == patrol_origin:
				_choose_patrol_goal()
			target_position = patrol_goal
		State.INVESTIGATE:
			if global_position.distance_to(target_position) < 1.3 or state_timer <= 0.0:
				_set_state(State.SEARCH)
				state_timer = float(profile.patience) * 0.45
		State.CHASE:
			target_position = player_ref.global_position
		State.SEARCH:
			if state_timer <= 0.0:
				_set_state(State.RETURN)
				target_position = patrol_origin
		State.RETURN:
			if global_position.distance_to(patrol_origin) < 1.5:
				_set_state(State.PATROL)

	_refresh_navigation_route(delta)
	_move_toward_target(delta)
	if state == State.CHASE and global_position.distance_to(player_ref.global_position) < 1.25 and attack_cooldown <= 0.0:
		attack_cooldown = 2.0
		player_caught.emit()

func _can_see_player() -> bool:
	var to_player := player_ref.global_position + Vector3.UP * 0.9 - (global_position + Vector3.UP * 1.5)
	var distance := to_player.length()
	if player_ref.is_hidden and distance > 2.2:
		return false
	if distance > float(profile.vision) or distance < 0.01:
		return false
	var forward := -global_transform.basis.z
	if forward.dot(to_player.normalized()) < cos(deg_to_rad(54.0)):
		return false
	var query := PhysicsRayQueryParameters3D.create(global_position + Vector3.UP * 1.5, player_ref.global_position + Vector3.UP * 0.9, 1, [get_rid()])
	var hit := get_world_3d().direct_space_state.intersect_ray(query)
	return not hit.is_empty() and hit.get("collider") == player_ref

func hear_noise(source_position: Vector3, loudness: float, radius: float, _surface: String) -> void:
	if state == State.CHASE or loudness < 0.035:
		return
	var hearing_radius := radius * float(profile.hearing)
	if global_position.distance_to(source_position) <= hearing_radius:
		target_position = source_position
		state_timer = maxf(4.0, float(profile.patience) * loudness)
		_set_state(State.INVESTIGATE)

func _choose_patrol_goal() -> void:
	var angle := rng.randf_range(0.0, TAU)
	var distance := rng.randf_range(5.0, 13.0)
	patrol_goal = patrol_origin + Vector3(cos(angle) * distance, 0, sin(angle) * distance)

func _refresh_navigation_route(delta: float) -> void:
	if world_ref == null:
		return
	route_refresh_timer -= delta
	var goal_cell := Vector2i(
		floori(target_position.x / WorldStreamer.CELL_SIZE),
		floori(target_position.z / WorldStreamer.CELL_SIZE)
	)
	if route_refresh_timer <= 0.0 or goal_cell != route_goal_cell or route_waypoints.is_empty():
		route_waypoints = world_ref.get_navigation_path(global_position, target_position)
		route_index = 0
		route_goal_cell = goal_cell
		route_refresh_timer = 0.65
	elif not route_waypoints.is_empty() and route_index < route_waypoints.size():
		# Keep the final pursuit target fresh while the player moves inside one room.
		route_waypoints[route_waypoints.size() - 1] = target_position

func _move_toward_target(delta: float) -> void:
	var steering_target := target_position
	while route_index < route_waypoints.size():
		var waypoint := route_waypoints[route_index]
		var flat_distance := Vector2(global_position.x - waypoint.x, global_position.z - waypoint.z).length()
		if flat_distance > 1.15:
			steering_target = waypoint
			break
		route_index += 1

	var direction := steering_target - global_position
	direction.y = 0
	var speed := float(profile.speed)
	if state == State.CHASE:
		speed *= 1.08
	if direction.length() > 0.35:
		direction = direction.normalized()
		velocity.x = move_toward(velocity.x, direction.x * speed, 9.0 * delta)
		velocity.z = move_toward(velocity.z, direction.z * speed, 9.0 * delta)
		look_at(Vector3(steering_target.x, global_position.y, steering_target.z), Vector3.UP)
	else:
		velocity.x = move_toward(velocity.x, 0.0, 8.0 * delta)
		velocity.z = move_toward(velocity.z, 0.0, 8.0 * delta)
	move_and_slide()

func _set_state(next_state: State) -> void:
	if state == next_state:
		return
	state = next_state
	var labels := ["PATROL", "INVESTIGATE", "CHASE", "SEARCH", "RETURN"]
	state_changed.emit(labels[state])

func reset_to_patrol(spawn_position: Vector3) -> void:
	global_position = spawn_position
	velocity = Vector3.ZERO
	patrol_origin = spawn_position
	patrol_goal = spawn_position
	route_waypoints.clear()
	route_index = 0
	route_refresh_timer = 0.0
	state_timer = 0
	_set_state(State.PATROL)

func get_state_label() -> String:
	var labels := ["PATROL", "INVESTIGATE", "CHASE", "SEARCH", "RETURN"]
	return labels[state]
