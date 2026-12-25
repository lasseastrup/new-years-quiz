// (three.js ships this little library, but without types)
declare module 'three/addons/libs/meshopt_simplifier.module.js' {
  export const MeshoptSimplifier: {
    /** It's WebAssembly, so it takes a moment. */
    ready: Promise<void>;
    /** How big a shape is, on its longest side. */
    getScale(positions: Float32Array, stride: number): number;
    /** For each corner: the first one that's in the same place. */
    generatePositionRemap(positions: Float32Array, stride: number): Uint32Array;
    /** Returns a shorter list of triangles (the corners stay as they are), and how far off it is. */
    simplifyWithAttributes(
      index: Uint32Array,
      positions: Float32Array,
      positionStride: number,
      attributes: Float32Array,
      attributeStride: number,
      weights: number[],
      lock: Uint8Array | null,
      targetCount: number,
      targetError: number,
      flags: ('LockBorder' | 'Sparse' | 'ErrorAbsolute' | 'Prune' | 'Regularize' | 'Permissive')[],
    ): [index: Uint32Array, error: number];
  };
}
