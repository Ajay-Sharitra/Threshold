extends CanvasLayer
class_name MenuController

signal continue_requested
signal new_game_requested
signal chapter_requested(chapter_index: int)
signal resume_requested
signal restart_requested
signal main_menu_requested
signal settings_changed(mouse_sensitivity: float, master_volume: float, resolution_index: int)
signal quit_requested

const RESOLUTIONS: Array[Vector2i] = [
	Vector2i(1280, 720),
	Vector2i(1600, 900),
	Vector2i(1920, 1080)
]

var _root: Control
var _panel: PanelContainer
var _content: VBoxContainer
var _mouse_sensitivity: float = 0.0021
var _master_volume: float = 0.78
var _resolution_index: int = 0
var _unlocked_chapter: int = 0
var _is_pause_menu: bool = false

func _ready() -> void:
	layer = 30
	process_mode = Node.PROCESS_MODE_ALWAYS
	visible = false
	_build_frame()

func _build_frame() -> void:
	_root = Control.new()
	_root.name = "MenuRoot"
	_root.set_anchors_and_offsets_preset(Control.PRESET_FULL_RECT)
	_root.mouse_filter = Control.MOUSE_FILTER_STOP
	add_child(_root)

	var dim := ColorRect.new()
	dim.name = "Backdrop"
	dim.set_anchors_and_offsets_preset(Control.PRESET_FULL_RECT)
	dim.color = Color(0.015, 0.018, 0.018, 0.88)
	dim.mouse_filter = Control.MOUSE_FILTER_STOP
	_root.add_child(dim)

	var center := CenterContainer.new()
	center.set_anchors_and_offsets_preset(Control.PRESET_FULL_RECT)
	center.mouse_filter = Control.MOUSE_FILTER_IGNORE
	_root.add_child(center)

	_panel = PanelContainer.new()
	_panel.custom_minimum_size = Vector2(440, 400)
	var panel_style := StyleBoxFlat.new()
	panel_style.bg_color = Color("171b19")
	panel_style.border_color = Color("b5a96f")
	panel_style.set_border_width_all(2)
	panel_style.set_corner_radius_all(2)
	panel_style.content_margin_left = 26
	panel_style.content_margin_right = 26
	panel_style.content_margin_top = 22
	panel_style.content_margin_bottom = 22
	_panel.add_theme_stylebox_override("panel", panel_style)
	center.add_child(_panel)

	_content = VBoxContainer.new()
	_content.add_theme_constant_override("separation", 10)
	_panel.add_child(_content)

func _clear_content() -> void:
	for child in _content.get_children():
		child.queue_free()

func _add_title(main_text: String, subtitle: String) -> void:
	var title := Label.new()
	title.text = main_text
	title.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
	title.add_theme_font_size_override("font_size", 30)
	title.add_theme_color_override("font_color", Color("e7dcaa"))
	_content.add_child(title)

	var sub := Label.new()
	sub.text = subtitle
	sub.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
	sub.add_theme_font_size_override("font_size", 10)
	sub.add_theme_color_override("font_color", Color("9fa89a"))
	_content.add_child(sub)

	var spacer := Control.new()
	spacer.custom_minimum_size.y = 8
	_content.add_child(spacer)

func _add_button(label_text: String, callback: Callable, disabled: bool = false) -> Button:
	var button := Button.new()
	button.text = label_text
	button.custom_minimum_size = Vector2(0, 38)
	button.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	button.disabled = disabled
	button.focus_mode = Control.FOCUS_ALL

	var normal := StyleBoxFlat.new()
	normal.bg_color = Color("29312b")
	normal.border_color = Color("626c55")
	normal.set_border_width_all(1)
	normal.set_corner_radius_all(1)
	normal.content_margin_left = 12
	normal.content_margin_right = 12
	var hover := StyleBoxFlat.new()
	hover.bg_color = Color("414a38")
	hover.border_color = Color("d2c184")
	hover.set_border_width_all(1)
	hover.set_corner_radius_all(1)
	var pressed := StyleBoxFlat.new()
	pressed.bg_color = Color("151a18")
	pressed.border_color = Color("d2c184")
	pressed.set_border_width_all(1)
	button.add_theme_stylebox_override("normal", normal)
	button.add_theme_stylebox_override("hover", hover)
	button.add_theme_stylebox_override("pressed", pressed)
	button.add_theme_stylebox_override("disabled", normal)
	button.add_theme_color_override("font_color", Color("e8e3ce"))
	button.add_theme_color_override("font_hover_color", Color("ffffff"))
	button.add_theme_color_override("font_disabled_color", Color("666b65"))
	button.add_theme_font_size_override("font_size", 13)
	button.pressed.connect(callback)
	_content.add_child(button)
	return button

func _add_footer(text_value: String) -> void:
	var footer := Label.new()
	footer.text = text_value
	footer.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
	footer.add_theme_font_size_override("font_size", 9)
	footer.add_theme_color_override("font_color", Color("7d897c"))
	_content.add_child(footer)

func show_main_menu(current_chapter: int, highest_unlocked: int) -> void:
	_is_pause_menu = false
	_unlocked_chapter = clampi(highest_unlocked, 0, CampaignData.CHAPTERS.size() - 1)
	visible = true
	_clear_content()
	_panel.custom_minimum_size = Vector2(440, 430)
	_add_title("THRESHOLD", "A BACKROOMS SURVIVAL HORROR")
	_add_button("CONTINUE  -  " + String(CampaignData.get_chapter(current_chapter).title), func(): continue_requested.emit())
	_add_button("NEW GAME", func(): new_game_requested.emit())
	_add_button("CHAPTER SELECT", _show_chapter_select)
	_add_button("SETTINGS", _show_settings)
	_add_button("QUIT TO DESKTOP", func(): quit_requested.emit())
	_add_footer("GODOT 4.8  |  PSX MODE  |  WASD MOVE  •  E INTERACT")

func show_pause_menu(current_chapter: int, highest_unlocked: int) -> void:
	_is_pause_menu = true
	_unlocked_chapter = clampi(highest_unlocked, 0, CampaignData.CHAPTERS.size() - 1)
	visible = true
	_clear_content()
	_panel.custom_minimum_size = Vector2(420, 360)
	_add_title("PAUSED", String(CampaignData.get_chapter(current_chapter).title))
	_add_button("RESUME GAME", func(): resume_requested.emit())
	_add_button("RESTART CURRENT CHAPTER", func(): restart_requested.emit())
	_add_button("CHAPTER SELECT", _show_chapter_select)
	_add_button("SETTINGS", _show_settings)
	_add_button("RETURN TO TITLE", func(): main_menu_requested.emit())
	_add_footer("PROGRESS IS SAVED WHEN OBJECTIVES ARE COMPLETED")

func _show_chapter_select() -> void:
	visible = true
	_clear_content()
	_panel.custom_minimum_size = Vector2(500, 500)
	_add_title("SELECT LEVEL", "UNLOCKED LEVELS ARE AVAILABLE")
	for index in range(CampaignData.CHAPTERS.size()):
		var chapter: Dictionary = CampaignData.get_chapter(index)
		var unlocked := index <= _unlocked_chapter
		var prefix := "▶  " if unlocked else "LOCKED  "
		_add_button(prefix + String(chapter.title), func(): chapter_requested.emit(index), not unlocked)
	_add_button("BACK", _show_previous_page)
	_add_footer("COMPLETE ALL THREE TASKS TO UNLOCK THE NEXT LEVEL")

func _show_previous_page() -> void:
	if _is_pause_menu:
		show_pause_menu(CampaignState.current_chapter, CampaignState.highest_unlocked_chapter)
	else:
		show_main_menu(CampaignState.current_chapter, CampaignState.highest_unlocked_chapter)

func _show_settings() -> void:
	visible = true
	_clear_content()
	_panel.custom_minimum_size = Vector2(500, 430)
	_add_title("SETTINGS", "PERFORMANCE AND AUDIO")

	var mouse_label := Label.new()
	mouse_label.text = "MOUSE SENSITIVITY"
	mouse_label.add_theme_color_override("font_color", Color("d3d8c8"))
	_content.add_child(mouse_label)
	var mouse_slider := HSlider.new()
	mouse_slider.min_value = 0.0008
	mouse_slider.max_value = 0.0060
	mouse_slider.step = 0.0001
	mouse_slider.value = _mouse_sensitivity
	mouse_slider.custom_minimum_size.y = 24
	_content.add_child(mouse_slider)
	mouse_slider.value_changed.connect(func(value: float):
		_mouse_sensitivity = value
		_emit_settings()
	)

	var volume_label := Label.new()
	volume_label.text = "MASTER VOLUME"
	volume_label.add_theme_color_override("font_color", Color("d3d8c8"))
	_content.add_child(volume_label)
	var volume_slider := HSlider.new()
	volume_slider.min_value = 0.0
	volume_slider.max_value = 1.0
	volume_slider.step = 0.01
	volume_slider.value = _master_volume
	volume_slider.custom_minimum_size.y = 24
	_content.add_child(volume_slider)
	volume_slider.value_changed.connect(func(value: float):
		_master_volume = value
		_emit_settings()
	)

	var resolution_label := Label.new()
	resolution_label.text = "WINDOW RESOLUTION"
	resolution_label.add_theme_color_override("font_color", Color("d3d8c8"))
	_content.add_child(resolution_label)
	var resolution := OptionButton.new()
	resolution.add_item("1280 × 720")
	resolution.add_item("1600 × 900")
	resolution.add_item("1920 × 1080")
	resolution.select(clampi(_resolution_index, 0, 2))
	resolution.custom_minimum_size.y = 32
	_content.add_child(resolution)
	resolution.item_selected.connect(func(index: int):
		_resolution_index = index
		_emit_settings()
	)

	_add_button("BACK", _show_previous_page)
	_add_footer("LOWER RESOLUTION CAN IMPROVE FRAME PACING")

func _emit_settings() -> void:
	settings_changed.emit(_mouse_sensitivity, _master_volume, _resolution_index)

func apply_settings(mouse_sensitivity: float, master_volume: float, resolution_index: int) -> void:
	_mouse_sensitivity = clampf(mouse_sensitivity, 0.0008, 0.0060)
	_master_volume = clampf(master_volume, 0.0, 1.0)
	_resolution_index = clampi(resolution_index, 0, RESOLUTIONS.size() - 1)

func hide_menu() -> void:
	visible = false

func _unhandled_input(event: InputEvent) -> void:
	if event.is_action_pressed("ui_cancel") and visible:
		if _is_pause_menu:
			resume_requested.emit()
		else:
			_show_previous_page()
		get_viewport().set_input_as_handled()
