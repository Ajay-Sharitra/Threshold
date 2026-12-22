extends StaticBody3D
class_name HidingSpot

signal hiding_state_changed(is_occupied: bool)

var player_ref: PlayerController
var occupied: bool = false
var _frame_material: StandardMaterial3D
var _door_material: StandardMaterial3D

func configure(player: PlayerController) -> void:
	player_ref = player
	collision_layer = 2
	collision_mask = 1
	_build_locker()

func _build_locker() -> void:
	_frame_material = _material(Color("353c45"))
	_door_material = _material(Color("777b80"))
	_add_box("LockerShell", Vector3(1.28, 2.45, 0.88), Vector3(0, 1.23, 0), _frame_material)
	_add_box("LockerInteriorDark", Vector3(1.05, 2.24, 0.05), Vector3(0, 1.22, -0.45), _material(Color("171b20")))
	_add_box("LockerDoor", Vector3(1.14, 2.30, 0.09), Vector3(0, 1.22, 0.46), _door_material)
	for x in [-0.48, 0.48]:
		_add_box("VentSlot", Vector3(0.22, 0.035, 0.025), Vector3(x, 1.90, 0.515), _frame_material)
		_add_box("VentSlot", Vector3(0.22, 0.035, 0.025), Vector3(x, 1.78, 0.515), _frame_material)
	_add_box("Handle", Vector3(0.07, 0.24, 0.08), Vector3(0.42, 1.10, 0.54), _material(Color("c7b77d"), true))
	var shape := CollisionShape3D.new()
	var box := BoxShape3D.new()
	box.size = Vector3(1.4, 2.55, 1.0)
	shape.shape = box
	shape.position.y = 1.25
	add_child(shape)

func _material(color: Color, glow: bool = false) -> StandardMaterial3D:
	var material := StandardMaterial3D.new()
	material.albedo_color = color
	material.roughness = 1.0
	if glow:
		material.emission_enabled = true
		material.emission = color * 0.18
	return material

func _add_box(label: String, size: Vector3, pos: Vector3, material: Material) -> void:
	var mesh := BoxMesh.new()
	mesh.size = size
	var instance := MeshInstance3D.new()
	instance.name = label
	instance.mesh = mesh
	instance.material_override = material
	instance.position = pos
	add_child(instance)

func get_prompt() -> String:
	if occupied:
		return "LEAVE LOCKER [E]"
	return "HIDE INSIDE LOCKER [E]"

func try_input(action: String) -> bool:
	if action != "interact" or player_ref == null:
		return false
	occupied = not occupied
	if occupied:
		player_ref.global_position = global_position + Vector3(0, 0, 0.05)
		player_ref.set_hidden(true)
		player_ref.current_hiding_spot = self
	else:
		player_ref.set_hidden(false)
		player_ref.global_position = global_position + global_transform.basis.z * 1.55 + Vector3.UP * 0.05
		player_ref.current_hiding_spot = null
	hiding_state_changed.emit(occupied)
	return true
