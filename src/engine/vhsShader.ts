import * as THREE from 'three';

/**
 * High-FPS Alien: Isolation Filmic + God-Mode Reality Fracture + Crimson Lockdown + 1996 VHS Shader.
 * Consolidates ACES Filmic tone mapping, linear->sRGB encoding, soft emissive halation,
 * reality-tear chromatic fracture, emergency crimson dread grade, and VHS optical grain
 * into ONE fast fullscreen pass.
 */
export const VhsCamcorderShader = {
  uniforms: {
    tDiffuse: { value: null as THREE.Texture | null },
    uTime: { value: 0 },
    uIntensity: { value: 0.45 }, // 0.14 = razor-sharp cinematic, 0.45 = 1996 crisp, 1.05 = degraded
    uGlitch: { value: 0.0 },
    uFracture: { value: 0.0 }, // 0..1 God-Mode reality fracture & horizontal slice tear
    uCrimson: { value: 0.0 }, // 0..1 Emergency crimson lockdown wash
    uExposure: { value: 1.12 },
    uResolution: { value: new THREE.Vector2(1280, 720) },
    // Fixed PSX-era pixel grid; 426x240 preserves a 16:9 presentation without stretching.
    uPixelResolution: { value: new THREE.Vector2(426, 240) },
    uColorLevels: { value: 32 },
    uDitherStrength: { value: 0.72 },
    // Configurable Cinematic Optics (0..1+)
    uGrainScale: { value: 0.45 },
    uChromaticScale: { value: 0.45 },
    uVignetteScale: { value: 0.5 },
    uBloomScale: { value: 0.55 },
    uDistortionScale: { value: 0.35 },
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
    uniform float uFracture;
    uniform float uCrimson;
    uniform float uExposure;
    uniform vec2 uResolution;
    uniform vec2 uPixelResolution;
    uniform float uColorLevels;
    uniform float uDitherStrength;
    uniform float uGrainScale;
    uniform float uChromaticScale;
    uniform float uVignetteScale;
    uniform float uBloomScale;
    uniform float uDistortionScale;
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

    vec3 acesFilmic(vec3 x) {
      const float a = 2.51;
      const float b = 0.03;
      const float c = 2.43;
      const float d = 0.59;
      const float e = 0.14;
      return clamp((x * (a * x + b)) / (x * (c * x + d) + e), 0.0, 1.0);
    }

    float orderedDither4x4(vec2 pixel) {
      float x = mod(pixel.x, 4.0);
      float y = mod(pixel.y, 4.0);
      if (y < 1.0) {
        if (x < 1.0) return 0.5 / 16.0;
        if (x < 2.0) return 8.5 / 16.0;
        if (x < 3.0) return 2.5 / 16.0;
        return 10.5 / 16.0;
      }
      if (y < 2.0) {
        if (x < 1.0) return 12.5 / 16.0;
        if (x < 2.0) return 4.5 / 16.0;
        if (x < 3.0) return 14.5 / 16.0;
        return 6.5 / 16.0;
      }
      if (y < 3.0) {
        if (x < 1.0) return 3.5 / 16.0;
        if (x < 2.0) return 11.5 / 16.0;
        if (x < 3.0) return 1.5 / 16.0;
        return 9.5 / 16.0;
      }
      if (x < 1.0) return 15.5 / 16.0;
      if (x < 2.0) return 7.5 / 16.0;
      if (x < 3.0) return 13.5 / 16.0;
      return 5.5 / 16.0;
    }

    void main() {
      vec2 pixelGrid = max(uPixelResolution, vec2(160.0, 120.0));
      vec2 pixelCoord = floor(vUv * pixelGrid);
      vec2 pixelUv = (pixelCoord + 0.5) / pixelGrid;
      float fx = clamp(uIntensity, 0.0, 1.4);
      float vhsAmt = smoothstep(0.22, 1.1, fx);
      float glitch = clamp(uGlitch, 0.0, 1.0);
      float fracture = clamp(uFracture, 0.0, 1.0);
      float crimson = clamp(uCrimson, 0.0, 1.0);

      float distortAmt = (0.042 * clamp(uDistortionScale, 0.0, 1.2) * min(fx + 0.35, 1.2)) + 0.028 * glitch + 0.055 * fracture;
      // Sample once per virtual PSX pixel, then let the output scaler replicate it.
      vec2 uv = barrelDistort(pixelUv, distortAmt);

      if (uv.x < 0.0 || uv.x > 1.0 || uv.y < 0.0 || uv.y > 1.0) {
        gl_FragColor = vec4(0.008, 0.009, 0.011, 1.0);
        return;
      }

      // God-Mode Reality Fracture horizontal block slicing
      if (fracture > 0.02) {
        float sliceBand = floor(uv.y * (14.0 + 18.0 * fracture));
        float sliceRand = hash11(sliceBand + floor(uTime * 16.0) * 7.3);
        if (sliceRand > 0.66) {
          float shift = (sliceRand - 0.83) * 0.16 * fracture;
          uv.x = fract(uv.x + shift);
        }
      }

      // Traveling VHS tracking band
      float trackPos = fract(uTime * 0.08);
      float trackBand = smoothstep(0.042 + glitch * 0.08, 0.0, abs(uv.y - trackPos)) * (vhsAmt + glitch);
      float headSwitch = smoothstep(0.018, 0.0, uv.y) * vhsAmt;

      float lineIdx = floor(uv.y * 320.0);
      float lineRand = hash11(lineIdx + floor(uTime * 24.0) * 19.7);
      float jitter = (lineRand - 0.5) * (0.0006 * vhsAmt + 0.006 * trackBand + 0.015 * glitch + 0.022 * fracture);
      jitter += sin(uv.y * 110.0 + uTime * 36.0) * 0.002 * headSwitch;

      vec2 sampleUv = vec2(clamp(uv.x + jitter, 0.001, 0.999), uv.y);

      // Edge-only optical chromatic aberration + reality fracture RGB tear
      vec2 dir = sampleUv - 0.5;
      float radial = length(dir);
      float edgeMask = smoothstep(0.2, 0.74, radial);
      float chromaScale = clamp(uChromaticScale, 0.0, 1.5);
      float chromaShift = (0.0028 * chromaScale * max(0.35, fx) * edgeMask) + (0.0032 * trackBand) + (0.008 * glitch) + (0.018 * fracture);

      vec3 hdr;
      if (chromaShift > 0.00035) {
        hdr.r = texture2D(tDiffuse, vec2(clamp(sampleUv.x + chromaShift, 0.001, 0.999), sampleUv.y)).r;
        hdr.g = texture2D(tDiffuse, sampleUv).g;
        hdr.b = texture2D(tDiffuse, vec2(clamp(sampleUv.x - chromaShift, 0.001, 0.999), sampleUv.y)).b;
      } else {
        hdr = texture2D(tDiffuse, sampleUv).rgb;
      }

      // Single-pass lightweight Alien: Isolation highlight halation + micro-sharpening (4 taps total!)
      vec2 px = 1.0 / max(uResolution, vec2(1.0));
      vec2 haloStep = px * 4.5;
      vec3 s1 = texture2D(tDiffuse, clamp(sampleUv + vec2(haloStep.x, haloStep.y), 0.001, 0.999)).rgb;
      vec3 s2 = texture2D(tDiffuse, clamp(sampleUv + vec2(-haloStep.x, haloStep.y), 0.001, 0.999)).rgb;
      vec3 s3 = texture2D(tDiffuse, clamp(sampleUv + vec2(haloStep.x, -haloStep.y), 0.001, 0.999)).rgb;
      vec3 s4 = texture2D(tDiffuse, clamp(sampleUv + vec2(-haloStep.x, -haloStep.y), 0.001, 0.999)).rgb;
      vec3 avgNbr = (s1 + s2 + s3 + s4) * 0.25;

      vec3 brightGlow = max(avgNbr - vec3(0.86), vec3(0.0));
      hdr += brightGlow * (0.48 * clamp(uBloomScale, 0.0, 1.4));

      vec3 detail = clamp(hdr - avgNbr, vec3(-0.18), vec3(0.18));
      hdr += detail * (0.22 * (1.0 - 0.4 * vhsAmt));

      vec3 col = acesFilmic(max(hdr, vec3(0.0)) * uExposure);

      // Alien: Isolation cinematic shadow/highlight split grade
      float luma = dot(col, vec3(0.2126, 0.7152, 0.0722));
      vec3 shadowTint = vec3(0.94, 0.985, 1.04);
      vec3 highTint = vec3(1.03, 1.005, 0.96);
      col *= mix(shadowTint, highTint, smoothstep(0.08, 0.65, luma));

      // Emergency Crimson Lockdown grade (strobing industrial alarm wash)
      if (crimson > 0.01) {
        float pulse = 0.62 + 0.38 * sin(uTime * 5.2);
        vec3 alarmTone = vec3(luma * 1.48 + 0.05, luma * 0.24, luma * 0.20);
        col = mix(col, alarmTone, clamp(crimson * 0.58 * pulse, 0.0, 0.72));
      }

      // Brief eerie shadow-inversion flicker at peak reality fracture
      if (fracture > 0.62) {
        float invertFlash = step(0.88, hash11(floor(uTime * 18.0))) * (fracture - 0.62) * 1.4;
        col = mix(col, vec3(1.0) - col, clamp(invertFlash, 0.0, 0.48));
      }

      col = mix(col, col * col * (3.0 - 2.0 * col), 0.14);

      // Linear -> sRGB
      col = pow(max(col, vec3(0.0)), vec3(1.0 / 2.2));

      // Delicate scanlines & fine configurable film grain
      float scanline = sin(uv.y * uResolution.y * 1.1) * 0.5 + 0.5;
      col *= 1.0 - (0.062 * vhsAmt + 0.05 * fracture) * scanline;

      float grain = hash12(uv * uResolution * 0.5 + fract(uTime * 19.3) * 100.0) - 0.5;
      float grainMul = clamp(uGrainScale, 0.0, 1.5);
      col += grain * (0.055 * grainMul + 0.025 * vhsAmt + 0.075 * glitch + 0.09 * fracture);

      float fleckSeed = hash12(vec2(floor(uv.x * 110.0), lineIdx + floor(uTime * 30.0)));
      float fleckMask = step(0.988 - 0.045 * max(glitch, fracture), fleckSeed) * (trackBand + headSwitch + glitch * 0.75 + fracture * 0.85);
      col = mix(col, vec3(0.88, 0.9, 0.86), clamp(fleckMask, 0.0, 0.62));

      // Moody configurable optical lens vignette (tightens slightly during crimson lockdown)
      float vig = smoothstep(1.04, 0.28, radial * (1.06 + 0.16 * crimson));
      float vigAmt = clamp(0.68 * clamp(uVignetteScale, 0.0, 1.4) + 0.12 * vhsAmt + 0.16 * crimson, 0.0, 0.92);
      col *= mix(1.0, vig, vigAmt);

      // Quantize the final display palette to a restrained 5-bit-per-channel look.
      // Ordered dithering breaks up banding without adding VHS-style random noise.
      float levels = max(2.0, uColorLevels);
      float dither = (orderedDither4x4(pixelCoord) - 0.5) * uDitherStrength;
      col = floor(clamp(col + dither / (levels - 1.0), 0.0, 1.0) * (levels - 1.0) + 0.5) / (levels - 1.0);

      gl_FragColor = vec4(clamp(col, 0.0, 1.0), 1.0);
    }
  `,
};
