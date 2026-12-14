import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';

export type AssetKind = 'glb';

export interface SceneAsset {
  id: string;
  label: string;
  kind: AssetKind;
  root: THREE.Group;
  dispose: () => void;
}

function disposeObjectTree(root: THREE.Object3D): void {
  root.traverse((node) => {
    if (node instanceof THREE.Mesh || node instanceof THREE.Points || node instanceof THREE.Line) {
      node.geometry.dispose();
      const materials = Array.isArray(node.material) ? node.material : [node.material];
      for (const material of materials) {
        if (!material) continue;
        for (const value of Object.values(material)) {
          if (value instanceof THREE.Texture) {
            value.dispose();
          }
        }
        material.dispose();
      }
    }
  });
}

function normalizeAndGroundGroup(group: THREE.Group, targetExtentMeters: number): void {
  group.updateMatrixWorld(true);
  const box = new THREE.Box3().setFromObject(group);
  if (box.isEmpty()) return;

  const size = new THREE.Vector3();
  const center = new THREE.Vector3();
  box.getSize(size);
  box.getCenter(center);

  const maxExtent = Math.max(size.x, size.y, size.z, 1e-4);
  const scale = Math.max(0.05, targetExtentMeters) / maxExtent;

  // Center XZ and rest bottom at y = 0 inside the wrapper group.
  for (const child of group.children) {
    child.position.x -= center.x;
    child.position.y -= box.min.y;
    child.position.z -= center.z;
  }
  group.scale.setScalar(scale);
  group.updateMatrixWorld(true);
}

/**
 * Loads a local .glb / .gltf file and normalizes its size and floor grounding
 * for AR placement.
 */
export async function loadGlbFromFile(
  file: File,
  targetExtentMeters = 0.45
): Promise<SceneAsset> {
  const loader = new GLTFLoader();
  const buffer = await file.arrayBuffer();

  const gltf = await new Promise<{ scene: THREE.Group }>((resolve, reject) => {
    loader.parse(buffer, '', resolve, reject);
  });

  const root = new THREE.Group();
  root.name = `Asset(${file.name})`;

  gltf.scene.traverse((node) => {
    if (node instanceof THREE.Mesh) {
      node.castShadow = true;
      node.receiveShadow = true;
    }
  });

  root.add(gltf.scene);
  normalizeAndGroundGroup(root, targetExtentMeters);

  return {
    id: `glb-${Date.now()}`,
    label: file.name,
    kind: 'glb',
    root,
    dispose: () => disposeObjectTree(root),
  };
}

/**
 * Loads a .glb model from a URL and normalizes its scale and grounding.
 */
export async function loadGlbFromUrl(
  url: string,
  label: string,
  targetExtentMeters = 0.45
): Promise<SceneAsset> {
  const loader = new GLTFLoader();

  const gltf = await new Promise<{ scene: THREE.Group }>((resolve, reject) => {
    loader.load(url, resolve, undefined, reject);
  });

  const root = new THREE.Group();
  root.name = `Asset(${label})`;

  gltf.scene.traverse((node) => {
    if (node instanceof THREE.Mesh) {
      node.castShadow = true;
      node.receiveShadow = true;
    }
  });

  root.add(gltf.scene);
  normalizeAndGroundGroup(root, targetExtentMeters);

  return {
    id: `glb-${Date.now()}`,
    label,
    kind: 'glb',
    root,
    dispose: () => disposeObjectTree(root),
  };
}
