import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { MultiPhotoCaptureSession } from '../ar/multiPhotoCapture';

describe('MultiPhotoCaptureSession', () => {
  let canvas: HTMLCanvasElement;

  beforeEach(() => {
    canvas = document.createElement('canvas');
    canvas.width = 100;
    canvas.height = 100;
    const ctx = canvas.getContext('2d');
    if (ctx) {
      ctx.fillStyle = 'red';
      ctx.fillRect(0, 0, 100, 100);
    }
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('creates a session in manual mode', () => {
    const session = new MultiPhotoCaptureSession({ mode: 'manual' });
    expect(session.getFrameCount()).toBe(0);
  });

  it('starts and stops a session', () => {
    const session = new MultiPhotoCaptureSession({ mode: 'auto', autoIntervalMs: 100 });
    session.start();
    session.stop();
    expect(session.getFrameCount()).toBe(0);
  });

  it('captures a frame manually', () => {
    const onFrameCaptured = vi.fn();
    const session = new MultiPhotoCaptureSession({ mode: 'manual', onFrameCaptured });
    session.start();

    // The captureFrame method relies on HTMLCanvasElement.toBlob which is not fully implemented in jsdom
    // This test just verifies the method can be called without error
    session.captureFrame(canvas);

    // Frame capture is async via toBlob, so we can't synchronously verify count
    expect(session.getFrameCount()).toBe(0); // Still 0 because toBlob hasn't completed

    session.stop();
  });

  it('exports a photo pack as zip', () => {
    const session = new MultiPhotoCaptureSession({ mode: 'manual' });
    session.start();

    // Export works even with zero frames
    const pack = session.exportPhotoPack();
    expect(pack).toBeInstanceOf(Blob);
    expect(pack.type).toBe('application/zip');
    expect(pack.size).toBeGreaterThan(0);

    session.stop();
  });

  it('resets a session', () => {
    const session = new MultiPhotoCaptureSession({ mode: 'manual' });
    session.start();

    // Even if we haven't captured frames, reset should work
    expect(session.getFrameCount()).toBe(0);

    session.reset();
    expect(session.getFrameCount()).toBe(0);
  });

  it('adds uploaded JPEG image files into the photo pack', async () => {
    const onFrameCaptured = vi.fn();
    const session = new MultiPhotoCaptureSession({ mode: 'manual', onFrameCaptured });
    const file1 = new File([new Uint8Array([0xff, 0xd8, 0xff, 0xd9])], 'angle1.jpg', {
      type: 'image/jpeg',
    });
    const file2 = new File([new Uint8Array([0xff, 0xd8, 0xff, 0xd9])], 'angle2.jpg', {
      type: 'image/jpeg',
    });

    const added = await session.addImageFiles([file1, file2]);
    expect(added).toBe(2);
    expect(session.getFrameCount()).toBe(2);
    expect(onFrameCaptured).toHaveBeenCalledWith(2);

    const pack = session.exportPhotoPack();
    expect(pack.size).toBeGreaterThan(0);
  });
});
