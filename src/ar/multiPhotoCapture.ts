import { zipSync, strToU8 } from 'three/addons/libs/fflate.module.js';

export interface PhotoFrame {
  timestamp: number;
  width: number;
  height: number;
  jpeg: Uint8Array;
}

export interface PhotoPackManifest {
  version: '1.0';
  captureMode: 'manual' | 'auto';
  frameCount: number;
  frames: Array<{
    filename: string;
    timestamp: number;
    width: number;
    height: number;
  }>;
}

export type CaptureMode = 'manual' | 'auto';

export interface MultiPhotoCaptureOptions {
  mode: CaptureMode;
  autoIntervalMs?: number;
  onFrameCaptured?: (frameCount: number) => void;
}

function readImageDimensions(blob: Blob): Promise<{ width: number; height: number; img?: HTMLImageElement }> {
  if (typeof Image === 'undefined' || typeof URL.createObjectURL !== 'function') {
    return Promise.resolve({ width: 0, height: 0 });
  }
  const objectUrl = URL.createObjectURL(blob);
  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => {
      URL.revokeObjectURL(objectUrl);
      resolve({
        width: img.naturalWidth || img.width || 0,
        height: img.naturalHeight || img.height || 0,
        img,
      });
    };
    img.onerror = () => {
      URL.revokeObjectURL(objectUrl);
      resolve({ width: 0, height: 0 });
    };
    img.src = objectUrl;
  });
}

/**
 * Manages multi-angle photo capture and batch image uploads for photogrammetry workflows.
 */
export class MultiPhotoCaptureSession {
  private frames: PhotoFrame[] = [];
  private mode: CaptureMode;
  private autoIntervalMs: number;
  private onFrameCaptured?: (frameCount: number) => void;
  private autoTimerId: number | null = null;
  private isActive = false;

  constructor(options: MultiPhotoCaptureOptions) {
    this.mode = options.mode;
    this.autoIntervalMs = options.autoIntervalMs ?? 1000;
    this.onFrameCaptured = options.onFrameCaptured;
  }

  start(): void {
    this.isActive = true;
    if (this.mode === 'auto') {
      this.startAutoCapture();
    }
  }

  stop(): void {
    this.isActive = false;
    if (this.autoTimerId !== null) {
      clearInterval(this.autoTimerId);
      this.autoTimerId = null;
    }
  }

  private startAutoCapture(): void {
    if (this.autoTimerId !== null) return;
    this.autoTimerId = window.setInterval(() => {
      if (!this.isActive) {
        this.stop();
      }
    }, this.autoIntervalMs);
  }

  /**
   * Captures a frame from the provided canvas or video element.
   */
  captureFrame(source: HTMLCanvasElement | HTMLVideoElement): void {
    if (!this.isActive) return;

    const canvas = document.createElement('canvas');
    const width = source instanceof HTMLVideoElement ? source.videoWidth : source.width;
    const height = source instanceof HTMLVideoElement ? source.videoHeight : source.height;

    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    ctx.drawImage(source, 0, 0);

    canvas.toBlob(
      (blob) => {
        if (!blob) return;
        void blob.arrayBuffer().then((buffer) => {
          this.frames.push({
            timestamp: Date.now(),
            width,
            height,
            jpeg: new Uint8Array(buffer),
          });
          this.onFrameCaptured?.(this.frames.length);
        });
      },
      'image/jpeg',
      0.9
    );
  }

  /**
   * Adds multiple user-selected image files into the photogrammetry photo pack.
   */
  async addImageFiles(files: FileList | File[]): Promise<number> {
    const fileList = Array.from(files);
    let added = 0;

    for (const file of fileList) {
      const isJpeg = file.type === 'image/jpeg' || /\.jpe?g$/i.test(file.name);
      const meta = await readImageDimensions(file);

      if (isJpeg || !meta.img) {
        const buffer = await file.arrayBuffer();
        this.frames.push({
          timestamp: Date.now(),
          width: meta.width,
          height: meta.height,
          jpeg: new Uint8Array(buffer),
        });
        added++;
        continue;
      }

      const canvas = document.createElement('canvas');
      canvas.width = meta.width || 1024;
      canvas.height = meta.height || 1024;
      const ctx = canvas.getContext('2d');
      if (!ctx) {
        const buffer = await file.arrayBuffer();
        this.frames.push({
          timestamp: Date.now(),
          width: meta.width,
          height: meta.height,
          jpeg: new Uint8Array(buffer),
        });
        added++;
        continue;
      }

      ctx.drawImage(meta.img, 0, 0, canvas.width, canvas.height);
      const jpegBlob = await new Promise<Blob | null>((resolve) =>
        canvas.toBlob(resolve, 'image/jpeg', 0.92)
      );
      if (jpegBlob) {
        const buffer = await jpegBlob.arrayBuffer();
        this.frames.push({
          timestamp: Date.now(),
          width: canvas.width,
          height: canvas.height,
          jpeg: new Uint8Array(buffer),
        });
        added++;
      }
    }

    if (added > 0) {
      this.onFrameCaptured?.(this.frames.length);
    }
    return added;
  }

  getFrameCount(): number {
    return this.frames.length;
  }

  reset(): void {
    this.stop();
    this.frames = [];
  }

  removeFrame(index: number): void {
    if (index >= 0 && index < this.frames.length) {
      this.frames.splice(index, 1);
      this.onFrameCaptured?.(this.frames.length);
    }
  }

  getFrames(): PhotoFrame[] {
    return [...this.frames];
  }

  /**
   * Exports all captured frames as a .zip Photo Pack with manifest.json.
   */
  exportPhotoPack(): Blob {
    const manifest: PhotoPackManifest = {
      version: '1.0',
      captureMode: this.mode,
      frameCount: this.frames.length,
      frames: this.frames.map((frame, index) => ({
        filename: `frame_${String(index).padStart(4, '0')}.jpg`,
        timestamp: frame.timestamp,
        width: frame.width,
        height: frame.height,
      })),
    };

    const files: Record<string, Uint8Array> = {
      'manifest.json': strToU8(JSON.stringify(manifest, null, 2)),
    };

    for (let i = 0; i < this.frames.length; i++) {
      const filename = `frame_${String(i).padStart(4, '0')}.jpg`;
      files[filename] = this.frames[i].jpeg;
    }

    const zipped = zipSync(files, { level: 6 });
    return new Blob([zipped], { type: 'application/zip' });
  }

  /**
   * Posts the photo pack to a user-configured webhook URL and returns the .glb URL.
   */
  async submitToWebhook(webhookUrl: string): Promise<string> {
    const photoPack = this.exportPhotoPack();
    const formData = new FormData();
    formData.append('photoPack', photoPack, 'capture.zip');

    const response = await fetch(webhookUrl, {
      method: 'POST',
      body: formData,
    });

    if (!response.ok) {
      throw new Error(`Webhook failed: ${response.status} ${response.statusText}`);
    }

    const json = await response.json();
    if (!json.glbUrl) {
      throw new Error('Webhook response missing glbUrl field');
    }

    return json.glbUrl;
  }
}
