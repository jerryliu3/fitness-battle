import * as THREE from "three";

/** Decode the pre-baked studio PMREM environment cube map from /avatar/light.bin. */
export function studioLight(bytes: Uint8Array): THREE.CubeTexture {
  const [size, levels] = new Uint32Array(bytes.buffer, bytes.byteOffset, 2);
  let at = bytes.byteOffset + 8;
  const cube = (n: number, take = true) => {
    const faces = Array.from({ length: 6 }, () => {
      const data = take
        ? new Uint16Array(bytes.buffer, at, n * n * 4)
        : new Uint16Array(n * n * 4);
      if (take) at += data.byteLength;
      return new THREE.DataTexture(data, n, n, THREE.RGBAFormat, THREE.HalfFloatType);
    });
    const t = new THREE.CubeTexture(faces as unknown as HTMLImageElement[]);
    t.format = THREE.RGBAFormat;
    t.type = THREE.HalfFloatType;
    t.colorSpace = THREE.LinearSRGBColorSpace;
    return t;
  };
  const light = cube(size!);
  light.generateMipmaps = false;
  light.magFilter = THREE.LinearFilter;
  light.minFilter = THREE.LinearMipmapLinearFilter;
  // three.js never reads the last level of an uploaded cube, so finish with an empty one.
  light.mipmaps = Array.from({ length: levels! }, (_, i) =>
    cube(size! >> (i + 1), i + 1 < levels!),
  );
  (light as THREE.CubeTexture & { isPMREMTexture: boolean }).isPMREMTexture = true;
  light.needsUpdate = true;
  return light;
}
