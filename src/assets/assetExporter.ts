import * as THREE from 'three';
import { GLTFExporter } from 'three/addons/exporters/GLTFExporter.js';
import { USDZExporter } from 'three/addons/exporters/USDZExporter.js';
import type { SceneAsset } from './assetAdapter';
import { buildTexturedExportMesh } from '../geometry/depthToMesh';

export interface ExportResult {
  glb: ArrayBuffer;
  usdz: ArrayBuffer;
}

/**
 * Converts THREE.Points to a textured mesh for USDZ compatibility.
 * USDZ requires THREE.Mesh with texture maps (not vertex colors or points).
 */
function convertPointsToTexturedMesh(
  points: THREE.Points,
  rgba: Uint8ClampedArray,
  width: number,
  height: number
): THREE.Mesh {
  const geometry = points.geometry;
  const positions = geometry.getAttribute('position');
  const colors = geometry.getAttribute('color');
  const uvs = geometry.getAttribute('uv');

  if (!positions || !colors || !uvs) {
    throw new Error('Points geometry missing required attributes');
  }

  // Create canvas texture from colors
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Cannot create 2D canvas context');

  const imageData = new ImageData(new Uint8ClampedArray(rgba), width, height);
  ctx.putImageData(imageData, 0, 0);

  const texture = new THREE.CanvasTexture(canvas);
  texture.needsUpdate = true;

  const meshGeometry = new THREE.BufferGeometry();
  meshGeometry.setAttribute('position', positions.clone());
  meshGeometry.setAttribute('uv', uvs.clone());

  // Create triangulated surface from points (simple approach: use points as-is)
  // For better quality, could use Delaunay triangulation
  const indices: number[] = [];
  const count = positions.count;
  for (let i = 0; i < count - 2; i += 3) {
    indices.push(i, i + 1, i + 2);
  }
  meshGeometry.setIndex(indices);
  meshGeometry.computeVertexNormals();

  const material = new THREE.MeshStandardMaterial({
    map: texture,
    roughness: 0.72,
    metalness: 0.06,
    side: THREE.FrontSide,
  });

  const mesh = new THREE.Mesh(meshGeometry, material);
  mesh.name = 'ConvertedPointCloudMesh';
  return mesh;
}

/**
 * Ensures all meshes in the scene have USDZ-compatible materials.
 * Converts DataTexture to CanvasTexture, ensures FrontSide rendering.
 */
function prepareSceneForUsdz(root: THREE.Group): THREE.Group {
  const clone = root.clone(true);

  clone.traverse((node) => {
    if (node instanceof THREE.Mesh) {
      const materials = Array.isArray(node.material) ? node.material : [node.material];
      for (let i = 0; i < materials.length; i++) {
        const mat = materials[i];
        if (mat instanceof THREE.MeshStandardMaterial) {
          // Convert DataTexture to CanvasTexture if needed
          if (mat.map && mat.map instanceof THREE.DataTexture) {
            const data = mat.map.image.data;
            if (!data) continue;
            const width = mat.map.image.width;
            const height = mat.map.image.height;

            const canvas = document.createElement('canvas');
            canvas.width = width;
            canvas.height = height;
            const ctx = canvas.getContext('2d');
            if (ctx) {
              const imageData = new ImageData(
                new Uint8ClampedArray(Array.from(new Uint8Array(data.buffer))),
                width,
                height
              );
              ctx.putImageData(imageData, 0, 0);
              mat.map = new THREE.CanvasTexture(canvas);
              mat.map.needsUpdate = true;
            }
          }

          // Ensure FrontSide for iOS AR Quick Look
          mat.side = THREE.FrontSide;
          mat.needsUpdate = true;
        }
      }
    }
  });

  return clone;
}

/**
 * Exports a SceneAsset to both GLB and USDZ formats.
 * Handles depth meshes, point clouds (converted to mesh), and imported GLB models.
 */
export async function exportSceneAsset(
  asset: SceneAsset,
  captureData?: {
    rgba: Uint8ClampedArray;
    depth: Float32Array | Uint8Array;
    width: number;
    height: number;
    depthWidth: number;
    depthHeight: number;
  }
): Promise<ExportResult> {
  const gltfExporter = new GLTFExporter();
  const usdzExporter = new USDZExporter();

  // For GLB: export original asset as-is
  const glbPromise = new Promise<ArrayBuffer>((resolve, reject) => {
    gltfExporter.parse(
      asset.root,
      (result) => {
        if (result instanceof ArrayBuffer) {
          resolve(result);
        } else {
          reject(new Error('GLTFExporter did not return binary data'));
        }
      },
      reject,
      { binary: true }
    );
  });

  // For USDZ: prepare compatible scene
  let usdzScene: THREE.Group;

  if (asset.kind === 'depth-points' && captureData) {
    // Convert points to textured mesh
    const child = asset.root.children[0];
    if (child instanceof THREE.Points) {
      const mesh = convertPointsToTexturedMesh(
        child,
        captureData.rgba,
        captureData.width,
        captureData.height
      );
      usdzScene = new THREE.Group();
      usdzScene.add(mesh);
      usdzScene.position.copy(asset.root.position);
      usdzScene.rotation.copy(asset.root.rotation);
      usdzScene.scale.copy(asset.root.scale);
    } else {
      usdzScene = prepareSceneForUsdz(asset.root);
    }
  } else if (asset.kind === 'depth-mesh' && captureData) {
    // Rebuild as textured mesh for USDZ
    const mesh = buildTexturedExportMesh(
      captureData.rgba,
      captureData.depth,
      captureData.width,
      captureData.height,
      {
        depthWidth: captureData.depthWidth,
        depthHeight: captureData.depthHeight,
      }
    );
    usdzScene = new THREE.Group();
    usdzScene.add(mesh);
    usdzScene.position.copy(asset.root.position);
    usdzScene.rotation.copy(asset.root.rotation);
    usdzScene.scale.copy(asset.root.scale);
  } else {
    // GLB asset: prepare for USDZ compatibility
    usdzScene = prepareSceneForUsdz(asset.root);
  }

  const usdzPromise = new Promise<ArrayBuffer>((resolve, reject) => {
    usdzExporter.parse(
      usdzScene,
      (result: Uint8Array) => {
        const buffer = new ArrayBuffer(result.byteLength);
        new Uint8Array(buffer).set(result);
        resolve(buffer);
      },
      reject,
      { quickLookCompatible: true }
    );
  });

  const [glb, usdz] = await Promise.all([glbPromise, usdzPromise]);

  return { glb, usdz };
}
