shader_type canvas_item;

uniform sampler2D screen_texture : hint_screen_texture, repeat_disable, filter_nearest;
uniform float palette_levels : hint_range(2.0, 12.0) = 5.0;
uniform float dither_strength : hint_range(0.0, 0.12) = 0.035;
uniform float saturation : hint_range(0.0, 1.5) = 0.92;

float bayer4(vec2 p) {
	vec2 q = mod(floor(p), 4.0);
	float matrix[16] = float[16](
		0.0, 8.0, 2.0, 10.0,
		12.0, 4.0, 14.0, 6.0,
		3.0, 11.0, 1.0, 9.0,
		15.0, 7.0, 13.0, 5.0
	);
	int index = int(q.y) * 4 + int(q.x);
	return matrix[index] / 16.0 - 0.5;
}

void fragment() {
	vec3 color = texture(screen_texture, SCREEN_UV).rgb;
	float luminance = dot(color, vec3(0.299, 0.587, 0.114));
	color = mix(vec3(luminance), color, saturation);
	float dither = bayer4(FRAGCOORD.xy) * dither_strength;
	color = floor(clamp(color + dither, 0.0, 1.0) * palette_levels) / palette_levels;
	COLOR = vec4(color, 1.0);
}
