extends Area3D
class_name SurvivalPickup

signal collected(kind: String)

var kind: String = "battery"
var _bob_time: float = 0.0

func configure(pickup_kind: String) -> void:
	kind = pickup_kind
	collision_layer = 8
	collision_mask = 1
	monitoring = true
	var shape := CollisionShape3D.new()
	var sphere := SphereShape3D.new()
	sphere.radius = 0.72
	shape.shape = sphere
	add_child(shape)
	_build_visual()
	body_entered.connect(_on_body_entered)

func _build_visual() -> void:
	var glow := StandardMaterial3D.new()
	glow.albedo_color = Color("65d8c8") if kind == "battery" else Color("bf96ff")
	glow.emission_enabled = true
	glow.emission = glow.albedo_color * 0.65
	glow.roughness = 0.55
	var core := MeshInstance3D.new()
	if kind == "battery":
		var box := BoxMesh.new()
		box.size = Vector3(0.36, 0.56, 0.22)
		core.mesh = box
	else:
		var sphere := SphereMesh.new()
		sphere.radius = 0.24
		sphere.height = 0.48
		sphere.radial_segments = 8
		sphere.rings = 5
		core.mesh = sphere
	core.material_override = glow
	core.position.y = 0.58
	add_child(core)
	var ring := MeshInstance3D.new()
	var torus := TorusMesh.new()
	torus.inner_radius = 0.35
	torus.outer_radius = 0.42
	torus.rings = 16
	torus.ring_segments = 6
	ring.mesh = torus
	ring.material_override = glow
	ring.position.y = 0.35
	ring.rotation.x = PI / 2.0
	add_child(ring)

func _process(delta: float) -> void:
	_bob_time += delta
	rotation.y += delta * 0.55
	position.y = 0.05 + sin(_bob_time * 2.2) * 0.07

func _on_body_entered(body: Node3D) -> void:
	if body is PlayerController:
		if (body as PlayerController).collect_item(kind):
			collected.emit(kind)
			queue_free()
