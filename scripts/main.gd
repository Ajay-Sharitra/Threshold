extends Node3D

var player: PlayerController
var world: WorldStreamer
var predator: PredatorController
var hud: HUDController
var audio_director: AudioDirector
var _paused: bool = false

func _ready() -> void:
	process_mode = Node.PROCESS_MODE_ALWAYS
	_setup_input_map()
	Input.mouse_mode = Input.MOUSE_MODE_CAPTURED
	_setup_environment()

	player = PlayerController.new()
	player.name = "Player"
	player.position = Vector3(0, 0.1, 0)
	add_child(player)

	world = WorldStreamer.new()
	world.name = "StreamedBackrooms"
	add_child(world)
	world.objective_spawned.connect(_on_objective_spawned)
	world.exit_spawned.connect(_on_exit_spawned)
	world.configure(player, CampaignState.current_chapter, 94127, CampaignState)
	player.world_ref = world

	audio_director = AudioDirector.new()
	audio_director.name = "AudioDirector"
	add_child(audio_director)

	predator = PredatorController.new()
	predator.name = "ThePredator"
	predator.position = Vector3(12.0, 0.0, -18.0)
	predator.configure(player, world, CampaignState.current_chapter)
	add_child(predator)

	hud = HUDController.new()
	hud.name = "HUD"
	add_child(hud)
	hud.set_chapter(CampaignData.get_chapter(CampaignState.current_chapter))

	player.noise_emitted.connect(predator.hear_noise)
	player.noise_emitted.connect(_on_player_noise)
	player.objective_prompt_changed.connect(hud.set_objective_prompt)
	player.interaction_feedback.connect(hud.set_status)
	player.stealth_changed.connect(_on_stealth_changed)
	player.inventory_changed.connect(hud.set_inventory)
	predator.state_changed.connect(hud.set_predator_state)
	predator.player_caught.connect(_on_player_caught)
	hud.set_status(String(CampaignData.get_chapter(CampaignState.current_chapter).briefing), 8.0)

	_add_psx_post_process()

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

func _process(_delta: float) -> void:
	if hud:
		var chapter: Dictionary = CampaignData.get_chapter(CampaignState.current_chapter)
		hud.set_metrics(player.noise_value, player.stamina, CampaignState.completed_count(), chapter.objectives.size())
	if Input.is_action_just_pressed("pause"):
		_toggle_pause()

func _on_player_noise(source_position: Vector3, loudness: float, _radius: float, surface: String) -> void:
	audio_director.play_footstep(surface, loudness, source_position)

func _on_stealth_changed(noise: int, stamina: float) -> void:
	if hud:
		var chapter: Dictionary = CampaignData.get_chapter(CampaignState.current_chapter)
		hud.set_metrics(noise, stamina, CampaignState.completed_count(), chapter.objectives.size())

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
	_paused = not _paused
	get_tree().paused = _paused
	if _paused:
		Input.mouse_mode = Input.MOUSE_MODE_VISIBLE
		hud.set_status("PAUSED - PRESS ESC TO RESUME", 999.0)
	else:
		Input.mouse_mode = Input.MOUSE_MODE_CAPTURED
		hud.set_status("RESUMED", 1.5)
