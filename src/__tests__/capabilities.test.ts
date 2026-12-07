import { afterEach, describe, expect, it, vi } from 'vitest';
import { detectCapabilities } from '../ar/capabilities';

describe('detectCapabilities', () => {
  const originalNavigator = globalThis.navigator;

  afterEach(() => {
    Object.defineProperty(globalThis, 'navigator', {
      value: originalNavigator,
      configurable: true,
    });
  });

  it('detects WebXR immersive-ar, WebGPU, and camera when supported', async () => {
    Object.defineProperty(globalThis, 'navigator', {
      value: {
        mediaDevices: { getUserMedia: vi.fn() },
        gpu: {},
        xr: { isSessionSupported: vi.fn().mockResolvedValue(true) },
      },
      configurable: true,
    });

    const caps = await detectCapabilities();
    expect(caps.hasCamera).toBe(true);
    expect(caps.hasWebGpu).toBe(true);
    expect(caps.hasWebXr).toBe(true);
    expect(caps.supportsImmersiveAr).toBe(true);
  });

  it('gracefully reports false when WebXR check rejects or APIs are absent', async () => {
    Object.defineProperty(globalThis, 'navigator', {
      value: {
        xr: { isSessionSupported: vi.fn().mockRejectedValue(new Error('Blocked')) },
      },
      configurable: true,
    });

    const caps = await detectCapabilities();
    expect(caps.hasCamera).toBe(false);
    expect(caps.hasWebGpu).toBe(false);
    expect(caps.hasWebXr).toBe(true);
    expect(caps.supportsImmersiveAr).toBe(false);
  });
});
