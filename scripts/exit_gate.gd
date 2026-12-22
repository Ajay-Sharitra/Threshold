extends StaticBody3D
class_name ExitGate

signal chapter_exit_requested

var gate_name: String = "ESCAPE GATE"
var chapter_index: int = 0
var _opened: bool = false
var campaign_state: Node

func configure(name_text: String, index: int, state: Node = null) -> void:
	gate_name = name_text
	chapter_index = index
	campaign_state = state
	collision_layer = 2
	collision_mask = 1
	var shape := CollisionShape3D.new()
	var box := BoxShape3D.new()
	box.size = Vector3(1.6, 2.9, 0.8)
	shape.shape = box
	shape.position.y = 1.45
	add_child(shape)
	_build_visual()

func _build_visual() -> void:
	var frame_material := StandardMaterial3D.new()
	frame_material.albedo_color = Color("343a42")
	frame_material.roughness = 1.0
	var glow := StandardMaterial3D.new()
	glow.albedo_color = Color("54e6a0") if _chapter_is_complete() else Color("c39b42")
	glow.emission_enabled = true
	glow.emission = glow.albedo_color * 0.45
	var door := MeshInstance3D.new()
	var mesh := BoxMesh.new()
	mesh.size = Vector3(1.45, 2.75, 0.25)
	door.mesh = mesh
	door.material_override = frame_material
	door.position.y = 1.38
	add_child(door)
	for x in [-0.82, 0.82]:
		var post := MeshInstance3D.new()
		var post_mesh := BoxMesh.new()
		post_mesh.size = Vector3(0.14, 3.1, 0.42)
		post.mesh = post_mesh
		post.material_override = glow
		post.position = Vector3(x, 1.55, 0)
		add_child(post)
	var sign_mesh := BoxMesh.new()
	sign_mesh.size = Vector3(1.25, 0.22, 0.12)
	var sign := MeshInstance3D.new()
	sign.mesh = sign_mesh
	sign.material_override = glow
	sign.position = Vector3(0, 2.65, -0.18)
	add_child(sign)

func _chapter_is_complete() -> bool:
	return campaign_state != null and bool(campaign_state.call("chapter_is_complete"))

func _completed_objective_count() -> int:
	return int(campaign_state.call("completed_count")) if campaign_state != null else 0

func get_prompt() -> String:
	if _opened:
		return "EXIT OPEN"
	if _chapter_is_complete():
		return "%s - PRESS E TO EXIT" % gate_name
	return "EXIT SEALED - COMPLETE %d/3 OBJECTIVES" % _completed_objective_count()

func try_input(action: String) -> bool:
	if action != "interact":
		return false
	if not _chapter_is_complete():
		return true
	_opened = true
	chapter_exit_requested.emit()
	return true
