import * as THREE from 'three';

export type DepthGeometryMode = 'mesh' | 'points';

export interface DepthMeshOptions {
  mode: DepthGeometryMode;
  targetWidthMeters: number;
  depthScale: number;
  edgeCullThreshold: number;
  nearCutoff: number;
  fovDeg: number;
  maxGridSize?: number;
  depthWidth?: number;
  depthHeight?: number;
}

export const DEFAULT_DEPTH_MESH_OPTIONS: DepthMeshOptions = {
  mode: 'mesh',
  targetWidthMeters: 0.45,
  depthScale: 0.42,
  edgeCullThreshold: 0.14,
  nearCutoff: 0.08,
  fovDeg: 55,
  maxGridSize: 160,
};

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

function sampleBilinearDepth(
  depth: Float32Array | Uint8Array,
  dWidth: number,
  dHeight: number,
  u: number,
  v: number
): number {
  const x = clamp(u, 0, 1) * (dWidth - 1);
  const y = clamp(v, 0, 1) * (dHeight - 1);
  const x0 = Math.floor(x);
  const y0 = Math.floor(y);
  const x1 = Math.min(x0 + 1, dWidth - 1);
  const y1 = Math.min(y0 + 1, dHeight - 1);
  const fx = x - x0;
  const fy = y - y0;

  const v00 = depth[y0 * dWidth + x0];
  const v10 = depth[y0 * dWidth + x1];
  const v01 = depth[y1 * dWidth + x0];
  const v11 = depth[y1 * dWidth + x1];

  const top = v00 + (v10 - v00) * fx;
  const bottom = v01 + (v11 - v01) * fx;
  return top + (bottom - top) * fy;
}

function sampleColor(
  rgba: Uint8ClampedArray,
  width: number,
  height: number,
  u: number,
  v: number
): [number, number, number] {
  const px = Math.min(width - 1, Math.max(0, Math.round(clamp(u, 0, 1) * (width - 1))));
  const py = Math.min(height - 1, Math.max(0, Math.round(clamp(v, 0, 1) * (height - 1))));
  const offset = (py * width + px) * 4;
  return [
    rgba[offset] / 255,
    rgba[offset + 1] / 255,
    rgba[offset + 2] / 255,
  ];
}

function computeDepthRange(depth: Float32Array | Uint8Array): { min: number; span: number } {
  let min = Infinity;
  let max = -Infinity;
  for (let i = 0; i < depth.length; i++) {
    const val = depth[i];
    if (!Number.isFinite(val)) continue;
    if (val < min) min = val;
    if (val > max) max = val;
  }
  if (!Number.isFinite(min) || !Number.isFinite(max)) {
    return { min: 0, span: 0 };
  }
  return { min, span: max - min };
}

function normalizeAndGroundGeometry(
  geometry: THREE.BufferGeometry,
  targetWidthMeters: number
): void {
  geometry.computeBoundingBox();
  const box = geometry.boundingBox;
  if (!box || box.isEmpty()) return;

  const size = new THREE.Vector3();
  const center = new THREE.Vector3();
  box.getSize(size);
  box.getCenter(center);

  const majorWidth = Math.max(size.x, size.y, 1e-4);
  const scale = Math.max(0.05, targetWidthMeters) / majorWidth;

  geometry.translate(-center.x, -box.min.y, -center.z);
  geometry.scale(scale, scale, scale);
  geometry.computeBoundingBox();
  geometry.computeBoundingSphere();
}

/**
 * Converts an RGBA image and a relative disparity map (higher = closer, as produced by
 * Depth Anything V2) into a normalized, floor-grounded Three.js Mesh or Points object.
 */
export function buildDepthObject(
  rgba: Uint8ClampedArray,
  depth: Float32Array | Uint8Array,
  width: number,
  height: number,
  options: Partial<DepthMeshOptions> = {}
): THREE.Mesh | THREE.Points {
  if (width < 2 || height < 2) {
    throw new Error(`Invalid image dimensions (${width}x${height}) for depth mesh.`);
  }
  if (rgba.length < width * height * 4) {
    throw new Error('RGBA buffer length does not match width * height * 4.');
  }

  const opts: DepthMeshOptions = { ...DEFAULT_DEPTH_MESH_OPTIONS, ...options };
  const dWidth = opts.depthWidth ?? width;
  const dHeight = opts.depthHeight ?? height;
  if (dWidth < 2 || dHeight < 2 || depth.length < dWidth * dHeight) {
    throw new Error('Depth buffer length does not match depth dimensions.');
  }

  const maxDim = Math.max(2, opts.maxGridSize ?? 160);
  const scaleFactor = Math.min(1, maxDim / Math.max(width, height));
  const gridW = Math.max(2, Math.round(width * scaleFactor));
  const gridH = Math.max(2, Math.round(height * scaleFactor));

  const { min: depthMin, span: depthSpan } = computeDepthRange(depth);
  const flatDepth = depthSpan < 1e-6;

  const fovRad = THREE.MathUtils.degToRad(clamp(opts.fovDeg, 20, 110));
  const tanHalfFov = Math.tan(fovRad / 2);
  const aspect = width / height;
  const zFar = 1.0;
  const reliefSpan = clamp(opts.depthScale, 0.05, 0.85);
  const cutoff = clamp(opts.nearCutoff, 0, 0.95);
  const edgeThreshold = clamp(opts.edgeCullThreshold, 0.01, 1.0);

  const count = gridW * gridH;
  const gridX = new Float32Array(count);
  const gridY = new Float32Array(count);
  const gridZ = new Float32Array(count);
  const gridR = new Float32Array(count);
  const gridG = new Float32Array(count);
  const gridB = new Float32Array(count);
  const gridU = new Float32Array(count);
  const gridV = new Float32Array(count);
  const gridP = new Float32Array(count);
  const gridValid = new Uint8Array(count);

  for (let gy = 0; gy < gridH; gy++) {
    const v = gy / (gridH - 1);
    const ndcY = 1 - v * 2;
    for (let gx = 0; gx < gridW; gx++) {
      const u = gx / (gridW - 1);
      const ndcX = u * 2 - 1;
      const idx = gy * gridW + gx;

      const raw = sampleBilinearDepth(depth, dWidth, dHeight, u, v);
      const p = flatDepth ? 0.5 : clamp((raw - depthMin) / depthSpan, 0, 1);

      if (p < cutoff) {
        gridValid[idx] = 0;
        continue;
      }

      const dist = zFar - p * reliefSpan;
      gridX[idx] = ndcX * aspect * tanHalfFov * dist;
      gridY[idx] = ndcY * tanHalfFov * dist;
      gridZ[idx] = zFar - dist;

      const [r, g, b] = sampleColor(rgba, width, height, u, v);
      gridR[idx] = r;
      gridG[idx] = g;
      gridB[idx] = b;
      gridU[idx] = u;
      gridV[idx] = v;
      gridP[idx] = p;
      gridValid[idx] = 1;
    }
  }

  if (opts.mode === 'points') {
    const positions: number[] = [];
    const colors: number[] = [];
    const uvs: number[] = [];
    for (let i = 0; i < count; i++) {
      if (!gridValid[i]) continue;
      positions.push(gridX[i], gridY[i], gridZ[i]);
      colors.push(gridR[i], gridG[i], gridB[i]);
      uvs.push(gridU[i], gridV[i]);
    }
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
    geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
    normalizeAndGroundGeometry(geometry, opts.targetWidthMeters);

    const material = new THREE.PointsMaterial({
      size: 0.008,
      vertexColors: true,
      sizeAttenuation: true,
    });
    const points = new THREE.Points(geometry, material);
    points.name = 'DepthPointCloud';
    return points;
  }

  const rawTriangles: number[] = [];
  const usedInMesh = new Uint8Array(count);

  const tryEmitTriangle = (i0: number, i1: number, i2: number): void => {
    if (!gridValid[i0] || !gridValid[i1] || !gridValid[i2]) return;
    const p0 = gridP[i0];
    const p1 = gridP[i1];
    const p2 = gridP[i2];
    const jump = Math.max(Math.abs(p0 - p1), Math.abs(p1 - p2), Math.abs(p0 - p2));
    if (jump > edgeThreshold) return;

    rawTriangles.push(i0, i1, i2);
    usedInMesh[i0] = 1;
    usedInMesh[i1] = 1;
    usedInMesh[i2] = 1;
  };

  for (let gy = 0; gy < gridH - 1; gy++) {
    for (let gx = 0; gx < gridW - 1; gx++) {
      const a = gy * gridW + gx;
      const b = a + 1;
      const c = a + gridW;
      const d = c + 1;
      tryEmitTriangle(a, c, b);
      tryEmitTriangle(b, c, d);
    }
  }

  // Compact only vertices referenced by surviving triangles so bounds reflect foreground geometry.
  const remap = new Int32Array(count).fill(-1);
  const positions: number[] = [];
  const colors: number[] = [];
  const uvs: number[] = [];
  let nextIndex = 0;

  for (let i = 0; i < count; i++) {
    if (!usedInMesh[i]) continue;
    remap[i] = nextIndex++;
    positions.push(gridX[i], gridY[i], gridZ[i]);
    colors.push(gridR[i], gridG[i], gridB[i]);
    uvs.push(gridU[i], gridV[i]);
  }

  const indices = new Array<number>(rawTriangles.length);
  for (let i = 0; i < rawTriangles.length; i++) {
    indices[i] = remap[rawTriangles[i]];
  }

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geometry.setIndex(indices);
  normalizeAndGroundGeometry(geometry, opts.targetWidthMeters);
  geometry.computeVertexNormals();

  const material = new THREE.MeshStandardMaterial({
    vertexColors: true,
    roughness: 0.72,
    metalness: 0.06,
    side: THREE.DoubleSide,
  });
  const mesh = new THREE.Mesh(geometry, material);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  mesh.name = 'DepthReliefMesh';
  return mesh;
}

/**
 * Builds a textured mesh suitable for USDZ export (CanvasTexture + UVs).
 * USDZExporter requires HTMLCanvasElement/HTMLImageElement, not DataTexture.
 */
export function buildTexturedExportMesh(
  rgba: Uint8ClampedArray,
  depth: Float32Array | Uint8Array,
  width: number,
  height: number,
  options: Partial<DepthMeshOptions> = {}
): THREE.Mesh {
  const obj = buildDepthObject(rgba, depth, width, height, { ...options, mode: 'mesh' });
  if (!(obj instanceof THREE.Mesh)) {
    throw new Error('buildTexturedExportMesh must produce a mesh, not points');
  }

  // Create a canvas texture from the RGBA image
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('Cannot create 2D canvas context');
  }

  const imageData = new ImageData(new Uint8ClampedArray(rgba), width, height);
  ctx.putImageData(imageData, 0, 0);

  const texture = new THREE.CanvasTexture(canvas);
  texture.needsUpdate = true;

  // Replace material with textured version (no vertex colors)
  const material = new THREE.MeshStandardMaterial({
    map: texture,
    roughness: 0.72,
    metalness: 0.06,
    side: THREE.FrontSide,
  });

  obj.material = material;
  return obj;
}

