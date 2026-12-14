import { describe, it, expect, vi } from 'vitest';
import * as THREE from 'three';
import { exportSceneAsset } from '../assets/assetExporter';
import type { SceneAsset } from '../assets/assetAdapter';

vi.mock('three/addons/exporters/GLTFExporter.js', () => ({
  GLTFExporter: class MockGLTFExporter {
    parse(_scene: unknown, onComplete: (result: ArrayBuffer) => void) {
      const buffer = new ArrayBuffer(100);
      onComplete(buffer);
    }
  },
}));

vi.mock('three/addons/exporters/USDZExporter.js', () => ({
  USDZExporter: class MockUSDZExporter {
    parse(
      _scene: unknown,
      onComplete: (result: Uint8Array) => void,
      _onError: (error: unknown) => void,
      _options: unknown
    ) {
      const buffer = new Uint8Array(200);
      onComplete(buffer);
    }
  },
}));

describe('assetExporter', () => {
  it('exports a GLB asset to both GLB and USDZ formats', async () => {
    const mesh = new THREE.Mesh(
      new THREE.BoxGeometry(1, 1, 1),
      new THREE.MeshStandardMaterial()
    );
    const root = new THREE.Group();
    root.add(mesh);

    const asset: SceneAsset = {
      id: 'test-glb',
      label: 'Test GLB',
      kind: 'glb',
      root,
      dispose: vi.fn(),
    };

    const result = await exportSceneAsset(asset);

    expect(result.glb).toBeInstanceOf(ArrayBuffer);
    expect(result.usdz).toBeInstanceOf(ArrayBuffer);
    expect(result.glb.byteLength).toBeGreaterThan(0);
    expect(result.usdz.byteLength).toBeGreaterThan(0);
  });
});
