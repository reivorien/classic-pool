// Planar mirror pass: the scene rendered from the reflected camera with an
// oblique near plane, into a mip-mapped target used for rough reflections.
import * as THREE from 'three/webgpu';
import { texture, screenUV, vec2 } from 'three/tsl';

export class PlanarReflection {
  constructor(planeY, { scale = 0.5, name = 'reflection' } = {}) {
    this.planeY = planeY;
    this.scale = scale;
    this.camera = new THREE.PerspectiveCamera();
    this.camera.matrixAutoUpdate = true;
    this.target = new THREE.RenderTarget(4, 4, { type: THREE.HalfFloatType, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter });
    this.target.texture.name = name;
    // bound instead of the target while rendering into it (no feedback loop)
    this.dummy = new THREE.DataTexture(new Uint16Array(4), 1, 1, THREE.RGBAFormat, THREE.HalfFloatType);
    this.dummy.needsUpdate = true;
    this.node = texture(this.target.texture);
    this.hidden = [];
    this.size = new THREE.Vector2();
  }

  /** Colour of the mirrored scene behind this fragment; `level` selects blur. */
  sample(offset = vec2(0, 0), level = null) {
    const st = vec2(screenUV.x.oneMinus(), screenUV.y).add(offset);
    const node = this.node.sample(st);
    return level ? node.level(level) : node;
  }

  /** Prepare the mirror view's pipelines without drawing it. */
  async compile(renderer, scene, camera) {
    this.camera.layers.mask = camera.layers.mask;
    const visible = this.hidden.map((o) => o.visible);
    this.hidden.forEach((o) => (o.visible = false));
    const previousTarget = renderer.getRenderTarget();
    const previousMRT = renderer.getMRT();
    this.node.value = this.dummy;
    renderer.setMRT(null);
    renderer.setRenderTarget(this.target);
    await renderer.compileAsync(scene, this.camera);
    renderer.setRenderTarget(previousTarget);
    renderer.setMRT(previousMRT);
    this.node.value = this.target.texture;
    this.hidden.forEach((o, i) => (o.visible = visible[i]));
  }

  render(renderer, scene, camera) {
    renderer.getDrawingBufferSize(this.size);
    const w = Math.max(4, Math.round(this.size.x * this.scale));
    const h = Math.max(4, Math.round(this.size.y * this.scale));
    if (this.target.width !== w || this.target.height !== h) this.target.setSize(w, h);

    const v = this.camera;
    const eye = camera.getWorldPosition(new THREE.Vector3());
    if (eye.y <= this.planeY) return;
    const forward = new THREE.Vector3(0, 0, -1).applyQuaternion(camera.getWorldQuaternion(new THREE.Quaternion()));
    const up = new THREE.Vector3(0, 1, 0).applyQuaternion(camera.getWorldQuaternion(new THREE.Quaternion()));
    v.coordinateSystem = camera.coordinateSystem;
    v.position.set(eye.x, 2 * this.planeY - eye.y, eye.z);
    v.up.set(up.x, -up.y, up.z);
    v.lookAt(eye.x + forward.x, 2 * this.planeY - (eye.y + forward.y), eye.z + forward.z);
    v.near = camera.near;
    v.far = camera.far;
    v.layers.mask = camera.layers.mask;
    v.updateMatrixWorld();
    v.projectionMatrix.copy(camera.projectionMatrix);
    // the mirrored image is flipped horizontally, so jitter offsets flip too
    v.projectionMatrix.elements[8] *= -1;
    v.projectionMatrix.elements[12] *= -1;

    // oblique near plane at the mirror (http://www.terathon.com/code/oblique.html)
    const plane = new THREE.Plane(new THREE.Vector3(0, 1, 0), -this.planeY + 0.004).applyMatrix4(v.matrixWorldInverse);
    const clip = new THREE.Vector4(plane.normal.x, plane.normal.y, plane.normal.z, plane.constant);
    const m = v.projectionMatrix.elements;
    const q = new THREE.Vector4((Math.sign(clip.x) + m[8]) / m[0], (Math.sign(clip.y) + m[9]) / m[5], -1, (1 + m[10]) / m[14]);
    clip.multiplyScalar(1 / clip.dot(q));
    m[2] = clip.x;
    m[6] = clip.y;
    m[10] = clip.z;
    m[14] = clip.w;
    v.projectionMatrixInverse.copy(v.projectionMatrix).invert();

    const previousTarget = renderer.getRenderTarget();
    const previousMRT = renderer.getMRT();
    const visible = this.hidden.map((o) => o.visible);
    this.hidden.forEach((o) => (o.visible = false));
    this.node.value = this.dummy;
    renderer.setMRT(null);
    renderer.setRenderTarget(this.target);
    renderer.render(scene, v);
    renderer.setRenderTarget(previousTarget);
    renderer.setMRT(previousMRT);
    this.node.value = this.target.texture;
    this.hidden.forEach((o, i) => (o.visible = visible[i]));
  }
}
