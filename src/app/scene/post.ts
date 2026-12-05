/**
 * Post-processing — a real EffectComposer pipeline (not world-space planes).
 *
 * The scene is rendered by a RenderPass, then a single composite ShaderPass
 * applies film grain, chromatic aberration and vignette in one full-screen
 * pass, and an OutputPass handles tone mapping + colour-space conversion.
 *
 * Chromatic aberration samples the rendered frame with the RGB channels
 * radially offset (stronger towards the edges), so it is genuinely visible —
 * not a transparent no-op.
 */

import * as THREE from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { ShaderPass } from 'three/examples/jsm/postprocessing/ShaderPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';

/**
 * Post-processing state — the composer and its tunable uniforms.
 */
export interface PostState {
  composer: EffectComposer;
  compositePass: ShaderPass;
  /** Resize the composer + update the resolution uniform. */
  setSize(width: number, height: number): void;
  /** Advance the animated grain. */
  update(deltaTime: number): void;
  /** Render the composed frame (call instead of renderer.render). */
  render(): void;
  /** Release the composer render targets. */
  dispose(): void;
}

/**
 * Full-screen composite shader: grain + chromatic aberration + vignette.
 */
const CompositeShader = {
  uniforms: {
    tDiffuse: { value: null as THREE.Texture | null },
    uTime: { value: 0 },
    uResolution: { value: new THREE.Vector2(1, 1) },
    uGrainIntensity: { value: 0.05 },
    uAberration: { value: 0.004 },
    uVignetteDarkness: { value: 0.5 },
  },
  vertexShader: `
    varying vec2 vUv;
    void main() {
      vUv = uv;
      gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    }
  `,
  fragmentShader: `
    uniform sampler2D tDiffuse;
    uniform float uTime;
    uniform vec2 uResolution;
    uniform float uGrainIntensity;
    uniform float uAberration;
    uniform float uVignetteDarkness;

    varying vec2 vUv;

    float random(vec2 st) {
      return fract(sin(dot(st.xy, vec2(12.9898, 78.233))) * 43758.5453123);
    }

    void main() {
      vec2 uv = vUv;
      vec2 center = uv - 0.5;
      float dist = length(center);

      // Chromatic aberration — offset R/B radially, stronger towards the edges.
      vec2 dir = dist > 0.0001 ? center / dist : vec2(0.0);
      float amount = uAberration * dist;
      float r = texture2D(tDiffuse, uv - dir * amount).r;
      float g = texture2D(tDiffuse, uv).g;
      float b = texture2D(tDiffuse, uv + dir * amount).b;
      vec3 color = vec3(r, g, b);

      // Film grain — temporal noise quantized to 24Hz (film cadence):
      // re-rolling every frame reads as boiling on large flat areas (the
      // water), quantized it reads as texture.
      float gt = floor(uTime * 24.0);
      float grain = random(uv * uResolution + gt) - 0.5;
      color += grain * uGrainIntensity;

      // Vignette — darken the corners.
      float vignette = 1.0 - smoothstep(0.35, 0.85, dist);
      color *= mix(1.0, vignette, uVignetteDarkness);

      gl_FragColor = vec4(color, 1.0);
    }
  `,
};

/**
 * Builds the EffectComposer pipeline for the given renderer/scene/camera.
 */
export function createPostProcessing(
  renderer: THREE.WebGLRenderer,
  scene: THREE.Scene,
  camera: THREE.Camera,
  width: number,
  height: number
): PostState {
  const composer = new EffectComposer(renderer);
  composer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.25));
  composer.setSize(width, height);

  // The renderer's `antialias` is a no-op once the scene renders into the
  // composer's render targets — enable MSAA on them instead (WebGL2). 2× is
  // the sweet spot: 4× on a capped-dpr buffer costs a lot of resolve
  // bandwidth for edges the film grain hides anyway.
  composer.renderTarget1.samples = 2;
  composer.renderTarget2.samples = 2;

  composer.addPass(new RenderPass(scene, camera));

  const compositePass = new ShaderPass(CompositeShader);
  compositePass.uniforms['uResolution'].value.set(width, height);
  composer.addPass(compositePass);

  composer.addPass(new OutputPass());

  return {
    composer,
    compositePass,

    setSize(w: number, h: number): void {
      composer.setSize(w, h);
      compositePass.uniforms['uResolution'].value.set(w, h);
    },

    update(deltaTime: number): void {
      // Wrap the clock so the float32 uniform keeps full precision over long
      // sessions (grain re-rolls every frame anyway, so the wrap is unseen).
      compositePass.uniforms['uTime'].value =
        (compositePass.uniforms['uTime'].value + deltaTime) % (200 * Math.PI);
    },

    render(): void {
      composer.render();
    },

    dispose(): void {
      composer.dispose();
    },
  };
}