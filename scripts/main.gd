extends Node3D

var player: PlayerController
var world: WorldStreamer
var predator: PredatorController
var hud: HUDController
var audio_director: AudioDirector
var menu: MenuController
var water_overlay: ColorRect
var _game_active: bool = false
var _pause_menu_open: bool = false
var _mouse_sensitivity: float = 0.0021
var _master_volume: float = 0.78
var _resolution_index: int = 0
var environment_ref: Environment
var _heartbeat_timer: float = 0.0
var _fps_refresh_timer: float = 0.0
const SETTINGS_PATH := "user://threshold_settings.cfg"

func _ready() -> void:
	process_mode = Node.PROCESS_MODE_ALWAYS
	_setup_input_map()
	Input.mouse_mode = Input.MOUSE_MODE_CAPTURED
	_setup_environment()

	player = PlayerController.new()
	player.name = "Player"
	player.position = Vector3(0, 0.1, 0)
	player.process_mode = Node.PROCESS_MODE_PAUSABLE
	add_child(player)

	world = WorldStreamer.new()
	world.name = "StreamedBackrooms"
	world.process_mode = Node.PROCESS_MODE_PAUSABLE
	add_child(world)
	world.objective_spawned.connect(_on_objective_spawned)
	world.exit_spawned.connect(_on_exit_spawned)
	world.configure(player, CampaignState.current_chapter, 94127, CampaignState)
	player.world_ref = world

	audio_director = AudioDirector.new()
	audio_director.name = "AudioDirector"
	audio_director.process_mode = Node.PROCESS_MODE_PAUSABLE
	add_child(audio_director)

	predator = PredatorController.new()
	predator.name = "ThePredator"
	predator.position = Vector3(12.0, 0.0, -18.0)
	predator.process_mode = Node.PROCESS_MODE_PAUSABLE
	add_child(predator)
	predator.configure(player, world, CampaignState.current_chapter)

	hud = HUDController.new()
	hud.name = "HUD"
	hud.process_mode = Node.PROCESS_MODE_PAUSABLE
	add_child(hud)
	hud.set_chapter(CampaignData.get_chapter(CampaignState.current_chapter))

	player.noise_emitted.connect(predator.hear_noise)
	player.noise_emitted.connect(_on_player_noise)
	player.objective_prompt_changed.connect(hud.set_objective_prompt)
	player.interaction_feedback.connect(hud.set_status)
	player.stealth_changed.connect(_on_stealth_changed)
	player.inventory_changed.connect(hud.set_inventory)
	player.water_state_changed.connect(_on_water_state_changed)
	predator.state_changed.connect(hud.set_predator_state)
	predator.player_caught.connect(_on_player_caught)
	hud.set_status(String(CampaignData.get_chapter(CampaignState.current_chapter).briefing), 8.0)

	_add_psx_post_process()
	_add_water_overlay()
	_load_settings()
	_setup_menu()
	get_tree().paused = true
	hud.visible = false
	Input.mouse_mode = Input.MOUSE_MODE_VISIBLE

func _add_water_overlay() -> void:
	var overlay_layer := CanvasLayer.new()
	overlay_layer.name = "WaterDepthOverlay"
	overlay_layer.layer = 4
	var rect := ColorRect.new()
	rect.name = "WaterColorGrade"
	rect.set_anchors_and_offsets_preset(Control.PRESET_FULL_RECT)
	rect.mouse_filter = Control.MOUSE_FILTER_IGNORE
	rect.color = Color(0.025, 0.20, 0.25, 0.0)
	overlay_layer.add_child(rect)
	add_child(overlay_layer)
	water_overlay = rect

func _on_water_state_changed(in_water: bool) -> void:
	if water_overlay:
		var tint := Color(0.02, 0.22, 0.29, 0.20) if in_water else Color(0.02, 0.22, 0.29, 0.0)
		var tween := create_tween()
		tween.tween_property(water_overlay, "color", tint, 0.28)

func _setup_menu() -> void:
	menu = MenuController.new()
	menu.name = "MenuController"
	menu.process_mode = Node.PROCESS_MODE_ALWAYS
	add_child(menu)
	menu.apply_settings(_mouse_sensitivity, _master_volume, _resolution_index)
	menu.continue_requested.connect(_on_continue_requested)
	menu.new_game_requested.connect(_on_new_game_requested)
	menu.chapter_requested.connect(_on_chapter_selected)
	menu.resume_requested.connect(_resume_game)
	menu.restart_requested.connect(_restart_current_chapter)
	menu.main_menu_requested.connect(_return_to_title)
	menu.settings_changed.connect(_apply_settings)
	menu.quit_requested.connect(func(): get_tree().quit())
	menu.show_main_menu(CampaignState.current_chapter, CampaignState.highest_unlocked_chapter)

func _load_settings() -> void:
	var config := ConfigFile.new()
	if config.load(SETTINGS_PATH) == OK:
		_mouse_sensitivity = clampf(float(config.get_value("controls", "mouse_sensitivity", 0.0021)), 0.0008, 0.0060)
		_master_volume = clampf(float(config.get_value("audio", "master_volume", 0.78)), 0.0, 1.0)
		_resolution_index = clampi(int(config.get_value("display", "resolution_index", 0)), 0, MenuController.RESOLUTIONS.size() - 1)
	if player:
		player.mouse_sensitivity = _mouse_sensitivity
	_apply_settings(_mouse_sensitivity, _master_volume, _resolution_index)

func _apply_settings(mouse_sensitivity: float, master_volume: float, resolution_index: int) -> void:
	_mouse_sensitivity = clampf(mouse_sensitivity, 0.0008, 0.0060)
	_master_volume = clampf(master_volume, 0.0, 1.0)
	_resolution_index = clampi(resolution_index, 0, MenuController.RESOLUTIONS.size() - 1)
	if player:
		player.mouse_sensitivity = _mouse_sensitivity
	var master_bus := AudioServer.get_bus_index("Master")
	if master_bus >= 0:
		AudioServer.set_bus_volume_db(master_bus, -80.0 if _master_volume <= 0.001 else linear_to_db(_master_volume))
	if get_window():
		get_window().size = MenuController.RESOLUTIONS[_resolution_index]
	var config := ConfigFile.new()
	config.set_value("controls", "mouse_sensitivity", _mouse_sensitivity)
	config.set_value("audio", "master_volume", _master_volume)
	config.set_value("display", "resolution_index", _resolution_index)
	config.save(SETTINGS_PATH)

func _on_continue_requested() -> void:
	_enter_game()

func _on_new_game_requested() -> void:
	CampaignState.begin_new_game()
	_prepare_chapter(0)
	_enter_game()

func _on_chapter_selected(chapter_index: int) -> void:
	CampaignState.start_chapter(chapter_index)
	_prepare_chapter(chapter_index)
	_enter_game()

func _prepare_chapter(chapter_index: int) -> void:
	player.set_hidden(false)
	player.current_hiding_spot = null
	player.global_position = Vector3(0, 0.1, 0)
	player.velocity = Vector3.ZERO
	player.stamina = 100.0
	world.set_chapter(chapter_index)
	predator.reset_to_patrol(Vector3(12.0, 0.0, -18.0))
	hud.set_chapter(CampaignData.get_chapter(chapter_index))
	hud.set_status(String(CampaignData.get_chapter(chapter_index).briefing), 8.0)

func _enter_game() -> void:
	_game_active = true
	_pause_menu_open = false
	get_tree().paused = false
	menu.hide_menu()
	hud.visible = true
	Input.mouse_mode = Input.MOUSE_MODE_CAPTURED

func _resume_game() -> void:
	if not _game_active:
		_enter_game()
		return
	_pause_menu_open = false
	get_tree().paused = false
	menu.hide_menu()
	hud.visible = true
	Input.mouse_mode = Input.MOUSE_MODE_CAPTURED

func _restart_current_chapter() -> void:
	CampaignState.start_chapter(CampaignState.current_chapter)
	_prepare_chapter(CampaignState.current_chapter)
	_enter_game()

func _return_to_title() -> void:
	_game_active = false
	_pause_menu_open = false
	get_tree().paused = true
	hud.visible = false
	Input.mouse_mode = Input.MOUSE_MODE_VISIBLE
	menu.show_main_menu(CampaignState.current_chapter, CampaignState.highest_unlocked_chapter)

func _open_pause_menu() -> void:
	if not _game_active or _pause_menu_open:
		return
	_pause_menu_open = true
	get_tree().paused = true
	hud.visible = false
	Input.mouse_mode = Input.MOUSE_MODE_VISIBLE
	menu.show_pause_menu(CampaignState.current_chapter, CampaignState.highest_unlocked_chapter)

func _setup_input_map() -> void:
	_bind_key("move_forward", KEY_W)
	_bind_key("move_back", KEY_S)
	_bind_key("move_left", KEY_A)
	_bind_key("move_right", KEY_D)
	_bind_key("sprint", KEY_SHIFT)
	_bind_key("crouch", KEY_C)
	_bind_key("interact", KEY_E)
	_bind_key("confirm", KEY_SPACE)
	_bind_key("flashlight", KEY_F)
	_bind_key("calm_item", KEY_Q)
	_bind_key("pause", KEY_ESCAPE)

func _bind_key(action_name: String, keycode: Key) -> void:
	if not InputMap.has_action(action_name):
		InputMap.add_action(action_name)
	for existing in InputMap.action_get_events(action_name):
		if existing is InputEventKey and (existing as InputEventKey).physical_keycode == keycode:
			return
	var event := InputEventKey.new()
	event.physical_keycode = keycode
	InputMap.action_add_event(action_name, event)

func _setup_environment() -> void:
	var world_environment := WorldEnvironment.new()
	world_environment.name = "BackroomsWorldEnvironment"
	var environment := Environment.new()
	environment_ref = environment
	environment.background_mode = Environment.BG_COLOR
	environment.background_color = Color("1c1d1b")
	environment.ambient_light_source = Environment.AMBIENT_SOURCE_COLOR
	environment.ambient_light_color = Color("c9c3a5")
	environment.ambient_light_energy = 0.48
	environment.tonemap_mode = Environment.TONE_MAPPER_LINEAR
	environment.fog_enabled = true
	environment.fog_light_color = Color("b4ad8a")
	environment.fog_density = 0.012
	environment.adjustment_enabled = true
	environment.adjustment_contrast = 1.12
	world_environment.environment = environment
	add_child(world_environment)

	var sun := DirectionalLight3D.new()
	sun.name = "AmbientArchitecturalFill"
	sun.rotation_degrees = Vector3(-52, -28, 0)
	sun.light_energy = 0.32
	sun.shadow_enabled = false
	add_child(sun)

func _add_psx_post_process() -> void:
	var layer := CanvasLayer.new()
	layer.name = "PSXPostProcess"
	layer.layer = 2
	var rect := ColorRect.new()
	rect.name = "PaletteDitherPass"
	rect.set_anchors_and_offsets_preset(Control.PRESET_FULL_RECT)
	rect.mouse_filter = Control.MOUSE_FILTER_IGNORE
	var shader_material := ShaderMaterial.new()
	shader_material.shader = load("res://shaders/psx_post.gdshader")
	rect.material = shader_material
	layer.add_child(rect)
	add_child(layer)

func _process(delta: float) -> void:
	if _game_active and not get_tree().paused and hud:
		var chapter: Dictionary = CampaignData.get_chapter(CampaignState.current_chapter)
		var predator_distance := player.global_position.distance_to(predator.global_position)
		if predator.get_state_label() == "CHASE":
			player.sanity = maxf(0.0, player.sanity - 8.0 * delta)
		elif predator_distance < 10.0:
			player.sanity = maxf(0.0, player.sanity - 2.8 * delta)
		else:
			player.sanity = minf(100.0, player.sanity + 0.35 * delta)
		var fear_mix := 1.0 - player.sanity / 100.0
		if environment_ref:
			environment_ref.adjustment_saturation = lerpf(0.92, 0.36, fear_mix)
			environment_ref.adjustment_contrast = lerpf(1.12, 1.42, fear_mix)
		_heartbeat_timer -= delta
		if player.sanity < 52.0 and _heartbeat_timer <= 0.0:
			audio_director.play_sanity_heartbeat(player.global_position)
			_heartbeat_timer = lerpf(2.8, 0.9, clampf((52.0 - player.sanity) / 52.0, 0.0, 1.0))
		hud.set_metrics(player.noise_value, player.stamina, CampaignState.completed_count(), chapter.objectives.size(), player.sanity)
		hud.set_mission_tracker(chapter, CampaignState.completed_objectives)
		hud.set_navigation_hint(player.global_transform.basis, player.global_position, world.get_next_objective_target(player.global_position))
		_fps_refresh_timer -= delta
		if _fps_refresh_timer <= 0.0:
			_fps_refresh_timer = 0.25
			hud.set_performance_metrics(Engine.get_frames_per_second(), Performance.get_monitor(Performance.TIME_PROCESS) * 1000.0)
	if Input.is_action_just_pressed("pause"):
		if _pause_menu_open:
			_resume_game()
		else:
			_open_pause_menu()

func _on_player_noise(source_position: Vector3, loudness: float, _radius: float, surface: String) -> void:
	audio_director.play_footstep(surface, loudness, source_position)

func _on_stealth_changed(noise: int, stamina: float) -> void:
	if hud:
		var chapter: Dictionary = CampaignData.get_chapter(CampaignState.current_chapter)
		hud.set_metrics(noise, stamina, CampaignState.completed_count(), chapter.objectives.size(), player.sanity)

func _on_objective_spawned(objective: ObjectiveController) -> void:
	objective.interaction_feedback.connect(_on_interaction_feedback)
	objective.objective_completed.connect(_on_objective_completed)

func _on_interaction_feedback(message: String) -> void:
	if hud:
		hud.set_status(message)
	if audio_director and player:
		audio_director.play_objective_cue("pa_override", false, player.global_position)

func _on_objective_completed(_objective_id: String, mechanic: String) -> void:
	if hud:
		hud.set_status("TASK COMPLETE - " + String(CampaignData.OBJECTIVE_PRESENTATION[mechanic].name), 5.0)
		audio_director.play_objective_cue(mechanic, true, player.global_position)

func _on_exit_spawned(gate: ExitGate) -> void:
	gate.chapter_exit_requested.connect(_on_chapter_exit_requested)

func _on_chapter_exit_requested() -> void:
	if not CampaignState.chapter_is_complete():
		hud.set_status("EXIT SEALED - COMPLETE ALL THREE OBJECTIVES")
		return
	var previous_chapter := CampaignState.current_chapter
	var advanced := CampaignState.advance_chapter()
	if not advanced and previous_chapter == CampaignData.CHAPTERS.size() - 1:
		hud.set_status("ALL SIX LEVELS CLEARED - YOU ESCAPED THE THRESHOLD", 20.0)
		_return_to_title()
		return
	player.global_position = Vector3(0, 0.1, 0)
	player.velocity = Vector3.ZERO
	world.set_chapter(CampaignState.current_chapter)
	predator.reset_to_patrol(Vector3(12.0, 0.0, -18.0))
	hud.set_chapter(CampaignData.get_chapter(CampaignState.current_chapter))
	hud.set_status(String(CampaignData.get_chapter(CampaignState.current_chapter).briefing), 8.0)

func _on_player_caught() -> void:
	player.global_position = Vector3(0, 0.1, 0)
	player.velocity = Vector3.ZERO
	player.stamina = 100.0
	predator.reset_to_patrol(Vector3(12.0, 0.0, -18.0))
	hud.set_status("CAUGHT - THE PREDATOR LOST YOUR TRAIL. MOVE QUIETLY.", 5.0)
	audio_director.play_predator_cue(player.global_position)

func _toggle_pause() -> void:
	_open_pause_menu()
