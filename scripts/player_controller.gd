extends CharacterBody3D
class_name PlayerController

signal noise_emitted(source_position: Vector3, loudness: float, radius: float, surface: String)
signal objective_prompt_changed(prompt: String)
signal interaction_feedback(message: String)
signal stealth_changed(noise: int, stamina: float)
signal inventory_changed(battery: float, calm_charges: int)
signal water_state_changed(in_water: bool)

@export var walk_speed: float = 4.2
@export var sprint_speed: float = 6.8
@export var crouch_speed: float = 2.0
@export var acceleration: float = 16.0
@export var mouse_sensitivity: float = 0.0021
@export var interaction_range: float = 3.2

var camera: Camera3D
var flashlight: SpotLight3D
var raycast: RayCast3D
var world_ref: Node3D
var stamina: float = 100.0
var noise_value: int = 5
var step_timer: float = 0.0
var bob_time: float = 0.0
var head_height: float = 1.62
var crouch_blend: float = 0.0
var focused_objective: ObjectiveController
var focused_interactable: Node3D
var is_hidden: bool = false
var current_hiding_spot: HidingSpot
var flashlight_battery: float = 100.0
var calm_charges: int = 1
var sanity: float = 100.0
var _flashlight_before_hide: bool = false
var _last_surface: String = "carpet"
var _last_in_water: bool = false

func _ready() -> void:
	floor_max_angle = deg_to_rad(48.0)
	motion_mode = CharacterBody3D.MOTION_MODE_GROUNDED
	collision_layer = 1
	collision_mask = 1
	var capsule := CapsuleShape3D.new()
	capsule.radius = 0.34
	capsule.height = 1.75
	var collider := CollisionShape3D.new()
	collider.name = "PlayerCapsule"
	collider.shape = capsule
	collider.position.y = 0.88
	add_child(collider)

	var pivot := Node3D.new()
	pivot.name = "Head"
	pivot.position.y = head_height
	add_child(pivot)
	camera = Camera3D.new()
	camera.name = "FirstPersonCamera"
	camera.current = true
	camera.fov = 84.0
	camera.near = 0.055
	camera.far = 105.0
	pivot.add_child(camera)

	raycast = RayCast3D.new()
	raycast.target_position = Vector3(0, 0, -interaction_range)
	raycast.collision_mask = 3
	raycast.enabled = true
	camera.add_child(raycast)

	flashlight = SpotLight3D.new()
	flashlight.name = "Flashlight"
	flashlight.light_color = Color("f1e8c8")
	flashlight.light_energy = 2.4
	flashlight.spot_range = 18.0
	flashlight.spot_angle = 34.0
	flashlight.shadow_enabled = false
	flashlight.position = Vector3(0.08, -0.08, -0.12)
	camera.add_child(flashlight)

func _unhandled_input(event: InputEvent) -> void:
	if event is InputEventMouseMotion and Input.mouse_mode == Input.MOUSE_MODE_CAPTURED:
		rotate_y(-event.relative.x * mouse_sensitivity)
		camera.rotate_x(-event.relative.y * mouse_sensitivity)
		camera.rotation.x = clampf(camera.rotation.x, deg_to_rad(-82.0), deg_to_rad(82.0))
	if event.is_action_pressed("ui_cancel"):
		Input.mouse_mode = Input.MOUSE_MODE_VISIBLE
	if event is InputEventMouseButton and event.pressed and Input.mouse_mode == Input.MOUSE_MODE_VISIBLE:
		Input.mouse_mode = Input.MOUSE_MODE_CAPTURED

func _physics_process(delta: float) -> void:
	if not is_on_floor():
		velocity.y -= 9.8 * delta
	else:
		velocity.y = -0.15

	_update_focus()
	if is_hidden and current_hiding_spot != null:
		if Input.is_action_just_pressed("interact"):
			current_hiding_spot.try_input("interact")
		velocity.x = 0.0
		velocity.z = 0.0
		noise_value = 2
		move_and_slide()
		stealth_changed.emit(noise_value, stamina)
		inventory_changed.emit(flashlight_battery, calm_charges)
		return

	var current_surface := "carpet"
	if world_ref and world_ref.has_method("get_surface_at"):
		current_surface = String(world_ref.get_surface_at(global_position))
	var in_water := current_surface == "water"
	if in_water != _last_in_water:
		_last_in_water = in_water
		water_state_changed.emit(in_water)

	var crouching := Input.is_action_pressed("crouch")
	var wants_sprint := Input.is_action_pressed("sprint") and not crouching and stamina > 1.0
	var direction_input := Vector2.ZERO
	var captured_direction := false

	if focused_interactable != null and is_instance_valid(focused_interactable):
		if Input.is_action_just_pressed("interact") and focused_interactable.has_method("try_input"):
			focused_interactable.call("try_input", "interact")
		elif focused_objective != null and Input.is_action_just_pressed("confirm"):
			focused_objective.try_input("confirm")
		elif focused_objective != null and Input.is_action_just_pressed("move_left"):
			focused_objective.try_input("left")
			captured_direction = true
		elif focused_objective != null and Input.is_action_just_pressed("move_right"):
			focused_objective.try_input("right")
			captured_direction = true
		elif focused_objective != null and Input.is_action_just_pressed("move_forward"):
			focused_objective.try_input("forward")
			captured_direction = true

	if not captured_direction:
		direction_input = Input.get_vector("move_left", "move_right", "move_forward", "move_back")
	var local_direction := Vector3(direction_input.x, 0.0, direction_input.y)
	var direction := (global_transform.basis * local_direction).normalized()
	var current_speed := crouch_speed if crouching else sprint_speed if wants_sprint else walk_speed
	var current_acceleration := acceleration
	if in_water:
		# Wading through the Poolrooms side basins is slower and drains sprint stamina faster.
		current_speed *= 0.72
		current_acceleration *= 0.68
	if direction.length_squared() > 0.001:
		velocity.x = move_toward(velocity.x, direction.x * current_speed, current_acceleration * delta)
		velocity.z = move_toward(velocity.z, direction.z * current_speed, current_acceleration * delta)
	else:
		velocity.x = move_toward(velocity.x, 0.0, acceleration * delta * 1.35)
		velocity.z = move_toward(velocity.z, 0.0, acceleration * delta * 1.35)

	if wants_sprint and direction.length_squared() > 0.01:
		stamina = maxf(0.0, stamina - (30.0 if in_water else 24.0) * delta)
	else:
		stamina = minf(100.0, stamina + (9.0 if in_water else 15.0) * delta)

	crouch_blend = move_toward(crouch_blend, 1.0 if crouching else 0.0, delta * 7.0)
	var head := get_node_or_null("Head") as Node3D
	if head:
		head.position.y = lerpf(1.62, 1.08, crouch_blend)
	var walking := direction.length_squared() > 0.02
	if walking:
		bob_time += delta * (12.0 if wants_sprint else 7.5 if crouching else 9.0)
		if head:
			head.position.y += sin(bob_time) * (0.018 if wants_sprint else 0.009)
		_step_noise(delta, wants_sprint, crouching, direction.length())
	else:
		step_timer = maxf(0.0, step_timer - delta)
		noise_value = mini(noise_value, 5) if not is_hidden else 2

	if Input.is_action_just_pressed("flashlight") and flashlight_battery > 0.0:
		flashlight.visible = not flashlight.visible
	if flashlight.visible:
		flashlight_battery = maxf(0.0, flashlight_battery - 1.15 * delta)
		if flashlight_battery <= 0.0:
			flashlight.visible = false
	if Input.is_action_just_pressed("calm_item") and calm_charges > 0:
		calm_charges -= 1
		sanity = minf(100.0, sanity + 35.0)
		interaction_feedback.emit("CALM ITEM USED - BREATHING STEADIES")
	inventory_changed.emit(flashlight_battery, calm_charges)
	if focused_interactable != null and Input.is_action_just_pressed("interact") and focused_interactable.has_method("get_prompt"):
		interaction_feedback.emit(String(focused_interactable.get_prompt()))

	move_and_slide()
	stealth_changed.emit(noise_value, stamina)

func _update_focus() -> void:
	focused_objective = null
	focused_interactable = null
	raycast.force_raycast_update()
	if not raycast.is_colliding():
		objective_prompt_changed.emit("NO ACTIVE OBJECTIVE IN VIEW")
		return
	var collider := raycast.get_collider()
	if collider is Node3D and collider.has_method("get_prompt"):
		focused_interactable = collider as Node3D
		if collider is ObjectiveController:
			focused_objective = collider as ObjectiveController
		objective_prompt_changed.emit(String(collider.get_prompt()))
	else:
		objective_prompt_changed.emit("")

func _step_noise(delta: float, sprinting: bool, crouching: bool, speed_factor: float) -> void:
	step_timer -= delta
	var interval := 0.56 if crouching else 0.28 if sprinting else 0.43
	if step_timer > 0.0:
		return
	step_timer = interval
	var surface := "carpet"
	if world_ref and world_ref.has_method("get_surface_at"):
		surface = String(world_ref.get_surface_at(global_position))
	_last_surface = surface
	var movement := "crouch" if crouching else "sprint" if sprinting else "walk"
	var profile := StealthAcoustics.get_profile(surface, movement, clampf(speed_factor, 0.0, 1.0))
	noise_value = int(profile.noise)
	noise_emitted.emit(global_position, float(profile.loudness), float(profile.radius), surface)

func set_hidden(value: bool) -> void:
	if value and not is_hidden:
		_flashlight_before_hide = flashlight.visible
		flashlight.visible = false
	is_hidden = value
	if value:
		noise_value = 2
	elif _flashlight_before_hide and flashlight_battery > 0.0:
		flashlight.visible = true
		_flashlight_before_hide = false

func collect_item(kind: String) -> bool:
	match kind:
		"battery":
			flashlight_battery = minf(100.0, flashlight_battery + 38.0)
			interaction_feedback.emit("FLASHLIGHT BATTERY +38")
		"calm":
			calm_charges += 1
			interaction_feedback.emit("CALM SUPPLY ACQUIRED")
		_:
			return false
	inventory_changed.emit(flashlight_battery, calm_charges)
	return true

func get_current_surface() -> String:
	return _last_surface
