shader_type spatial;
render_mode diffuse_lambert, specular_disabled;

uniform vec4 albedo_color : source_color = vec4(0.72, 0.68, 0.50, 1.0);
uniform vec2 snap_resolution = vec2(426.0, 240.0);

void vertex() {
	vec4 clip_position = PROJECTION_MATRIX * MODELVIEW_MATRIX * vec4(VERTEX, 1.0);
	vec2 ndc = clip_position.xy / max(clip_position.w, 0.0001);
	ndc = floor(ndc * snap_resolution) / snap_resolution;
	clip_position.xy = ndc * clip_position.w;
	POSITION = clip_position;
}

void fragment() {
	ALBEDO = albedo_color.rgb;
	ROUGHNESS = 1.0;
}
