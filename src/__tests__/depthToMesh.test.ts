import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { buildDepthObject } from '../geometry/depthToMesh';

function makeRgba(width: number, height: number): Uint8ClampedArray {
  const rgba = new Uint8ClampedArray(width * height * 4);
  for (let i = 0; i < width * height; i++) {
    rgba[i * 4] = 120;
    rgba[i * 4 + 1] = 180;
    rgba[i * 4 + 2] = 240;
    rgba[i * 4 + 3] = 255;
  }
  return rgba;
}

describe('buildDepthObject', () => {
  it('builds a floor-grounded Mesh normalized to targetWidthMeters', () => {
    const w = 16;
    const h = 12;
    const rgba = makeRgba(w, h);
    const depth = new Float32Array(w * h);

    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        // Smooth radial disparity mound (higher in center = closer)
        const dx = x / (w - 1) - 0.5;
        const dy = y / (h - 1) - 0.5;
        depth[y * w + x] = Math.max(0, 1 - Math.sqrt(dx * dx + dy * dy) * 2);
      }
    }

    const obj = buildDepthObject(rgba, depth, w, h, {
      mode: 'mesh',
      targetWidthMeters: 0.6,
      nearCutoff: 0,
      edgeCullThreshold: 0.5,
    });

    expect(obj).toBeInstanceOf(THREE.Mesh);
    const box = obj.geometry.boundingBox!;
    expect(box.min.y).toBeCloseTo(0, 4);

    const size = new THREE.Vector3();
    box.getSize(size);
    expect(Math.max(size.x, size.y)).toBeCloseTo(0.6, 3);
  });

  it('culls stretched silhouette triangles across steep depth discontinuities', () => {
    const w = 10;
    const h = 10;
    const rgba = makeRgba(w, h);
    const depth = new Float32Array(w * h);

    // Left half far (0.1), right half near (0.95) -> steep cliff along middle column
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        depth[y * w + x] = x < 5 ? 0.1 : 0.95;
      }
    }

    const tightMesh = buildDepthObject(rgba, depth, w, h, {
      mode: 'mesh',
      nearCutoff: 0,
      edgeCullThreshold: 0.15,
    }) as THREE.Mesh;

    const looseMesh = buildDepthObject(rgba, depth, w, h, {
      mode: 'mesh',
      nearCutoff: 0,
      edgeCullThreshold: 1.0,
    }) as THREE.Mesh;

    expect(tightMesh.geometry.getIndex()!.count).toBeLessThan(
      looseMesh.geometry.getIndex()!.count
    );
  });

  it('supports bilinear resampling when depth buffer dimensions differ from RGB dimensions', () => {
    const w = 12;
    const h = 8;
    const dW = 6;
    const dH = 4;
    const rgba = makeRgba(w, h);
    const depth = new Float32Array(dW * dH).fill(0.5);
    depth[0] = 0.1;
    depth[dW * dH - 1] = 0.9;

    const points = buildDepthObject(rgba, depth, w, h, {
      mode: 'points',
      depthWidth: dW,
      depthHeight: dH,
      nearCutoff: 0.2,
    });

    expect(points).toBeInstanceOf(THREE.Points);
    const posAttr = points.geometry.getAttribute('position');
    expect(posAttr.count).toBeGreaterThan(0);
    expect(posAttr.count).toBeLessThan(w * h);
  });

  it('handles uniform flat depth without producing NaN coordinates', () => {
    const w = 6;
    const h = 6;
    const rgba = makeRgba(w, h);
    const depth = new Uint8Array(w * h).fill(128);

    const mesh = buildDepthObject(rgba, depth, w, h, {
      mode: 'mesh',
      nearCutoff: 0,
    }) as THREE.Mesh;

    const positions = mesh.geometry.getAttribute('position').array as Float32Array;
    for (let i = 0; i < positions.length; i++) {
      expect(Number.isFinite(positions[i])).toBe(true);
    }
  });
});
