extends Node3D
class_name AudioDirector

var stream_player: AudioStreamPlayer3D
var generator: AudioStreamGenerator
var playback: AudioStreamGeneratorPlayback
var rng := RandomNumberGenerator.new()

func _ready() -> void:
	rng.randomize()
	stream_player = AudioStreamPlayer3D.new()
	stream_player.name = "ProceduralWorldAudio"
	stream_player.unit_size = 8.0
	stream_player.max_distance = 34.0
	generator = AudioStreamGenerator.new()
	generator.mix_rate = 22050.0
	generator.buffer_length = 0.55
	stream_player.stream = generator
	add_child(stream_player)
	stream_player.play()
	playback = stream_player.get_stream_playback() as AudioStreamGeneratorPlayback

func play_footstep(surface: String, loudness: float, world_position: Vector3) -> void:
	if stream_player == null or playback == null:
		return
	stream_player.global_position = world_position
	var config: Dictionary = {
		"carpet": {"frequency": 150.0, "noise": 0.04, "duration": 0.055},
		"tile": {"frequency": 980.0, "noise": 0.16, "duration": 0.075},
		"metal": {"frequency": 1760.0, "noise": 0.12, "duration": 0.12},
		"concrete": {"frequency": 510.0, "noise": 0.12, "duration": 0.08},
		"stone": {"frequency": 720.0, "noise": 0.13, "duration": 0.09},
		"water": {"frequency": 1250.0, "noise": 0.36, "duration": 0.16}
	}.get(surface, {"frequency": 510.0, "noise": 0.12, "duration": 0.08})
	_push_impact(float(config.frequency), float(config.noise), float(config.duration), loudness)

func play_objective_cue(mechanic: String, complete: bool, world_position: Vector3) -> void:
	if stream_player == null or playback == null:
		return
	stream_player.global_position = world_position
	var frequency := 520.0
	match mechanic:
		"circuit_breaker": frequency = 170.0 if complete else 92.0
		"pressure_valve": frequency = 240.0 if complete else 115.0
		"pa_override": frequency = 1120.0 if complete else 760.0
		"memory_tape": frequency = 430.0 if complete else 310.0
		"shutter_panel": frequency = 180.0 if complete else 120.0
		"neural_anchor": frequency = 46.0 if complete else 74.0
		"water_purification": frequency = 150.0 if complete else 96.0
		"mirror_alignment": frequency = 1420.0 if complete else 760.0
	_push_impact(frequency, 0.08 if complete else 0.13, 0.22, 0.22)

func play_predator_cue(world_position: Vector3) -> void:
	if stream_player == null or playback == null:
		return
	stream_player.global_position = world_position
	_push_impact(58.0, 0.2, 0.34, 0.3)

func _push_impact(frequency: float, noise_amount: float, duration: float, gain: float) -> void:
	var available := playback.get_frames_available()
	var frames := mini(available, int(generator.mix_rate * duration))
	if frames <= 0:
		return
	var data := PackedVector2Array()
	data.resize(frames)
	for i in range(frames):
		var t := float(i) / generator.mix_rate
		var envelope := exp(-t * (8.0 / maxf(duration, 0.02)))
		var tone := sin(TAU * frequency * t) * (1.0 - noise_amount)
		var noise := rng.randf_range(-1.0, 1.0) * noise_amount
		var sample := clampf((tone + noise) * envelope * gain, -0.8, 0.8)
		data[i] = Vector2(sample, sample)
	playback.push_buffer(data)

func play_sanity_heartbeat(world_position: Vector3) -> void:
	if stream_player == null or playback == null:
		return
	stream_player.global_position = world_position
	_push_impact(48.0, 0.035, 0.30, 0.16)
