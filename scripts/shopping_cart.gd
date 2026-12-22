extends RigidBody3D
class_name ShoppingCart

func _ready() -> void:
	mass = 18.0
	linear_damp = 2.4
	angular_damp = 4.0
	continuous_cd = true
	collision_layer = 1
	collision_mask = 1
	var shape := CollisionShape3D.new()
	var box := BoxShape3D.new()
	box.size = Vector3(1.12, 0.82, 0.82)
	shape.shape = box
	shape.position.y = 0.82
	add_child(shape)
	_build_cart()

func _build_cart() -> void:
	var steel := _mat(Color("727b80"))
	var dark := _mat(Color("333a3f"))
	var basket := MeshInstance3D.new()
	var basket_mesh := BoxMesh.new()
	basket_mesh.size = Vector3(1.08, 0.52, 0.78)
	basket.mesh = basket_mesh
	basket.material_override = steel
	basket.position.y = 1.18
	add_child(basket)
	var base := MeshInstance3D.new()
	var base_mesh := BoxMesh.new()
	base_mesh.size = Vector3(1.15, 0.08, 0.84)
	base.mesh = base_mesh
	base.material_override = dark
	base.position.y = 0.86
	add_child(base)
	for x in [-0.48, 0.48]:
		for z in [-0.32, 0.32]:
			var axle := MeshInstance3D.new()
			var axle_mesh := CylinderMesh.new()
			axle_mesh.top_radius = 0.14
			axle_mesh.bottom_radius = 0.14
			axle_mesh.height = 0.10
			axle_mesh.radial_segments = 8
			axle.mesh = axle_mesh
			axle.material_override = dark
			axle.rotation.z = PI / 2.0
			axle.position = Vector3(x, 0.26, z)
			add_child(axle)
	for x in [-0.5, 0.5]:
		var rail := MeshInstance3D.new()
		var rail_mesh := BoxMesh.new()
		rail_mesh.size = Vector3(0.055, 1.05, 0.055)
		rail.mesh = rail_mesh
		rail.material_override = steel
		rail.position = Vector3(x, 1.35, 0.35)
		add_child(rail)
	var handle := MeshInstance3D.new()
	var handle_mesh := BoxMesh.new()
	handle_mesh.size = Vector3(1.12, 0.075, 0.075)
	handle.mesh = handle_mesh
	handle.material_override = dark
	handle.position = Vector3(0, 1.86, 0.35)
	add_child(handle)

func _mat(color: Color) -> StandardMaterial3D:
	var material := StandardMaterial3D.new()
	material.albedo_color = color
	material.metallic = 0.65
	material.roughness = 0.72
	return material

func get_prompt() -> String:
	return "PUSH SHOPPING CART [E]"

func try_input(action: String) -> bool:
	if action != "interact":
		return false
	apply_central_impulse((-global_transform.basis.z * 3.5 + Vector3.UP * 0.65))
	return true
