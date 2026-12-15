import '@testing-library/jest-dom/vitest';
import { cleanup } from '@testing-library/react';
import { afterEach, vi } from 'vitest';

if (typeof window !== 'undefined' && !window.matchMedia) {
  window.matchMedia = vi.fn().mockImplementation((query: string) => ({
    matches: false,
    media: query,
    onchange: null,
    addListener: vi.fn(),
    removeListener: vi.fn(),
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
    dispatchEvent: vi.fn(),
  }));
}

if (typeof globalThis.ResizeObserver === 'undefined') {
  globalThis.ResizeObserver = class ResizeObserver {
    observe() {}
    unobserve() {}
    disconnect() {}
  };
}

// Mock URL.createObjectURL and URL.revokeObjectURL for image loading tests
if (typeof globalThis.URL.createObjectURL === 'function') {
  globalThis.URL.createObjectURL = vi.fn((blob: Blob) => `blob:mock://${blob.size}`);
  globalThis.URL.revokeObjectURL = vi.fn();
}

// Mock Image constructor for image dimension reading tests
class MockImage {
  onload: (() => void) | null = null;
  onerror: (() => void) | null = null;
  src: string = '';
  naturalWidth = 640;
  naturalHeight = 480;
  width = 640;
  height = 480;

  constructor() {
    // Use a setter that triggers onload asynchronously
    let _src = '';
    Object.defineProperty(this, 'src', {
      set(value: string) {
        _src = value;
        setTimeout(() => {
          this.onload?.();
        }, 0);
      },
      get() {
        return _src;
      },
      configurable: true,
    });
  }
}
globalThis.Image = MockImage as unknown as typeof Image;

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});
