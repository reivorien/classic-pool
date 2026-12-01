// RenderPipeline: depth/normal prepass -> ground-truth AO -> beauty pass with
// velocity -> deep indigo occlusion -> underwater medium and sun shafts ->
// temporal AA -> motes and bubbles -> exposure -> depth of field (close film
// shots) -> Pro-Mist bloom -> highlight shoulder -> ACES -> grade.
import * as THREE from 'three/webgpu';
import {
  pass, mrt, output, velocity, normalView, vec2, vec3, vec4, float, screenUV, builtinAOContext, getViewPosition, uniform, exp, length, mix,
  texture, smoothstep, positionViewDirection, rtt, renderOutput, luminance, max, min, abs, sign, clamp, dot, normalize, select, cos, sin, Fn,
  screenSize, perspectiveDepthToViewZ,
} from 'three/tsl';
import { ao } from 'three/addons/tsl/display/GTAONode.js';
import { traa } from 'three/addons/tsl/display/TRAANode.js';
import { bloom } from 'three/addons/tsl/display/BloomNode.js';
import { water } from '../water/state.js';
import { ABSORB } from '../water/lightfx.js';

export const LAYER_DETAIL = 0;
export const LAYER_BACKDROP = 1; // sky and city: no ambient occlusion needed

/**
 * Exposed linear light to the screen. A long soft shoulder keeps blazing tile
 * below clipping and ACES shapes it; the grade then warms the highlights, sinks
 * the shade toward a cool indigo, adds snap and lets the frame edges fall off.
 */
function develop(light, vignette) {
  const knee = float(0.74);
  const y = max(luminance(light), 1e-4);
  const over = max(y.sub(knee), 0);
  const rolled = y.sub(over).add(over.div(over.div(2.3).add(1)));
  const mapped = renderOutput(vec4(light.mul(rolled.div(y)), 1), THREE.ACESFilmicToneMapping, THREE.SRGBColorSpace).rgb;
  const l = luminance(mapped);
  let c = mix(vec3(l), mapped, 1.1);
  c = c.add(vec3(-0.01, -0.002, 0.022).mul(float(1).sub(smoothstep(0.02, 0.46, l))));
  c = c.mul(mix(vec3(1), vec3(1.036, 1.004, 0.952), smoothstep(0.46, 0.96, l)));
  c = clamp(c, 0, 1);
  // dark frame, bright core: a firm S through the mids, a whisper of lift at black
  c = mix(c, c.mul(c).mul(vec3(3).sub(c.mul(2))), 0.34);
  c = c.mul(0.995).add(vec3(0.001, 0.002, 0.007));
  const edge = length(screenUV.sub(0.5).mul(vec2(1.0, 0.82)));
  c = c.mul(float(1).sub(vignette.mul(smoothstep(0.28, 0.74, edge))));
  return vec4(c.clamp(0, 1), 1);
}

/**
 * Black Pro-Mist diffusion: a tight glow on the glints and a very wide, soft
 * veil from anything bright, both gated by a gentle knee so blacks stay black.
 */
function proMist(image) {
  const core = bloom(image, 0.46, 0.5, 0.8);
  core.smoothWidth.value = 0.32;
  const veil = bloom(image, 0.23, 0.98, 0.82);
  veil.smoothWidth.value = 0.46;
  return core.getTextureNode().rgb.add(veil.getTextureNode().rgb.mul(vec3(1.06, 1.0, 0.93)));
}

/**
 * `effects.air(depth)` builds the sun shafts; `effects.specks(depth, source)`
 * the motes and glass bubbles, which bend the picture in `source`.
 */
export function createPipeline(renderer, scene, camera, effects) {
  // ---- geometry prepass ----
  // The prepass has its own copy of the camera: the AO it feeds is updated on
  // demand from inside the beauty pass, and a nested render of the same
  // scene/camera pair would corrupt three.js' render list.
  const shadowCamera = new THREE.PerspectiveCamera();
  const prePass = pass(scene, shadowCamera);
  const renderPrepass = prePass.updateBefore.bind(prePass);
  prePass.updateBefore = (frame) => {
    shadowCamera.copy(camera, false);
    return renderPrepass(frame);
  };
  prePass.transparent = false;
  const prepassLayers = new THREE.Layers();
  prepassLayers.set(LAYER_DETAIL);
  prePass.setLayers(prepassLayers);
  const normalMaterial = new THREE.MeshBasicNodeMaterial();
  normalMaterial.colorNode = normalView;
  normalMaterial.side = THREE.FrontSide;
  prePass.overrideMaterial = normalMaterial;
  // depth and normals at the same resolution as the AO that reads them: mixing
  // resolutions makes grazing walls occlude themselves into speckles
  prePass.setResolutionScale(0.5);
  const preDepth = prePass.getTextureNode('depth');
  const preNormal = prePass.getTextureNode('output');

  const aoPass = ao(preDepth, preNormal, shadowCamera);
  aoPass.resolutionScale = 0.5;
  aoPass.radius.value = 0.62;
  aoPass.thickness.value = 0.55;
  aoPass.scale.value = 1.65;
  aoPass.samples.value = 16;
  aoPass.useTemporalFiltering = true;
  const occlusion = aoPass.getTextureNode().sample(screenUV).r;

  // ---- beauty ----
  const scenePass = pass(scene, camera);
  scenePass.setMRT(mrt({ output, velocity }));
  // screen-space occlusion is unreliable at grazing angles: fade it out there
  const facing = smoothstep(0.12, 0.5, normalView.dot(positionViewDirection).abs());
  scenePass.contextNode = builtinAOContext(mix(float(1), occlusion, facing.mul(0.92)));
  const color = scenePass.getTextureNode('output');
  const depth = scenePass.getTextureNode('depth');
  const motion = scenePass.getTextureNode('velocity');

  const near = uniform(camera.near);
  const far = uniform(camera.far);
  const projectionInverse = uniform(camera.projectionMatrixInverse);
  const exposure = uniform(1);
  const distanceAt = (node, st) => perspectiveDepthToViewZ(node.sample(st).r, near, far).negate();

  /**
   * Plush occlusion: shaded corners, joints, reveals and the undersides of
   * things sink into sky indigo. Sunlit surfaces are left alone.
   */
  const plush = Fn(() => {
    const st = screenUV;
    const there = distanceAt(preDepth, st);
    // only where the opaque surface is what is seen (not through water or glass)
    const same = float(1).sub(smoothstep(0.012, 0.05, abs(there.sub(distanceAt(depth, st))).div(there)));
    const viewAt = getViewPosition(st, preDepth.sample(st).r, projectionInverse);
    const grazing = smoothstep(0.1, 0.45, abs(dot(preNormal.sample(st).xyz, normalize(viewAt.negate()))));
    const open = mix(float(1), aoPass.getTextureNode().sample(st).r, grazing.mul(same));
    const shade = float(1).sub(smoothstep(0.2, 0.72, luminance(color.sample(st).rgb).mul(exposure)));
    const tint = mix(vec3(0.3, 0.37, 0.62), vec3(1), open.mul(open.mul(0.35).add(0.65)));
    return mix(vec3(1), tint, shade);
  });

  // ---- the water volume when the camera is submerged ----
  const dist = length(getViewPosition(screenUV, depth.sample(screenUV).r, projectionInverse)).min(30);
  // clear water: little veil nearby, deepening turquoise with distance
  const medium = exp(vec3(...ABSORB).mul(dist.mul(0.72).negate()));
  const scatter = vec3(0.001, 0.07, 0.092).mul(water.skyLight.add(water.sunE.mul(0.34)));
  const submerged = (c) => mix(c, c.mul(medium).add(scatter.mul(float(1).sub(exp(dist.mul(dist).mul(-0.04))))), water.underwater);

  const air = effects.air(depth);
  const beauty = vec4(submerged(color.rgb.mul(plush())).add(air.node), color.a);
  const fade = uniform(1);
  const vignette = uniform(0.14);

  // motes and bubbles are drawn after anti-aliasing, reading the clean picture
  const blank = new THREE.DataTexture(new Uint16Array(4), 1, 1, THREE.RGBAFormat, THREE.HalfFloatType);
  blank.needsUpdate = true;
  const source = texture(blank);
  const specks = effects.specks(depth, source);
  const speckPass = pass(specks.scene, camera);
  const speckColor = speckPass.getTextureNode('output');

  // ---- live view: temporal anti-aliasing ----
  const resolved = traa(beauty, depth, motion, camera);
  const resolvedColor = resolved.getTextureNode();
  const composite = rtt(vec4(max(resolvedColor.rgb.add(speckColor.rgb), vec3(0)).mul(exposure), 1));
  const glow = proMist(composite);
  const live = new THREE.RenderPipeline(renderer);
  live.outputColorTransform = false;
  live.outputNode = develop(composite.rgb.add(glow).mul(fade), vignette);

  // ---- close film shots: depth of field ahead of the bloom ----
  // radius: largest circle of confusion, in half-resolution pixels at 1080p
  const lens = { focus: uniform(2), range: uniform(2), radius: uniform(4), on: false };
  const shallow = (sharp) => {
    // signed blur, -1 (near) .. 0 (sharp) .. 1 (far)
    const blurAt = (st) => {
      const d = distanceAt(depth, st).sub(lens.focus).div(lens.range);
      return smoothstep(0, 1, abs(d)).mul(sign(d));
    };
    // half resolution: colours averaged so lone glints cannot bleed as specks,
    // blur taken from the nearest of the four texels so near edges stay whole
    const small = rtt(Fn(() => {
      const quarter = vec2(0.25).div(screenSize);
      let sum = vec3(0);
      let total = float(0);
      let nearest = float(1);
      for (const [x, y] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) {
        const st = screenUV.add(quarter.mul(vec2(x, y)));
        const c = sharp.sample(st).rgb;
        const w = float(1).div(luminance(c).add(1));
        sum = sum.add(c.mul(w));
        total = total.add(w);
        nearest = min(nearest, blurAt(st));
      }
      return vec4(sum.div(total), nearest);
    })(), null, null, { resolutionScale: 0.5 });
    const TAPS = 48;
    const gathered = rtt(Fn(() => {
      const centre = small.sample(screenUV);
      const reach = lens.radius.mul(screenSize.y.div(540));
      const texel = vec2(1).div(screenSize);
      let sum = centre.rgb;
      let total = float(1);
      let spill = float(0);
      for (let i = 0; i < TAPS; i++) {
        const r = Math.sqrt((i + 0.5) / TAPS);
        const a = i * 2.39996;
        const away = reach.mul(r);
        const s = small.sample(screenUV.add(vec2(Math.cos(a), Math.sin(a)).mul(away).mul(texel)));
        const own = abs(s.a).mul(reach);
        // bleed rejection: what lies behind may spread no further than the
        // centre's own blur; what lies in front spreads by its own
        const spread = select(s.a.greaterThan(centre.a), min(own, abs(centre.a).mul(reach).mul(1.5)), own);
        const w = clamp(spread.sub(away).add(1), 0, 1);
        sum = sum.add(s.rgb.mul(w));
        total = total.add(w);
        spill = spill.add(w.mul(clamp(s.a.negate(), 0, 1)));
      }
      return vec4(sum.div(total), clamp(spill.div(TAPS * 0.3), 0, 1));
    })(), null, null, { resolutionScale: 0.5 });
    return Fn(() => {
      const texel = vec2(0.9).div(screenSize);
      // a light tent filter hides the gather's sampling pattern
      let soft = gathered.sample(screenUV).mul(0.4);
      for (const [x, y] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) soft = soft.add(gathered.sample(screenUV.add(texel.mul(vec2(x, y)))).mul(0.15));
      const mixAmount = max(smoothstep(0.1, 0.42, abs(blurAt(screenUV))), soft.a);
      return mix(sharp.sample(screenUV).rgb, soft.rgb, mixAmount);
    })();
  };
  const cinema = new THREE.RenderPipeline(renderer);
  cinema.outputColorTransform = false;
  cinema.outputNode = develop(shallow(composite).add(glow).mul(fade), vignette);

  // ---- photo mode and film frames: jittered supersampling in linear light ----
  const makeTarget = () => {
    const target = new THREE.RenderTarget(4, 4, { type: THREE.HalfFloatType, depthBuffer: false });
    target.texture.name = 'accumulation';
    return target;
  };
  let history = makeTarget();
  let next = makeTarget();
  const historyNode = texture(history.texture);
  const weight = uniform(1);
  const gather = new THREE.RenderPipeline(renderer);
  gather.outputColorTransform = false;
  gather.outputNode = mix(historyNode.sample(screenUV), vec4(max(beauty.rgb.add(speckColor.rgb), vec3(0)), 1), weight);
  const stillNode = texture(history.texture);
  const stillExposed = rtt(vec4(stillNode.sample(screenUV).rgb.mul(exposure), 1));
  const stillGlow = proMist(stillExposed);
  const present = new THREE.RenderPipeline(renderer);
  present.outputColorTransform = false;
  present.outputNode = develop(stillExposed.rgb.add(stillGlow).mul(fade), vignette);
  const presentCinema = new THREE.RenderPipeline(renderer);
  presentCinema.outputColorTransform = false;
  presentCinema.outputNode = develop(shallow(stillExposed).add(stillGlow).mul(fade), vignette);

  const halton = (index, base) => {
    let f = 1;
    let r = 0;
    for (let i = index; i > 0; i = Math.floor(i / base)) {
      f /= base;
      r += f * (i % base);
    }
    return r;
  };
  const size = new THREE.Vector2();
  let samples = 0;

  return {
    live,
    aoPass,
    air,
    specks,
    fade,
    exposure,
    vignette,
    get samples() {
      return samples;
    },
    /** Shallow focus for a film shot, or null for deep focus. */
    setLens(shot) {
      lens.on = !!shot;
      if (!shot) return;
      lens.focus.value = shot.focus;
      lens.range.value = shot.range;
      lens.radius.value = shot.radius;
    },
    render() {
      source.value = resolvedColor.value;
      (lens.on ? cinema : live).render();
    },
    /** Build the geometry-pass pipelines in parallel before the first frame. */
    async compile() {
      await scenePass.compileAsync(renderer);
      shadowCamera.copy(camera, false);
      await prePass.compileAsync(renderer);
    },
    /** Forget accumulated samples (the picture changed). */
    restart() {
      samples = 0;
    },
    /**
     * Add one jittered sample. `drawMirrors` renders the planar passes with the
     * same jitter so reflections are anti-aliased too.
     */
    accumulate(drawMirrors) {
      renderer.getDrawingBufferSize(size);
      for (const t of [history, next]) if (t.width !== size.x || t.height !== size.y) { t.setSize(size.x, size.y); samples = 0; }
      const k = samples % 64;
      camera.setViewOffset(size.x, size.y, halton(k + 1, 2) - 0.5, halton(k + 1, 3) - 0.5, size.x, size.y);
      // a new node frame so the passes (and temporal AO noise) run again
      renderer._nodes.nodeFrame.update();
      drawMirrors();
      historyNode.value = history.texture;
      // bubbles bend the picture gathered so far
      source.value = history.texture;
      weight.value = 1 / (samples + 1);
      const target = renderer.getRenderTarget();
      renderer.setRenderTarget(next);
      gather.render();
      renderer.setRenderTarget(target);
      camera.clearViewOffset();
      [history, next] = [next, history];
      samples++;
    },
    /** Tone map the accumulated image to the screen or into `target`. */
    present(target = null) {
      stillNode.value = history.texture;
      renderer._nodes.nodeFrame.update();
      const previous = renderer.getRenderTarget();
      renderer.setRenderTarget(target);
      (lens.on ? presentCinema : present).render();
      renderer.setRenderTarget(previous);
    },
  };
}
