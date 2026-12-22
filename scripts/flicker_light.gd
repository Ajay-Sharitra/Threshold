extends OmniLight3D

var _rng := RandomNumberGenerator.new()
var _base_energy: float = 1.0
var _timer: float = 0.0
var _flicker_flash: float = 0.0

func _ready() -> void:
	_rng.randomize()
	_base_energy = light_energy
	_timer = _rng.randf_range(0.35, 2.5)

func _process(delta: float) -> void:
	_timer -= delta
	if _timer > 0.0:
		return

	var roll := _rng.randf()
	if roll < 0.11:
		# Short fluorescent dropout, followed by a sharp relight.
		light_energy = _base_energy * _rng.randf_range(0.02, 0.12)
		_timer = _rng.randf_range(0.035, 0.075)
		_flicker_flash = 1.0
	elif _flicker_flash > 0.0:
		light_energy = _base_energy * _rng.randf_range(1.12, 1.38)
		_flicker_flash = 0.0
		_timer = _rng.randf_range(0.025, 0.06)
	else:
		light_energy = _base_energy * _rng.randf_range(0.72, 1.04)
		_timer = _rng.randf_range(0.28, 2.8)
