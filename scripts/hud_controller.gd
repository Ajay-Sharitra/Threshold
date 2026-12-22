extends CanvasLayer
class_name HUDController

var objective_label: Label
var chapter_label: Label
var status_label: Label
var predator_label: Label
var noise_bar: ProgressBar
var stamina_bar: ProgressBar
var sanity_bar: ProgressBar
var objective_count_label: Label
var inventory_label: Label
var mission_label: Label
var navigation_label: Label
var fps_label: Label
var _status_timer: float = 0.0

func _ready() -> void:
	layer = 10
	var root := Control.new()
	root.set_anchors_and_offsets_preset(Control.PRESET_FULL_RECT)
	root.mouse_filter = Control.MOUSE_FILTER_IGNORE
	add_child(root)

	chapter_label = _make_label(root, Vector2(8, 6), Vector2(270, 14), 10, Color("f4e9bd"))
	objective_count_label = _make_label(root, Vector2(8, 21), Vector2(220, 12), 8, Color("d5d1c2"))
	predator_label = _make_label(root, Vector2(300, 7), Vector2(118, 14), 9, Color("f08b94"))
	inventory_label = _make_label(root, Vector2(300, 43), Vector2(118, 12), 8, Color("d6e8f0"))
	mission_label = _make_label(root, Vector2(8, 38), Vector2(265, 48), 8, Color("d7d0b3"))
	navigation_label = _make_label(root, Vector2(8, 89), Vector2(265, 14), 8, Color("8fe2c4"))
	fps_label = _make_label(root, Vector2(300, 63), Vector2(118, 12), 8, Color("b3c5ad"))
	noise_bar = ProgressBar.new()
	noise_bar.position = Vector2(300, 23)
	noise_bar.size = Vector2(116, 6)
	noise_bar.max_value = 100
	noise_bar.show_percentage = false
	root.add_child(noise_bar)
	stamina_bar = ProgressBar.new()
	stamina_bar.position = Vector2(300, 33)
	stamina_bar.size = Vector2(116, 6)
	stamina_bar.max_value = 100
	stamina_bar.value = 100
	stamina_bar.show_percentage = false
	root.add_child(stamina_bar)
	sanity_bar = ProgressBar.new()
	sanity_bar.position = Vector2(300, 53)
	sanity_bar.size = Vector2(116, 6)
	sanity_bar.max_value = 100
	sanity_bar.show_percentage = false
	root.add_child(sanity_bar)

	var crosshair := _make_label(root, Vector2(206, 112), Vector2(14, 16), 13, Color("f7f0d3"))
	crosshair.text = "+"
	crosshair.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
	objective_label = _make_label(root, Vector2(8, 185), Vector2(408, 30), 9, Color("efffe8"))
	objective_label.text = "FIND YOUR WAY OUT"
	status_label = _make_label(root, Vector2(8, 218), Vector2(408, 14), 8, Color("f0c77a"))
	status_label.text = "WASD MOVE  |  SHIFT RUN  |  C CROUCH  |  E INTERACT  |  F FLASHLIGHT  |  ESC PAUSE"

func _make_label(parent: Control, position: Vector2, size: Vector2, font_size: int, color: Color) -> Label:
	var label := Label.new()
	label.position = position
	label.size = size
	label.add_theme_font_size_override("font_size", font_size)
	label.add_theme_color_override("font_color", color)
	label.add_theme_color_override("font_shadow_color", Color(0, 0, 0, 0.9))
	label.add_theme_constant_override("shadow_offset_x", 1)
	label.add_theme_constant_override("shadow_offset_y", 1)
	parent.add_child(label)
	return label

func set_chapter(chapter: Dictionary) -> void:
	chapter_label.text = String(chapter.title) + "  |  " + String(chapter.subtitle)

func set_objective_prompt(prompt: String) -> void:
	if prompt.is_empty():
		return
	objective_label.text = prompt

func set_mission_tracker(chapter: Dictionary, completed_objectives: Dictionary) -> void:
	var lines: Array[String] = []
	for slot in chapter.objectives:
		var mechanic := String(slot.mechanic)
		var presentation: Dictionary = CampaignData.OBJECTIVE_PRESENTATION.get(mechanic, {})
		var done := bool(completed_objectives.get(String(slot.id), false))
		var prefix := "[DONE]" if done else "[ ]"
		lines.append("%s %s" % [prefix, String(presentation.get("name", mechanic))])
	mission_label.text = "\n".join(lines)

func set_navigation_hint(player_basis: Basis, player_position: Vector3, target: Dictionary) -> void:
	if target.is_empty():
		navigation_label.text = "NO ACTIVE OBJECTIVES"
		return
	var target_position: Vector3 = target.position
	var relative := player_basis.inverse() * (target_position - player_position)
	var angle := rad_to_deg(atan2(relative.x, -relative.z))
	var sectors: Array[String] = ["N", "NE", "E", "SE", "S", "SW", "W", "NW"]
	var sector_index := posmod(roundi(angle / 45.0), 8)
	var prefix := "EXIT" if bool(target.get("is_exit", false)) else "NEXT"
	navigation_label.text = "%s %s  %s  %dm" % [prefix, sectors[sector_index], String(target.label), roundi(float(target.distance))]

func set_status(message: String, duration: float = 3.5) -> void:
	status_label.text = message
	_status_timer = duration

func set_predator_state(state_name: String) -> void:
	predator_label.text = "PREDATOR: " + state_name

func set_inventory(battery: float, calm_charges: int) -> void:
	inventory_label.text = "BATTERY %d%%  |  CALM %d" % [roundi(battery), calm_charges]

func set_performance_metrics(fps: int, process_ms: float) -> void:
	var color := Color("8fe0a8") if fps >= 55 else Color("efca72") if fps >= 35 else Color("f18484")
	fps_label.add_theme_color_override("font_color", color)
	fps_label.text = "FPS %d  CPU %.1fms" % [fps, process_ms]

func set_metrics(noise: int, stamina: float, completed: int, total: int, sanity: float = 100.0) -> void:
	noise_bar.value = clampf(float(noise), 0.0, 100.0)
	stamina_bar.value = clampf(stamina, 0.0, 100.0)
	sanity_bar.value = clampf(sanity, 0.0, 100.0)
	objective_count_label.text = "OBJECTIVES %d/%d" % [completed, total]

func _process(delta: float) -> void:
	if _status_timer > 0:
		_status_timer -= delta
		if _status_timer <= 0:
			status_label.text = "WASD MOVE  |  SHIFT RUN  |  C CROUCH  |  E INTERACT  |  F FLASHLIGHT  |  ESC PAUSE"
