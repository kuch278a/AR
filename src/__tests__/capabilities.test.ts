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
        userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 Safari/604.1',
      },
      configurable: true,
    });

    const caps = await detectCapabilities();
    expect(caps.hasCamera).toBe(true);
    expect(caps.hasWebGpu).toBe(true);
    expect(caps.hasWebXr).toBe(true);
    expect(caps.supportsImmersiveAr).toBe(true);
    expect(caps.isIos).toBe(true);
    expect(caps.supportsQuickLook).toBe(true);
  });

  it('gracefully reports false when WebXR check rejects or APIs are absent', async () => {
    Object.defineProperty(globalThis, 'navigator', {
      value: {
        xr: { isSessionSupported: vi.fn().mockRejectedValue(new Error('Blocked')) },
        userAgent: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/120.0.0.0',
      },
      configurable: true,
    });

    const caps = await detectCapabilities();
    expect(caps.hasCamera).toBe(false);
    expect(caps.hasWebGpu).toBe(false);
    expect(caps.hasWebXr).toBe(true);
    expect(caps.supportsImmersiveAr).toBe(false);
    expect(caps.isIos).toBe(false);
    expect(caps.supportsQuickLook).toBe(false);
  });
});
