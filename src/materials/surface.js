// Base materials. Indirect light does not come from three.js' hemisphere or
// environment defaults: every surface supplies its own baked irradiance and
// specular radiance, so interiors stay dark and floors can reflect the scene.
import { LightingNode, MeshStandardNodeMaterial, MeshPhysicalNodeMaterial } from 'three/webgpu';

class SurfaceIndirectNode extends LightingNode {
  static get type() {
    return 'ClassicPoolIndirect';
  }

  constructor(material) {
    super();
    this.surface = material;
  }

  setup(builder) {
    const { irradianceNode, radianceNode, coatRadianceNode } = this.surface;
    if (irradianceNode) builder.context.irradiance.addAssign(irradianceNode);
    if (radianceNode) builder.context.radiance.addAssign(radianceNode);
    const coat = builder.context.lightingModel.clearcoatRadiance;
    if (coat && coatRadianceNode) coat.addAssign(coatRadianceNode);
  }
}

const withSurface = (Base) =>
  class extends Base {
    constructor(parameters) {
      super(parameters);
      this.irradianceNode = null;
      this.radianceNode = null;
      this.coatRadianceNode = null;
    }

    setupEnvironment() {
      return new SurfaceIndirectNode(this);
    }

    setupLightMap() {
      return null;
    }
  };

export const SurfaceMaterial = withSurface(MeshStandardNodeMaterial);
export const CoatedSurfaceMaterial = withSurface(MeshPhysicalNodeMaterial);
