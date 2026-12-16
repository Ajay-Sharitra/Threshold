import * as THREE from 'three';

/**
 * High-Fidelity Filmic & Retro VHS Camcorder Post-Processing Shader.
 * Preserves razor-sharp 1024px PBR normal-mapped texture detail while adding
 * cinematic contrast/grading, subtle radial lens optics, crisp scanlines,
 * and dynamic glitch distortion during anomalies.
 */
export const VhsCamcorderShader = {
  uniforms: {
    tDiffuse: { value: null as THREE.Texture | null },
    uTime: { value: 0 },
    uIntensity: { value: 0.52 }, // 0.18 = cinematic sharp, 0.52 = 1996 crisp VHS, 1.15 = degraded tape
    uGlitch: { value: 0.0 },
    uResolution: { value: new THREE.Vector2(1280, 720) },
  },
  vertexShader: /* glsl */ `
    varying vec2 vUv;
    void main() {
      vUv = uv;
      gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    }
  `,
  fragmentShader: /* glsl */ `
    uniform sampler2D tDiffuse;
    uniform float uTime;
    uniform float uIntensity;
    uniform float uGlitch;
    uniform vec2 uResolution;
    varying vec2 vUv;

    float hash12(vec2 p) {
      vec3 p3 = fract(vec3(p.xyx) * 0.1031);
      p3 += dot(p3, p3.yzx + 33.33);
      return fract((p3.x + p3.y) * p3.z);
    }

    float hash11(float p) {
      p = fract(p * 0.1031);
      p *= p + 33.33;
      p *= p + p;
      return fract(p);
    }

    vec2 barrelDistort(vec2 uv, float k) {
      vec2 centered = uv * 2.0 - 1.0;
      float r2 = dot(centered, centered);
      centered *= 1.0 + k * r2;
      return centered * 0.5 + 0.5;
    }

    void main() {
      float fx = clamp(uIntensity, 0.0, 1.4);
      float vhsAmt = smoothstep(0.22, 1.1, fx);
      float glitch = clamp(uGlitch, 0.0, 1.0);

      // Gentle optical wide-angle lens curvature (subtle in cinematic, deeper in VHS)
      vec2 uv = barrelDistort(vUv, 0.028 * min(fx, 1.0) + 0.03 * glitch);

      if (uv.x < 0.0 || uv.x > 1.0 || uv.y < 0.0 || uv.y > 1.0) {
        gl_FragColor = vec4(0.01, 0.01, 0.012, 1.0);
        return;
      }

      // Traveling VHS tracking band (only visible in 1996/Degraded or during active anomaly glitch)
      float trackPos = fract(uTime * 0.08);
      float trackBand = smoothstep(0.045 + glitch * 0.08, 0.0, abs(uv.y - trackPos)) * (vhsAmt + glitch);
      float headSwitch = smoothstep(0.022, 0.0, uv.y) * vhsAmt;

      float lineIdx = floor(uv.y * 320.0);
      float lineRand = hash11(lineIdx + floor(uTime * 24.0) * 19.7);
      float jitter = (lineRand - 0.5) * (0.0008 * vhsAmt + 0.007 * trackBand + 0.016 * glitch);
      jitter += sin(uv.y * 110.0 + uTime * 36.0) * 0.0025 * headSwitch;

      vec2 sampleUv = vec2(clamp(uv.x + jitter, 0.001, 0.999), uv.y);

      // Crisp edge-only chromatic aberration (center stays razor sharp!)
      vec2 dir = sampleUv - 0.5;
      float radial = length(dir);
      float edgeMask = smoothstep(0.18, 0.72, radial);
      float chromaShift = (0.0016 * fx * edgeMask) + (0.0035 * trackBand) + (0.0085 * glitch);

      float r = texture2D(tDiffuse, vec2(clamp(sampleUv.x + chromaShift, 0.001, 0.999), sampleUv.y)).r;
      float g = texture2D(tDiffuse, sampleUv).g;
      float b = texture2D(tDiffuse, vec2(clamp(sampleUv.x - chromaShift, 0.001, 0.999), sampleUv.y)).b;
      vec3 col = vec3(r, g, b);

      // Subtle unsharp-mask contrast punch so normal-mapped textures & grout lines look ultra-crisp!
      vec2 px = 1.0 / max(uResolution, vec2(1.0));
      vec3 blur = (
        texture2D(tDiffuse, sampleUv + vec2(px.x, 0.0)).rgb +
        texture2D(tDiffuse, sampleUv - vec2(px.x, 0.0)).rgb +
        texture2D(tDiffuse, sampleUv + vec2(0.0, px.y)).rgb +
        texture2D(tDiffuse, sampleUv - vec2(0.0, px.y)).rgb
      ) * 0.25;
      col += (col - blur) * (0.38 * (1.0 - 0.45 * vhsAmt));

      // Delicate scanlines in VHS modes only
      float scanline = sin(uv.y * uResolution.y * 1.1) * 0.5 + 0.5;
      col *= 1.0 - (0.075 * vhsAmt) * scanline;

      // Fine cinema film grain (never muddy)
      float grain = hash12(uv * uResolution * 0.5 + fract(uTime * 19.3) * 100.0) - 0.5;
      col += grain * (0.022 + 0.036 * vhsAmt + 0.08 * glitch);

      // Brief magnetic snow flecks during heavy tracking or glitch spikes
      float fleckSeed = hash12(vec2(floor(uv.x * 110.0), lineIdx + floor(uTime * 30.0)));
      float fleckMask = step(0.988 - 0.035 * glitch, fleckSeed) * (trackBand + headSwitch + glitch * 0.75);
      col = mix(col, vec3(0.88, 0.9, 0.86), clamp(fleckMask, 0.0, 0.65));

      // Filmic S-curve contrast & rich shadow depth (UE5 chiaroscuro grading)
      col = max(col, 0.0);
      col = mix(col, col * col * (3.0 - 2.0 * clamp(col, 0.0, 1.0)), 0.26);

      // Optical lens vignette
      float vig = smoothstep(0.98, 0.3, radial * 1.08);
      col *= mix(1.0, vig, 0.42 + 0.16 * vhsAmt);

      gl_FragColor = vec4(col, 1.0);
    }
  `,
};
