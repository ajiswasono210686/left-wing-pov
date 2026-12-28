import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { ShaderPass } from 'three/examples/jsm/postprocessing/ShaderPass.js';

/**
 * Custom GoPro Hero-style ultra-wide lens post-processing shader:
 * - Subtle barrel/fisheye distortion matching chest/head mount footage
 * - Faint lateral chromatic aberration toward the frame edges
 * - Natural overcast daylight micro-contrast and soft edge vignette
 * - Subtle dynamic sprint radial speed edge sensation
 */
const GoProLensShader = {
  uniforms: {
    tDiffuse: { value: null },
    uDistortion: { value: 0.14 },
    uChromatic: { value: 0.0028 },
    uVignette: { value: 0.28 },
    uSprint: { value: 0.0 },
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
    uniform float uDistortion;
    uniform float uChromatic;
    uniform float uVignette;
    uniform float uSprint;
    varying vec2 vUv;

    vec2 barrel(vec2 uv, float k) {
      vec2 p = uv * 2.0 - 1.0;
      float r2 = dot(p, p);
      // Slight scale compensation so corners never clip black
      float scale = 1.0 / (1.0 + k * 0.34);
      p *= scale * (1.0 + k * r2);
      return p * 0.5 + 0.5;
    }

    void main() {
      vec2 uv = barrel(vUv, uDistortion);
      vec2 centered = vUv - 0.5;
      float edgeDist = length(centered);

      // Subtle chromatic fringing at ultra-wide lens edges
      vec2 caOffset = centered * uChromatic * edgeDist * (1.0 + uSprint * 0.8);
      vec2 uvR = clamp(uv + caOffset, 0.001, 0.999);
      vec2 uvG = clamp(uv, 0.001, 0.999);
      vec2 uvB = clamp(uv - caOffset, 0.001, 0.999);

      float r = texture2D(tDiffuse, uvR).r;
      float g = texture2D(tDiffuse, uvG).g;
      float b = texture2D(tDiffuse, uvB).b;
      vec3 col = vec3(r, g, b);

      // Subtle natural motion blur feel at edges while sprinting
      if (uSprint > 0.05) {
        vec2 blurDir = centered * 0.004 * uSprint;
        vec3 blurCol = texture2D(tDiffuse, clamp(uv - blurDir, 0.001, 0.999)).rgb;
        col = mix(col, blurCol, smoothstep(0.28, 0.72, edgeDist) * 0.35 * uSprint);
      }

      // Bright, crisp GoPro daylight color grading (compensates for EffectComposer tone-mapping & lifts shadows)
      col *= 1.24;
      col = pow(max(col, vec3(0.0)), vec3(0.90));
      float luma = dot(col, vec3(0.299, 0.587, 0.114));
      col = mix(vec3(luma), col, 1.14);

      // Gentle optical vignette so corners stay bright and readable
      float vig = 1.0 - smoothstep(0.55, 1.05, edgeDist) * uVignette;
      col *= vig;

      gl_FragColor = vec4(clamp(col, 0.0, 1.0), 1.0);
    }
  `,
};

export function createPostProcessor(renderer, scene, camera) {
  const composer = new EffectComposer(renderer);
  const renderPass = new RenderPass(scene, camera);
  composer.addPass(renderPass);

  const goproPass = new ShaderPass(GoProLensShader);
  composer.addPass(goproPass);

  return {
    composer,
    goproPass,
    setSize(w, h) {
      composer.setSize(w, h);
    },
    setGoProStrength(isPure) {
      goproPass.uniforms.uDistortion.value = isPure ? 0.2 : 0.12;
      goproPass.uniforms.uChromatic.value = isPure ? 0.0036 : 0.002;
      goproPass.uniforms.uVignette.value = isPure ? 0.16 : 0.12;
    },
    setSprintAmount(amount) {
      goproPass.uniforms.uSprint.value = amount;
    },
  };
}
