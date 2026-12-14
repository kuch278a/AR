import * as THREE from 'three';
import { GLTFExporter } from 'three/addons/exporters/GLTFExporter.js';
import { USDZExporter } from 'three/addons/exporters/USDZExporter.js';
import type { SceneAsset } from './assetAdapter';

export interface ExportResult {
  glb: ArrayBuffer;
  usdz: ArrayBuffer;
}

/**
 * Ensures all meshes in the scene have USDZ-compatible materials.
 * Converts DataTexture to CanvasTexture and ensures FrontSide rendering.
 */
function prepareSceneForUsdz(root: THREE.Group): THREE.Group {
  const clone = root.clone(true);

  clone.traverse((node) => {
    if (node instanceof THREE.Mesh) {
      const materials = Array.isArray(node.material) ? node.material : [node.material];
      for (let i = 0; i < materials.length; i++) {
        const mat = materials[i];
        if (mat instanceof THREE.MeshStandardMaterial) {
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

          mat.side = THREE.FrontSide;
          mat.needsUpdate = true;
        }
      }
    }
  });

  return clone;
}

/**
 * Exports a SceneAsset to both binary .glb and Apple Quick Look .usdz formats.
 */
export async function exportSceneAsset(asset: SceneAsset): Promise<ExportResult> {
  const gltfExporter = new GLTFExporter();
  const usdzExporter = new USDZExporter();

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

  const usdzScene = prepareSceneForUsdz(asset.root);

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
