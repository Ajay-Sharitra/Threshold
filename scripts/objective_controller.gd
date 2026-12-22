extends StaticBody3D
class_name ObjectiveController

signal objective_prompt_changed(prompt: String)
signal objective_completed(objective_id: String, mechanic: String)
signal interaction_feedback(message: String)

var objective_id: String = ""
var mechanic: String = ""
var wing_label: String = ""
var completed: bool = false
var persist_progress: bool = true
var campaign_state: Node
var step_index: int = 0
var repetition_progress: int = 0
var steps: Array = []
var visual_root: Node3D
var accent_material: StandardMaterial3D
var primary_material: StandardMaterial3D
var glow_material: StandardMaterial3D

const ACCENTS: Dictionary = {
	"circuit_breaker": Color("f2c14e"),
	"pressure_valve": Color("e58f4a"),
	"pa_override": Color("63c7d8"),
	"memory_tape": Color("d2b48c"),
	"shutter_panel": Color("f28c45"),
	"neural_anchor": Color("a58cff"),
	"water_purification": Color("30d5d5"),
	"mirror_alignment": Color("78b8ff")
}

func configure(id: String, mechanic_id: String, wing: String, persist: bool = true, state: Node = null) -> void:
	objective_id = id
	persist_progress = persist
	campaign_state = state
	mechanic = mechanic_id
	wing_label = wing
	steps = CampaignData.get_steps(mechanic)
	completed = bool(campaign_state.call("is_objective_complete", objective_id)) if persist_progress and campaign_state != null else false
	collision_layer = 2
	collision_mask = 1
	_build_prop()

func _build_prop() -> void:
	var shape_node := CollisionShape3D.new()
	var hit_shape := BoxShape3D.new()
	hit_shape.size = Vector3(1.45, 2.15, 1.25)
	shape_node.shape = hit_shape
	shape_node.position.y = 1.0
	add_child(shape_node)

	visual_root = Node3D.new()
	visual_root.name = "PhysicalObjectiveProp"
	add_child(visual_root)

	var accent: Color = ACCENTS.get(mechanic, Color.WHITE)
	primary_material = _material(Color("333941"))
	accent_material = _material(accent, true)
	glow_material = _material(Color("8affc0") if completed else accent, true)

	match mechanic:
		"circuit_breaker":
			_add_box("SteelFuseCabinet", Vector3(1.05, 1.6, 0.42), Vector3(0, 0.9, 0), primary_material)
			_add_box("CabinetDoor", Vector3(0.82, 1.3, 0.05), Vector3(0, 0.93, -0.24), accent_material)
			for i in range(3):
				_add_cylinder("FuseSlot", 0.10, 0.30, Vector3(-0.27 + i * 0.27, 1.1, -0.31), glow_material)
			_add_box("BreakerHandle", Vector3(0.11, 0.48, 0.12), Vector3(0, 0.48, -0.38), accent_material)
		"pressure_valve":
			_add_cylinder("VerticalPipe", 0.19, 1.65, Vector3(0, 0.82, 0), primary_material)
			_add_cylinder("ValveHub", 0.28, 0.18, Vector3(0, 1.14, -0.22), accent_material, PI / 2.0)
			var wheel := _add_torus("PressureWheel", 0.48, 0.08, Vector3(0, 1.14, -0.32), accent_material)
			wheel.rotation.x = PI / 2.0
			for i in range(4):
				var spoke := _add_box("WheelSpoke", Vector3(0.055, 0.85, 0.05), Vector3(0, 1.14, -0.32), primary_material)
				spoke.rotation.z = float(i) * PI / 2.0
		"pa_override":
			_add_box("PAReceiver", Vector3(1.15, 0.78, 0.4), Vector3(0, 0.62, 0), primary_material)
			_add_box("FrequencyDisplay", Vector3(0.68, 0.20, 0.035), Vector3(0, 0.78, -0.22), glow_material)
			for i in range(3):
				_add_cylinder("TuningKnob", 0.11, 0.09, Vector3(-0.34 + i * 0.34, 0.40, -0.25), accent_material, PI / 2.0)
			_add_cylinder("Speaker", 0.25, 0.08, Vector3(0.40, 0.70, 0.23), primary_material)
		"memory_tape":
			_add_box("RecoveryTable", Vector3(1.35, 0.16, 0.76), Vector3(0, 0.78, 0), primary_material)
			for x in [-0.54, 0.54]:
				for z in [-0.27, 0.27]:
					_add_box("TableLeg", Vector3(0.10, 0.74, 0.10), Vector3(x, 0.37, z), primary_material)
			_add_box("CassetteShell", Vector3(0.42, 0.08, 0.28), Vector3(0.12, 0.92, -0.08), accent_material)
			_add_cylinder("TapeReel", 0.07, 0.035, Vector3(-0.02, 0.98, -0.20), glow_material)
			_add_cylinder("TapeReel", 0.07, 0.035, Vector3(0.24, 0.98, -0.20), glow_material)
		"shutter_panel":
			_add_box("ShutterGearbox", Vector3(1.0, 1.45, 0.45), Vector3(0, 0.85, 0), primary_material)
			_add_cylinder("CrankAxle", 0.15, 0.55, Vector3(0, 1.0, -0.32), accent_material, PI / 2.0)
			var crank := _add_torus("ShutterCrank", 0.40, 0.06, Vector3(0, 1.0, -0.38), glow_material)
			crank.rotation.x = PI / 2.0
			_add_box("CrankGrip", Vector3(0.11, 0.35, 0.10), Vector3(0.35, 1.0, -0.4), accent_material)
		"neural_anchor":
			_add_cylinder("CorePedestal", 0.62, 0.72, Vector3(0, 0.36, 0), primary_material)
			_add_sphere("NeuralCore", 0.43, Vector3(0, 1.05, 0), glow_material)
			for i in range(5):
				var tether := _add_box("ContainmentTether", Vector3(0.045, 1.3, 0.045), Vector3(0, 1.05, 0), accent_material)
				tether.rotation.z = float(i) * TAU / 5.0
		"water_purification":
			_add_box("PumpBase", Vector3(1.35, 0.34, 0.9), Vector3(0, 0.18, 0), primary_material)
			_add_cylinder("FilterHousing", 0.25, 0.98, Vector3(-0.2, 0.82, 0), accent_material)
			_add_cylinder("FilterWindow", 0.17, 0.58, Vector3(-0.2, 0.82, -0.06), glow_material)
			_add_cylinder("PipeManifold", 0.10, 0.78, Vector3(0.36, 0.47, 0), primary_material, PI / 2.0)
			_add_cylinder("PressureGauge", 0.21, 0.08, Vector3(0.38, 1.04, -0.12), accent_material, PI / 2.0)
			var bypass := _add_torus("FlushBypassWheel", 0.28, 0.055, Vector3(0.38, 1.04, -0.20), glow_material)
			bypass.rotation.x = PI / 2.0
		"mirror_alignment":
			_add_box("OpticalTripod", Vector3(1.3, 0.16, 0.65), Vector3(0, 0.08, 0), primary_material)
			_add_cylinder("Emitter", 0.18, 0.24, Vector3(0, 0.42, -0.08), glow_material)
			for x in [-0.43, 0.43]:
				_add_box("MirrorStand", Vector3(0.10, 0.78, 0.10), Vector3(x, 0.48, 0), primary_material)
				_add_box("ReflectorPlate", Vector3(0.34, 0.48, 0.05), Vector3(x, 0.98, -0.04), accent_material)
			_add_box("LaserBeamGuide", Vector3(0.86, 0.035, 0.035), Vector3(0, 0.78, -0.12), glow_material)

	_build_floor_marker()
	if completed:
		_set_completed_visual()

func _material(color: Color, glow: bool = false) -> StandardMaterial3D:
	var material := StandardMaterial3D.new()
	material.albedo_color = color
	material.roughness = 1.0
	material.metallic = 0.08
	if glow:
		material.emission_enabled = true
		material.emission = color * 0.28
	return material

func _add_box(label: String, size: Vector3, pos: Vector3, material: Material) -> MeshInstance3D:
	var mesh := BoxMesh.new()
	mesh.size = size
	var instance := MeshInstance3D.new()
	instance.name = label
	instance.mesh = mesh
	instance.material_override = material
	instance.position = pos
	visual_root.add_child(instance)
	return instance

func _add_cylinder(label: String, radius: float, height: float, pos: Vector3, material: Material, tilt: float = 0.0) -> MeshInstance3D:
	var mesh := CylinderMesh.new()
	mesh.top_radius = radius
	mesh.bottom_radius = radius
	mesh.height = height
	mesh.radial_segments = 10
	var instance := MeshInstance3D.new()
	instance.name = label
	instance.mesh = mesh
	instance.material_override = material
	instance.position = pos
	instance.rotation.x = tilt
	visual_root.add_child(instance)
	return instance

func _add_sphere(label: String, radius: float, pos: Vector3, material: Material) -> MeshInstance3D:
	var mesh := SphereMesh.new()
	mesh.radius = radius
	mesh.height = radius * 2.0
	mesh.radial_segments = 10
	mesh.rings = 6
	var instance := MeshInstance3D.new()
	instance.name = label
	instance.mesh = mesh
	instance.material_override = material
	instance.position = pos
	visual_root.add_child(instance)
	return instance

func _add_torus(label: String, radius: float, thickness: float, pos: Vector3, material: Material) -> MeshInstance3D:
	var mesh := TorusMesh.new()
	mesh.inner_radius = radius - thickness
	mesh.outer_radius = radius + thickness
	mesh.rings = 16
	mesh.ring_segments = 6
	var instance := MeshInstance3D.new()
	instance.name = label
	instance.mesh = mesh
	instance.material_override = material
	instance.position = pos
	visual_root.add_child(instance)
	return instance

func _build_floor_marker() -> void:
	var marker_material := _material(Color("7dffc4") if completed else ACCENTS.get(mechanic, Color.WHITE), true)
	var ring := _add_torus("ObjectiveFloorRing", 0.74, 0.055, Vector3(0, 0.035, 0), marker_material)
	ring.rotation.x = PI / 2.0
	for i in range(3):
		var cone := MeshInstance3D.new()
		var mesh := PrismMesh.new()
		mesh.size = Vector3(0.18, 0.16, 0.10)
		cone.mesh = mesh
		cone.material_override = marker_material
		cone.position = Vector3(0, 0.05, 0.82 + i * 0.27)
		cone.rotation.x = PI / 2.0
		visual_root.add_child(cone)

func _set_completed_visual() -> void:
	for child in visual_root.get_children():
		if child is MeshInstance3D:
			child.material_override = _material(Color("53ef9b"), true)

func _animate_mechanism(current_step: int, action: String, repetition: int) -> void:
	var amount := 0.24 + float(repetition) * 0.025
	match mechanic:
		"circuit_breaker":
			if current_step == 0:
				var fuse := _find_visual("FuseSlot", 0)
				if fuse:
					fuse.scale.y = 0.42
					fuse.material_override = glow_material
			elif current_step == 1:
				var handle := visual_root.find_child("BreakerHandle", true, false) as Node3D
				if handle:
					handle.rotation.z = -0.62
		"pressure_valve":
			if action == "right":
				var wheel := visual_root.find_child("PressureWheel", true, false) as Node3D
				if wheel:
					wheel.rotate_object_local(Vector3.FORWARD, amount)
			elif current_step == 2:
				var hub := visual_root.find_child("ValveHub", true, false) as Node3D
				if hub:
					hub.material_override = glow_material
		"pa_override":
			var knobs := _find_visuals("TuningKnob")
			if not knobs.is_empty():
				var knob_index := 0 if action == "left" else 1 if action == "right" else 2
				var knob: Node3D = knobs[mini(knob_index, knobs.size() - 1)]
				knob.rotate_object_local(Vector3.FORWARD, -amount if action == "left" else amount)
			var display := visual_root.find_child("FrequencyDisplay", true, false) as MeshInstance3D
			if display:
				display.material_override = glow_material
		"memory_tape":
			if current_step == 0:
				var latch := visual_root.find_child("CassetteShell", true, false) as Node3D
				if latch:
					latch.position.y += 0.07
			else:
				var cassette := visual_root.find_child("CassetteShell", true, false) as Node3D
				if cassette:
					var tween := create_tween()
					tween.tween_property(cassette, "position:y", 1.55, 0.22)
					tween.parallel().tween_property(cassette, "scale", Vector3.ZERO, 0.22)
		"shutter_panel":
			if action == "forward":
				var crank := visual_root.find_child("ShutterCrank", true, false) as Node3D
				if crank:
					crank.rotate_object_local(Vector3.FORWARD, -amount)
				var grip := visual_root.find_child("CrankGrip", true, false) as Node3D
				if grip:
					grip.rotate_object_local(Vector3.FORWARD, -amount)
			elif current_step == 2:
				var gear := visual_root.find_child("ShutterGearbox", true, false) as MeshInstance3D
				if gear:
					gear.material_override = glow_material
		"neural_anchor":
			if current_step == 1:
				var tethers := _find_visuals("ContainmentTether")
				var sever_index := mini(repetition - 1, tethers.size() - 1)
				if sever_index >= 0 and sever_index < tethers.size():
					var tether: Node3D = tethers[sever_index]
					var tween := create_tween()
					tween.tween_property(tether, "scale", Vector3(0.01, 0.01, 0.01), 0.16)
					tween.parallel().tween_property(tether, "position:y", 0.72, 0.16)
		"water_purification":
			if current_step == 0:
				var filter := visual_root.find_child("FilterWindow", true, false) as MeshInstance3D
				if filter:
					filter.material_override = glow_material
			elif current_step == 1:
				var housing := visual_root.find_child("FilterHousing", true, false) as Node3D
				if housing:
					housing.rotate_object_local(Vector3.UP, amount * 0.18)
			elif current_step == 2:
				var bypass := visual_root.find_child("FlushBypassWheel", true, false) as Node3D
				if bypass:
					bypass.rotate_object_local(Vector3.FORWARD, amount)
			elif current_step == 3:
				var gauge := visual_root.find_child("PressureGauge", true, false) as MeshInstance3D
				if gauge:
					gauge.material_override = glow_material
		"mirror_alignment":
			if current_step == 1 or current_step == 2:
				var reflectors := _find_visuals("ReflectorPlate")
				var reflector_index := 0 if action == "left" else 1
				if reflector_index < reflectors.size():
					var reflector: Node3D = reflectors[reflector_index]
					reflector.rotate_object_local(Vector3.UP, -amount if action == "left" else amount)
			elif current_step == 3:
				var emitter := visual_root.find_child("Emitter", true, false) as MeshInstance3D
				if emitter:
					emitter.material_override = glow_material

func _find_visuals(node_name: String) -> Array[Node3D]:
	var found: Array[Node3D] = []
	for child in visual_root.get_children():
		if child.name == node_name and child is Node3D:
			found.append(child as Node3D)
	return found

func _find_visual(node_name: String, index: int) -> Node3D:
	var found := _find_visuals(node_name)
	if index < 0 or index >= found.size():
		return null
	return found[index]

func get_prompt() -> String:
	if completed:
		return "COMPLETED - " + String(CampaignData.OBJECTIVE_PRESENTATION.get(mechanic, {}).get("name", mechanic))
	if steps.is_empty():
		return "OBJECTIVE - " + mechanic
	var step: Dictionary = steps[step_index]
	var required := int(step.get("count", 1))
	var progress_text := " (%d/%d)" % [repetition_progress, required] if required > 1 else ""
	return "%s | %s%s" % [wing_label.to_upper(), step.label, progress_text]

func try_input(action: String) -> bool:
	if completed:
		interaction_feedback.emit("OBJECTIVE ALREADY COMPLETE")
		return true
	if steps.is_empty():
		return false
	var step: Dictionary = steps[step_index]
	if action != String(step.input):
		interaction_feedback.emit("REQUIRED: " + String(step.label))
		return true
	repetition_progress += 1
	_animate_mechanism(step_index, action, repetition_progress)
	var required := int(step.get("count", 1))
	if repetition_progress >= required:
		step_index += 1
		repetition_progress = 0
		if step_index >= steps.size():
			completed = true
			if persist_progress and campaign_state != null:
				campaign_state.call("complete_objective", objective_id)
			_set_completed_visual()
			objective_completed.emit(objective_id, mechanic)
			interaction_feedback.emit("OBJECTIVE COMPLETE - " + String(CampaignData.OBJECTIVE_PRESENTATION[mechanic].name))
			objective_prompt_changed.emit(get_prompt())
			return true
	interaction_feedback.emit(String(step.label) + "  /  CONTROL ACCEPTED")
	objective_prompt_changed.emit(get_prompt())
	return true
