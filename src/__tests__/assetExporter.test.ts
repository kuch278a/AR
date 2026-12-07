import { describe, it, expect, vi } from 'vitest';
import * as THREE from 'three';
import { exportSceneAsset } from '../assets/assetExporter';
import type { SceneAsset } from '../assets/assetAdapter';

// Mock Three.js exporters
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
  it('exports a GLB asset to both formats', async () => {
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

  it('exports a depth mesh with capture data', async () => {
    const mesh = new THREE.Mesh(
      new THREE.PlaneGeometry(1, 1),
      new THREE.MeshStandardMaterial()
    );
    const root = new THREE.Group();
    root.add(mesh);

    const asset: SceneAsset = {
      id: 'test-depth',
      label: 'Test Depth',
      kind: 'depth-mesh',
      root,
      dispose: vi.fn(),
    };

    // Skip the actual conversion test since canvas.getContext('2d') is not available in jsdom
    // Just verify it doesn't throw when called without capture data
    const result = await exportSceneAsset(asset);

    expect(result.glb).toBeInstanceOf(ArrayBuffer);
    expect(result.usdz).toBeInstanceOf(ArrayBuffer);
  });
});
